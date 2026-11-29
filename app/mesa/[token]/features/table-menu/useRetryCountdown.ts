'use client'

import { useCallback, useEffect, useState } from 'react'
import { ApiError } from '@/app/auth/lib/client/api-error'

/** Segundos de espera que manda el servidor en un 429 (details.retryAfterSeconds). */
export function retryAfterSeconds(error: unknown): number | null {
    if (!(error instanceof ApiError) || error.status !== 429) return null
    const value = (error.details as { retryAfterSeconds?: unknown } | undefined)?.retryAfterSeconds
    return typeof value === 'number' && value > 0 ? Math.ceil(value) : 60
}

/** Texto corto de la espera: "45 s", "4 min 10 s". */
export function formatWait(seconds: number) {
    if (seconds < 60) return `${seconds} s`
    const minutes = Math.floor(seconds / 60)
    const rest = seconds % 60
    return rest ? `${minutes} min ${rest} s` : `${minutes} min`
}

/**
 * Cuenta regresiva después de un 429: el botón queda deshabilitado y muestra cuánto falta.
 * La hora la marca el servidor (Retry-After); aquí solo se cuenta hacia atrás.
 */
export function useRetryCountdown() {
    const [until, setUntil] = useState(0)
    const [now, setNow] = useState(() => Date.now())
    const remaining = Math.max(0, Math.ceil((until - now) / 1000))

    useEffect(() => {
        if (until <= Date.now()) return
        const timer = window.setInterval(() => {
            const current = Date.now()
            setNow(current)
            if (current >= until) window.clearInterval(timer)
        }, 1000)
        return () => window.clearInterval(timer)
    }, [until])

    /** Devuelve true si el error era un 429 (y arranca la cuenta). */
    const startFrom = useCallback((error: unknown) => {
        const seconds = retryAfterSeconds(error)
        if (seconds === null) return false
        const start = Date.now()
        setNow(start)
        setUntil(start + seconds * 1000)
        return true
    }, [])

    return { remaining, waiting: remaining > 0, startFrom }
}
