import { beforeEach, describe, expect, it, vi } from 'vitest'

const { get } = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock('@/src/lib/api/client', () => ({ apiClient: { get }, isAxiosError: () => false }))
vi.mock('@/src/lib/api/publicClient', () => ({ publicApiClient: {} }))

import { getOrders } from '@/src/lib/api/orderApi'
import { ORDER_STATUSES } from '@/src/lib/api/order-types'

describe('getOrders', () => {
    beforeEach(() => get.mockReset())

    it('descarta pedidos con un estado que el dashboard no conoce', async () => {
        get.mockResolvedValue({
            data: {
                page: 1,
                limit: 10,
                total: 3,
                orders: [
                    { id: 'a', status: 'PENDING' },
                    { id: 'b', status: 'ARCHIVED' },
                    { id: 'c', status: 'ON_HOLD' },
                ],
            },
        })
        const result = await getOrders('biz', { page: 1, limit: 10 })
        expect(result.orders.map((order) => order.id)).toEqual(['a'])
    })

    it('conserva todos los estados conocidos', async () => {
        get.mockResolvedValue({
            data: {
                page: 1,
                limit: 10,
                total: ORDER_STATUSES.length,
                orders: ORDER_STATUSES.map((status) => ({ id: status, status })),
            },
        })
        const result = await getOrders('biz', { page: 1, limit: 10 })
        expect(result.orders).toHaveLength(ORDER_STATUSES.length)
    })
})
