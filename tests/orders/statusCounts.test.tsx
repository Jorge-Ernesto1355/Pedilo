import type { ReactNode } from 'react'
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ getOrderStatusCounts: vi.fn() }))
vi.mock('@/src/lib/api/orderApi', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    ...api,
}))

import { useAuthStore } from '@/store/authStore'
import { useOrderStatusCounts } from '@/app/(protected)/dashboard/features/orders/useOrders'
import { ORDER_STATUSES } from '@/src/lib/api/order-types'

function wrapper(client: QueryClient) {
    function Wrapper({ children }: { children: ReactNode }) {
        return <QueryClientProvider client={client}>{children}</QueryClientProvider>
    }
    return Wrapper
}

describe('useOrderStatusCounts', () => {
    beforeEach(() => {
        api.getOrderStatusCounts.mockReset()
        useAuthStore.setState({ user: { id: 'u1', businessId: 'b1' } as never })
    })

    it('fills every tab with one request instead of one per status', async () => {
        api.getOrderStatusCounts.mockResolvedValue({
            ...Object.fromEntries(ORDER_STATUSES.map((status, index) => [status, index])),
            ALL: 99,
        })
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
        const { result } = renderHook(() => useOrderStatusCounts({ groupTables: true }), {
            wrapper: wrapper(client),
        })
        await waitFor(() => expect(result.current.every((item) => item.isSuccess)).toBe(true))
        expect(api.getOrderStatusCounts).toHaveBeenCalledTimes(1)
        expect(api.getOrderStatusCounts).toHaveBeenCalledWith('b1', { groupTables: true })
        expect(result.current.map((item) => item.data?.total)).toEqual([
            ...ORDER_STATUSES.map((_, index) => index),
            99,
        ])
    })
})
