import { act, renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn() }))
vi.mock('@/src/lib/api/client', () => ({ apiClient: api }))

import { useBusinessSettings } from '@/app/(protected)/create-menu/features/business-settings/useBusinessSettings'
import { useAuthStore } from '@/store/authStore'

const settings = {
    id: 'settings-1',
    businessId: 'business-1',
    currency: 'MXN',
    phone: null,
    whatsapp: null,
    address: null,
    timezone: 'America/Mazatlan',
}

function wrapper({ children }: { children: ReactNode }) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}

afterEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({ user: null })
})

describe('useBusinessSettings', () => {
    it('no pide los ajustes hasta saber el negocio y después los pide una sola vez', async () => {
        api.get.mockResolvedValue({ data: settings })
        // Mientras React hidrata, el store todavía no tiene al usuario.
        useAuthStore.setState({ user: null })
        const { result } = renderHook(() => useBusinessSettings(true), { wrapper })
        expect(api.get).not.toHaveBeenCalled()

        act(() => {
            useAuthStore.setState({
                user: {
                    id: 'user-1',
                    email: 'owner@example.test',
                    name: 'Dueño',
                    image: null,
                    businessId: 'business-1',
                } as never,
            })
        })

        await waitFor(() => expect(result.current.settings.data).toEqual(settings))
        expect(api.get).toHaveBeenCalledTimes(1)
    })
})
