import type { QueryClient } from '@tanstack/react-query'
import type { Order, OrderListEntry, OrdersResponse } from '@/src/lib/api/order-types'
import type { OutboxEntry } from './orderOutboxStore'

type ListParams = Record<string, unknown> | undefined

export function matchesOrderFilter(order: Order, params: ListParams) {
    if (!params) return true
    // Lo que captura el personal nunca es una solicitud de cliente.
    if (params.requests) return false
    if (params.status && params.status !== order.status) return false
    if (params.tableSessionId && params.tableSessionId !== order.tableSessionId) return false
    const search = typeof params.search === 'string' ? params.search.toLowerCase() : ''
    if (!search) return true
    return [
        order.id,
        order.customerName ?? '',
        order.customerPhone ?? '',
        String(order.orderNumber),
    ].some((value) => value.toLowerCase().includes(search))
}

/**
 * Agrega pedidos al inicio de una página de la lista si le corresponden (página 1 y filtro).
 * La comanda agrupada dibuja desde `entries`: ahí también se agregan, y `orders` no se recorta
 * al límite (con 10 tarjetas puede haber más de 10 pedidos: las rondas de cada cuenta).
 */
export function prependOrders(data: OrdersResponse, params: ListParams, orders: Order[]) {
    const fresh = orders.filter(
        (order) =>
            !data.orders.some((item) => item.id === order.id) && matchesOrderFilter(order, params),
    )
    if (fresh.length === 0) return data
    const page = typeof params?.page === 'number' ? params.page : 1
    const limit = typeof params?.limit === 'number' ? params.limit : data.limit
    const grouped = params?.groupTables === true && data.entries !== undefined
    const total = data.total + fresh.length
    if (page !== 1) return { ...data, total }
    const next: OrdersResponse = {
        ...data,
        orders: grouped ? [...fresh, ...data.orders] : [...fresh, ...data.orders].slice(0, limit),
        total,
    }
    if (grouped) {
        const entries: OrderListEntry[] = [
            ...fresh.map((order) => ({ type: 'order' as const, orderId: order.id })),
            ...data.entries!,
        ]
        next.entries = entries.slice(0, limit)
    }
    return next
}

/** Estado visible de una orden sin confirmar: "Guardando…" solo en su primer envío. */
export function outboxDisplayOrder(entry: OutboxEntry): Order {
    return {
        ...entry.optimisticOrder,
        creationState: entry.status === 'sending' && entry.attempts === 0 ? 'pending' : 'uncertain',
    }
}

/** Órdenes que siguen en camino al servidor (las rechazadas se corrigen en la bandeja). */
export function inFlightOutboxOrders(entries: OutboxEntry[]): Order[] {
    return entries
        .filter((entry) => entry.status !== 'failed')
        .sort((a, b) => b.createdAt - a.createdAt)
        .map(outboxDisplayOrder)
}

/** Lo que dibuja la lista: lo del servidor más las órdenes que aún no se confirman. */
export function mergeOutboxIntoList(
    data: OrdersResponse,
    params: ListParams,
    pending: Order[],
): OrdersResponse {
    if (pending.length === 0) return data
    return prependOrders(data, params, pending)
}

/**
 * El servidor confirmó la orden: entra a las listas cargadas sin esperar a recargarlas (el
 * tablero de cocina ordena sus columnas por su cuenta, así que el lugar no importa).
 */
export function insertConfirmedOrder(client: QueryClient, businessId: string, order: Order) {
    client
        .getQueriesData<OrdersResponse>({ queryKey: ['orders', businessId] })
        .forEach(([queryKey, data]) => {
            if (!data || !Array.isArray(data.orders)) return
            const params = queryKey[2] as ListParams
            client.setQueryData(queryKey, prependOrders(data, params, [order]))
        })
}
