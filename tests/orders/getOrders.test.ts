import { beforeEach, describe, expect, it, vi } from 'vitest'

const { get } = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock('@/src/lib/api/client', () => ({ apiClient: { get }, isAxiosError: () => false }))
vi.mock('@/src/lib/api/publicClient', () => ({ publicApiClient: {} }))

import { getOrders } from '@/src/lib/api/orderApi'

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
                    { id: 'b', status: 'REJECTED' },
                    { id: 'c', status: 'PENDING_APPROVAL' },
                ],
            },
        })
        const result = await getOrders('biz', { page: 1, limit: 10 })
        expect(result.orders.map((order) => order.id)).toEqual(['a'])
    })

    it('conserva todos los estados conocidos', async () => {
        const statuses = ['PENDING', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED']
        get.mockResolvedValue({
            data: { page: 1, limit: 10, total: 6, orders: statuses.map((status) => ({ id: status, status })) },
        })
        const result = await getOrders('biz', { page: 1, limit: 10 })
        expect(result.orders).toHaveLength(6)
    })
})
