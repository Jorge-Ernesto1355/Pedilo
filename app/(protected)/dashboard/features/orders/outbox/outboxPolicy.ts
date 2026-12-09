import { ApiError } from '@/app/auth/lib/client/api-error'
import { RETRYABLE_STATUSES, newIdempotencyKey, retryDelayMs } from '@/src/lib/retry/retryPolicy'

// La espera entre reintentos vive en la política compartida (también la usan las consultas).
export { retryDelayMs }

/**
 * Qué hacer con una orden cuyo envío falló:
 * - `retry`: falla pasajera (sin red, tiempo agotado, servidor caído). Se reenvía sola con la
 *   misma llave de idempotencia, así que el servidor nunca la duplica.
 * - `auth`: la sesión venció. Se guarda y se envía al volver a iniciar sesión.
 * - `fix`: el servidor la rechazó por sus datos (producto agotado, premio ya usado…). Repetirla
 *   daría lo mismo: se guarda para corregirla sin capturarla de nuevo.
 */
export type OutboxFailureKind = 'retry' | 'auth' | 'fix'

export function classifyCreateFailure(error: unknown): OutboxFailureKind {
    if (!(error instanceof ApiError)) return 'retry'
    if (error.status === 401 || error.code === 'NOT_AUTHENTICATED') return 'auth'
    // Sin respuesta del servidor (red caída, CORS, tiempo agotado): no sabemos si se guardó.
    if (error.status === undefined) return 'retry'
    if (RETRYABLE_STATUSES.has(error.status) || error.status >= 500) return 'retry'
    return 'fix'
}

/**
 * Una orden que no entra tras 8 intentos o 2 minutos probablemente no es una falla pasajera
 * (p. ej. un error del servidor que se repite siempre con esa orden): además de seguir
 * reintentando, se ofrece corregirla y se reporta.
 */
export const STUCK_AFTER_ATTEMPTS = 8
export const STUCK_AFTER_MS = 2 * 60 * 1000

export function isStuck(entry: { attempts: number; createdAt: number }, now: number): boolean {
    if (entry.attempts === 0) return false
    return entry.attempts >= STUCK_AFTER_ATTEMPTS || now - entry.createdAt >= STUCK_AFTER_MS
}

/** Llave de idempotencia de una orden (ver `newIdempotencyKey`). */
export const newOrderKey = newIdempotencyKey

/** Espera `promise` como máximo `ms`; si no llega a tiempo resuelve `null`. */
export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => resolve(null), ms)
        promise.then(
            (value) => {
                clearTimeout(timer)
                resolve(value)
            },
            (error: unknown) => {
                clearTimeout(timer)
                reject(error)
            },
        )
    })
}
