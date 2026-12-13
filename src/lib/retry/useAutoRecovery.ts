'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { recoveryDelayMs } from './retryPolicy'

export type AutoRecovery = {
    /** Hay un intento en curso (automático o manual). */
    retrying: boolean
    /** Segundos para el próximo intento automático; `null` sin reintento automático. */
    secondsLeft: number | null
    /** Espera total del intento actual, para dibujar el avance. */
    totalSeconds: number
    /** Reintentar ya (botón). */
    retryNow: () => void
}

/**
 * Un error que ya se mostró sigue intentando recuperarse solo: 15 s, 30 s y luego cada minuto,
 * solo con la pestaña visible. `onRetry` puede devolver una promesa (p. ej. `query.refetch()`):
 * mientras no termina, el intento sigue en curso.
 */
export function useAutoRecovery(onRetry?: () => unknown): AutoRecovery {
    const [retrying, setRetrying] = useState(false)
    const [round, setRound] = useState(0)
    const [deadline, setDeadline] = useState<number | null>(null)
    const [now, setNow] = useState(0)
    const onRetryRef = useRef(onRetry)
    const runningRef = useRef(false)
    const roundRef = useRef(0)

    useEffect(() => {
        onRetryRef.current = onRetry
    }, [onRetry])

    const run = useCallback(async () => {
        const retry = onRetryRef.current
        if (!retry || runningRef.current) return
        runningRef.current = true
        setRetrying(true)
        try {
            await retry()
        } catch {
            // El error lo muestra la tarjeta; aquí solo se agenda el siguiente intento.
        } finally {
            runningRef.current = false
            setRetrying(false)
            roundRef.current += 1
            setRound(roundRef.current)
            setDeadline(Date.now() + recoveryDelayMs(roundRef.current))
        }
    }, [])

    const enabled = Boolean(onRetry)
    useEffect(() => {
        if (!enabled) return
        const tick = () => {
            const at = Date.now()
            setNow(at)
            setDeadline((current) => current ?? at + recoveryDelayMs(0))
        }
        const first = window.setTimeout(tick, 0)
        const timer = window.setInterval(tick, 1_000)
        return () => {
            window.clearTimeout(first)
            window.clearInterval(timer)
        }
    }, [enabled])

    useEffect(() => {
        if (!enabled || deadline === null || retrying || now < deadline) return
        // Con la pestaña oculta se espera: al volver, intenta de inmediato.
        if (typeof document !== 'undefined' && document.hidden) return
        void run()
    }, [deadline, enabled, now, retrying, run])

    const totalSeconds = Math.round(recoveryDelayMs(round) / 1000)
    const secondsLeft =
        !enabled || deadline === null || retrying
            ? null
            : Math.max(0, Math.ceil((deadline - now) / 1000))

    return { retrying, secondsLeft, totalSeconds, retryNow: () => void run() }
}
