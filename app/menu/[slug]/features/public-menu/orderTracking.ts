'use client'

import { useQuery } from '@tanstack/react-query'
import { normalizeApiError } from '@/app/auth/lib/client/api-error'
import { publicApiClient } from '@/src/lib/api/publicClient'
import type {
    OrderFulfillmentType,
    OrderPaymentMethod,
    OrderStatus,
    TransferCardSnapshot,
} from '@/src/lib/api/order-types'

// Seguimiento del cliente: después de enviar su pedido, el menú le muestra si el restaurante
// lo sigue revisando, si lo aceptó o si lo rechazó (y por qué). Sin cuenta: con la llave que
// devolvió el servidor al crear el pedido, guardada solo en este navegador.

export type OrderTrackingState = 'REVIEWING' | 'ACCEPTED' | 'REJECTED' | 'CANCELLED'

export type OrderTracking = {
    orderNumber: number
    state: OrderTrackingState
    status: OrderStatus
    fulfillmentType: OrderFulfillmentType
    businessName: string
    createdAt: string
    decidedAt: string | null
    reason: string | null
    /** La opinión que ya dejó el cliente (null si aún no opina). */
    feedback?: { rating: number } | null
    /** El pedido ya está listo o entregado y todavía se puede calificar. */
    canRate?: boolean
    /** Enlace de reseñas del negocio en Google (null si no lo configuró). */
    googleReviewUrl?: string | null
}

export async function getOrderTracking(token: string) {
    try {
        const { data } = await publicApiClient.get<{ tracking: OrderTracking }>(
            `/public/orders/track/${encodeURIComponent(token)}`,
        )
        return data.tracking
    } catch (error) {
        throw normalizeApiError(error)
    }
}

/** Mientras se revisa se consulta seguido; ya decidido, casi nada (o nada si se rechazó). */
export function trackingRefetchInterval(state: OrderTrackingState | undefined, failed: boolean) {
    if (failed) return 15_000
    if (!state || state === 'REVIEWING') return 5_000
    if (state === 'ACCEPTED') return 60_000
    return false
}

export function useOrderTracking(token: string | null) {
    return useQuery({
        queryKey: ['order-tracking', token],
        queryFn: () => getOrderTracking(token as string),
        enabled: Boolean(token),
        retry: 2,
        refetchOnWindowFocus: true,
        refetchInterval: (query) =>
            trackingRefetchInterval(query.state.data?.state, query.state.status === 'error'),
    })
}

/** Lo necesario para volver a mostrar la confirmación (p. ej. al recargar el menú). */
export type SavedOrderTracking = {
    token: string
    orderNumber: number
    total: number
    deliveryFee: number | null
    paymentMethod: OrderPaymentMethod
    transferCard: TransferCardSnapshot | null
    customerName: string
    savedAt: number
}

/** Listo para recoger o comer, o entregado si es a domicilio (igual que en el servidor). */
export function isTrackingFinished(tracking: OrderTracking | undefined) {
    if (!tracking || tracking.state !== 'ACCEPTED') return false
    return tracking.fulfillmentType === 'DELIVERY'
        ? tracking.status === 'DELIVERED'
        : tracking.status === 'READY'
}

/** Se deja de mostrar un pedido guardado al día siguiente. */
const KEEP_MS = 12 * 60 * 60 * 1000

function storageKey(slug: string) {
    return `pedilo:order-tracking:${slug}`
}

export function loadSavedTracking(slug: string, now = Date.now()): SavedOrderTracking | null {
    try {
        const raw = window.localStorage.getItem(storageKey(slug))
        if (!raw) return null
        const value = JSON.parse(raw) as Partial<SavedOrderTracking>
        if (
            typeof value.token !== 'string' ||
            !/^[A-Za-z0-9_-]{43}$/.test(value.token) ||
            typeof value.orderNumber !== 'number' ||
            typeof value.savedAt !== 'number' ||
            now - value.savedAt > KEEP_MS
        ) {
            window.localStorage.removeItem(storageKey(slug))
            return null
        }
        return {
            token: value.token,
            orderNumber: value.orderNumber,
            total: typeof value.total === 'number' ? value.total : 0,
            deliveryFee: typeof value.deliveryFee === 'number' ? value.deliveryFee : null,
            paymentMethod: value.paymentMethod === 'TRANSFER' ? 'TRANSFER' : 'CASH',
            transferCard: value.transferCard ?? null,
            customerName: typeof value.customerName === 'string' ? value.customerName : 'cliente',
            savedAt: value.savedAt,
        }
    } catch {
        return null
    }
}

export function saveTracking(slug: string, tracking: SavedOrderTracking) {
    try {
        window.localStorage.setItem(storageKey(slug), JSON.stringify(tracking))
    } catch {
        // Sin almacenamiento el seguimiento sigue funcionando mientras la pestaña esté abierta.
    }
}

export function forgetTracking(slug: string) {
    try {
        window.localStorage.removeItem(storageKey(slug))
    } catch {
        // Nada que olvidar.
    }
}
