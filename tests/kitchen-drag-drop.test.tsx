import { act, render, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Order, OrderStatus } from '@/src/lib/api/order-types'
import { useAuthStore } from '@/store/authStore'
import { KitchenBoard } from '@/app/(protected)/dashboard/features/orders/kitchen/KitchenBoard'

// Arrastrar pedidos entre etapas: se aplica al soltar, sin confirmación, con opción de deshacer.

const T0 = new Date('2026-12-04T18:00:00.000Z').getTime()
const at = (minutes: number) => new Date(T0 + minutes * 60_000).toISOString()

const hooks = vi.hoisted(() => ({
    orders: [] as Order[],
    info: vi.fn((options: unknown) => {
        void options
        return 'toast-1'
    }),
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
        handOver: vi.fn(),
        pendingOrderIds: new Set<string>(),
        error: null,
    }),
}))
vi.mock('@/src/lib/notifications/notify', () => ({
    notify: {
        info: hooks.info,
        success: vi.fn(),
        error: vi.fn(),
        warning: vi.fn(),
        dismiss: vi.fn(),
    },
}))

function makeOrder(id: string, status: OrderStatus, minute: number): Order {
    return {
        id,
        orderNumber: Number(id.replace(/\D/g, '')),
        status,
        customerId: null,
        subtotal: 120,
        total: 120,
        customerName: null,
        customerPhone: null,
        notes: null,
        fulfillmentType: 'PICKUP',
        createdAt: at(minute),
        updatedAt: at(minute),
        statusHistory: [{ status: 'PENDING', createdAt: at(minute) }],
        items: [],
    }
}

// jsdom no trae PointerEvent ni medidas: se simulan las tres columnas lado a lado.
const COLUMN_X: Record<string, number> = { incoming: 0, preparing: 320, ready: 640 }
beforeAll(() => {
    class TestPointerEvent extends MouseEvent {
        pointerId: number
        pointerType: string
        isPrimary: boolean
        constructor(type: string, init: PointerEventInit = {}) {
            super(type, init)
            this.pointerId = init.pointerId ?? 1
            this.pointerType = init.pointerType ?? 'mouse'
            this.isPrimary = init.isPrimary ?? true
        }
    }
    vi.stubGlobal('PointerEvent', TestPointerEvent)
    // Animaciones cortas: lo que se prueba es el resultado, no la física.
    window.matchMedia = ((query: string) => ({
        matches: query.includes('reduce'),
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        addListener: () => undefined,
        removeListener: () => undefined,
        onchange: null,
        dispatchEvent: () => false,
    })) as typeof window.matchMedia
})

beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: HTMLElement,
    ) {
        const column = this.dataset.kitchenDrop
        if (column) return new DOMRect(COLUMN_X[column], 0, 300, 800)
        if (this.dataset.kitchenCard) return new DOMRect(10, 100, 280, 200)
        return new DOMRect(0, 0, 0, 0)
    })
    useAuthStore.setState({
        user: { id: 'u1', name: 'Dueña', email: 'd@pedilo.test', businessId: 'b1' },
    })
})

afterEach(() => {
    hooks.info.mockClear()
})

const client = new QueryClient({ defaultOptions: { queries: { retry: false, enabled: false } } })
const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
)

function board(onStatusChange: ReturnType<typeof vi.fn>) {
    return (
        <KitchenBoard
            onOpenOrder={vi.fn()}
            onStatusChange={onStatusChange}
            statusPendingIds={new Set()}
            statusErrorOrderId={null}
            viewSwitch={null}
            newOrderButton={null}
            businessName="Fonda"
            currency="MXN"
            timezone="America/Mexico_City"
        />
    )
}

function card(orderId: string) {
    const element = document.querySelector<HTMLElement>(`[data-kitchen-card="${orderId}"]`)
    if (!element) throw new Error(`No card ${orderId}`)
    return element
}

/** Toma la tarjeta (en el texto de los productos, no en un botón) y la suelta en `x`. */
function dragTo(orderId: string, x: number) {
    const body = card(orderId).querySelector('article') as HTMLElement
    act(() => {
        body.dispatchEvent(
            new PointerEvent('pointerdown', { bubbles: true, clientX: 150, clientY: 160 }),
        )
    })
    act(() => {
        window.dispatchEvent(new PointerEvent('pointermove', { clientX: 158, clientY: 162 }))
    })
    act(() => {
        window.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: 200 }))
    })
    act(() => {
        window.dispatchEvent(new PointerEvent('pointerup', { clientX: x, clientY: 200 }))
    })
}

describe('kitchen board drag and drop', () => {
    it('moves an incoming order to Preparando right away and offers to undo it', async () => {
        hooks.orders = [makeOrder('o1', 'PENDING', 0), makeOrder('o2', 'PREPARING', 1)]
        const onStatusChange = vi.fn()
        const view = render(board(onStatusChange), { wrapper })

        dragTo('o1', 470)

        await waitFor(() =>
            expect(onStatusChange).toHaveBeenCalledWith(
                'o1',
                'PREPARING',
                expect.objectContaining({ id: 'o1' }),
                expect.objectContaining({ onError: expect.any(Function) }),
            ),
        )
        expect(hooks.info).toHaveBeenCalledWith(
            expect.objectContaining({
                title: 'Pedido #001 movido a Preparando',
                button: expect.objectContaining({ title: 'Deshacer' }),
            }),
        )

        // El servidor confirmó: ahora está en Preparando, al final.
        hooks.orders = [makeOrder('o1', 'PREPARING', 0), makeOrder('o2', 'PREPARING', 1)]
        view.rerender(board(onStatusChange))
        await waitFor(() =>
            expect(document.querySelector('[data-cy="kitchen-drag-overlay"]')).toBeNull(),
        )
        const preparing = document.querySelector('[data-kitchen-list="preparing"]')
        expect(
            Array.from(preparing?.querySelectorAll('[data-kitchen-card]') ?? []).map(
                (element) => (element as HTMLElement).dataset.kitchenCard,
            ),
        ).toEqual(['o2', 'o1'])

        // Deshacer lo regresa a Entrando.
        const toast = hooks.info.mock.calls[0]?.[0] as { button: { onClick: () => void } }
        act(() => toast.button.onClick())
        expect(onStatusChange).toHaveBeenLastCalledWith(
            'o1',
            'PENDING',
            expect.objectContaining({ id: 'o1' }),
            expect.anything(),
        )
    })

    it('refuses to skip a stage: nothing is saved and the card goes back', async () => {
        hooks.orders = [makeOrder('o1', 'PENDING', 0)]
        const onStatusChange = vi.fn()
        render(board(onStatusChange), { wrapper })

        dragTo('o1', 790)

        await waitFor(() =>
            expect(document.querySelector('[data-cy="kitchen-drag-overlay"]')).toBeNull(),
        )
        expect(onStatusChange).not.toHaveBeenCalled()
        expect(hooks.info).not.toHaveBeenCalled()
        expect(card('o1').closest('[data-kitchen-list]')).toHaveAttribute(
            'data-kitchen-list',
            'incoming',
        )
    })

    it('lets a ready order go back to Preparando', async () => {
        hooks.orders = [{ ...makeOrder('o3', 'READY', 0), updatedAt: at(19) }]
        const onStatusChange = vi.fn()
        render(board(onStatusChange), { wrapper })

        dragTo('o3', 470)

        await waitFor(() =>
            expect(onStatusChange).toHaveBeenCalledWith(
                'o3',
                'PREPARING',
                expect.anything(),
                expect.anything(),
            ),
        )
    })

    it('a click without moving is not a drag', () => {
        hooks.orders = [makeOrder('o1', 'PENDING', 0)]
        const onStatusChange = vi.fn()
        render(board(onStatusChange), { wrapper })
        const body = card('o1').querySelector('article') as HTMLElement
        act(() => {
            body.dispatchEvent(
                new PointerEvent('pointerdown', { bubbles: true, clientX: 150, clientY: 160 }),
            )
            window.dispatchEvent(new PointerEvent('pointermove', { clientX: 152, clientY: 161 }))
            window.dispatchEvent(new PointerEvent('pointerup', { clientX: 152, clientY: 161 }))
        })
        expect(document.querySelector('[data-cy="kitchen-drag-overlay"]')).toBeNull()
        expect(onStatusChange).not.toHaveBeenCalled()
    })
})
