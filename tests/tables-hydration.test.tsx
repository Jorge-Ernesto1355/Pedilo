import { act, renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock('@/src/lib/api/client', () => ({ apiClient: api }))

import { useTable, useTables } from '@/app/(protected)/dashboard/features/tables/useTables'
import { useAuthStore } from '@/store/authStore'

// Mesas y su detalle: mientras React hidrata, el store aún no tiene al usuario. Antes la
// consulta salía con la clave 'none' y se repetía al conocer el negocio (dos lecturas iguales).

function wrapper({ children }: { children: ReactNode }) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}

function signIn() {
    act(() => {
        useAuthStore.setState({
            user: {
                id: 'user-1',
                email: 'owner@example.test',
                name: 'Dueño',
                businessId: 'business-1',
            } as never,
        })
    })
}

afterEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({ user: null })
})

describe('consultas de mesas al hidratar la sesión', () => {
    it('la lista no se pide hasta saber el negocio y después se pide una sola vez', async () => {
        api.get.mockResolvedValue({ data: { tables: [] } })
        useAuthStore.setState({ user: null })
        const { result } = renderHook(() => useTables(), { wrapper })
        expect(api.get).not.toHaveBeenCalled()
        // Sin negocio todavía cuenta como cargando: la pantalla muestra su esqueleto.
        expect(result.current.isPending).toBe(true)

        signIn()

        await waitFor(() => expect(result.current.data).toEqual([]))
        expect(api.get).toHaveBeenCalledTimes(1)
        expect(api.get).toHaveBeenCalledWith('/businesses/tables')
    })

    it('el detalle de una mesa tampoco se pide dos veces', async () => {
        api.get.mockResolvedValue({ data: { table: { id: 'table-1', number: 1 } } })
        useAuthStore.setState({ user: null })
        const { result } = renderHook(() => useTable('table-1'), { wrapper })
        expect(api.get).not.toHaveBeenCalled()
        expect(result.current.isPending).toBe(true)

        signIn()

        await waitFor(() => expect(result.current.data).toBeDefined())
        expect(api.get).toHaveBeenCalledTimes(1)
    })
})
