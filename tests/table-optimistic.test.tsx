import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Order, OrdersResponse } from '@/src/lib/api/order-types'
import { useAuthStore } from '@/store/authStore'
import { useOrderOutboxStore } from '@/app/(protected)/dashboard/features/orders/outbox/orderOutboxStore'
import { enqueueOrder } from '@/app/(protected)/dashboard/features/orders/outbox/orderOutboxEngine'
import {
    tableQueryKey,
    tableSessionOrdersParams,
    tablesQueryKey,
} from '@/app/(protected)/dashboard/features/tables/useTables'
import type {
    DiningTable,
    TableSession,
} from '@/app/(protected)/dashboard/features/tables/tablesApi'
import { TableDetailPage } from '@/app/(protected)/dashboard/(business)/tables/[tableId]/TableDetailPage'

// "Abrir cuenta" y "Agregar pedido" en una mesa son optimistas: la mesa se ve ocupada al
// instante y, al confirmar el servidor, la cuenta real entra a la caché sin parpadeo.

const tablesApi = vi.hoisted(() => ({
    getTable: vi.fn(),
    listTables: vi.fn(),
    openTableSession: vi.fn(),
    getTableDaySummary: vi.fn(),
    getTableAlerts: vi.fn(),
    listPastTableSessions: vi.fn(),
}))
vi.mock('@/app/(protected)/dashboard/features/tables/tablesApi', async (importOriginal) => ({
    ...(await importOriginal<
        typeof import('@/app/(protected)/dashboard/features/tables/tablesApi')
    >()),
    ...tablesApi,
}))
const orderApi = vi.hoisted(() => ({ getOrders: vi.fn() }))
vi.mock('@/src/lib/api/orderApi', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@/src/lib/api/orderApi')>()),
    ...orderApi,
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@sentry/nextjs', () => ({ captureMessage: vi.fn() }))

const USER = 'user-1'
const BUSINESS = 'business-1'

function diningTable(session: TableSession | null = null): DiningTable {
    return {
        id: 't1',
        number: 3,
        capacity: 4,
        qrToken: 'qr',
        qrRotatedAt: null,
        createdAt: '2026-12-01T10:00:00.000Z',
        session,
        calls: [],
        moveRequests: [],
    }
}

function session(overrides: Partial<TableSession> = {}): TableSession {
    return {
        id: 's1',
        openedAt: '2026-12-04T18:00:00.000Z',
        pendingApprovalCount: 0,
        inKitchenCount: 1,
        acceptedCount: 1,
        acceptedTotal: 100,
        ...overrides,
    }
}

function tableOrder(overrides: Partial<Order> = {}): Order {
    return {
        id: 'order-9',
        businessId: BUSINESS,
        orderNumber: 9,
        status: 'PENDING',
        source: 'RESTAURANT',
        customerId: null,
        subtotal: 60,
        total: 60,
        customerName: null,
        customerPhone: null,
        notes: null,
        fulfillmentType: 'DINE_IN',
        items: [],
        statusHistory: [{ status: 'PENDING', createdAt: '2026-12-04T18:05:00.000Z' }],
        createdAt: '2026-12-04T18:05:00.000Z',
        table: { id: 't1', number: 3 },
        tableSessionId: 's1',
        ...overrides,
    }
}

function enqueueInput(id: string, order: Order) {
    return {
        id,
        userId: USER,
        businessId: BUSINESS,
        payload: { fulfillmentType: 'DINE_IN' as const, tableId: 't1', items: [] },
        optimisticOrder: {
            ...order,
            id: `optimistic-${id}`,
            orderNumber: 0,
            creationState: 'pending' as const,
        },
        draft: {
            lines: [],
            customerName: '',
            customerPhone: '',
            notes: '',
            fulfillmentType: 'DINE_IN' as const,
            loyaltyRewardId: null,
            table: { id: 't1', number: 3, sessionId: order.tableSessionId ?? null },
        },
    }
}

function deferred<T>() {
    let resolve: (value: T) => void = () => {}
    const promise = new Promise<T>((done) => (resolve = done))
    return { promise, resolve }
}

beforeEach(() => {
    vi.clearAllMocks()
    window.localStorage.clear()
    useOrderOutboxStore.setState({ entries: {}, hydrated: true, persistent: false })
    useAuthStore.setState({
        user: { id: USER, name: 'Dueña', email: 'd@pedilo.test', businessId: BUSINESS },
    })
    tablesApi.listTables.mockResolvedValue([])
    tablesApi.getTableAlerts.mockResolvedValue({ calls: [], moveRequests: [], pendingOrders: [] })
    tablesApi.listPastTableSessions.mockResolvedValue({ sessions: [], nextCursor: null })
    tablesApi.getTableDaySummary.mockResolvedValue({
        date: '2026-12-04',
        isToday: true,
        timezone: 'America/Mexico_City',
        accountsCount: 0,
        revenue: 0,
        openTotal: 0,
        accounts: [],
    })
    orderApi.getOrders.mockResolvedValue({ orders: [], page: 1, limit: 100, total: 0 })
})

describe('pedido del mesero confirmado', () => {
    it('una mesa libre queda ocupada en la caché, con su pedido listo en la cuenta', async () => {
        const client = new QueryClient()
        client.setQueryData(tableQueryKey(BUSINESS, 't1'), diningTable())
        client.setQueryData(tablesQueryKey(BUSINESS), [diningTable()])
        const order = tableOrder()

        await enqueueOrder(enqueueInput('k1', { ...order, tableSessionId: null }), {
            client,
            send: vi.fn().mockResolvedValue(order),
        })

        const table = client.getQueryData<DiningTable>(tableQueryKey(BUSINESS, 't1'))
        expect(table?.session).toMatchObject({ id: 's1', acceptedTotal: 60, inKitchenCount: 1 })
        expect(client.getQueryData<DiningTable[]>(tablesQueryKey(BUSINESS))?.[0]?.session?.id).toBe(
            's1',
        )
        const orders = client.getQueryData<OrdersResponse>([
            'orders',
            BUSINESS,
            tableSessionOrdersParams('s1'),
        ])
        expect(orders?.orders.map((item) => item.id)).toEqual(['order-9'])
    })

    it('en una mesa ocupada suma el pedido a la cuenta abierta', async () => {
        const client = new QueryClient()
        client.setQueryData(tableQueryKey(BUSINESS, 't1'), diningTable(session()))

        await enqueueOrder(enqueueInput('k2', tableOrder()), {
            client,
            send: vi.fn().mockResolvedValue(tableOrder()),
        })

        expect(
            client.getQueryData<DiningTable>(tableQueryKey(BUSINESS, 't1'))?.session,
        ).toMatchObject({ id: 's1', acceptedTotal: 160, acceptedCount: 2, inKitchenCount: 2 })
    })
})

function renderDetail() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
        <QueryClientProvider client={client}>
            <TableDetailPage tableId="t1" />
        </QueryClientProvider>,
    )
    return client
}

describe('detalle de la mesa', () => {
    it('"Abrir cuenta" la muestra abierta al instante y la cuenta real la reemplaza sin parpadeo', async () => {
        tablesApi.getTable.mockResolvedValue(diningTable())
        const request = deferred<TableSession>()
        tablesApi.openTableSession.mockReturnValue(request.promise)
        renderDetail()

        fireEvent.click(await screen.findByTestId('table-open-session'))

        // Sin esperar al servidor: la petición sigue en curso.
        expect(await screen.findByTestId('table-detail-session-label')).toHaveTextContent(
            'Abriendo cuenta…',
        )
        expect(screen.queryByTestId('table-detail-free')).not.toBeInTheDocument()
        expect(screen.getByTestId('table-detail-session-label')).toHaveTextContent(
            'Abriendo cuenta…',
        )
        expect(screen.getByTestId('table-detail-total')).toHaveTextContent('$0.00')
        // Cerrar o mover necesitan la cuenta real del servidor.
        expect(screen.getByTestId('table-close-open')).toBeDisabled()
        expect(screen.getByTestId('table-move-open')).toBeDisabled()

        tablesApi.getTable.mockResolvedValue(diningTable(session({ acceptedTotal: 0 })))
        await act(async () => request.resolve(session({ acceptedTotal: 0 })))

        await waitFor(() =>
            expect(screen.getByTestId('table-detail-session-label')).toHaveTextContent(
                'Cuenta abierta',
            ),
        )
        expect(screen.queryByTestId('table-detail-free')).not.toBeInTheDocument()
        expect(screen.getByTestId('table-close-open')).not.toBeDisabled()
    })

    it('si abrir la cuenta falla, la mesa vuelve a verse libre', async () => {
        tablesApi.getTable.mockResolvedValue(diningTable())
        tablesApi.openTableSession.mockRejectedValue(new Error('sin red'))
        renderDetail()

        fireEvent.click(await screen.findByTestId('table-open-session'))

        expect(await screen.findByTestId('table-detail-free')).toBeInTheDocument()
        expect(screen.getByRole('alert')).toBeInTheDocument()
    })

    it('un pedido en camino ocupa la mesa libre y se ve en la cuenta', async () => {
        tablesApi.getTable.mockResolvedValue(diningTable())
        renderDetail()
        await screen.findByTestId('table-detail-free')

        act(() => {
            const input = enqueueInput('k3', tableOrder({ tableSessionId: null }))
            useOrderOutboxStore.getState().put({
                ...input,
                status: 'sending',
                attempts: 0,
                nextAttemptAt: 0,
                lastError: null,
                createdAt: 0,
            })
        })

        expect(screen.queryByTestId('table-detail-free')).not.toBeInTheDocument()
        expect(screen.getByTestId('table-detail-total')).toHaveTextContent('$60.00')
        expect(screen.getByTestId('table-detail-accepted-orders')).not.toHaveTextContent(
            'Aún no hay pedidos aceptados',
        )

        // El servidor lo rechaza para corregirlo: la mesa vuelve a verse libre.
        act(() => useOrderOutboxStore.getState().patch('k3', { status: 'failed' }))
        expect(screen.getByTestId('table-detail-free')).toBeInTheDocument()
    })
})
