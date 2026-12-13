import { QueryClient } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// La comanda sin internet: detectar que de verdad no hay conexión (no solo red), guardar lo que
// «Nueva orden» necesita y mostrar el número temporal de lo que espera conexión.

const store = vi.hoisted(() => new Map<string, unknown>())
vi.mock('@/src/lib/offline/offlineDb', () => ({
    offlineGet: vi.fn(async (key: string) => store.get(key)),
    offlineSet: vi.fn(async (key: string, value: unknown) => {
        store.set(key, structuredClone(value))
    }),
    offlineClear: vi.fn(async () => store.clear()),
}))

import {
    __testing,
    getConnectivity,
    isOnline,
    reportNetworkFailure,
    reportServerResponse,
} from '@/src/lib/offline/connectivity'
import {
    PERSISTED_MAX_AGE_MS,
    persistedQueriesKey,
    restorePersistedQueries,
    savePersistedQueries,
    shouldPersistQuery,
} from '@/src/lib/offline/queryPersistence'
import { orderNumberLabel } from '@/app/(protected)/dashboard/features/orders/orderDisplay'

const USER = 'user-1'
const BUSINESS = 'business-1'

describe('conexión real', () => {
    beforeEach(() => {
        vi.useFakeTimers()
        __testing.reset()
    })
    afterEach(() => {
        vi.unstubAllGlobals()
        vi.useRealTimers()
        __testing.reset()
    })

    it('una petición sin respuesta no basta: se confirma con la prueba antes de declararse sin conexión', async () => {
        const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }))
        vi.stubGlobal('fetch', fetchMock)

        reportNetworkFailure()
        await vi.runOnlyPendingTimersAsync()

        expect(fetchMock).toHaveBeenCalledTimes(1)
        expect(isOnline(getConnectivity())).toBe(true)
    })

    it('si la prueba falla queda sin conexión y sigue probando hasta que vuelve', async () => {
        const fetchMock = vi
            .fn()
            .mockRejectedValueOnce(new TypeError('Failed to fetch'))
            .mockRejectedValueOnce(new TypeError('Failed to fetch'))
            .mockResolvedValue(new Response(null, { status: 200 }))
        vi.stubGlobal('fetch', fetchMock)

        reportNetworkFailure()
        await vi.advanceTimersByTimeAsync(0)
        expect(isOnline(getConnectivity())).toBe(false)
        expect(getConnectivity().offlineSince).not.toBeNull()

        await vi.advanceTimersByTimeAsync(8_000)
        expect(isOnline(getConnectivity())).toBe(false)
        await vi.advanceTimersByTimeAsync(8_000)
        expect(isOnline(getConnectivity())).toBe(true)
        expect(getConnectivity().offlineSince).toBeNull()
        expect(fetchMock).toHaveBeenCalledTimes(3)
    })

    it('cualquier respuesta del servidor confirma que volvió la conexión', async () => {
        vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
        reportNetworkFailure()
        await vi.advanceTimersByTimeAsync(0)
        expect(isOnline(getConnectivity())).toBe(false)

        reportServerResponse()

        expect(isOnline(getConnectivity())).toBe(true)
    })

    it('la prueba no espera más de 5 s a un servidor que no contesta', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn(
                (_url: string, init: RequestInit) =>
                    new Promise((_resolve, reject) => {
                        init.signal?.addEventListener('abort', () =>
                            reject(new DOMException('aborted', 'AbortError')),
                        )
                    }),
            ),
        )
        reportNetworkFailure()
        await vi.advanceTimersByTimeAsync(5_000)

        expect(isOnline(getConnectivity())).toBe(false)
    })
})

describe('lo que se guarda para capturar sin internet', () => {
    beforeEach(() => store.clear())

    it('solo catálogo, «Lo más pedido» y recetas del negocio activo', () => {
        expect(shouldPersistQuery(['restaurant-order-catalog', BUSINESS], BUSINESS)).toBe(true)
        expect(shouldPersistQuery(['new-order-most-ordered', BUSINESS], BUSINESS)).toBe(true)
        expect(
            shouldPersistQuery(['inventory', BUSINESS, 'recipe', 'products', 'p1'], BUSINESS),
        ).toBe(true)
        expect(shouldPersistQuery(['restaurant-order-catalog', 'otro'], BUSINESS)).toBe(false)
        expect(shouldPersistQuery(['inventory', BUSINESS, 'ingredients', {}], BUSINESS)).toBe(false)
        expect(shouldPersistQuery(['orders', BUSINESS, {}], BUSINESS)).toBe(false)
        expect(shouldPersistQuery(['customers', BUSINESS], BUSINESS)).toBe(false)
    })

    it('se guarda y se recupera en otra carga de la página', async () => {
        const before = new QueryClient()
        before.setQueryData(['restaurant-order-catalog', BUSINESS], { menus: [{ id: 'm1' }] })
        before.setQueryData(['inventory', BUSINESS, 'recipe', 'products', 'p1'], { lines: [] })
        before.setQueryData(['customers', BUSINESS], { customers: [{ phone: '555' }] })
        await savePersistedQueries(before, USER, BUSINESS)

        const after = new QueryClient()
        const restored = await restorePersistedQueries(after, USER, BUSINESS)

        expect(restored).toBe(2)
        expect(after.getQueryData(['restaurant-order-catalog', BUSINESS])).toEqual({
            menus: [{ id: 'm1' }],
        })
        expect(after.getQueryData(['customers', BUSINESS])).toBeUndefined()
    })

    it('lo que ya está en memoria y es más nuevo no se reemplaza', async () => {
        const before = new QueryClient()
        before.setQueryData(['restaurant-order-catalog', BUSINESS], { version: 'vieja' })
        await savePersistedQueries(before, USER, BUSINESS)

        const after = new QueryClient()
        after.setQueryData(['restaurant-order-catalog', BUSINESS], { version: 'nueva' })
        await restorePersistedQueries(after, USER, BUSINESS)

        expect(after.getQueryData(['restaurant-order-catalog', BUSINESS])).toEqual({
            version: 'nueva',
        })
    })

    it('ignora una copia de otra cuenta o demasiado vieja', async () => {
        const before = new QueryClient()
        before.setQueryData(['restaurant-order-catalog', BUSINESS], { menus: [] })
        await savePersistedQueries(before, USER, BUSINESS, 1_000)

        expect(await restorePersistedQueries(new QueryClient(), 'otra-cuenta', BUSINESS)).toBe(0)
        expect(
            await restorePersistedQueries(
                new QueryClient(),
                USER,
                BUSINESS,
                1_000 + PERSISTED_MAX_AGE_MS + 1,
            ),
        ).toBe(0)
        expect(store.has(persistedQueriesKey(USER, BUSINESS))).toBe(true)
    })
})

describe('número de pedido en la comanda', () => {
    it('oficial, temporal mientras espera conexión, o "#…" mientras se guarda', () => {
        expect(orderNumberLabel({ orderNumber: 47 })).toBe('#047')
        expect(
            orderNumberLabel({ orderNumber: 0, provisionalNumber: 3, creationState: 'uncertain' }),
        ).toBe('T-3')
        expect(
            orderNumberLabel({ orderNumber: 0, provisionalNumber: 3, creationState: 'pending' }),
        ).toBe('#…')
        expect(orderNumberLabel({ orderNumber: 0 })).toBe('#…')
        expect(
            orderNumberLabel({ orderNumber: 52, provisionalNumber: 3, creationState: 'uncertain' }),
        ).toBe('#052')
    })
})
