import { normalizeApiError } from '@/app/auth/lib/client/api-error'
import { apiClient } from './client'
import { publicApiClient } from './publicClient'
import { ORDER_STATUSES } from './order-types'
import type {
    CreateOrderPayload,
    OrderDispatch,
    CreateRestaurantOrderPayload,
    Customer,
    CustomerPayload,
    CustomerOrdersResponse,
    CustomersResponse,
    Order,
    OrderPeriod,
    OrderRequestsView,
    OrderStatus,
    OrderStatusUpdate,
    OrdersResponse,
    UpdateOrderPayload,
} from './order-types'

const credentials = { withCredentials: true }
function query(params: Record<string, string | number | boolean | undefined>) {
    const search = new URLSearchParams()
    Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== '') search.set(key, String(value))
    })
    return search.toString()
}
async function request<T>(call: () => Promise<{ data: T }>) {
    try {
        return (await call()).data
    } catch (error) {
        throw normalizeApiError(error)
    }
}

/**
 * Con `idempotencyKey` el envío se puede repetir sin duplicar el pedido: si el primero sí se
 * guardó, el servidor devuelve ese mismo pedido (con su token de seguimiento).
 */
export function createPublicOrder(
    businessId: string,
    payload: CreateOrderPayload,
    idempotencyKey?: string,
) {
    return request(() =>
        publicApiClient.post<{ order: Order }>(
            `/businesses/${businessId}/orders`,
            payload,
            idempotencyKey ? { headers: { 'Idempotency-Key': idempotencyKey } } : undefined,
        ),
    ).then((body) => body.order)
}
export function createRestaurantOrder(
    businessId: string,
    payload: CreateRestaurantOrderPayload,
    idempotencyKey?: string,
    options: { ageMs?: number } = {},
) {
    const headers: Record<string, string> = {}
    if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey
    // Orden tomada sin internet: cuánto lleva esperando (medido con el reloj de este dispositivo,
    // así un reloj mal puesto no importa). El servidor la guarda con la hora en que se tomó.
    if (options.ageMs !== undefined && options.ageMs > 0) {
        headers['X-Order-Age-Ms'] = String(Math.round(options.ageMs))
    }
    return request(() =>
        apiClient.post<{ order: Order }>(
            `/businesses/${businessId}/orders/restaurant`,
            payload,
            Object.keys(headers).length > 0 ? { ...credentials, headers } : credentials,
        ),
    ).then((body) => body.order)
}
/**
 * Conteo por estado de la comanda (y el total sin estado en `ALL`) en una sola llamada. Cuenta
 * lo mismo que `getOrders` con los mismos filtros, incluida la regla de tarjetas de `groupTables`.
 */
export function getOrderStatusCounts(
    businessId: string,
    params: { search?: string; period?: OrderPeriod; groupTables?: boolean },
) {
    return request(() =>
        apiClient.get<{ counts: Record<OrderStatus | 'ALL', number> }>(
            `/businesses/${businessId}/orders/status-counts?${query(params)}`,
            credentials,
        ),
    ).then((body) => body.counts)
}
export function getOrders(
    businessId: string,
    params: {
        page: number
        limit: number
        status?: OrderStatus
        search?: string
        period?: OrderPeriod
        summary?: boolean
        /** Pedidos de una cuenta de mesa. */
        tableSessionId?: string
        /** Comanda: una tarjeta por cuenta de mesa con todas sus rondas. */
        groupTables?: boolean
        /** Tablero de cocina: solo pedidos activos, del más antiguo al más reciente. */
        kitchen?: boolean
        /**
         * Solicitudes de clientes (menú público y QR de mesa): por aceptar (la más antigua
         * primero) o ya respondidas (la decisión más reciente primero).
         */
        requests?: OrderRequestsView
    },
) {
    return request(() =>
        apiClient.get<OrdersResponse>(
            `/businesses/${businessId}/orders?${query(params)}`,
            credentials,
        ),
    ).then(withKnownStatuses)
}
/**
 * El backend puede devolver estados que esta versión del dashboard no sabe pintar (p. ej.
 * pedidos de mesa PENDING_APPROVAL/REJECTED de una versión más nueva). Se descartan de la
 * lista: un estado desconocido rompía toda la pantalla de Pedidos.
 */
function withKnownStatuses(body: OrdersResponse): OrdersResponse {
    if (!Array.isArray(body.orders)) return body
    const known = new Set<string>(ORDER_STATUSES)
    return { ...body, orders: body.orders.filter((order) => known.has(order.status)) }
}
export function getOrder(orderId: string, signal?: AbortSignal) {
    return request(() =>
        apiClient.get<{ order: Order }>(`/businesses/orders/${orderId}`, {
            ...credentials,
            signal,
        }),
    ).then((body) => body.order)
}
/** Tablero de cocina: "Entregar pedido". El pedido sigue READY y sale de la vista activa. */
/**
 * Cambio hecho sin internet en la cocina: cuánto lleva esperando en el dispositivo. El servidor
 * lo guarda con la hora en que se hizo (ver X-Order-Age-Ms al crear).
 */
type ChangeOptions = { ageMs?: number }
function changeAgeHeaders(options: ChangeOptions) {
    return options.ageMs !== undefined
        ? { headers: { 'X-Change-Age-Ms': String(Math.max(0, Math.round(options.ageMs))) } }
        : {}
}
export function handOverOrder(orderId: string, options: ChangeOptions = {}) {
    return request(() =>
        apiClient.post<{ order: Order }>(
            `/businesses/orders/${orderId}/hand-over`,
            {},
            {
                ...credentials,
                ...changeAgeHeaders(options),
            },
        ),
    ).then((body) => body.order)
}
export function updateOrderStatus(
    orderId: string,
    status: OrderStatus,
    options: ChangeOptions = {},
) {
    return request(() =>
        apiClient.patch<{ order: OrderStatusUpdate }>(
            `/businesses/orders/${orderId}/status`,
            { status },
            { ...credentials, ...changeAgeHeaders(options) },
        ),
    ).then((body) => body.order)
}

/**
 * Quitar un pedido de la cuenta de una mesa: lo cancela (no se borra; queda quién y cuándo).
 * Con la cuenta abierta sirve incluso si ya está "Listo". El motivo lo ve el comensal.
 */
export function cancelTableOrder(orderId: string, reason: string | null) {
    return request(() =>
        apiClient.patch<{ order: OrderStatusUpdate }>(
            `/businesses/orders/${encodeURIComponent(orderId)}/status`,
            { status: 'CANCELLED', reason },
            credentials,
        ),
    ).then((body) => body.order)
}
/** "Buscar repartidor" (o "compartir de nuevo": token nuevo, el link anterior deja de servir). */
export function createDeliveryOffer(orderId: string) {
    return request(() =>
        apiClient.post<{ delivery: Pick<OrderDispatch, 'status'>; offerToken: string }>(
            `/businesses/orders/${orderId}/delivery`,
            {},
            credentials,
        ),
    )
}
/** Quita la entrega al repartidor que la tomó y la vuelve a publicar con un token nuevo. */
export function releaseDelivery(orderId: string) {
    return request(() =>
        apiClient.post<{ delivery: Pick<OrderDispatch, 'status'>; offerToken: string }>(
            `/businesses/orders/${orderId}/delivery/release`,
            {},
            credentials,
        ),
    )
}
/** "Entregado al repartidor": la entrega pasa a recogida y el pedido a "En camino". */
export function handOffDelivery(orderId: string) {
    return request(() =>
        apiClient.post<{ order: { status: OrderStatus; statusRevision: number } }>(
            `/businesses/orders/${orderId}/delivery/handoff`,
            {},
            credentials,
        ),
    )
}
export function confirmOrderTransfer(orderId: string) {
    return request(() =>
        apiClient.patch<{ transferConfirmedAt: string }>(
            `/businesses/orders/${orderId}/transfer-received`,
            {},
            credentials,
        ),
    )
}
export function updateOrder(orderId: string, payload: UpdateOrderPayload) {
    return request(() =>
        apiClient.patch<{ order: Order }>(`/businesses/orders/${orderId}`, payload, credentials),
    ).then((body) => body.order)
}
export function getCustomers(
    businessId: string,
    params: { page: number; limit: number; search?: string },
) {
    return request(() =>
        apiClient.get<CustomersResponse>(
            `/businesses/${businessId}/customers?${query(params)}`,
            credentials,
        ),
    )
}
export function getCustomer(customerId: string) {
    return request(() =>
        apiClient.get<{ customer: Customer }>(`/businesses/customers/${customerId}`, credentials),
    ).then((body) => body.customer)
}
export function createCustomer(businessId: string, payload: CustomerPayload) {
    return request(() =>
        apiClient.post<{ customer: Customer }>(
            `/businesses/${businessId}/customers`,
            payload,
            credentials,
        ),
    ).then((body) => body.customer)
}
export function updateCustomer(customerId: string, payload: CustomerPayload) {
    return request(() =>
        apiClient.patch<{ customer: Customer }>(
            `/businesses/customers/${customerId}`,
            payload,
            credentials,
        ),
    ).then((body) => body.customer)
}
export function setCustomerDisabled(customerId: string, disabled: boolean) {
    return request(() =>
        apiClient.patch<{ customer: Customer }>(
            `/businesses/customers/${customerId}/status`,
            { disabled },
            credentials,
        ),
    ).then((body) => body.customer)
}
export function deleteCustomer(customerId: string) {
    return request(() => apiClient.delete<void>(`/businesses/customers/${customerId}`, credentials))
}
export function getCustomerOrders(customerId: string, params: { page: number; limit: number }) {
    return request(() =>
        apiClient.get<CustomerOrdersResponse>(
            `/businesses/customers/${customerId}/orders?${query(params)}`,
            credentials,
        ),
    )
}

/** Solicitud de un cliente (menú público o QR de mesa): "Aceptar" la manda a cocina. */
export function approveTableOrder(orderId: string) {
    return request(() =>
        apiClient.post<{ order: OrderStatusUpdate }>(
            `/businesses/orders/${encodeURIComponent(orderId)}/approve`,
            undefined,
            credentials,
        ),
    ).then((body) => body.order)
}

/** Solicitud de un cliente: "Rechazar" con un motivo que verá el cliente. */
export function rejectTableOrder(orderId: string, reason: string | null) {
    return request(() =>
        apiClient.post<{ order: OrderStatusUpdate }>(
            `/businesses/orders/${encodeURIComponent(orderId)}/reject`,
            { reason },
            credentials,
        ),
    ).then((body) => body.order)
}
