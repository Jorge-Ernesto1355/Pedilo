'use client'
import {
    keepPreviousData,
    useMutation,
    useQueries,
    useQuery,
    useQueryClient,
} from '@tanstack/react-query'
import { useAuthStore } from '@/store/authStore'
import { ApiError } from '@/app/auth/lib/client/api-error'
import {
    getOrder,
    getOrderStatusCounts,
    getOrders,
    handOverOrder,
    updateOrder,
    updateOrderStatus,
} from '@/src/lib/api/orderApi'
import {
    ORDER_STATUSES,
    type OrderPeriod,
    type OrderRequestsView,
    type OrderStatus,
    type UpdateOrderPayload,
} from '@/src/lib/api/order-types'
import {
    friendlyNotificationError,
    notify,
    orderStatusNotification,
} from '@/src/lib/notifications/notify'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Order, OrderStatusUpdate, OrdersResponse } from '@/src/lib/api/order-types'
import {
    orderStatusRevision,
    reconcileOrderStatusInCache,
    rollbackOrderStatusInCache,
} from './orderStatusSync'
import { mergeOutboxIntoList } from './outbox/outboxCache'
import { useOutboxPendingOrders } from './outbox/useOrderOutbox'
import { isTransientError, queryRetryDelay, shouldRetryQuery } from '@/src/lib/retry/retryPolicy'
export function useOrders(params: {
    page: number
    limit: number
    status?: OrderStatus
    search?: string
    period?: OrderPeriod
    summary?: boolean
    /** Pedidos de una cuenta de mesa (detalle de la mesa). */
    tableSessionId?: string
    /** Comanda: una tarjeta por cuenta de mesa con todas sus rondas. */
    groupTables?: boolean
    /** Tablero de cocina: solo pedidos activos, del más antiguo al más reciente. */
    kitchen?: boolean
    /** Solicitudes de clientes: por aceptar o ya respondidas. */
    requests?: OrderRequestsView
}, options: {
    enabled?: boolean
    refetchInterval?: number | ((query: { state: { status: string } }) => number)
} = {}) {
    const businessId = useAuthStore((state) => state.user?.businessId)
    const pending = useOutboxPendingOrders()
    // `params` es un objeto nuevo en cada render; su contenido es lo que cuenta.
    const paramsKey = JSON.stringify(params)
    const stableParams = useMemo(
        () => JSON.parse(paramsKey) as Record<string, unknown>,
        [paramsKey],
    )
    // Las órdenes que aún no confirma el servidor se dibujan encima de lo que llega del
    // servidor: una recarga de la lista (evento en vivo, intervalo) ya no las hace desaparecer.
    const select = useCallback(
        (data: OrdersResponse) => mergeOutboxIntoList(data, stableParams, pending),
        [pending, stableParams],
    )
    return useQuery({
        queryKey: ['orders', businessId, params],
        queryFn: () => getOrders(businessId as string, params),
        enabled: Boolean(businessId) && options.enabled !== false,
        placeholderData: keepPreviousData,
        staleTime: 30 * 1000,
        refetchInterval: options.refetchInterval,
        select,
    })
}

/**
 * Conteos de las pestañas de la comanda. Mismo orden que ORDER_STATUSES (el índice de cada
 * conteo es el de su estado) y, al final, el conteo sin filtro de estado ("Todos").
 * Con `groupTables` cuentan tarjetas: una cuenta de mesa con rondas en varios estados
 * aparece en cada una de sus pestañas, pero en "Todos" cuenta una sola vez.
 */
export function useOrderStatusCounts(params: {
    search?: string
    period?: OrderPeriod
    groupTables?: boolean
}, options: { enabled?: boolean } = {}) {
    const businessId = useAuthStore((state) => state.user?.businessId)
    return useQueries({
        queries: [...ORDER_STATUSES, undefined].map((status) => ({
            // Una entrada por pestaña (la caché y las correcciones optimistas siguen igual),
            // pero todas se alimentan de la misma llamada.
            queryKey: ['orders', businessId, { ...params, status, page: 1, limit: 1 }],
            queryFn: async (): Promise<OrdersResponse> => {
                const counts = await sharedStatusCounts(businessId as string, params)
                return { orders: [], page: 1, limit: 1, total: counts[status ?? 'ALL'] ?? 0 }
            },
            enabled: Boolean(businessId) && options.enabled !== false,
            staleTime: 30 * 1000,
        })),
    })
}

/** Las pestañas piden su conteo a la vez: mientras una llamada sigue en curso, comparten su respuesta. */
const countsInFlight = new Map<string, ReturnType<typeof getOrderStatusCounts>>()
function sharedStatusCounts(businessId: string, params: Parameters<typeof getOrderStatusCounts>[1]) {
    const key = JSON.stringify([businessId, params])
    const pending = countsInFlight.get(key)
    if (pending) return pending
    const request = getOrderStatusCounts(businessId, params).finally(() => countsInFlight.delete(key))
    countsInFlight.set(key, request)
    return request
}
export function useOrder(orderId: string | null) {
    const user = useAuthStore((state) => state.user)
    return useQuery({
        queryKey: ['order', user?.id ?? 'anonymous', user?.businessId ?? 'none', orderId],
        queryFn: () => getOrder(orderId as string),
        enabled: Boolean(orderId && user?.businessId),
        staleTime: 60 * 1000,
    })
}
export function useOrderStatusMutation(
    options: {
        /** Cocina: el movimiento de la tarjeta ya es la confirmación; solo se avisan errores. */
        notifySuccess?: boolean
        /**
         * Cocina: tras un cambio confirmado no se vuelve a leer la lista; la respuesta del
         * servidor y los avisos en vivo ya la dejan al día. Las demás listas solo quedan
         * marcadas como viejas y se leen cuando se vuelvan a mostrar.
         */
        refetchAfterSuccess?: boolean
    } = {},
) {
    const client = useQueryClient()
    const user = useAuthStore((state) => state.user)
    const notifySuccess = useRef(options.notifySuccess !== false)
    const refetchAfterSuccess = useRef(options.refetchAfterSuccess !== false)
    useEffect(() => {
        notifySuccess.current = options.notifySuccess !== false
        refetchAfterSuccess.current = options.refetchAfterSuccess !== false
    })
    const syncAfterSuccess = (businessId: string) =>
        client.invalidateQueries({
            queryKey: ['orders', businessId],
            refetchType: refetchAfterSuccess.current ? 'active' : 'none',
        })
    const inFlightOrderIds = useRef(new Set<string>())
    const confirmedStatusRequests = useRef(new Set<string>())
    const [pendingOrderIds, setPendingOrderIds] = useState<Set<string>>(() => new Set())
    const mutation = useMutation({
        mutationFn: ({ orderId, status }: { orderId: string; status: OrderStatus }) =>
            updateOrderStatus(orderId, status),
        // Sin red o con el servidor caído se repite solo (1 s, 2 s, 4 s, 8 s); la tarjeta se
        // queda en su nueva columna mientras tanto. Repetir es seguro: si un intento sí se
        // guardó, el siguiente choca con «transición inválida» y onError confirma leyendo la
        // orden. Solo si todos fallan, la tarjeta regresa y se avisa.
        retry: shouldRetryQuery,
        retryDelay: queryRetryDelay,
        onMutate: async ({ orderId, status }) => {
            const businessId = user?.businessId
            const userId = user?.id ?? 'anonymous'
            if (!businessId) return undefined
            // La tarjeta se mueve primero; después se cancelan las lecturas en curso sin
            // revertir el caché, para que una respuesta vieja no la regrese.
            const cancelReads = () =>
                Promise.all([
                    client.cancelQueries({ queryKey: ['orders', businessId] }, { revert: false }),
                    client.cancelQueries(
                        { queryKey: ['order', userId, businessId, orderId] },
                        { revert: false },
                    ),
                ])

            const detailKey = ['order', userId, businessId, orderId] as const
            const detailOrder = client.getQueryData<Order>(detailKey)
            const listOrders = client
                .getQueriesData<{ orders: Order[] }>({ queryKey: ['orders', businessId] })
                .flatMap(([, data]) => data?.orders ?? [])
                .filter((order) => order.id === orderId)
            const previousOrder = [detailOrder, ...listOrders]
                .filter((order): order is Order => Boolean(order))
                .sort((left, right) => orderStatusRevision(right) - orderStatusRevision(left))[0]
            if (!previousOrder) {
                await cancelReads()
                return undefined
            }

            const optimisticRevision = orderStatusRevision(previousOrder) + 1
            const optimisticUpdate: OrderStatusUpdate = {
                id: orderId,
                orderNumber: previousOrder.orderNumber,
                status,
                updatedAt: new Date().toISOString(),
                statusRevision: optimisticRevision,
            }
            const { sourceQueryKeys } = reconcileOrderStatusInCache(
                client,
                businessId,
                userId,
                optimisticUpdate,
                previousOrder,
                true,
            )
            await cancelReads()
            return {
                businessId,
                userId,
                previousOrder,
                optimisticRevision,
                sourceQueryKeys,
                status,
            }
        },
        onSuccess: (orderUpdate) => {
            const businessId = user?.businessId
            if (!businessId) return
            const result = reconcileOrderStatusInCache(
                client,
                businessId,
                user?.id ?? 'anonymous',
                orderUpdate,
            )
            void syncAfterSuccess(businessId)
            const confirmedOrder = result.nextOrder ?? orderUpdate
            if (notifySuccess.current)
                notify.success(
                    orderStatusNotification(confirmedOrder.status, confirmedOrder.orderNumber),
                )
        },
        onError: async (error, variables, context) => {
            const businessId = context?.businessId ?? user?.businessId
            const userId = context?.userId ?? user?.id ?? 'anonymous'
            const requestKey = `${variables.orderId}:${context?.optimisticRevision ?? 0}`
            if (!businessId) {
                notify.error({
                    title: 'No se pudo actualizar la orden',
                    description: friendlyNotificationError(error, 'Inténtalo nuevamente.'),
                })
                return
            }

            if (context?.previousOrder) {
                try {
                    const persistedOrder = await getOrder(variables.orderId)
                    const persistedTransition =
                        persistedOrder.statusHistory.some(
                            (entry) => entry.status === variables.status,
                        ) && persistedOrder.statusHistory.length >= context.optimisticRevision
                    if (persistedTransition) {
                        client.setQueryData(
                            ['order', userId, businessId, variables.orderId],
                            persistedOrder,
                        )
                        reconcileOrderStatusInCache(client, businessId, userId, {
                            id: persistedOrder.id,
                            orderNumber: persistedOrder.orderNumber,
                            status: persistedOrder.status,
                            updatedAt: persistedOrder.updatedAt,
                            statusRevision: persistedOrder.statusHistory.length,
                        })
                        confirmedStatusRequests.current.add(requestKey)
                        if (notifySuccess.current)
                            notify.success(
                            orderStatusNotification(
                                persistedOrder.status,
                                persistedOrder.orderNumber,
                            ),
                        )
                        void syncAfterSuccess(businessId)
                        return
                    }
                } catch {
                    // The rollback below remains the fallback if the confirmation read also fails.
                }
            }

            const latestOrder =
                client.getQueryData<Order>(['order', userId, businessId, variables.orderId]) ??
                client
                    .getQueriesData<{ orders: Order[] }>({ queryKey: ['orders', businessId] })
                    .flatMap(([, data]) => data?.orders ?? [])
                    .find((order) => order.id === variables.orderId)

            const confirmedByStream =
                latestOrder?.status === variables.status &&
                latestOrder.statusOptimistic !== true &&
                context !== undefined &&
                orderStatusRevision(latestOrder) >= context.optimisticRevision
            if (confirmedByStream) {
                confirmedStatusRequests.current.add(requestKey)
                if (notifySuccess.current)
                    notify.success(
                        orderStatusNotification(latestOrder.status, latestOrder.orderNumber),
                    )
                void syncAfterSuccess(businessId)
                return
            }

            if (context?.previousOrder)
                rollbackOrderStatusInCache(
                    client,
                    businessId,
                    userId,
                    variables.orderId,
                    variables.status,
                    context.optimisticRevision,
                    context.previousOrder,
                    context.sourceQueryKeys,
                )
            notify.error({
                title: 'No se pudo actualizar la orden',
                description: isTransientError(error)
                    ? 'Lo intentamos varias veces y el servidor no respondió. La orden volvió a su estado anterior; inténtalo de nuevo.'
                    : friendlyNotificationError(error, 'Inténtalo nuevamente.'),
            })
            void client.invalidateQueries({ queryKey: ['orders', businessId] })
        },
        onSettled: (_data, _error, variables, context) => {
            inFlightOrderIds.current.delete(variables.orderId)
            confirmedStatusRequests.current.delete(
                `${variables.orderId}:${context?.optimisticRevision ?? 0}`,
            )
            setPendingOrderIds((current) => {
                if (!current.has(variables.orderId)) return current
                const next = new Set(current)
                next.delete(variables.orderId)
                return next
            })
        },
    })

    const mutateStatus = useCallback(
        (
            variables: { orderId: string; status: OrderStatus },
            callbacks?: Parameters<typeof mutation.mutate>[1],
        ) => {
            if (inFlightOrderIds.current.has(variables.orderId)) return false
            inFlightOrderIds.current.add(variables.orderId)
            setPendingOrderIds((current) => new Set(current).add(variables.orderId))
            mutation.mutate(variables, {
                ...callbacks,
                onError: (error, values, context, mutation) => {
                    const latestOrder =
                        client.getQueryData<Order>([
                            'order',
                            user?.id ?? 'anonymous',
                            user?.businessId ?? 'none',
                            values.orderId,
                        ]) ??
                        client
                            .getQueriesData<{ orders: Order[] }>({
                                queryKey: ['orders', user?.businessId],
                            })
                            .flatMap(([, data]) => data?.orders ?? [])
                            .find((order) => order.id === values.orderId)
                    const wasConfirmed =
                        confirmedStatusRequests.current.has(
                            `${values.orderId}:${context?.optimisticRevision ?? 0}`,
                        ) ||
                        (latestOrder?.status === values.status &&
                            latestOrder.statusOptimistic !== true &&
                            context !== undefined &&
                            orderStatusRevision(latestOrder) >= context.optimisticRevision)
                    if (!wasConfirmed) callbacks?.onError?.(error, values, context, mutation)
                },
                onSettled: (data, error, values, context, mutation) => {
                    confirmedStatusRequests.current.delete(
                        `${values.orderId}:${context?.optimisticRevision ?? 0}`,
                    )
                    callbacks?.onSettled?.(data, error, values, context, mutation)
                },
            })
            return true
        },
        [client, mutation, user?.businessId, user?.id],
    )

    return { ...mutation, mutateStatus, pendingOrderIds }
}

export function useOrderUpdateMutation() {
    const client = useQueryClient()
    const user = useAuthStore((state) => state.user)
    return useMutation({
        mutationFn: ({ orderId, payload }: { orderId: string; payload: UpdateOrderPayload }) =>
            updateOrder(orderId, payload),
        onSuccess: (updatedOrder) => {
            const businessId = user?.businessId
            const userId = user?.id ?? 'anonymous'
            if (!businessId) return
            client.setQueryData(['order', userId, businessId, updatedOrder.id], updatedOrder)
            client.setQueriesData<{ orders: Order[] }>(
                { queryKey: ['orders', businessId] },
                (data) => {
                    if (!data) return data
                    return {
                        ...data,
                        orders: data.orders.map((order) =>
                            order.id === updatedOrder.id ? updatedOrder : order,
                        ),
                    }
                },
            )
            void client.invalidateQueries({ queryKey: ['orders', businessId] })
            notify.success({
                title: 'Orden actualizada',
                description: `La orden #${updatedOrder.orderNumber} se guardó correctamente.`,
            })
        },
        onError: (error) => {
            notify.error({
                title: 'No se pudo editar la orden',
                description:
                    error instanceof ApiError && error.code === 'ORDER_VERSION_CONFLICT'
                        ? 'La orden cambió en otra sesión. Cierra el editor y vuelve a abrirla.'
                        : error instanceof ApiError && error.code === 'ORDER_NOT_EDITABLE'
                          ? 'La orden ya no se puede editar porque cambió de estado.'
                          : friendlyNotificationError(
                                error,
                                'Revisa los datos e inténtalo nuevamente.',
                            ),
            })
        },
    })
}

/**
 * Tablero de cocina: todos los pedidos activos en una sola lista (el tablero los reparte en
 * columnas). Los eventos en vivo la mantienen al día; el intervalo solo es la red de
 * seguridad de una pantalla que pasa horas abierta.
 */
export const KITCHEN_ORDERS_PARAMS = { page: 1, limit: 100, kitchen: true } as const

export function useKitchenOrders(options: { enabled?: boolean } = {}) {
    return useOrders(KITCHEN_ORDERS_PARAMS, {
        ...options,
        // Con el servidor caído se reintenta más seguido para salir del aviso cuanto antes.
        refetchInterval: (query) => (query.state.status === 'error' ? 15_000 : 60_000),
    })
}

export function withHandedOver(
    client: ReturnType<typeof useQueryClient>,
    businessId: string,
    userId: string,
    orderId: string,
    update: (order: Order) => Order,
) {
    client.setQueriesData<OrdersResponse>({ queryKey: ['orders', businessId] }, (data) =>
        data
            ? {
                  ...data,
                  orders: data.orders.map((order) =>
                      order.id === orderId ? update(order) : order,
                  ),
              }
            : data,
    )
    client.setQueryData<Order>(['order', userId, businessId, orderId], (order) =>
        order ? update(order) : order,
    )
}

/**
 * "Entregar pedido": la tarjeta sale de Listos al instante. Si el servidor no lo acepta, vuelve
 * a su lugar (solo se revierte la marca de esa orden, nunca el resto del tablero).
 */
export function useOrderHandOverMutation() {
    const client = useQueryClient()
    const user = useAuthStore((state) => state.user)
    const inFlightOrderIds = useRef(new Set<string>())
    const [pendingOrderIds, setPendingOrderIds] = useState<Set<string>>(() => new Set())
    const mutation = useMutation({
        mutationFn: (orderId: string) => handOverOrder(orderId),
        // Entregar es idempotente en el servidor: repetirlo devuelve el mismo pedido.
        retry: shouldRetryQuery,
        retryDelay: queryRetryDelay,
        onMutate: async (orderId) => {
            const businessId = user?.businessId
            if (!businessId) return undefined
            const userId = user?.id ?? 'anonymous'
            const handedOverAt = new Date().toISOString()
            withHandedOver(client, businessId, userId, orderId, (order) => ({
                ...order,
                handedOverAt,
            }))
            await client.cancelQueries({ queryKey: ['orders', businessId] }, { revert: false })
            return { businessId, userId, handedOverAt }
        },
        onSuccess: (order, orderId, context) => {
            if (context)
                withHandedOver(client, context.businessId, context.userId, orderId, (current) => ({
                    ...current,
                    handedOverAt: order.handedOverAt ?? context.handedOverAt,
                }))
            // Sin aviso de éxito: que la tarjeta salga del tablero ya lo confirma.
        },
        onError: (error, orderId, context) => {
            if (context)
                withHandedOver(client, context.businessId, context.userId, orderId, (order) =>
                    order.handedOverAt === context.handedOverAt
                        ? { ...order, handedOverAt: null }
                        : order,
                )
            notify.error({
                title: 'No se pudo entregar el pedido',
                description:
                    error instanceof ApiError && error.code === 'ORDER_NOT_HANDOVERABLE'
                        ? 'El pedido cambió en otra pantalla. El tablero ya se actualizó.'
                        : isTransientError(error)
                          ? 'Lo intentamos varias veces y el servidor no respondió. El pedido sigue en el tablero; inténtalo de nuevo.'
                          : friendlyNotificationError(error, 'Inténtalo nuevamente.'),
            })
        },
        onSettled: (_data, _error, orderId, context) => {
            inFlightOrderIds.current.delete(orderId)
            setPendingOrderIds((current) => {
                if (!current.has(orderId)) return current
                const next = new Set(current)
                next.delete(orderId)
                return next
            })
            const businessId = context?.businessId ?? user?.businessId
            // Entregado: la tarjeta ya salió con la respuesta del servidor; solo se vuelve a leer
            // si falló, para resincronizar el tablero.
            if (businessId)
                void client.invalidateQueries({
                    queryKey: ['orders', businessId],
                    refetchType: _error ? 'active' : 'none',
                })
        },
    })

    const handOver = useCallback(
        (orderId: string, callbacks?: { onError?: () => void; onSuccess?: () => void }) => {
            if (inFlightOrderIds.current.has(orderId)) return false
            inFlightOrderIds.current.add(orderId)
            setPendingOrderIds((current) => new Set(current).add(orderId))
            mutation.mutate(orderId, {
                onError: () => callbacks?.onError?.(),
                onSuccess: () => callbacks?.onSuccess?.(),
            })
            return true
        },
        [mutation],
    )

    return { handOver, pendingOrderIds, error: mutation.error }
}
