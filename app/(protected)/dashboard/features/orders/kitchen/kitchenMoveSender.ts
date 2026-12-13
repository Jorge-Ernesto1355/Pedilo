import { notifyManager, type QueryClient } from '@tanstack/react-query'
import { ApiError } from '@/app/auth/lib/client/api-error'
import { getOrder, handOverOrder, updateOrderStatus } from '@/src/lib/api/orderApi'
import type { Order, OrderStatus, OrderStatusUpdate } from '@/src/lib/api/order-types'
import { notify } from '@/src/lib/notifications/notify'
import { getConnectivity, isOnline } from '@/src/lib/offline/connectivity'
import { isTransientError, retryDelayMs } from '@/src/lib/retry/retryPolicy'
import { orderNumberLabel } from '../orderDisplay'
import { reconcileOrderStatusInCache } from '../orderStatusSync'
import { withHandedOver } from '../useOrders'
import { useOrderOutboxStore } from '../outbox/orderOutboxStore'
import { KITCHEN_STAGE_LABEL, type KitchenColumn } from './kitchenRules'
import { scheduleOrdersRefresh } from '../ordersRefresh'
import {
    CHANGE_AGE_THRESHOLD_MS,
    isOptimisticOrderId,
    OPTIMISTIC_ORDER_PREFIX,
    useKitchenMovesStore,
    type KitchenMove,
} from './kitchenMoves'

export type MoveSenderDeps = {
    client: QueryClient
    sendStatus?: (
        orderId: string,
        status: OrderStatus,
        options: { ageMs?: number },
    ) => Promise<OrderStatusUpdate>
    sendHandOver?: (orderId: string, options: { ageMs?: number }) => Promise<Order>
    readOrder?: (orderId: string) => Promise<Order>
    online?: () => boolean
    now?: () => number
    /** ¿Sigue en la bandeja la orden tomada sin internet? (por defecto, la bandeja real). */
    outboxHas?: (entryId: string) => boolean
}

const STAGE_OF: Partial<Record<OrderStatus, KitchenColumn>> = {
    PENDING: 'incoming',
    PREPARING: 'preparing',
    READY: 'ready',
}

function describeMove(move: KitchenMove) {
    if (move.kind === 'handover') return 'Entregado'
    const stage = move.status ? STAGE_OF[move.status] : undefined
    return stage ? KITCHEN_STAGE_LABEL[stage] : 'el cambio de etapa'
}

let draining = false

/**
 * Envía, uno por uno y en el orden en que se hicieron, los movimientos de este usuario y negocio.
 * Se detiene al primer fallo pasajero (sin internet, servidor caído) y lo reintenta después.
 */
export async function drainKitchenMoves(
    scope: { userId: string; businessId: string },
    deps: MoveSenderDeps,
): Promise<'done' | 'waiting' | 'busy'> {
    if (draining) return 'busy'
    draining = true
    try {
        const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined
        // Una sola pestaña envía a la vez.
        if (locks?.request) {
            try {
                return await locks.request(
                    `pedilo-kitchen-moves:${scope.businessId}`,
                    { ifAvailable: true },
                    async (lock) => (lock ? drain(scope, deps) : 'busy'),
                )
            } catch {
                return await drain(scope, deps)
            }
        }
        return await drain(scope, deps)
    } finally {
        draining = false
    }
}

async function drain(
    scope: { userId: string; businessId: string },
    deps: MoveSenderDeps,
): Promise<'done' | 'waiting'> {
    const now = deps.now ?? Date.now
    const online = deps.online ?? (() => isOnline(getConnectivity()))
    const outboxHas =
        deps.outboxHas ??
        ((entryId: string) => Boolean(useOrderOutboxStore.getState().entries[entryId]))
    const store = useKitchenMovesStore.getState
    // Pedidos que no pueden avanzar en esta pasada (esperan a que entre la orden o falló).
    const blocked = new Set<string>()
    let touched = false

    for (;;) {
        if (!online()) return 'waiting'
        const mine = store()
            .moves.filter(
                (move) => move.userId === scope.userId && move.businessId === scope.businessId,
            )
            .sort((left, right) => left.at - right.at)
        const move = mine.find((item) => !blocked.has(item.orderId))
        if (!move) break

        if (isOptimisticOrderId(move.orderId)) {
            // La orden todavía no entra: sus movimientos esperan. Si ya no está en la bandeja (se
            // descartó), no hay a qué aplicarlos.
            if (outboxHas(move.orderId.slice(OPTIMISTIC_ORDER_PREFIX.length))) {
                blocked.add(move.orderId)
            } else {
                dropOrderMoves(move.orderId)
            }
            continue
        }
        if (move.nextAttemptAt > now()) {
            blocked.add(move.orderId)
            continue
        }

        const age = now() - move.at
        const options = age >= CHANGE_AGE_THRESHOLD_MS ? { ageMs: age } : {}
        try {
            if (move.kind === 'handover') {
                const order = await (deps.sendHandOver ?? handOverOrder)(move.orderId, options)
                settle(move, () =>
                    withHandedOver(
                        deps.client,
                        move.businessId,
                        move.userId,
                        move.orderId,
                        (current) => ({
                            ...current,
                            handedOverAt: order.handedOverAt ?? new Date(move.at).toISOString(),
                        }),
                    ),
                )
            } else {
                const update = await (deps.sendStatus ?? updateOrderStatus)(
                    move.orderId,
                    move.status as OrderStatus,
                    options,
                )
                settle(move, () =>
                    reconcileOrderStatusInCache(deps.client, move.businessId, move.userId, update),
                )
            }
            touched = true
        } catch (error) {
            if (error instanceof ApiError && error.code === 'NOT_AUTHENTICATED') return 'waiting'
            if (isTransientError(error)) {
                const attempts = move.attempts + 1
                store().update((moves) =>
                    moves.map((item) =>
                        item.id === move.id
                            ? { ...item, attempts, nextAttemptAt: now() + retryDelayMs(attempts) }
                            : item,
                    ),
                )
                return 'waiting'
            }
            touched = true
            await resolveRejected(move, error, deps)
        }
    }
    if (touched) scheduleOrdersRefresh(deps.client, scope.businessId)
    return store().moves.some(
        (move) => move.userId === scope.userId && move.businessId === scope.businessId,
    )
        ? 'waiting'
        : 'done'
}

/** Quita el movimiento y deja el caché como lo confirmó el servidor, en un mismo render. */
function settle(move: KitchenMove, apply: () => void) {
    notifyManager.batch(() => {
        useKitchenMovesStore
            .getState()
            .update((moves) => moves.filter((item) => item.id !== move.id))
        apply()
    })
}

function dropOrderMoves(orderId: string) {
    useKitchenMovesStore
        .getState()
        .update((moves) => moves.filter((item) => item.orderId !== orderId))
}

/**
 * El servidor no aceptó el movimiento (otra pantalla lo cambió, se canceló…). Si el pedido ya
 * está como se quería, cuenta como hecho; si no, se descartan los movimientos de ese pedido y se
 * avisa: el tablero se vuelve a leer y muestra cómo quedó.
 */
async function resolveRejected(move: KitchenMove, error: unknown, deps: MoveSenderDeps) {
    let order: Order | null = null
    try {
        order = await (deps.readOrder ?? getOrder)(move.orderId)
    } catch {
        order = null
    }
    const alreadyThere =
        order !== null &&
        (move.kind === 'handover'
            ? Boolean(order.handedOverAt)
            : order.status === move.status &&
              !useKitchenMovesStore
                  .getState()
                  .moves.some((item) => item.orderId === move.orderId && item.id !== move.id))
    if (alreadyThere) {
        useKitchenMovesStore
            .getState()
            .update((moves) => moves.filter((item) => item.id !== move.id))
        return
    }
    dropOrderMoves(move.orderId)
    const label = order ? orderNumberLabel(order) : null
    const status = error instanceof ApiError ? error.status : undefined
    notify.warning({
        title: label ? `No se aplicó un cambio del pedido ${label}` : 'No se aplicó un cambio',
        description:
            status === 404
                ? 'El pedido ya no existe. El tablero ya se actualizó.'
                : order?.status === 'CANCELLED'
                  ? 'Lo cancelaron mientras no había internet. El tablero ya se actualizó.'
                  : `No se pudo pasar a «${describeMove(move)}»: cambió en otra pantalla mientras no había internet. El tablero ya muestra cómo quedó.`,
        dedupeKey: `kitchen-move-rejected:${move.orderId}`,
    })
}

/** Para pruebas. */
export const __testing = {
    reset() {
        draining = false
    },
}
