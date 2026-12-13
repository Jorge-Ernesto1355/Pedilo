import { normalizeApiError } from '@/app/auth/lib/client/api-error'
import { publicApiClient } from '@/src/lib/api/publicClient'
import type { PublicCatalog, PublicDiscountPrice } from './publicCatalog.types'

export async function getPublicBusinessCatalog(slug: string): Promise<PublicCatalog> {
    try {
        const response = await publicApiClient.get<PublicCatalog>(
            `/public/businesses/${encodeURIComponent(slug)}/catalog`,
        )
        return response.data
    } catch (error) {
        throw normalizeApiError(error)
    }
}

export async function getPublicBusinessDiscounts(slug: string): Promise<PublicDiscountPrice[]> {
    try {
        const response = await publicApiClient.get<{ discounts: PublicDiscountPrice[] }>(
            `/public/businesses/${encodeURIComponent(slug)}/discounts`,
        )
        return response.data.discounts
    } catch (error) {
        throw normalizeApiError(error)
    }
}

/**
 * Si el restaurante recibe pedidos en este momento. Lo decide el servidor con su horario: la hora
 * del dispositivo no cuenta. Las fechas llegan en ISO (o null).
 */
export type PublicOrdering = {
    /** Se pueden enviar pedidos nuevos. */
    acceptingOrders: boolean
    /** Dentro del turno (puede estar abierto y ya no tomar pedidos, p. ej. tras el último pedido). */
    open: boolean
    reason: string
    /** Aviso del restaurante para el cliente cuando no se aceptan pedidos. */
    message: string | null
    closesAt: string | null
    ordersUntil: string | null
    nextOpenAt: string | null
}

export async function getPublicOrderingStatus(businessId: string): Promise<PublicOrdering> {
    try {
        // El servidor responde { ordering: {...} } (mismo contrato que la mesa y el 409).
        const response = await publicApiClient.get<{ ordering: PublicOrdering }>(
            `/public/businesses/${encodeURIComponent(businessId)}/ordering`,
        )
        return response.data.ordering
    } catch (error) {
        throw normalizeApiError(error)
    }
}
