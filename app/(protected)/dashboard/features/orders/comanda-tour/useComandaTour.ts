'use client'

import { useCallback, useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '@/store/authStore'
import { useConnectivity } from '@/src/lib/offline/useConnectivity'
import {
    COMANDA_TOUR_VERSION,
    getComandaTourVersion,
    saveComandaTourVersion,
} from './comandaTourApi'

/** Espera antes de abrir: deja que la Comanda se pinte primero. */
const START_DELAY_MS = 600
/** Si hay otro modal abierto (nueva orden, detalle…), vuelve a intentarlo después. */
const RETRY_START_MS = 800
/** Reintentos del guardado en segundo plano. */
export const SAVE_RETRY_DELAYS_MS = [1_500, 5_000]
/** Otro diálogo modal que no es el recorrido. */
const OTHER_MODAL = '[aria-modal="true"]:not([data-comanda-tour])'

export const comandaTourQueryKey = (userId: string) => ['account', 'tours', userId] as const

/**
 * Usuarios para los que el recorrido ya se abrió en esta pestaña. Vive fuera de React: un doble
 * montaje (StrictMode en desarrollo, volver a la Comanda) no lo abre dos veces.
 */
const openedThisSession = new Set<string>()

/** Solo para pruebas. */
export function resetComandaTourSession() {
    openedThisSession.clear()
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function saveWithRetries(version: number) {
    for (let attempt = 0; ; attempt += 1) {
        try {
            await saveComandaTourVersion(version)
            return true
        } catch {
            const delay = SAVE_RETRY_DELAYS_MS[attempt]
            if (delay === undefined) return false
            await wait(delay)
        }
    }
}

/**
 * Decide si se muestra el recorrido de la Comanda y lo cierra guardando la versión. El avance
 * vive en la base de datos (por usuario), así que no reaparece en otro dispositivo.
 */
export function useComandaTour() {
    const queryClient = useQueryClient()
    const userId = useAuthStore((state) => state.user?.id ?? null)
    const { online } = useConnectivity()
    const [open, setOpen] = useState(false)
    // Ya se cerró en esta visita: aunque el guardado falle, no se vuelve a abrir hasta la próxima.
    const [closedHere, setClosedHere] = useState(false)

    const progress = useQuery({
        queryKey: comandaTourQueryKey(userId ?? 'anonymous'),
        queryFn: getComandaTourVersion,
        enabled: Boolean(userId) && online,
        staleTime: Number.POSITIVE_INFINITY,
        gcTime: Number.POSITIVE_INFINITY,
        retry: 1,
    })

    const pending =
        Boolean(userId) &&
        !closedHere &&
        progress.isSuccess &&
        (progress.data ?? 0) < COMANDA_TOUR_VERSION &&
        !openedThisSession.has(userId as string)

    useEffect(() => {
        if (!pending || !userId) return
        let timer: number | undefined
        const tryStart = () => {
            if (openedThisSession.has(userId)) return
            if (document.querySelector(OTHER_MODAL)) {
                timer = window.setTimeout(tryStart, RETRY_START_MS)
                return
            }
            openedThisSession.add(userId)
            setOpen(true)
        }
        timer = window.setTimeout(tryStart, START_DELAY_MS)
        return () => window.clearTimeout(timer)
    }, [pending, userId])

    /** Saltar todo, terminar, la X o Escape: se cierra ya y se guarda en segundo plano. */
    const finish = useCallback(() => {
        setOpen(false)
        setClosedHere(true)
        if (!userId) return
        const key = comandaTourQueryKey(userId)
        const previous = queryClient.getQueryData<number | null>(key) ?? null
        queryClient.setQueryData(key, COMANDA_TOUR_VERSION)
        void saveWithRetries(COMANDA_TOUR_VERSION).then((saved) => {
            if (saved) return
            // No se pudo guardar: que vuelva a aparecer en la siguiente visita a la Comanda.
            openedThisSession.delete(userId)
            queryClient.setQueryData(key, previous)
        })
    }, [queryClient, userId])

    return { open, finish }
}
