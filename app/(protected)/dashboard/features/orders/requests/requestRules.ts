import { ApiError } from '@/app/auth/lib/client/api-error'
import type { Order, OrderFulfillmentType, OrderStatus } from '@/src/lib/api/order-types'

// Solicitudes de clientes (menú público y QR de mesa): esperan en la bandeja de cocina hasta
// que alguien las acepta (entran al final de Entrando) o las rechaza (con un motivo).

export const REJECT_REASONS = [
    { id: 'unavailable', label: 'Productos no disponibles' },
    { id: 'cannot-serve', label: 'No podemos atender el pedido actualmente' },
    { id: 'wait-too-long', label: 'Tiempo de espera demasiado alto' },
    { id: 'saturated', label: 'Negocio temporalmente saturado' },
    { id: 'other', label: 'Otro motivo' },
] as const

export type RejectReasonId = (typeof REJECT_REASONS)[number]['id']

/** El motivo completo cabe en los 200 caracteres que guarda el servidor. */
export const REJECT_MESSAGE_MAX = 140

/**
 * Lo que verá el cliente: el motivo elegido y, si se escribió, el mensaje. "Otro motivo" es
 * solo el mensaje (obligatorio). null si todavía no se puede confirmar.
 */
export function composeRejectReason(reasonId: RejectReasonId | null, message: string) {
    const text = message.trim().replace(/\s+/g, ' ').slice(0, REJECT_MESSAGE_MAX)
    if (!reasonId) return null
    if (reasonId === 'other') return text || null
    const label = REJECT_REASONS.find((reason) => reason.id === reasonId)!.label
    return text ? `${label}. ${text}` : label
}

/** Piezas del pedido (2 tacos + 1 agua = 3). */
export function itemCount(order: Pick<Order, 'items'>) {
    return order.items.reduce((sum, item) => sum + Math.max(0, item.quantity), 0)
}

export function requestReceivedAt(order: Pick<Order, 'createdAt'>) {
    const at = order.createdAt ? Date.parse(order.createdAt) : NaN
    return Number.isFinite(at) ? at : null
}

/** Minutos completos que lleva esperando respuesta. */
export function waitingMinutes(order: Pick<Order, 'createdAt'>, now: number) {
    const at = requestReceivedAt(order)
    return at === null ? 0 : Math.max(0, Math.floor((now - at) / 60_000))
}

/** "Ahora", "7 min", "1 h 05 min". */
export function formatWaiting(minutes: number) {
    if (minutes < 1) return 'Ahora'
    if (minutes < 60) return `${minutes} min`
    const hours = Math.floor(minutes / 60)
    return `${hours} h ${String(minutes % 60).padStart(2, '0')} min`
}

/** De dónde llegó: el link del menú público o el QR de una mesa. */
export function requestOrigin(order: Pick<Order, 'table'>) {
    return order.table ? `Mesa ${order.table.number}` : 'Menú público'
}

/** La más antigua primero: nadie se queda esperando al fondo de la fila. */
export function sortRequests(orders: Order[]) {
    return [...orders].sort(
        (left, right) =>
            (requestReceivedAt(left) ?? 0) - (requestReceivedAt(right) ?? 0) ||
            left.orderNumber - right.orderNumber,
    )
}

export const FULFILLMENT_LABEL: Record<OrderFulfillmentType, string> = {
    DINE_IN: 'Comer aquí',
    PICKUP: 'Para llevar / recoger',
    DELIVERY: 'A domicilio',
}

/** Total que paga el cliente: comida con descuentos más el envío (solo a domicilio). */
export function requestGrandTotal(order: Pick<Order, 'total' | 'deliveryFee'>) {
    return order.total + (order.deliveryFee ?? 0)
}

/** Lo que dice el sistema del pago (nada se inventa: sin registro de cobro, está pendiente). */
export function paymentSummary(order: Pick<Order, 'paymentMethod' | 'transferConfirmedAt'>) {
    if (order.paymentMethod === 'TRANSFER')
        return {
            method: 'Transferencia',
            status: order.transferConfirmedAt ? 'Transferencia recibida' : 'Por confirmar',
            paid: Boolean(order.transferConfirmedAt),
        }
    return { method: 'Efectivo', status: 'Pendiente de cobro', paid: false }
}

/**
 * Por qué no se pudo responder:
 * - taken: otra persona (u otra pantalla) ya la respondió. El servidor garantiza una sola
 *   decisión y responde 409 a la segunda.
 * - gone: la solicitud ya no existe para este negocio.
 * - failed: falla de red o del servidor; la solicitud sigue esperando y se puede reintentar.
 */
export function decisionFailure(error: unknown): 'taken' | 'gone' | 'failed' {
    if (error instanceof ApiError) {
        if (error.status === 409) return 'taken'
        if (error.status === 404) return 'gone'
    }
    return 'failed'
}

/** Qué pasó con una solicitud que respondió alguien más. */
export function takenOutcome(status: OrderStatus | null | undefined) {
    if (status === 'REJECTED') return 'rejected' as const
    if (status === 'CANCELLED') return 'cancelled' as const
    if (status && status !== 'PENDING_APPROVAL') return 'accepted' as const
    return 'unknown' as const
}

export type TakenOutcome = ReturnType<typeof takenOutcome>

export const TAKEN_MESSAGE: Record<TakenOutcome, string> = {
    accepted: 'Otra persona ya aceptó este pedido y está en cocina.',
    rejected: 'Otra persona ya rechazó este pedido.',
    cancelled: 'Este pedido ya fue cancelado.',
    unknown: 'Otra persona ya respondió esta solicitud.',
}

/** Hora corta en la zona del negocio ("18:04"). */
export function formatClock(iso: string | null | undefined, timezone: string) {
    if (!iso) return '—'
    const date = new Date(iso)
    if (Number.isNaN(date.getTime())) return '—'
    try {
        return date.toLocaleTimeString('es-MX', {
            hour: '2-digit',
            minute: '2-digit',
            timeZone: timezone,
        })
    } catch {
        return date.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })
    }
}

/** Fecha y hora para el historial ("4 dic, 18:04"). */
export function formatDateTime(iso: string | null | undefined, timezone: string) {
    if (!iso) return '—'
    const date = new Date(iso)
    if (Number.isNaN(date.getTime())) return '—'
    const options: Intl.DateTimeFormatOptions = {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
    }
    try {
        return date.toLocaleString('es-MX', { ...options, timeZone: timezone })
    } catch {
        return date.toLocaleString('es-MX', options)
    }
}
