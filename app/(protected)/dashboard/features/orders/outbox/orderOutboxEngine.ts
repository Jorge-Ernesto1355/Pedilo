import * as Sentry from '@sentry/nextjs'
import { notifyManager, type QueryClient } from '@tanstack/react-query'
import { ApiError, normalizeApiError } from '@/app/auth/lib/client/api-error'
import { createRestaurantOrder } from '@/src/lib/api/orderApi'
import type { CreateRestaurantOrderPayload, Order } from '@/src/lib/api/order-types'
import { friendlyNotificationError, notify } from '@/src/lib/notifications/notify'
import { addConfirmedOrderToTable } from '../../tables/useTables'
import { orderNumberLabel } from '../orderDisplay'
import { getConnectivity, isOnline } from '@/src/lib/offline/connectivity'
import { nextProvisionalNumber } from './provisionalNumbers'
import { rekeyKitchenMoves } from '../kitchen/kitchenMoves'
import { insertConfirmedOrder, rememberConfirmedOrder } from './outboxCache'
import { scheduleOrdersRefresh } from '../ordersRefresh'
import {
    classifyCreateFailure,
    isStuck,
    retryDelayMs,
    type OutboxFailureKind,
} from './outboxPolicy'
import {
    readStoredEntry,
    useOrderOutboxStore,
    type OrderDraft,
    type OutboxEntry,
} from './orderOutboxStore'

export type SendResult = 'sent' | OutboxFailureKind | 'skipped'

type EngineDeps = {
    client: QueryClient
    send?: (
        businessId: string,
        payload: CreateRestaurantOrderPayload,
        idempotencyKey: string,
        options?: { ageMs?: number },
    ) => Promise<Order>
    now?: () => number
    /** ¿Hay conexión? (por defecto, la detección de connectivity.ts). */
    online?: () => boolean
}

/**
 * Una orden que lleva esperando más que esto se envía con su antigüedad: el servidor la guarda
 * con la hora en que se tomó, no con la hora en que llegó (pedidos tomados sin internet).
 */
export const PLACED_AGE_THRESHOLD_MS = 30_000

/** Envíos en curso en esta pestaña. */
const inFlight = new Set<string>()

export function isSending(id: string) {
    return inFlight.has(id)
}

/**
 * Una sola pestaña envía cada orden a la vez (Web Locks). Aunque dos la enviaran, la llave de
 * idempotencia haría que el servidor guarde una sola; el candado solo evita el tráfico doble.
 */
async function withEntryLock(id: string, task: () => Promise<SendResult>): Promise<SendResult> {
    const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined
    if (!locks?.request) return task()
    try {
        return await locks.request(
            `pedilo-order-outbox:${id}`,
            { ifAvailable: true },
            async (lock) => (lock ? task() : 'skipped'),
        )
    } catch {
        return task()
    }
}

export type EnqueueInput = {
    id: string
    userId: string
    businessId: string
    payload: CreateRestaurantOrderPayload
    optimisticOrder: Order
    draft: OrderDraft
}

/**
 * Guarda la orden en la bandeja antes de enviarla: desde ese momento sobrevive a un fallo del
 * servidor, a perder la conexión, a recargar la página o a que se venza la sesión.
 */
export function enqueueOrder(input: EnqueueInput, deps: EngineDeps): Promise<SendResult> {
    const now = deps.now?.() ?? Date.now()
    const online = deps.online?.() ?? isOnline(getConnectivity())
    const store = useOrderOutboxStore.getState()
    // Órdenes anteriores todavía en camino: esta va detrás de ellas (el motor las envía en orden,
    // así los números oficiales siguen el orden en que se tomaron).
    const queuedBehind = Object.values(store.entries).some(
        (entry) =>
            entry.id !== input.id &&
            entry.userId === input.userId &&
            entry.businessId === input.businessId &&
            (entry.status === 'waiting' || entry.status === 'sending'),
    )
    const optimisticOrder = online
        ? input.optimisticOrder
        : { ...input.optimisticOrder, provisionalNumber: nextProvisionalNumber(input.businessId) }
    store.put({
        ...input,
        optimisticOrder,
        status: 'waiting',
        attempts: 0,
        nextAttemptAt: now,
        lastError: null,
        createdAt: now,
    })
    if (!online) {
        notify.info({
            title: `Orden ${orderNumberLabel({ ...optimisticOrder, creationState: 'uncertain' })} guardada sin conexión`,
            description:
                'Ya está en la comanda de este dispositivo. Se enviará sola en cuanto vuelva el internet.',
            dedupeKey: 'order-outbox:offline',
        })
        return Promise.resolve('skipped')
    }
    if (queuedBehind) return Promise.resolve('skipped')
    return sendOutboxEntry(input.id, deps)
}

export async function sendOutboxEntry(id: string, deps: EngineDeps): Promise<SendResult> {
    const state = useOrderOutboxStore.getState()
    const entry = state.entries[id]
    if (!entry || entry.status === 'failed' || entry.status === 'paused' || inFlight.has(id))
        return 'skipped'
    // Otra pestaña pudo confirmarla o descartarla mientras tanto.
    if (state.persistent && readStoredEntry(id) === null) {
        state.remove(id)
        return 'skipped'
    }
    inFlight.add(id)
    try {
        return await withEntryLock(id, () => attempt(id, deps))
    } finally {
        inFlight.delete(id)
    }
}

async function attempt(id: string, deps: EngineDeps): Promise<SendResult> {
    const store = useOrderOutboxStore.getState()
    const entry = store.entries[id]
    // Pudieron ponerla a corregir mientras se esperaba el candado.
    if (!entry || entry.status === 'paused' || entry.status === 'failed') return 'skipped'
    store.patch(id, { status: 'sending' })
    const send = deps.send ?? createRestaurantOrder
    const ageMs = (deps.now?.() ?? Date.now()) - entry.createdAt
    try {
        const order = await send(
            entry.businessId,
            entry.payload,
            entry.id,
            ageMs >= PLACED_AGE_THRESHOLD_MS ? { ageMs } : undefined,
        )
        confirm(entry, order, deps.client)
        return 'sent'
    } catch (raw) {
        const error = raw instanceof ApiError ? raw : normalizeApiError(raw)
        const kind = classifyCreateFailure(error)
        // Si la descartaron durante el envío no se vuelve a guardar.
        const current = useOrderOutboxStore.getState().entries[id]
        if (!current) return kind
        const attempts = current.attempts + 1
        const lastError = {
            status: error.status,
            code: error.code,
            message: friendlyNotificationError(error, 'Revisa los datos e inténtalo nuevamente.'),
        }
        const now = deps.now?.() ?? Date.now()
        // Si la pusieron a corregir durante el envío, se queda en pausa.
        const paused = current.status === 'paused'
        // Sin respuesta del servidor (sin internet) no es una orden atorada: se espera la
        // conexión. Atorada es la que el servidor sí recibe y sigue sin aceptar.
        const noResponse = error.status === undefined
        const stuck =
            kind === 'retry' &&
            !noResponse &&
            isStuck({ attempts, createdAt: current.createdAt }, now)
        const reportStuck = stuck && !current.stuckReported
        // Esperará conexión: lleva un número temporal para cantarla mientras tanto.
        const optimisticOrder =
            kind === 'retry' && !current.optimisticOrder.provisionalNumber
                ? {
                      ...current.optimisticOrder,
                      provisionalNumber: nextProvisionalNumber(current.businessId),
                  }
                : current.optimisticOrder
        useOrderOutboxStore.getState().patch(id, {
            optimisticOrder,
            attempts,
            lastError,
            status: paused
                ? 'paused'
                : kind === 'retry'
                  ? 'waiting'
                  : kind === 'auth'
                    ? 'auth'
                    : 'failed',
            nextAttemptAt: kind === 'retry' ? now + retryDelayMs(attempts) : now,
            ...(reportStuck ? { stuckReported: true } : {}),
        })
        announceFailure(
            kind,
            attempts,
            lastError.message,
            current.status === 'auth',
            noResponse,
            orderNumberLabel({ ...optimisticOrder, creationState: 'uncertain' }),
        )
        if (reportStuck) reportStuckOrder(current, attempts, now, error)
        return kind
    }
}

function announceFailure(
    kind: OutboxFailureKind,
    attempts: number,
    message: string,
    wasAuth: boolean,
    noResponse: boolean,
    label: string,
) {
    if (kind === 'retry') {
        // Un solo aviso: los reintentos siguientes se ven en "Órdenes sin enviar".
        if (attempts !== 1) return
        if (noResponse) {
            notify.info({
                title: `Orden ${label} guardada sin conexión`,
                description:
                    'Ya está en la comanda de este dispositivo. Se enviará sola en cuanto vuelva el internet.',
                dedupeKey: 'order-outbox:offline',
            })
            return
        }
        notify.error({
            title: 'No pudimos confirmar la orden',
            description:
                'Seguimos intentando enviarla sola, sin duplicarla. No la captures de nuevo.',
            dedupeKey: 'order-outbox:retry',
        })
        return
    }
    if (kind === 'auth') {
        if (wasAuth) return
        notify.warning({
            title: 'Tu sesión expiró',
            description:
                'La orden quedó guardada en este dispositivo. Inicia sesión y se enviará sola.',
            dedupeKey: 'order-outbox:auth',
        })
        return
    }
    notify.error({
        title: 'No se pudo crear la orden',
        description: `${message} La guardamos para que la corrijas sin capturarla de nuevo.`,
    })
}

/**
 * La orden no logra entrar: se avisa una vez y se reporta a Sentry. Sin datos del cliente
 * (nombre, teléfono, notas): solo lo necesario para encontrar la falla del servidor.
 */
function reportStuckOrder(entry: OutboxEntry, attempts: number, now: number, error: ApiError) {
    notify.warning({
        title: 'Una orden no logra enviarse',
        description:
            'Seguimos intentando. Si no entra, puedes corregirla desde “Órdenes sin enviar”.',
        dedupeKey: 'order-outbox:stuck',
    })
    try {
        Sentry.captureMessage('Restaurant order stuck in outbox', {
            level: 'error',
            tags: {
                feature: 'order-outbox',
                http_status: error.status === undefined ? 'network' : String(error.status),
                error_code: error.code ?? 'none',
            },
            extra: {
                attempts,
                ageSeconds: Math.round((now - entry.createdAt) / 1000),
                idempotencyKey: entry.id,
                businessId: entry.businessId,
                items: entry.payload.items.length,
                table: Boolean(entry.payload.tableId),
            },
        })
    } catch {
        // Reportar nunca debe afectar a la orden.
    }
}

function confirm(entry: OutboxEntry, order: Order, client: QueryClient) {
    const { businessId, userId } = entry
    // Lo que la cocina movió sin internet pasa al pedido real (se envía en cuanto entre).
    rekeyKitchenMoves(entry.optimisticOrder.id, order.id)
    // La tarjeta temporal se cambia por la confirmada en un mismo render (sin hueco ni doble).
    rememberConfirmedOrder(entry.optimisticOrder.id, order.id)
    notifyManager.batch(() => {
        insertConfirmedOrder(client, businessId, order)
        client.setQueryData(['order', userId, businessId, order.id], order)
        // Mesa que estaba libre: queda ocupada sin esperar a que se recargue.
        addConfirmedOrderToTable(client, businessId, order)
        notifyManager.schedule(() => useOrderOutboxStore.getState().remove(entry.id))
    })
    // Ya está en las listas: se recargan una sola vez cuando haya calma (no en este instante,
    // cuando la cocina suele tocar "Empezar a preparar").
    scheduleOrdersRefresh(client, businessId)
    // Pedido del mesero para una mesa: cambia el estado y el total de la mesa.
    if (order.table) {
        void client.invalidateQueries({ queryKey: ['tables'] })
        void client.invalidateQueries({ queryKey: ['table-alerts'] })
        void client.invalidateQueries({ queryKey: ['table'] })
    }
    void client.invalidateQueries({ queryKey: ['dashboard'] })
    void client.invalidateQueries({ queryKey: ['product-analytics'] })
    void client.invalidateQueries({ queryKey: ['customers'] })
    const provisional = entry.optimisticOrder.provisionalNumber
    if (entry.attempts > 0 || provisional) {
        const official = order.orderNumber > 0 ? orderNumberLabel(order) : null
        notify.success({
            title: 'Orden enviada',
            description:
                provisional && official
                    ? `La orden T-${provisional} ya quedó guardada como ${official}.`
                    : official
                      ? `La orden ${official} ya quedó guardada.`
                      : 'La orden ya quedó guardada.',
        })
    }
}
