'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useQueryClient } from '@tanstack/react-query'
import { WifiOff } from 'lucide-react'
import { useAuthStore } from '@/store/authStore'
import { notify } from '@/src/lib/notifications/notify'
import { getConnectivity, isOnline } from '@/src/lib/offline/connectivity'
import { useConnectivity } from '@/src/lib/offline/useConnectivity'
import {
    persistedQueryPrefixes,
    restorePersistedQueries,
    watchPersistedQueries,
} from '@/src/lib/offline/queryPersistence'
import {
    OFFLINE_ORDERS_PATH,
    cacheForOffline,
    registerOfflineWorker,
    requestPersistentStorage,
} from '@/src/lib/offline/serviceWorker'

/**
 * La comanda sin internet, en todo el panel: instala el service worker que guarda Pedidos en el
 * dispositivo, conserva el catálogo para «Nueva orden», bloquea las demás secciones mientras no
 * haya conexión y avisa fuera de Pedidos.
 */
export function OfflineRuntime() {
    const pathname = usePathname()
    useOfflineWorker(pathname)
    useOfflineQueries()
    useOfflineNavigationGuard()
    const { online } = useConnectivity()
    if (online || pathname === OFFLINE_ORDERS_PATH) return null
    return <OfflineStrip />
}

function useOfflineWorker(pathname: string) {
    useEffect(() => {
        let cancelled = false
        void registerOfflineWorker().then((registration) => {
            if (cancelled || !registration || !isOnline(getConnectivity())) return
            cacheForOffline(registration, pathname)
            requestPersistentStorage()
        })
        return () => {
            cancelled = true
        }
    }, [pathname])
}

function useOfflineQueries() {
    const client = useQueryClient()
    const userId = useAuthStore((state) => state.user?.id)
    const businessId = useAuthStore((state) => state.user?.businessId)
    useEffect(() => {
        if (!userId || !businessId) return
        // En memoria tampoco se descartan: sin internet no habría cómo volver a pedirlos.
        for (const queryKey of persistedQueryPrefixes(businessId)) {
            client.setQueryDefaults(queryKey, { gcTime: Number.POSITIVE_INFINITY })
        }
        void restorePersistedQueries(client, userId, businessId)
        return watchPersistedQueries(client, userId, businessId)
    }, [client, userId, businessId])
}

/**
 * Sin internet las demás secciones no cargarían: el clic se detiene antes de que el enlace
 * navegue y se explica por qué. Pedidos sí se abre (desde la copia guardada en el dispositivo).
 */
function useOfflineNavigationGuard() {
    useEffect(() => {
        function onClick(event: MouseEvent) {
            if (isOnline(getConnectivity())) return
            if (event.defaultPrevented || event.button !== 0) return
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
            const anchor = (event.target as Element | null)?.closest?.('a[href]')
            if (!(anchor instanceof HTMLAnchorElement)) return
            if ((anchor.target && anchor.target !== '_self') || anchor.hasAttribute('download'))
                return
            const url = new URL(anchor.href, window.location.href)
            if (url.origin !== window.location.origin) return
            if (url.pathname === window.location.pathname) return
            event.preventDefault()
            event.stopPropagation()
            if (url.pathname === OFFLINE_ORDERS_PATH) {
                // Carga completa: la sirve el service worker desde el dispositivo.
                window.location.assign(url.pathname + url.search)
                return
            }
            notify.warning({
                title: 'Sin conexión',
                description:
                    'Esta sección necesita internet. Mientras vuelve, en Pedidos puedes ver la comanda y tomar pedidos.',
                dedupeKey: 'offline:navigation',
            })
        }
        document.addEventListener('click', onClick, true)
        return () => document.removeEventListener('click', onClick, true)
    }, [])
}

function OfflineStrip() {
    return (
        <div
            role="status"
            data-cy="offline-strip"
            className="sticky top-0 z-40 border-b border-[#F1C46A] bg-[#FFF9E8] text-[#6E4B00]"
        >
            <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2.5 text-sm sm:px-8 lg:px-10">
                <WifiOff className="size-4 shrink-0" aria-hidden="true" />
                <p className="min-w-0 flex-1">
                    <span className="font-bold">Sin conexión.</span> Esta sección necesita internet;
                    Pedidos sigue funcionando.
                </p>
                <Link
                    href={OFFLINE_ORDERS_PATH}
                    className="inline-flex min-h-9 items-center rounded-lg bg-[#12234A] px-3 text-xs font-bold text-white"
                >
                    Ir a Pedidos
                </Link>
            </div>
        </div>
    )
}
