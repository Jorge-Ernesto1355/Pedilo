import { render } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Order, OrderStatus } from '@/src/lib/api/order-types'
import { useAuthStore } from '@/store/authStore'
import { KitchenBoard } from '@/app/(protected)/dashboard/features/orders/kitchen/KitchenBoard'

// Listos por más de 5 minutos: la cocina los da por entregados sola y salen del tablero.

const T0 = new Date('2026-12-04T18:00:00.000Z').getTime()
const at = (minutes: number) => new Date(T0 + minutes * 60_000).toISOString()

const hooks = vi.hoisted(() => ({
    orders: [] as Order[],
    handOver: vi.fn(() => true),
}))
vi.mock('@/app/(protected)/dashboard/features/orders/useOrders', () => ({
    useKitchenOrders: () => ({
        data: { orders: hooks.orders, page: 1, limit: 100, total: hooks.orders.length },
        isSuccess: true,
        isFetching: false,
        isError: false,
        failureCount: 0,
        fetchStatus: 'idle',
        dataUpdatedAt: T0,
        refetch: vi.fn(),
    }),
    useOrders: () => ({ data: { orders: [], total: 0 } }),
    useOrderHandOverMutation: () => ({
        handOver: hooks.handOver,
        pendingOrderIds: new Set<string>(),
        error: null,
    }),
}))

function readyOrder(id: string, readyAtMinute: number, overrides: Partial<Order> = {}): Order {
    const history: [OrderStatus, number][] = [
        ['PENDING', 0],
        ['PREPARING', 1],
        ['READY', readyAtMinute],
    ]
    return {
        id,
        orderNumber: Number(id.replace(/\D/g, '')),
        status: 'READY',
        customerId: null,
        subtotal: 120,
        total: 120,
        customerName: null,
        customerPhone: null,
        notes: null,
        fulfillmentType: 'PICKUP',
        createdAt: at(0),
        updatedAt: at(readyAtMinute),
        statusHistory: history.map(([status, minute]) => ({ status, createdAt: at(minute) })),
        items: [],
        ...overrides,
    }
}

const client = new QueryClient({ defaultOptions: { queries: { retry: false, enabled: false } } })
const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
)

function renderBoard() {
    return render(
        <KitchenBoard
            onOpenOrder={vi.fn()}
            onStatusChange={vi.fn()}
            statusPendingIds={new Set()}
            statusErrorOrderId={null}
            viewSwitch={null}
            newOrderButton={null}
            businessName="Fonda"
            currency="MXN"
            timezone="America/Mexico_City"
        />,
        { wrapper },
    )
}

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: T0 + 20 * 60_000 })
    hooks.handOver.mockClear()
    useAuthStore.setState({
        user: { id: 'u1', name: 'Dueña', email: 'd@pedilo.test', businessId: 'b1' },
    })
})

afterEach(() => vi.useRealTimers())

describe('kitchen board: ready orders older than 5 minutes', () => {
    it('hands over only the expired ones, once, and explains it in Listos', () => {
        hooks.orders = [
            readyOrder('o1', 10), // 10 min en Listos
            readyOrder('o2', 17), // 3 min
            readyOrder('o3', 5, { fulfillmentType: 'DELIVERY' }), // sale con el repartidor
        ]
        const view = renderBoard()

        expect(hooks.handOver).toHaveBeenCalledTimes(1)
        expect(hooks.handOver).toHaveBeenCalledWith('o1')
        expect(document.querySelector('[data-cy="kitchen-ready-auto-note"]')).toHaveTextContent(
            'Después de 5 min en Listos, el pedido se da por entregado',
        )
        expect(document.querySelector('[data-cy="kitchen-ready-auto-note"]')).toHaveTextContent(
            'historial',
        )

        // Otro render (reloj, recarga) no lo vuelve a mandar.
        view.rerender(
            <KitchenBoard
                onOpenOrder={vi.fn()}
                onStatusChange={vi.fn()}
                statusPendingIds={new Set()}
                statusErrorOrderId={null}
                viewSwitch={null}
                newOrderButton={null}
                businessName="Fonda"
                currency="MXN"
                timezone="America/Mexico_City"
            />,
        )
        expect(hooks.handOver).toHaveBeenCalledTimes(1)
    })
})
