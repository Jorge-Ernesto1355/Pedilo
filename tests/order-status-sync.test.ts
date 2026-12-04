import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import { reconcileOrderStatusInCache } from '@/app/(protected)/dashboard/features/orders/orderStatusSync'
import type { Order, OrderStatus } from '@/src/lib/api/order-types'

const kitchenKey = ['orders', 'biz', { page: 1, limit: 100, kitchen: true }]

function setup(inBoard: Order[]) {
    const client = new QueryClient()
    client.setQueryData(kitchenKey, { orders: inBoard, total: inBoard.length })
    return client
}

function order(status: OrderStatus) {
    return {
        id: 'o1',
        orderNumber: 1,
        status,
        statusRevision: 1,
        statusHistory: [],
    } as unknown as Order
}

function update(client: QueryClient, status: OrderStatus, source: Order, optimistic = false) {
    reconcileOrderStatusInCache(
        client,
        'biz',
        'user',
        { id: 'o1', orderNumber: 1, status, statusRevision: 2 },
        source,
        optimistic,
    )
    return client.getQueryState(kitchenKey)?.isInvalidated
}

describe('tablero de cocina ante cambios de estado en vivo', () => {
    it('vuelve a leer la lista cuando un pedido aprobado todavía no está en el tablero', () => {
        expect(update(setup([]), 'PENDING', order('PENDING_APPROVAL'))).toBe(true)
    })

    it('no vuelve a leer si el pedido ya está en el tablero', () => {
        const current = order('PENDING')
        expect(update(setup([current]), 'PREPARING', current)).toBe(false)
    })

    it('no vuelve a leer por un pedido que no va a cocina ni por un cambio optimista', () => {
        expect(update(setup([]), 'REJECTED', order('PENDING_APPROVAL'))).toBe(false)
        expect(update(setup([]), 'PENDING', order('PENDING_APPROVAL'), true)).toBe(false)
    })
})
