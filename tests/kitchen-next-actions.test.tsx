import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Order, OrderStatus } from '@/src/lib/api/order-types'
import {
    buildActionQueue,
    buildKitchenColumns,
    MIN_PREPARING_BEFORE_QUEUE_MS,
    type KitchenAction,
} from '@/app/(protected)/dashboard/features/orders/kitchen/kitchenRules'
import {
    ENTER_COOLDOWN_MS,
    KitchenNextActions,
    useEnterToAdvance,
} from '@/app/(protected)/dashboard/features/orders/kitchen/KitchenNextActions'

const T0 = new Date('2026-11-29T18:00:00.000Z').getTime()
const at = (minutes: number) => new Date(T0 + minutes * 60_000).toISOString()

function order(
    orderNumber: number,
    status: OrderStatus,
    history: [OrderStatus, number][],
    overrides: Partial<Order> = {},
): Order {
    return {
        id: `o${orderNumber}`,
        orderNumber,
        status,
        customerId: null,
        subtotal: 0,
        total: 0,
        customerName: null,
        customerPhone: null,
        notes: null,
        fulfillmentType: 'DINE_IN',
        createdAt: at(history[0]?.[1] ?? 0),
        statusHistory: history.map(([entry, minute]) => ({ status: entry, createdAt: at(minute) })),
        items: [],
        ...overrides,
    }
}

// Tablero del ejemplo: #014 preparándose desde antes; #016 y #017 recién entrando; #012 listo.
const board = [
    order(17, 'PENDING', [['PENDING', 9]]),
    order(14, 'PREPARING', [
        ['PENDING', 1],
        ['PREPARING', 2],
    ]),
    order(16, 'PENDING', [['PENDING', 8]]),
    order(12, 'READY', [
        ['PENDING', 0],
        ['PREPARING', 1],
        ['READY', 5],
    ]),
]
const NOW = T0 + 10 * 60_000

function queueOf(orders: Order[], busy: string[] = [], now = NOW) {
    return buildActionQueue(buildKitchenColumns(orders), { now, busyIds: new Set(busy) })
}

const summary = (queue: KitchenAction[]) =>
    queue.map((action) => `#${action.order.orderNumber} ${action.from}→${action.to}`)

describe('next moves queue', () => {
    it('starts what comes in first (FIFO), then finishes, then hands over', () => {
        expect(summary(queueOf(board))).toEqual([
            '#16 incoming→preparing',
            '#17 incoming→preparing',
            '#14 preparing→ready',
            '#12 ready→delivered',
        ])
    })

    it('recalculates without orders that have a change in progress', () => {
        expect(summary(queueOf(board, ['o16', 'o14']))).toEqual([
            '#17 incoming→preparing',
            '#12 ready→delivered',
        ])
    })

    it('never offers impossible moves: failed orders being retried or delivery orders waiting for the courier', () => {
        const orders = [
            order(30, 'PENDING', [['PENDING', 1]], { creationState: 'uncertain' }),
            order(31, 'READY', [['READY', 1]], { fulfillmentType: 'DELIVERY' }),
        ]
        expect(queueOf(orders)).toEqual([])
    })

    it('offers an order that is still saving: its move is sent once the server confirms it', () => {
        const saving = order(32, 'PENDING', [['PENDING', 1]], { creationState: 'pending' })
        expect(summary(queueOf([saving]))).toEqual(['#32 incoming→preparing'])
    })

    it('does not offer "ready" for an order started less than a minute ago', () => {
        const started = order(40, 'PREPARING', [
            ['PENDING', 0],
            ['PREPARING', 10],
        ])
        expect(queueOf([started], [], T0 + 10 * 60_000 + 30_000)).toEqual([])
        expect(
            summary(queueOf([started], [], T0 + 10 * 60_000 + MIN_PREPARING_BEFORE_QUEUE_MS)),
        ).toEqual(['#40 preparing→ready'])
    })

    it('an order advanced from its own button leaves the queue and the rest keeps its order', () => {
        // #017 se adelantó con su botón: ya está en Preparando (recién empezado).
        const advanced = board.map((item) =>
            item.id === 'o17'
                ? order(17, 'PREPARING', [
                      ['PENDING', 9],
                      ['PREPARING', 10],
                  ])
                : item,
        )
        expect(summary(queueOf(advanced))).toEqual([
            '#16 incoming→preparing',
            '#14 preparing→ready',
            '#12 ready→delivered',
        ])
    })
})

describe('Enter key', () => {
    let clock = T0
    beforeEach(() => {
        clock = T0
        vi.spyOn(Date, 'now').mockImplementation(() => clock)
    })
    afterEach(() => {
        vi.restoreAllMocks()
        document.body.innerHTML = ''
    })

    function press(target: EventTarget = window, init: KeyboardEventInit = {}) {
        act(() => {
            target.dispatchEvent(
                new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, ...init }),
            )
        })
    }

    function setup(queue = queueOf(board)) {
        const onRun = vi.fn()
        const hook = renderHook(({ items }) => useEnterToAdvance(items, onRun), {
            initialProps: { items: queue },
        })
        return { onRun, hook }
    }

    it('runs the queue in sequence, one order per press, even before the board re-renders', () => {
        const { onRun } = setup()
        press()
        clock += ENTER_COOLDOWN_MS
        press()
        clock += ENTER_COOLDOWN_MS
        press()
        expect(onRun.mock.calls.map(([action]) => action.order.orderNumber)).toEqual([16, 17, 14])
    })

    it('ignores a held key and an accidental double press', () => {
        const { onRun } = setup()
        press()
        press(window, { repeat: true })
        clock += ENTER_COOLDOWN_MS - 1
        press()
        expect(onRun).toHaveBeenCalledTimes(1)
    })

    it('never moves the same order twice while its change is being confirmed', () => {
        const single = queueOf([board[2]!])
        const { onRun } = setup(single)
        press()
        clock += ENTER_COOLDOWN_MS
        press()
        expect(onRun).toHaveBeenCalledTimes(1)
    })

    it('does nothing while typing, on a focused control, with modifiers or with a modal open', () => {
        const { onRun } = setup()
        const input = document.createElement('input')
        const textarea = document.createElement('textarea')
        const editable = document.createElement('div')
        editable.setAttribute('contenteditable', 'true')
        const button = document.createElement('button')
        document.body.append(input, textarea, editable, button)
        for (const target of [input, textarea, editable, button]) press(target)
        press(window, { ctrlKey: true })
        const modal = document.createElement('div')
        modal.setAttribute('aria-modal', 'true')
        document.body.append(modal)
        press()
        expect(onRun).not.toHaveBeenCalled()
        modal.remove()
        press()
        expect(onRun).toHaveBeenCalledTimes(1)
    })

    it('the space bar advances the queue just like Enter', () => {
        const { onRun } = setup()
        press(window, { key: ' ' })
        clock += ENTER_COOLDOWN_MS
        press()
        clock += ENTER_COOLDOWN_MS
        press(window, { key: ' ', repeat: true })
        expect(onRun.mock.calls.map(([action]) => action.order.orderNumber)).toEqual([16, 17])
    })

    it('the space bar on a focused button presses that button, not the queue', () => {
        const { onRun } = setup()
        const button = document.createElement('button')
        document.body.append(button)
        press(button, { key: ' ' })
        expect(onRun).not.toHaveBeenCalled()
    })

    it('after a failed change the order comes back to the head of the queue', () => {
        const { onRun, hook } = setup()
        press()
        expect(onRun.mock.calls[0]?.[0].order.orderNumber).toBe(16)
        // La API falló: el pedido volvió a Entrando y la cola lo ofrece de nuevo.
        clock += 2_000
        hook.rerender({ items: queueOf(board) })
        press()
        expect(onRun.mock.calls[1]?.[0].order.orderNumber).toBe(16)
    })
})

describe('next moves bar', () => {
    it('shows what each press will do, the first one highlighted and clickable', () => {
        const onRunNext = vi.fn()
        render(<KitchenNextActions queue={queueOf(board)} onRunNext={onRunNext} announcement="" />)
        const items = screen.getAllByRole('listitem')
        expect(items[0]).toHaveTextContent('Enter#016·Entrando→Preparando')
        expect(items[1]).toHaveTextContent('Enter ×2#017·Entrando→Preparando')
        expect(items[2]).toHaveTextContent('Enter ×3#014·Preparando→Listo')
        expect(items[3]).toHaveTextContent('Enter ×4#012·Listo→Entregado')
        fireEvent.click(
            within(items[0]!).getByRole('button', {
                name: 'Siguiente movimiento: #016 · Entrando → Preparando',
            }),
        )
        expect(onRunNext).toHaveBeenCalledTimes(1)
    })

    it('says so when there is nothing to move', () => {
        render(<KitchenNextActions queue={[]} onRunNext={vi.fn()} announcement="" />)
        expect(screen.getByText('Sin movimientos pendientes')).toBeInTheDocument()
    })
})
