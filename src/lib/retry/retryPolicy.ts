import { ApiError } from '@/app/auth/lib/client/api-error'
import { isAxiosError } from '@/src/lib/api/client'

/**
 * Política de reintentos de Pedilo. Nació en la bandeja de salida de pedidos (una orden que no
 * entra se reenvía sola) y la comparten todas las consultas del panel: una falla pasajera se
 * reintenta sola con esperas crecientes; una que no mejora repitiendo se muestra de inmediato.
 */

/** Respuestas que pueden salir bien si se repite la petición. */
export const RETRYABLE_STATUSES: ReadonlySet<number> = new Set([408, 425, 429, 500, 502, 503, 504])

function statusOf(error: unknown): number | undefined {
    if (error instanceof ApiError) return error.status
    if (isAxiosError(error)) return error.response?.status
    if (error && typeof error === 'object' && typeof (error as { status?: unknown }).status === 'number')
        return (error as { status: number }).status
    return undefined
}

/**
 * ¿Vale la pena repetir? Sí ante red caída, tiempo agotado o servidor con problemas. No ante
 * sesión vencida, permisos, datos inválidos o algo que no existe: repetir daría lo mismo.
 */
export function isTransientError(error: unknown): boolean {
    if (error instanceof ApiError && error.code === 'NOT_AUTHENTICATED') return false
    const status = statusOf(error)
    // Sin respuesta del servidor (sin red, CORS, tiempo agotado) o un error de programa.
    if (status === undefined) return true
    return RETRYABLE_STATUSES.has(status) || status >= 500
}

const BASE_DELAY_MS = 1_000
const MAX_DELAY_MS = 30_000

/**
 * Espera antes del reintento número `attempt` (1 = primer reintento): 1 s, 2 s, 4 s… hasta
 * 30 s, con variación aleatoria para que varias tarjetas (o pestañas) no reintenten a la vez.
 */
export function retryDelayMs(attempt: number, random: () => number = Math.random): number {
    const exponential = Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** Math.max(0, attempt - 1))
    return Math.round(exponential * (0.5 + random() * 0.5))
}

/**
 * Consultas: reintentos automáticos antes de mostrar el error (1 s, 2 s, 4 s y 8 s, unos
 * 8-15 s en total). Mientras tanto la tarjeta sigue cargando; el usuario no tiene que hacer nada.
 */
export const QUERY_AUTO_RETRIES = 4

/** `retry` de TanStack Query: `failureCount` empieza en 0 en la primera falla. */
export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
    return failureCount < QUERY_AUTO_RETRIES && isTransientError(error)
}

/** `retryDelay` de TanStack Query. */
export function queryRetryDelay(failureCount: number): number {
    return retryDelayMs(failureCount + 1)
}

/**
 * Cuando el error ya se mostró, se sigue intentando en segundo plano cada vez más espaciado:
 * 15 s, 30 s y luego cada minuto.
 */
export function recoveryDelayMs(round: number): number {
    return Math.min(60_000, 15_000 * 2 ** Math.max(0, round))
}

/**
 * Repite `run` ante fallas pasajeras (esperas de 1 s, 2 s, 4 s…) y deja pasar de inmediato las
 * que no mejoran repitiendo. Solo para operaciones que no se duplican al repetirse: una lectura,
 * un cambio idempotente o un envío con llave de idempotencia.
 */
export async function retryTransient<T>(
    run: () => Promise<T>,
    {
        retries = QUERY_AUTO_RETRIES,
        onRetry,
        wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
    }: {
        retries?: number
        /** Antes de cada reintento (1 = primero). */
        onRetry?: (attempt: number, error: unknown) => void
        wait?: (ms: number) => Promise<void>
    } = {},
): Promise<T> {
    for (let attempt = 0; ; attempt += 1) {
        try {
            return await run()
        } catch (error) {
            if (attempt >= retries || !isTransientError(error)) throw error
            onRetry?.(attempt + 1, error)
            await wait(retryDelayMs(attempt + 1))
        }
    }
}

/**
 * Llave de idempotencia: 32 caracteres hex al azar. `crypto.randomUUID` solo existe en
 * contextos seguros (https o localhost); `getRandomValues` existe en todos.
 */
export function newIdempotencyKey(): string {
    const bytes = new Uint8Array(16)
    crypto.getRandomValues(bytes)
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}
