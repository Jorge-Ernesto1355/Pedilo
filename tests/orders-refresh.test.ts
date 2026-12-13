import { QueryClient } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
    ORDERS_REFRESH_QUIET_MS,
    scheduleOrdersRefresh,
} from '@/app/(protected)/dashboard/features/orders/ordersRefresh'

afterEach(() => vi.useRealTimers())

describe('scheduleOrdersRefresh', () => {
    it('marca las listas como viejas al instante y las recarga una sola vez cuando hay calma', () => {
        vi.useFakeTimers()
        const client = new QueryClient()
        const invalidate = vi.spyOn(client, 'invalidateQueries').mockResolvedValue()

        // Tres órdenes seguidas.
        scheduleOrdersRefresh(client, 'business-1')
        vi.advanceTimersByTime(ORDERS_REFRESH_QUIET_MS - 100)
        scheduleOrdersRefresh(client, 'business-1')
        scheduleOrdersRefresh(client, 'business-1')

        expect(invalidate).toHaveBeenCalledTimes(3)
        for (const [filters] of invalidate.mock.calls)
            expect(filters).toEqual({ queryKey: ['orders', 'business-1'], refetchType: 'none' })

        vi.advanceTimersByTime(ORDERS_REFRESH_QUIET_MS)
        expect(invalidate).toHaveBeenCalledTimes(4)
        expect(invalidate).toHaveBeenLastCalledWith({ queryKey: ['orders', 'business-1'] })

        vi.advanceTimersByTime(ORDERS_REFRESH_QUIET_MS * 2)
        expect(invalidate).toHaveBeenCalledTimes(4)
    })
})
