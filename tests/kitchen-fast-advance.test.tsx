import type { ReactNode } from 'react'
import { act, renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider, QueryObserver } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Order, OrdersResponse } from '@/src/lib/api/order-types'

const api = vi.hoisted(() => ({
    updateOrderStatus: vi.fn(),
    getOrder: vi.fn(),
    getOrders: vi.fn(),
}))
vi.mock('@/src/lib/api/orderApi', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    ...api,
}))
const notifications = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('@/src/lib/notifications/notify', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    notify: { ...notifications, warning: vi.fn(), info: vi.fn() },
}))
// Los reintentos automáticos corren sin esperar: el test no debe tardar lo que tarda en la app.
vi.mock('@/src/lib/retry/retryPolicy', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    queryRetryDelay: () => 0,
}))

import { useAuthStore } from '@/store/authStore'
import { ApiError } from '@/app/auth/lib/client/api-error'
import {
    KITCHEN_ORDERS_PARAMS,
    useOrderStatusMutation,
} from '@/app/(protected)/dashboard/features/orders/useOrders'

const BUSINESS = 'business-1'
const kitchenKey = ['orders', BUSINESS, KITCHEN_ORDERS_PARAMS]

function pendingOrder(): Order {
    const createdAt = '2026-11-29T18:00:00.000Z'
    return {
        id: 'o1',
        orderNumber: 16,
        status: 'PENDING',
        customerId: null,
        subtotal: 0,
        total: 0,
        customerName: null,
        customerPhone: null,
        notes: null,
        fulfillmentType: 'DINE_IN',
        createdAt,
        statusHistory: [{ status: 'PENDING', createdAt }],
        items: [],
    }
}

function deferred<T>() {
    let resolve!: (value: T) => void
    let reject!: (error: unknown) => void
    const promise = new Promise<T>((ok, fail) => {
        resolve = ok
        reject = fail
    })
    return { promise, resolve, reject }
}

let client: QueryClient
function wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}
const statusInCache = () =>
    client.getQueryData<OrdersResponse>(kitchenKey)?.orders.find((order) => order.id === 'o1')
        ?.status

beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    useAuthStore.setState({
        user: { id: 'user-1', businessId: BUSINESS } as never,
    })
    client.setQueryData(kitchenKey, {
        orders: [pendingOrder()],
        page: 1,
        limit: 100,
        total: 1,
    } satisfies OrdersResponse)
})
afterEach(() => {
    vi.clearAllMocks()
    client.clear()
})

describe('Entrando → Preparando desde cocina', () => {
    it('moves the card before the server answers and keeps it after confirming, without a toast', async () => {
        const server = deferred<unknown>()
        api.updateOrderStatus.mockReturnValue(server.promise)
        const { result } = renderHook(() => useOrderStatusMutation({ notifySuccess: false }), {
            wrapper,
        })

        act(() => {
            result.current.mutateStatus({ orderId: 'o1', status: 'PREPARING' })
        })
        // Ya está en Preparando aunque el servidor todavía no responde.
        await waitFor(() => expect(statusInCache()).toBe('PREPARING'))
        expect(result.current.pendingOrderIds.has('o1')).toBe(true)

        await act(async () => {
            server.resolve({
                id: 'o1',
                orderNumber: 16,
                status: 'PREPARING',
                updatedAt: '2026-11-29T18:01:00.000Z',
                statusRevision: 2,
            })
            await server.promise
        })
        await waitFor(() => expect(result.current.pendingOrderIds.has('o1')).toBe(false))
        expect(statusInCache()).toBe('PREPARING')
        expect(notifications.success).not.toHaveBeenCalled()
    })

    it('a stale list read already in flight does not bring the card back', async () => {
        const staleRead = deferred<OrdersResponse>()
        api.getOrders.mockReturnValue(staleRead.promise)
        api.updateOrderStatus.mockReturnValue(new Promise(() => undefined))
        // Lectura en curso (p. ej. el refresco del tablero); se cancelará.
        client
            .fetchQuery({ queryKey: kitchenKey, queryFn: () => api.getOrders() })
            .catch(() => undefined)
        const { result } = renderHook(() => useOrderStatusMutation({ notifySuccess: false }), {
            wrapper,
        })

        act(() => {
            result.current.mutateStatus({ orderId: 'o1', status: 'PREPARING' })
        })
        await waitFor(() => expect(statusInCache()).toBe('PREPARING'))
        await act(async () => {
            staleRead.resolve({ orders: [pendingOrder()], page: 1, limit: 100, total: 1 })
            await Promise.resolve()
        })
        expect(statusInCache()).toBe('PREPARING')
    })

    it('still reports failures (and the card returns) when success toasts are off', async () => {
        api.updateOrderStatus.mockRejectedValue(new Error('boom'))
        api.getOrder.mockRejectedValue(new Error('offline'))
        const { result } = renderHook(() => useOrderStatusMutation({ notifySuccess: false }), {
            wrapper,
        })

        act(() => {
            result.current.mutateStatus({ orderId: 'o1', status: 'PREPARING' })
        })
        await waitFor(() => expect(notifications.error).toHaveBeenCalledTimes(1))
        // Sin respuesta del servidor: 1 intento + 4 reintentos automáticos antes de rendirse.
        expect(api.updateOrderStatus).toHaveBeenCalledTimes(5)
        expect(statusInCache()).toBe('PENDING')
        expect(notifications.success).not.toHaveBeenCalled()
    })

    it('does not retry a change the server rejects for its data', async () => {
        api.updateOrderStatus.mockRejectedValue(
            new ApiError({ message: 'no', code: 'ORDER_INVALID_STATUS_TRANSITION', status: 409 }),
        )
        api.getOrder.mockRejectedValue(new Error('offline'))
        const { result } = renderHook(() => useOrderStatusMutation({ notifySuccess: false }), {
            wrapper,
        })

        act(() => {
            result.current.mutateStatus({ orderId: 'o1', status: 'PREPARING' })
        })
        await waitFor(() => expect(notifications.error).toHaveBeenCalledTimes(1))
        expect(api.updateOrderStatus).toHaveBeenCalledTimes(1)
        expect(statusInCache()).toBe('PENDING')
    })

    it('a retry that goes through keeps the card in its new column', async () => {
        api.updateOrderStatus
            .mockRejectedValueOnce(new ApiError({ message: 'down', code: 'INTERNAL_ERROR', status: 503 }))
            .mockResolvedValueOnce({
                id: 'o1',
                orderNumber: 16,
                status: 'PREPARING',
                updatedAt: '2026-11-29T18:01:00.000Z',
                statusRevision: 2,
            })
        const { result } = renderHook(() => useOrderStatusMutation({ notifySuccess: false }), {
            wrapper,
        })

        act(() => {
            result.current.mutateStatus({ orderId: 'o1', status: 'PREPARING' })
        })
        await waitFor(() => expect(api.updateOrderStatus).toHaveBeenCalledTimes(2))
        await waitFor(() => expect(result.current.pendingOrderIds.size).toBe(0))
        expect(statusInCache()).toBe('PREPARING')
        expect(notifications.error).not.toHaveBeenCalled()
    })

    it('keeps the success toast by default (Historial and other screens)', async () => {
        api.updateOrderStatus.mockResolvedValue({
            id: 'o1',
            orderNumber: 16,
            status: 'PREPARING',
            updatedAt: '2026-11-29T18:01:00.000Z',
            statusRevision: 2,
        })
        const { result } = renderHook(() => useOrderStatusMutation(), { wrapper })

        act(() => {
            result.current.mutateStatus({ orderId: 'o1', status: 'PREPARING' })
        })
        await waitFor(() => expect(notifications.success).toHaveBeenCalledTimes(1))
    })

    describe('después de un cambio confirmado', () => {
        function confirmed() {
            api.updateOrderStatus.mockResolvedValue({
                id: 'o1',
                orderNumber: 16,
                status: 'PREPARING',
                updatedAt: '2026-11-29T18:01:00.000Z',
                statusRevision: 2,
            })
            api.getOrders.mockResolvedValue({
                orders: [pendingOrder()],
                page: 1,
                limit: 100,
                total: 1,
            })
        }

        // El tablero está a la vista: su consulta tiene un observador activo (como useOrders).
        function watchBoard() {
            const observer = new QueryObserver(client, {
                queryKey: kitchenKey,
                queryFn: () => api.getOrders(),
                staleTime: 30_000,
            })
            const unsubscribe = observer.subscribe(() => undefined)
            return { observer, unsubscribe }
        }

        async function advance(options: Parameters<typeof useOrderStatusMutation>[0]) {
            const { result } = renderHook(() => useOrderStatusMutation(options), { wrapper })
            act(() => {
                result.current.mutateStatus({ orderId: 'o1', status: 'PREPARING' })
            })
            await waitFor(() => expect(result.current.pendingOrderIds.has('o1')).toBe(false))
            await new Promise((resolve) => setTimeout(resolve, 20))
        }

        it('Cocina no vuelve a leer la lista completa', async () => {
            confirmed()
            const board = watchBoard()
            await advance({ notifySuccess: false, refetchAfterSuccess: false })
            expect(api.getOrders).not.toHaveBeenCalled()
            expect(statusInCache()).toBe('PREPARING')
            // Queda marcada como vieja: se lee cuando se vuelva a mostrar.
            expect(board.observer.getCurrentResult().isStale).toBe(true)
            board.unsubscribe()
        })

        it('Historial sigue releyendo como antes', async () => {
            confirmed()
            const board = watchBoard()
            await advance({})
            expect(api.getOrders).toHaveBeenCalledTimes(1)
            board.unsubscribe()
        })
    })
})
