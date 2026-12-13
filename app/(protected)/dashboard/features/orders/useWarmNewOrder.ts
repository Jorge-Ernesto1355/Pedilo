'use client'

import { useCallback, useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '@/store/authStore'
import { orderCatalogQueryOptions } from './orderCatalog'
import { mostOrderedQueryOptions } from './mostOrdered'
import { preloadNewRestaurantOrderDrawer } from './LazyNewRestaurantOrderDrawer'

/** Nunca antes de esto: la primera carga es del dashboard. */
const MIN_DELAY_MS = 1_500
/** Cada cuánto se revisa si el dashboard ya terminó de cargar. */
const CHECK_INTERVAL_MS = 300
/** Revisiones seguidas sin ninguna consulta en vuelo para darlo por cargado. */
const QUIET_CHECKS = 2
/** Si algo se queda consultando indefinidamente, igual se precarga (ya en reposo). */
const MAX_WAIT_MS = 15_000

type NetworkInformation = { saveData?: boolean }

export function onIdle(callback: () => void): () => void {
    if (typeof window.requestIdleCallback === 'function') {
        const handle = window.requestIdleCallback(callback, { timeout: 3_000 })
        return () => window.cancelIdleCallback(handle)
    }
    const timer = window.setTimeout(callback, 200)
    return () => window.clearTimeout(timer)
}

/**
 * Deja «Nueva orden» lista antes de pulsarla: el código del panel y el catálogo (productos,
 * categorías y descuentos) se cargan en segundo plano, solo cuando el dashboard terminó sus
 * propias consultas (KPIs, pedidos, ventas, clientes) y el navegador está en reposo. Así nunca
 * compite con ellas. Devuelve `warmNow` para adelantarlo cuando hay intención (hover, foco o
 * toque en el botón).
 */
export function useWarmNewOrder() {
    const queryClient = useQueryClient()
    const businessId = useAuthStore((state) => state.user?.businessId)

    const warmNow = useCallback(() => {
        if (!businessId) return
        void preloadNewRestaurantOrderDrawer().catch(() => undefined)
        // Respeta el staleTime: si ya está fresco no vuelve a pedirlo. «Lo más pedido» va
        // después del catálogo: es un atajo, el catálogo es lo que hace falta para capturar.
        void queryClient
            .prefetchQuery(orderCatalogQueryOptions(businessId))
            .then(() => queryClient.prefetchQuery(mostOrderedQueryOptions(businessId)))
    }, [businessId, queryClient])

    useEffect(() => {
        if (!businessId) return
        const connection = (navigator as Navigator & { connection?: NetworkInformation })
            .connection
        // Con ahorro de datos solo se precarga por intención.
        if (connection?.saveData) return

        let cancelled = false
        let timer: number | undefined
        let cancelIdle: (() => void) | undefined
        let quietChecks = 0
        const startedAt = performance.now()

        const check = () => {
            if (cancelled) return
            const quiet = queryClient.isFetching() === 0 && document.readyState === 'complete'
            quietChecks = quiet ? quietChecks + 1 : 0
            if (quietChecks >= QUIET_CHECKS || performance.now() - startedAt > MAX_WAIT_MS) {
                cancelIdle = onIdle(() => {
                    if (!cancelled) warmNow()
                })
                return
            }
            timer = window.setTimeout(check, CHECK_INTERVAL_MS)
        }
        timer = window.setTimeout(check, MIN_DELAY_MS)

        return () => {
            cancelled = true
            window.clearTimeout(timer)
            cancelIdle?.()
        }
    }, [businessId, queryClient, warmNow])

    return warmNow
}
