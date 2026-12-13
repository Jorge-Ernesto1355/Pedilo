'use client'

import { useEffect } from 'react'
import { useConnectivity } from '@/src/lib/offline/useConnectivity'
import { preloadNewRestaurantOrderDrawer } from './LazyNewRestaurantOrderDrawer'
import { preloadEditOrderModal } from './LazyEditOrderModal'
import { preloadAssignOrderCustomerModal } from './LazyAssignOrderCustomerModal'
import { preloadOrderMiniStamp } from './loyalty/OrderLoyaltyChip'
import { onIdle } from './useWarmNewOrder'

/** Después de esto, la página ya cargó lo suyo (pedidos, cocina) y no compite con ella. */
const DELAY_MS = 2_000

/**
 * Pedidos debe funcionar completa sin internet: los paneles que se descargan aparte (nueva
 * orden, editar, asignar cliente, sello de lealtad) se bajan en segundo plano al entrar con
 * conexión. El service worker los guarda al pasar, así que después abren sin red aunque nunca
 * se hayan usado.
 */
export function useWarmOrdersOffline() {
    const { online } = useConnectivity()

    useEffect(() => {
        if (!online) return
        let cancelIdle: (() => void) | undefined
        const timer = window.setTimeout(() => {
            cancelIdle = onIdle(() => {
                void Promise.allSettled([
                    preloadNewRestaurantOrderDrawer(),
                    preloadEditOrderModal(),
                    preloadAssignOrderCustomerModal(),
                    preloadOrderMiniStamp(),
                ])
            })
        }, DELAY_MS)
        return () => {
            window.clearTimeout(timer)
            cancelIdle?.()
        }
    }, [online])
}
