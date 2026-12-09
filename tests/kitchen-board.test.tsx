import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Order, OrderStatus } from '@/src/lib/api/order-types'
import {
    buildKitchenColumns,
    columnOf,
    DEFAULT_KITCHEN_TARGETS,
    formatElapsed,
    receivedAt,
    sanitizeTargets,
    shouldAutoHandOver,
    urgencyFor,
} from '@/app/(protected)/dashboard/features/orders/kitchen/kitchenRules'
import { KitchenTicket } from '@/app/(protected)/dashboard/features/orders/kitchen/KitchenTicket'

const T0 = new Date('2026-11-29T18:00:00.000Z').getTime()
const at = (minutes: number) => new Date(T0 + minutes * 60_000).toISOString()

function order(
    id: string,
    status: OrderStatus,
    history: [OrderStatus, number][],
    overrides: Partial<Order> = {},
): Order {
    return {
        id,
        orderNumber: Number(id.replace(/\D/g, '')) || 1,
        status,
        customerId: null,
        subtotal: 0,
        total: 0,
        customerName: null,
        customerPhone: null,
        notes: null,
        fulfillmentType: 'DINE_IN',
        createdAt: at(history[0]?.[1] ?? 0),
        updatedAt: at(history.at(-1)?.[1] ?? 0),
        statusHistory: history.map(([entry, minute]) => ({ status: entry, createdAt: at(minute) })),
        items: [],
        ...overrides,
    }
}

describe('kitchen columns', () => {
    it('maps statuses to columns and drops handed over or finished orders', () => {
        expect(columnOf(order('o1', 'PENDING', [['PENDING', 0]]))).toBe('incoming')
        expect(columnOf(order('o2', 'PREPARING', [['PENDING', 0]]))).toBe('preparing')
        expect(columnOf(order('o3', 'READY', [['PENDING', 0]]))).toBe('ready')
        expect(columnOf(order('o4', 'READY', [['PENDING', 0]], { handedOverAt: at(9) }))).toBeNull()
        for (const status of ['CANCELLED', 'OUT_FOR_DELIVERY', 'PENDING_APPROVAL'] as const)
            expect(columnOf(order('o5', status, [['PENDING', 0]]))).toBeNull()
    })

    it('orders each column FIFO without duplicates', () => {
        const late = order('o7', 'PENDING', [['PENDING', 10]])
        const early = order('o3', 'PENDING', [['PENDING', 2]])
        const readyLong = order('o1', 'READY', [
            ['PENDING', 0],
            ['PREPARING', 1],
            ['READY', 4],
        ])
        const readyRecent = order('o2', 'READY', [
            ['PENDING', 1],
            ['PREPARING', 2],
            ['READY', 20],
        ])
        const columns = buildKitchenColumns([late, readyRecent, early, readyLong, late])
        expect(columns.incoming.map((item) => item.id)).toEqual(['o3', 'o7'])
        // Listos: el que lleva más tiempo esperando entrega va primero.
        expect(columns.ready.map((item) => item.id)).toEqual(['o1', 'o2'])
    })

    it('counts a table QR order from when it was accepted, not when it was created', () => {
        const qr = order('o9', 'PENDING', [
            ['PENDING_APPROVAL', 0],
            ['PENDING', 6],
        ])
        expect(receivedAt(qr)).toBe(T0 + 6 * 60_000)
    })
})

describe('ready orders hand over on their own', () => {
    const ready = (overrides: Partial<Order> = {}) =>
        order(
            'o20',
            'READY',
            [
                ['PENDING', 0],
                ['PREPARING', 1],
                ['READY', 10],
            ],
            overrides,
        )

    it('after 5 minutes in Listos, never before', () => {
        expect(shouldAutoHandOver(ready(), T0 + 14 * 60_000)).toBe(false)
        expect(shouldAutoHandOver(ready(), T0 + 15 * 60_000)).toBe(true)
    })

    it('leaves delivery, handed over and unconfirmed orders alone', () => {
        const late = T0 + 60 * 60_000
        expect(shouldAutoHandOver(ready({ fulfillmentType: 'DELIVERY' }), late)).toBe(false)
        expect(shouldAutoHandOver(ready({ handedOverAt: at(12) }), late)).toBe(false)
        expect(shouldAutoHandOver(ready({ creationState: 'uncertain' }), late)).toBe(false)
        expect(shouldAutoHandOver(order('o21', 'PREPARING', [['PENDING', 0]]), late)).toBe(false)
    })
})

describe('urgency and time', () => {
    it('warns at 75% of the target and turns critical when it is exceeded', () => {
        expect(urgencyFor(2, 8)).toBe('normal')
        expect(urgencyFor(6, 8)).toBe('warning')
        expect(urgencyFor(8, 8)).toBe('critical')
        expect(urgencyFor(0, 1)).toBe('normal')
        expect(urgencyFor(1, 1)).toBe('critical')
    })

    it('formats the elapsed time for a quick glance', () => {
        expect(formatElapsed(0)).toBe('Ahora')
        expect(formatElapsed(7)).toBe('7 min')
        expect(formatElapsed(65)).toBe('1 h 05 min')
    })

    it('keeps only valid saved targets', () => {
        expect(sanitizeTargets({ incoming: 3, preparing: 0, ready: 'x' })).toEqual({
            ...DEFAULT_KITCHEN_TARGETS,
            incoming: 3,
        })
        expect(sanitizeTargets(null)).toEqual(DEFAULT_KITCHEN_TARGETS)
    })
})

describe('kitchen ticket', () => {
    const tacos = order(
        'o12',
        'PREPARING',
        [
            ['PENDING', 0],
            ['PREPARING', 3],
        ],
        {
            fulfillmentType: 'PICKUP',
            customerName: 'juan pérez lópez',
            notes: 'Salsa aparte',
            items: [
                {
                    id: 'i1',
                    productId: 'p1',
                    productName: 'Tacos de asada',
                    quantity: 2,
                    removedIngredients: [
                        { ingredientId: 'onion', name: 'Cebolla' },
                        { ingredientId: 'cilantro', name: 'Cilantro' },
                    ],
                    options: [{ name: 'Queso', groupName: 'Extras', price: 10 }],
                },
                {
                    id: 'i2',
                    productId: 'p2',
                    productName: 'Agua de horchata',
                    quantity: 1,
                    notes: 'Bien fría, poco hielo',
                },
            ],
        },
    )

    function renderTicket(now: number, onClick = vi.fn()) {
        render(
            <KitchenTicket
                order={tacos}
                column="preparing"
                now={now}
                targetMinutes={20}
                isNew={false}
                isUpdating={false}
                action={{ label: 'Marcar como listo', className: '', onClick }}
                onOpen={vi.fn()}
            />,
        )
        return onClick
    }

    it('shows products with removals and extras next to the product, never hidden', () => {
        renderTicket(T0 + 5 * 60_000)
        const ticket = screen.getByRole('article', { name: 'Pedido #012' })
        expect(within(ticket).getByText('Tacos de asada')).toBeInTheDocument()
        expect(
            within(ticket)
                .getAllByText(/^Sin /)
                .map((node) => node.textContent),
        ).toEqual(['Sin cebolla', 'Sin cilantro'])
        expect(within(ticket).getByText(/Queso/).closest('li')).toHaveAttribute(
            'data-cy',
            'kitchen-extra',
        )
        expect(within(ticket).getByText('Salsa aparte')).toBeInTheDocument()
        // Para llevar: el nombre sirve para llamar al cliente.
        const mode = ticket.querySelector('[data-cy="kitchen-ticket-mode"]')
        expect(mode?.querySelector('[data-cy="kitchen-ticket-mode-tag"]')).toHaveTextContent(
            'Para llevar',
        )
        expect(mode).toHaveTextContent('Para llevar · Juan Pérez')
        expect(within(ticket).getByText('Preparando 2 min')).toBeInTheDocument()
        // Sin datos de venta en cocina.
        expect(ticket.textContent).not.toMatch(/\$/)
    })

    it('shows the kitchen comment as a tag on its own product only', () => {
        renderTicket(T0 + 5 * 60_000)
        const ticket = screen.getByRole('article', { name: 'Pedido #012' })
        const tags = within(ticket).getAllByText(
            (_, node) => node?.getAttribute('data-cy') === 'kitchen-item-note',
        )
        expect(tags).toHaveLength(1)
        expect(tags[0]).toHaveTextContent('Comentario: Bien fría, poco hielo')
        expect(tags[0]!.closest('li')).toHaveTextContent('Agua de horchata')
    })

    it('labels urgency with text and icon, not only color', () => {
        renderTicket(T0 + 16 * 60_000)
        const ticket = screen.getByRole('article', { name: 'Pedido #012, por vencer' })
        expect(ticket).toHaveAttribute('data-urgency', 'warning')
        expect(within(ticket).getByText('Por vencer')).toBeInTheDocument()
    })

    it('marks orders over the target as late', () => {
        renderTicket(T0 + 31 * 60_000)
        expect(screen.getByRole('article', { name: 'Pedido #012, retrasado' })).toHaveAttribute(
            'data-urgency',
            'critical',
        )
        expect(screen.getByText('31 min')).toBeInTheDocument()
    })

    it('shows the order total only in Listos', () => {
        render(
            <KitchenTicket
                order={{ ...tacos, status: 'READY', total: 250 }}
                column="ready"
                currency="MXN"
                now={T0 + 5 * 60_000}
                targetMinutes={8}
                isNew={false}
                isUpdating={false}
                action={null}
                onOpen={vi.fn()}
            />,
        )
        expect(screen.getByText('Total del pedido').closest('p')).toHaveTextContent('$250.00')
    })

    it('advances with a single tap', () => {
        const onClick = renderTicket(T0)
        fireEvent.click(screen.getByRole('button', { name: 'Marcar como listo' }))
        expect(onClick).toHaveBeenCalledTimes(1)
    })
})
