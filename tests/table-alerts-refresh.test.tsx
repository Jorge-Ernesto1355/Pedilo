import { act, renderHook } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock('@/src/lib/api/client', () => ({ apiClient: api }))

import {
    ALERTS_FALLBACK_REFRESH_MS,
    ALERTS_LIVE_REFRESH_MS,
    tableAlertsRefreshMs,
    useTableAlerts,
} from '@/app/(protected)/dashboard/features/tables/TableAlertsDock'
import { useAuthStore } from '@/store/authStore'
import { useOrderEventsStore } from '@/store/orderEventsStore'

// Alertas de mesas (llamadas, solicitudes por QR, cambios de mesa): con el canal en vivo
// conectado llegan por eventos y la lectura periódica es solo una red de seguridad.

const empty = { calls: [], pendingApprovals: [], moveRequests: [] }

function wrapper({ children }: { children: ReactNode }) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}

async function flush(ms: number) {
    await act(async () => {
        await vi.advanceTimersByTimeAsync(ms)
    })
}

beforeEach(() => {
    vi.useFakeTimers()
    api.get.mockResolvedValue({ data: empty })
    useAuthStore.setState({
        user: { id: 'user-1', email: 'o@example.test', name: 'Dueño', businessId: 'business-1' } as never,
    })
})

afterEach(() => {
    vi.useRealTimers()
    useAuthStore.setState({ user: null })
    useOrderEventsStore.getState().setConnection('disconnected')
})

describe('useTableAlerts', () => {
    it('lee cada 20 s sin canal en vivo y cada 60 s con el canal conectado', () => {
        expect(tableAlertsRefreshMs(false)).toBe(ALERTS_FALLBACK_REFRESH_MS)
        expect(tableAlertsRefreshMs(true)).toBe(ALERTS_LIVE_REFRESH_MS)
        expect(ALERTS_FALLBACK_REFRESH_MS).toBe(20_000)
        expect(ALERTS_LIVE_REFRESH_MS).toBe(60_000)
    })

    it('con el canal conectado no vuelve a pedir a los 20 s', async () => {
        useOrderEventsStore.getState().setConnection('connected')
        renderHook(() => useTableAlerts(), { wrapper })
        await flush(0)
        expect(api.get).toHaveBeenCalledTimes(1)

        await flush(ALERTS_FALLBACK_REFRESH_MS + 1_000)
        expect(api.get).toHaveBeenCalledTimes(1)

        await flush(ALERTS_LIVE_REFRESH_MS)
        expect(api.get).toHaveBeenCalledTimes(2)
    })

    it('si el canal se cae vuelve a leer cada 20 s', async () => {
        useOrderEventsStore.getState().setConnection('connected')
        renderHook(() => useTableAlerts(), { wrapper })
        await flush(0)
        expect(api.get).toHaveBeenCalledTimes(1)

        act(() => useOrderEventsStore.getState().setConnection('reconnecting'))
        await flush(ALERTS_FALLBACK_REFRESH_MS + 100)
        expect(api.get).toHaveBeenCalledTimes(2)
    })
})
