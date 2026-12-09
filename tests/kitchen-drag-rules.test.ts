import { describe, expect, it } from 'vitest'
import type { Order } from '@/src/lib/api/order-types'
import {
    applyManualOrder,
    buildKitchenColumns,
    EMPTY_MANUAL_ORDER,
    forgetPlace,
    kitchenDropRule,
    placeInColumn,
    pruneManualOrder,
    sanitizeManualOrder,
} from '@/app/(protected)/dashboard/features/orders/kitchen/kitchenRules'

// Arrastrar y soltar en cocina: qué movimientos se permiten y cómo se acomoda cada columna.

const T0 = new Date('2026-12-04T18:00:00.000Z').getTime()
const at = (minutes: number) => new Date(T0 + minutes * 60_000).toISOString()

function order(id: string, status: Order['status'], minute: number, extra: Partial<Order> = {}) {
    return {
        id,
        orderNumber: Number(id.replace(/\D/g, '')),
        status,
        customerId: null,
        subtotal: 100,
        total: 100,
        customerName: null,
        customerPhone: null,
        notes: null,
        fulfillmentType: 'PICKUP',
        createdAt: at(minute),
        updatedAt: at(minute),
        statusHistory: [{ status: 'PENDING', createdAt: at(minute) }],
        items: [],
        ...extra,
    } as Order
}

describe('kitchenDropRule', () => {
    const pending = order('o1', 'PENDING', 0)

    it('moves one stage forward or back', () => {
        expect(kitchenDropRule(pending, 'incoming', 'preparing')).toEqual({
            allowed: true,
            kind: 'move',
            status: 'PREPARING',
            back: false,
        })
        expect(kitchenDropRule(pending, 'preparing', 'ready')).toMatchObject({
            allowed: true,
            status: 'READY',
        })
        expect(kitchenDropRule(pending, 'preparing', 'incoming')).toMatchObject({
            allowed: true,
            status: 'PENDING',
            back: true,
        })
        expect(kitchenDropRule(pending, 'ready', 'preparing')).toMatchObject({
            allowed: true,
            status: 'PREPARING',
            back: true,
        })
    })

    it('never skips a stage, and says why', () => {
        expect(kitchenDropRule(pending, 'incoming', 'ready')).toEqual({
            allowed: false,
            reason: 'Primero pasa por Preparando',
        })
        expect(kitchenDropRule(pending, 'ready', 'incoming')).toEqual({
            allowed: false,
            reason: 'Regrésalo primero a Preparando',
        })
    })

    it('reorders inside the same column', () => {
        expect(kitchenDropRule(pending, 'preparing', 'preparing')).toEqual({
            allowed: true,
            kind: 'reorder',
        })
    })

    it('does not bring back a delivery whose courier is already on it', () => {
        const dispatched = order('o2', 'READY', 0, {
            fulfillmentType: 'DELIVERY',
            dispatch: { status: 'ACCEPTED' } as Order['dispatch'],
        })
        expect(kitchenDropRule(dispatched, 'ready', 'preparing')).toMatchObject({ allowed: false })
        // Avanzar sigue permitido.
        expect(kitchenDropRule(dispatched, 'incoming', 'preparing')).toMatchObject({
            allowed: true,
        })
        const failed = { ...dispatched, dispatch: { status: 'FAILED' } as Order['dispatch'] }
        expect(kitchenDropRule(failed, 'ready', 'preparing')).toMatchObject({ allowed: true })
    })
})

describe('manual order', () => {
    const orders = [
        order('o1', 'PREPARING', 1),
        order('o2', 'PREPARING', 2),
        order('o3', 'PREPARING', 3),
        order('o4', 'PREPARING', 4),
        order('o5', 'PREPARING', 5),
    ]
    const fifo = buildKitchenColumns(orders)
    const ids = (list: Order[]) => list.map((item) => item.id)

    it('keeps arrival order when nothing was rearranged', () => {
        expect(ids(applyManualOrder(fifo, EMPTY_MANUAL_ORDER).preparing)).toEqual([
            'o1',
            'o2',
            'o3',
            'o4',
            'o5',
        ])
    })

    it('puts the fifth order between the second and the third', () => {
        const manual = placeInColumn(EMPTY_MANUAL_ORDER, fifo.preparing, 'preparing', 'o5', 2)
        expect(ids(applyManualOrder(fifo, manual).preparing)).toEqual([
            'o1',
            'o2',
            'o5',
            'o3',
            'o4',
        ])
    })

    it('sends a new arrival to the end, after the rearranged ones', () => {
        const manual = placeInColumn(EMPTY_MANUAL_ORDER, fifo.preparing, 'preparing', 'o5', 0)
        // o0 llegó antes que todos por reloj, pero entra ahora a la columna: va al final.
        const withArrival = buildKitchenColumns([...orders, order('o0', 'PREPARING', 0)])
        expect(ids(applyManualOrder(withArrival, manual).preparing)).toEqual([
            'o5',
            'o1',
            'o2',
            'o3',
            'o4',
            'o0',
        ])
    })

    it('forgets a place so a returning order lands at the end', () => {
        const manual = placeInColumn(EMPTY_MANUAL_ORDER, fifo.preparing, 'preparing', 'o1', 0)
        const forgotten = forgetPlace(manual, 'preparing', 'o1')
        expect(ids(applyManualOrder(fifo, forgotten).preparing)).toEqual([
            'o2',
            'o3',
            'o4',
            'o5',
            'o1',
        ])
        expect(forgetPlace(forgotten, 'preparing', 'o1')).toBe(forgotten)
    })

    it('prunes orders that left the board and survives bad storage', () => {
        const manual = { ...EMPTY_MANUAL_ORDER, preparing: ['o1', 'gone', 'o2'] }
        expect(pruneManualOrder(manual, new Set(['o1', 'o2'])).preparing).toEqual(['o1', 'o2'])
        expect(pruneManualOrder(manual, new Set(['o1', 'o2', 'gone']))).toBe(manual)
        expect(sanitizeManualOrder({ preparing: ['a', 'a', 3, 'b'], ready: 'x' })).toEqual({
            incoming: [],
            preparing: ['a', 'b'],
            ready: [],
        })
        expect(sanitizeManualOrder(null)).toEqual(EMPTY_MANUAL_ORDER)
    })
})
