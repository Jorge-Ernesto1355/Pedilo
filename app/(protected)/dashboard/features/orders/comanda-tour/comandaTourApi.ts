import { normalizeApiError } from '@/app/auth/lib/client/api-error'
import { apiClient } from '@/src/lib/api/client'

/**
 * Versión actual del recorrido de la Comanda. Se muestra a quien tenga guardada una menor (o
 * ninguna); para relanzar un recorrido nuevo basta con subir este número.
 */
export const COMANDA_TOUR_VERSION = 1

type TourProgressResponse = { data?: { tours?: { comanda?: unknown } } }

async function request<T>(operation: () => Promise<{ data: T }>) {
    try {
        return (await operation()).data
    } catch (error) {
        throw normalizeApiError(error)
    }
}

/** Última versión del recorrido de la Comanda que el usuario terminó o saltó (null: nunca). */
export async function getComandaTourVersion(): Promise<number | null> {
    const body = await request(() =>
        apiClient.get<TourProgressResponse>('/account/tours', { withCredentials: true }),
    )
    const value = body.data?.tours?.comanda
    return typeof value === 'number' && Number.isFinite(value) ? value : null
}

export async function saveComandaTourVersion(version: number): Promise<void> {
    await request(() =>
        apiClient.put('/account/tours/comanda', { version }, { withCredentials: true }),
    )
}
