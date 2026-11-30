import * as Sentry from '@sentry/nextjs'
import { notifyManager, type QueryClient } from '@tanstack/react-query'
import { ApiError, normalizeApiError } from '@/app/auth/lib/client/api-error'
import { createRestaurantOrder } from '@/src/lib/api/orderApi'
import type { CreateRestaurantOrderPayload, Order } from '@/src/lib/api/order-types'
import { friendlyNotificationError, notify } from '@/src/lib/notifications/notify'
import { insertConfirmedOrder } from './outboxCache'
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
    ) => Promise<Order>
    now?: () => number
}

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
    useOrderOutboxStore.getState().put({
        ...input,
        status: 'waiting',
        attempts: 0,
        nextAttemptAt: now,
        lastError: null,
        createdAt: now,
    })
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
    try {
        const order = await send(entry.businessId, entry.payload, entry.id)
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
        const stuck = kind === 'retry' && isStuck({ attempts, createdAt: current.createdAt }, now)
        const reportStuck = stuck && !current.stuckReported
        useOrderOutboxStore.getState().patch(id, {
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
        announceFailure(kind, attempts, lastError.message, current.status === 'auth')
        if (reportStuck) reportStuckOrder(current, attempts, now, error)
        return kind
    }
}

function announceFailure(
    kind: OutboxFailureKind,
    attempts: number,
    message: string,
    wasAuth: boolean,
) {
    if (kind === 'retry') {
        // Un solo aviso: los reintentos siguientes se ven en "Órdenes sin enviar".
        if (attempts !== 1) return
        notify.error({
            title: 'No pudimos confirmar la orden',
            description: 'Seguimos intentando enviarla sola, sin duplicarla. No la captures de nuevo.',
            dedupeKey: 'order-outbox:retry',
        })
        return
    }
    if (kind === 'auth') {
        if (wasAuth) return
        notify.warning({
            title: 'Tu sesión expiró',
            description: 'La orden quedó guardada en este dispositivo. Inicia sesión y se enviará sola.',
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
    // La tarjeta temporal se cambia por la confirmada en un mismo render (sin hueco ni doble).
    notifyManager.batch(() => {
        insertConfirmedOrder(client, businessId, order)
        client.setQueryData(['order', userId, businessId, order.id], order)
        notifyManager.schedule(() => useOrderOutboxStore.getState().remove(entry.id))
    })
    void client.invalidateQueries({ queryKey: ['orders', businessId] })
    // Pedido del mesero para una mesa: cambia el estado y el total de la mesa.
    if (order.table) {
        void client.invalidateQueries({ queryKey: ['tables'] })
        void client.invalidateQueries({ queryKey: ['table-alerts'] })
        void client.invalidateQueries({ queryKey: ['table'] })
    }
    void client.invalidateQueries({ queryKey: ['dashboard'] })
    void client.invalidateQueries({ queryKey: ['product-analytics'] })
    void client.invalidateQueries({ queryKey: ['customers'] })
    if (entry.attempts > 0) {
        notify.success({
            title: 'Orden enviada',
            description:
                order.orderNumber > 0
                    ? `La orden #${String(order.orderNumber).padStart(3, '0')} ya quedó guardada.`
                    : 'La orden ya quedó guardada.',
        })
    }
}
