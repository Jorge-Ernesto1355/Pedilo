import { describe, expect, it } from 'vitest'
import type { Order } from '@/src/lib/api/order-types'
import {
    mergeOutboxIntoList,
    orderCardKey,
    rememberConfirmedOrder,
} from '@/app/(protected)/dashboard/features/orders/outbox/outboxCache'

function order(id: string): Order {
    return {
        id,
        businessId: 'business-1',
        orderNumber: id.startsWith('optimistic-') ? 0 : 12,
        status: 'PENDING',
        source: 'RESTAURANT',
        customerId: null,
        subtotal: 100,
        total: 100,
        customerName: null,
        customerPhone: null,
        notes: null,
        fulfillmentType: 'DINE_IN',
        items: [],
        statusHistory: [],
    }
}

describe('tarjeta de una orden al confirmarse', () => {
    it('conserva la misma key: no sale una tarjeta y entra otra', () => {
        expect(orderCardKey('order-real-1')).toBe('order-real-1')
        rememberConfirmedOrder('optimistic-key-1', 'order-real-1')
        expect(orderCardKey('order-real-1')).toBe('optimistic-key-1')
        expect(orderCardKey('order-otra')).toBe('order-otra')
    })

    it('la temporal ya confirmada no vuelve a dibujarse junto a la real', () => {
        rememberConfirmedOrder('optimistic-key-2', 'order-real-2')
        const list = { orders: [order('order-real-2')], page: 1, limit: 100, total: 1 }
        const merged = mergeOutboxIntoList(list, { page: 1, limit: 100 }, [
            order('optimistic-key-2'),
            order('optimistic-key-3'),
        ])
        expect(merged.orders.map((item) => item.id)).toEqual(['optimistic-key-3', 'order-real-2'])
    })
})
