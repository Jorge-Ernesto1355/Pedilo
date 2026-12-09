'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '@/store/authStore'
import type { Order } from '@/src/lib/api/order-types'
import { useConnectivity } from '@/src/lib/offline/useConnectivity'
import { inFlightOutboxOrders } from './outboxCache'
import { enqueueOrder, isSending, sendOutboxEntry, type EnqueueInput } from './orderOutboxEngine'
import { selectScopedEntries, useOrderOutboxStore, type OutboxEntry } from './orderOutboxStore'

/** Órdenes de la bandeja de esta cuenta y negocio. */
export function useScopedOutboxEntries(): OutboxEntry[] {
    const userId = useAuthStore((state) => state.user?.id)
    const businessId = useAuthStore((state) => state.user?.businessId)
    const entries = useOrderOutboxStore((state) => state.entries)
    return useMemo(
        () => selectScopedEntries(entries, userId, businessId),
        [entries, userId, businessId],
    )
}

/** Tarjetas temporales de las órdenes que el servidor aún no confirma. */
export function useOutboxPendingOrders(): Order[] {
    const entries = useScopedOutboxEntries()
    return useMemo(() => inFlightOutboxOrders(entries), [entries])
}

export function useEnqueueRestaurantOrder() {
    const client = useQueryClient()
    return useCallback(
        (input: EnqueueInput) => {
            void enqueueOrder(input, { client })
        },
        [client],
    )
}

/**
 * Abrir a corregir una orden que se estaba reintentando: se pausa para que no se envíen la
 * original y la corregida. Si se cierra sin enviar, vuelve a reintentarse.
 */
export function pauseOutboxEntry(id: string) {
    const store = useOrderOutboxStore.getState()
    const entry = store.entries[id]
    if (!entry || entry.status === 'failed') return
    store.patch(id, { status: 'paused' })
}

export function resumeOutboxEntry(id: string) {
    const store = useOrderOutboxStore.getState()
    if (store.entries[id]?.status !== 'paused') return
    store.patch(id, { status: 'waiting', nextAttemptAt: Date.now() })
}

export function useRetryOutboxEntry() {
    const client = useQueryClient()
    return useCallback(
        (id: string) => {
            const store = useOrderOutboxStore.getState()
            if (!store.entries[id]) return
            store.patch(id, { status: 'waiting', nextAttemptAt: Date.now() })
            void sendOutboxEntry(id, { client })
        },
        [client],
    )
}

/** Otra pestaña podría estar enviándola: se revisa cada tanto si dejó de hacerlo. */
const FOREIGN_SENDING_CHECK_MS = 5_000

/**
 * Motor de la bandeja (uno por pestaña, montado en el área protegida): reenvía las órdenes
 * pendientes cuando les toca, al volver la conexión y al regresar a la pestaña.
 */
export function useOrderOutboxRunner() {
    const client = useQueryClient()
    const hydrated = useOrderOutboxStore((state) => state.hydrated)
    const persistent = useOrderOutboxStore((state) => state.persistent)
    const entries = useScopedOutboxEntries()
    // Conexión real (no solo red): con el WiFi encendido pero sin internet no se insiste.
    const { online } = useConnectivity()
    const [tick, setTick] = useState(0)
    const draining = useRef(false)

    useEffect(() => {
        const store = useOrderOutboxStore.getState()
        if (!store.hydrated) store.hydrate()
        const onStorage = (event: StorageEvent) => {
            if (event.key) useOrderOutboxStore.getState().applyExternal(event.key, event.newValue)
        }
        window.addEventListener('storage', onStorage)
        return () => window.removeEventListener('storage', onStorage)
    }, [])

    // Con la página recién cargada la sesión es válida (el servidor la revisó): las órdenes que
    // esperaban a que se volviera a iniciar sesión se reenvían.
    const userId = useAuthStore((state) => state.user?.id)
    useEffect(() => {
        if (!hydrated || !userId) return
        const store = useOrderOutboxStore.getState()
        for (const entry of Object.values(store.entries)) {
            if (entry.userId === userId && entry.status === 'auth') {
                store.patch(entry.id, { status: 'waiting', nextAttemptAt: Date.now() })
            }
        }
    }, [hydrated, userId])

    // Al volver la conexión no se espera el turno de cada orden: se envían ya.
    const wasOnline = useRef(online)
    useEffect(() => {
        const cameBack = online && !wasOnline.current
        wasOnline.current = online
        if (!cameBack) return
        const store = useOrderOutboxStore.getState()
        for (const entry of Object.values(store.entries)) {
            if (entry.status === 'waiting') store.patch(entry.id, { nextAttemptAt: Date.now() })
        }
    }, [online])

    useEffect(() => {
        const wake = () => setTick((value) => value + 1)
        const onVisible = () => {
            if (document.visibilityState === 'visible') wake()
        }
        window.addEventListener('focus', wake)
        document.addEventListener('visibilitychange', onVisible)
        return () => {
            window.removeEventListener('focus', wake)
            document.removeEventListener('visibilitychange', onVisible)
        }
    }, [])

    useEffect(() => {
        if (!hydrated) return
        const now = Date.now()
        let nextWake = Number.POSITIVE_INFINITY
        const due: string[] = []
        for (const entry of entries) {
            const sendingHere = isSending(entry.id)
            if (entry.status === 'sending') {
                if (sendingHere) continue
                // Marcada "enviando" por otra pestaña: el candado dice si sigue en ello.
                void sendOutboxEntry(entry.id, { client })
                nextWake = Math.min(nextWake, now + FOREIGN_SENDING_CHECK_MS)
                continue
            }
            if (entry.status !== 'waiting') continue
            // Sin conexión solo se intenta la primera vez (así queda registrado el fallo).
            if (!online && entry.attempts > 0) continue
            // El envío que acaba de fallar puede seguir cerrándose: siempre queda una alarma
            // puesta para su próximo turno, nunca se queda esperando para siempre.
            if (entry.nextAttemptAt <= now && !sendingHere) {
                due.push(entry.id)
            } else {
                nextWake = Math.min(nextWake, Math.max(entry.nextAttemptAt, now + 250))
            }
        }
        // Una a la vez y de la más vieja a la más nueva (`entries` ya viene así): al volver la
        // conexión, los números oficiales quedan en el orden en que se tomaron las órdenes.
        if (due.length > 0 && !draining.current) {
            draining.current = true
            void (async () => {
                try {
                    for (const id of due) await sendOutboxEntry(id, { client })
                } finally {
                    draining.current = false
                    setTick((value) => value + 1)
                }
            })()
        }
        if (!Number.isFinite(nextWake)) return
        const timer = window.setTimeout(
            () => setTick((value) => value + 1),
            Math.max(250, nextWake - now),
        )
        return () => window.clearTimeout(timer)
    }, [client, entries, hydrated, online, tick])

    // Si el navegador no deja guardar, cerrar la pestaña perdería las órdenes sin enviar.
    const unsent = entries.some((entry) => entry.status !== 'failed')
    useEffect(() => {
        if (persistent || !unsent) return
        const onBeforeUnload = (event: BeforeUnloadEvent) => {
            event.preventDefault()
            event.returnValue = ''
        }
        window.addEventListener('beforeunload', onBeforeUnload)
        return () => window.removeEventListener('beforeunload', onBeforeUnload)
    }, [persistent, unsent])

    return { online }
}
