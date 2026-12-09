import { describe, expect, it } from 'vitest'
import { ApiError } from '@/app/auth/lib/client/api-error'
import {
    QUERY_AUTO_RETRIES,
    isTransientError,
    queryRetryDelay,
    recoveryDelayMs,
    retryDelayMs,
    retryTransient,
    shouldRetryQuery,
} from '@/src/lib/retry/retryPolicy'
import { isFailing } from '@/src/lib/retry/queryFailure'

const apiError = (status?: number, code = 'X') => new ApiError({ message: 'x', code, status })

describe('política de reintentos', () => {
    it('reintenta fallas pasajeras: sin red, tiempo agotado, servidor caído', () => {
        expect(isTransientError(apiError(undefined))).toBe(true)
        expect(isTransientError(apiError(503))).toBe(true)
        expect(isTransientError(apiError(500))).toBe(true)
        expect(isTransientError(apiError(429))).toBe(true)
        expect(isTransientError(new TypeError('Failed to fetch'))).toBe(true)
    })

    it('no repite lo que daría lo mismo: sesión, permisos, datos, no existe', () => {
        expect(isTransientError(apiError(401))).toBe(false)
        expect(isTransientError(apiError(403))).toBe(false)
        expect(isTransientError(apiError(404))).toBe(false)
        expect(isTransientError(apiError(400))).toBe(false)
        expect(isTransientError(apiError(undefined, 'NOT_AUTHENTICATED'))).toBe(false)
    })

    it(`hace ${QUERY_AUTO_RETRIES} reintentos automáticos antes de mostrar el error`, () => {
        const error = apiError(503)
        const attempts = Array.from({ length: 10 }, (_, i) => shouldRetryQuery(i, error))
        expect(attempts.filter(Boolean)).toHaveLength(QUERY_AUTO_RETRIES)
        expect(shouldRetryQuery(0, apiError(404))).toBe(false)
    })

    it('espera cada vez más, con tope y variación', () => {
        expect(retryDelayMs(1, () => 1)).toBe(1_000)
        expect(retryDelayMs(3, () => 1)).toBe(4_000)
        expect(retryDelayMs(20, () => 1)).toBe(30_000)
        expect(retryDelayMs(1, () => 0)).toBe(500)
        expect(queryRetryDelay(0)).toBeLessThanOrEqual(1_000)
    })

    it('ya con el error visible sigue intentando: 15 s, 30 s y luego cada minuto', () => {
        expect([0, 1, 2, 5].map(recoveryDelayMs)).toEqual([15_000, 30_000, 60_000, 60_000])
    })
})

describe('isFailing', () => {
    it('mantiene el error mientras se reintenta y lo suelta al llegar datos', () => {
        const base = { isError: false, isFetching: false, errorUpdatedAt: 0, dataUpdatedAt: 0 }
        expect(isFailing({ ...base, isError: true, errorUpdatedAt: 5 })).toBe(true)
        expect(isFailing({ ...base, isFetching: true, errorUpdatedAt: 5 })).toBe(true)
        expect(isFailing({ ...base, isFetching: true, errorUpdatedAt: 5, dataUpdatedAt: 9 })).toBe(false)
        expect(isFailing({ ...base, isFetching: true })).toBe(false)
        expect(isFailing({ ...base, errorUpdatedAt: 5, dataUpdatedAt: 9 })).toBe(false)
    })
})

describe('retryTransient', () => {
    const noWait = () => Promise.resolve()

    it('repite una falla pasajera hasta que sale bien', async () => {
        let calls = 0
        const retries: number[] = []
        const result = await retryTransient(
            async () => {
                calls += 1
                if (calls < 3) throw apiError(503)
                return 'ok'
            },
            { wait: noWait, onRetry: (attempt) => retries.push(attempt) },
        )
        expect(result).toBe('ok')
        expect(retries).toEqual([1, 2])
    })

    it('no repite lo que daría lo mismo', async () => {
        let calls = 0
        await expect(
            retryTransient(
                async () => {
                    calls += 1
                    throw apiError(409)
                },
                { wait: noWait },
            ),
        ).rejects.toMatchObject({ status: 409 })
        expect(calls).toBe(1)
    })

    it(`se rinde después de ${QUERY_AUTO_RETRIES} reintentos`, async () => {
        let calls = 0
        await expect(
            retryTransient(
                async () => {
                    calls += 1
                    throw apiError(undefined)
                },
                { wait: noWait },
            ),
        ).rejects.toBeDefined()
        expect(calls).toBe(QUERY_AUTO_RETRIES + 1)
    })
})
