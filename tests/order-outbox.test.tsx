import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/app/auth/lib/client/api-error'
import type { Order, OrdersResponse } from '@/src/lib/api/order-types'
import { useAuthStore } from '@/store/authStore'
import {
    STUCK_AFTER_MS,
    classifyCreateFailure,
    isStuck,
    newOrderKey,
    retryDelayMs,
    withTimeout,
} from '@/app/(protected)/dashboard/features/orders/outbox/outboxPolicy'
import {
    OUTBOX_STORAGE_PREFIX,
    useOrderOutboxStore,
    type OrderDraft,
    type OutboxEntry,
} from '@/app/(protected)/dashboard/features/orders/outbox/orderOutboxStore'
import {
    enqueueOrder,
    sendOutboxEntry,
} from '@/app/(protected)/dashboard/features/orders/outbox/orderOutboxEngine'
import {
    inFlightOutboxOrders,
    mergeOutboxIntoList,
} from '@/app/(protected)/dashboard/features/orders/outbox/outboxCache'
import {
    DRAFT_TTL_MS,
    clearOrderDraft,
    loadOrderDraft,
    orderDraftKey,
    saveOrderDraft,
} from '@/app/(protected)/dashboard/features/orders/outbox/orderDraftStorage'

// "Nueva orden" tolerante a fallos: la orden se guarda antes de enviarse, se reintenta sola
// sin duplicarse y, si el servidor la rechaza, se corrige sin capturarla de nuevo.

const notifyMock = vi.hoisted(() => ({
    error: vi.fn(),
    warning: vi.fn(),
    success: vi.fn(),
    info: vi.fn(),
}))
vi.mock('@/src/lib/notifications/notify', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@/src/lib/notifications/notify')>()),
    notify: notifyMock,
}))
const sentryMock = vi.hoisted(() => ({ captureMessage: vi.fn() }))
vi.mock('@sentry/nextjs', () => sentryMock)
const createRestaurantOrderMock = vi.hoisted(() => vi.fn())
vi.mock('@/src/lib/api/orderApi', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@/src/lib/api/orderApi')>()),
    createRestaurantOrder: createRestaurantOrderMock,
}))

const USER = 'user-1'
const BUSINESS = 'business-1'
const T0 = new Date('2026-11-29T18:00:00.000Z').getTime()

function draft(overrides: Partial<OrderDraft> = {}): OrderDraft {
    return {
        lines: [
            {
                key: 'taco',
                product: {
                    id: 'taco',
                    businessId: BUSINESS,
                    categoryId: 'c1',
                    name: 'Taco de asada',
                    price: 30,
                    imageUrl: null,
                    sortOrder: 0,
                    isAvailable: true,
                } as OrderDraft['lines'][number]['product'],
                quantity: 2,
                selections: [],
                unitPrice: 30,
            },
        ],
        customerName: 'Ana',
        customerPhone: '',
        notes: '',
        fulfillmentType: 'DINE_IN',
        loyaltyRewardId: null,
        ...overrides,
    }
}

function optimistic(id: string, overrides: Partial<Order> = {}): Order {
    return {
        id: `optimistic-${id}`,
        businessId: BUSINESS,
        orderNumber: 0,
        status: 'PENDING',
        source: 'RESTAURANT',
        customerId: null,
        subtotal: 60,
        total: 60,
        customerName: 'Ana',
        customerPhone: null,
        notes: null,
        fulfillmentType: 'DINE_IN',
        items: [],
        statusHistory: [{ status: 'PENDING', createdAt: new Date(T0).toISOString() }],
        createdAt: new Date(T0).toISOString(),
        creationState: 'pending',
        ...overrides,
    }
}

function persisted(overrides: Partial<Order> = {}): Order {
    return optimistic('x', {
        id: 'order-47',
        orderNumber: 47,
        creationState: undefined,
        ...overrides,
    })
}

function input(id = newOrderKey()) {
    return {
        id,
        userId: USER,
        businessId: BUSINESS,
        payload: {
            fulfillmentType: 'DINE_IN' as const,
            items: [{ productId: 'taco', quantity: 2 }],
        },
        optimisticOrder: optimistic(id),
        draft: draft(),
    }
}

function entry(overrides: Partial<OutboxEntry> = {}): OutboxEntry {
    const base = input(overrides.id ?? newOrderKey())
    return {
        ...base,
        status: 'waiting',
        attempts: 0,
        nextAttemptAt: T0,
        lastError: null,
        createdAt: T0,
        ...overrides,
    }
}

const emptyList: OrdersResponse = { orders: [], page: 1, limit: 20, total: 0 }

beforeEach(() => {
    window.localStorage.clear()
    useOrderOutboxStore.setState({ entries: {}, hydrated: true, persistent: true })
    useAuthStore.setState({
        user: { id: USER, name: 'Dueña', email: 'd@pedilo.test', businessId: BUSINESS },
    })
})

afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
})

describe('qué hacer con cada falla', () => {
    it('reintenta lo pasajero: sin red, tiempo agotado, saturación y servidor caído', () => {
        expect(classifyCreateFailure(new ApiError({ message: 'sin red' }))).toBe('retry')
        for (const status of [408, 429, 500, 502, 503, 504]) {
            expect(classifyCreateFailure(new ApiError({ message: 'x', status }))).toBe('retry')
        }
        expect(classifyCreateFailure(new Error('raro'))).toBe('retry')
    })

    it('espera a la sesión con un 401 y manda a corregir los rechazos por datos', () => {
        expect(classifyCreateFailure(new ApiError({ message: 'x', status: 401 }))).toBe('auth')
        expect(
            classifyCreateFailure(new ApiError({ message: 'x', code: 'NOT_AUTHENTICATED' })),
        ).toBe('auth')
        for (const status of [400, 403, 404, 409, 422]) {
            expect(classifyCreateFailure(new ApiError({ message: 'x', status }))).toBe('fix')
        }
    })

    it('espera cada vez más entre reintentos, con variación y un tope de 30 s', () => {
        expect(retryDelayMs(1, () => 1)).toBe(1_000)
        expect(retryDelayMs(2, () => 1)).toBe(2_000)
        expect(retryDelayMs(4, () => 1)).toBe(8_000)
        expect(retryDelayMs(20, () => 1)).toBe(30_000)
        expect(retryDelayMs(1, () => 0)).toBe(500)
    })

    it('tras 8 intentos o 2 minutos sin entrar, la orden cuenta como atascada', () => {
        expect(isStuck({ attempts: 0, createdAt: T0 }, T0 + STUCK_AFTER_MS * 5)).toBe(false)
        expect(isStuck({ attempts: 7, createdAt: T0 }, T0 + 60_000)).toBe(false)
        expect(isStuck({ attempts: 8, createdAt: T0 }, T0 + 60_000)).toBe(true)
        expect(isStuck({ attempts: 2, createdAt: T0 }, T0 + STUCK_AFTER_MS)).toBe(true)
    })

    it('la llave de idempotencia cumple el formato que acepta el servidor y no se repite', () => {
        const keys = new Set(Array.from({ length: 50 }, newOrderKey))
        expect(keys.size).toBe(50)
        for (const key of keys) expect(key).toMatch(/^[A-Za-z0-9_-]{16,128}$/)
    })

    it('withTimeout no deja colgado a quien espera', async () => {
        vi.useFakeTimers()
        const never = new Promise<string>(() => {})
        const result = withTimeout(never, 4_000)
        vi.advanceTimersByTime(4_000)
        await expect(result).resolves.toBeNull()
        await expect(withTimeout(Promise.resolve('ok'), 4_000)).resolves.toBe('ok')
    })
})

describe('bandeja de envío', () => {
    it('guarda la orden en el dispositivo antes de enviarla', async () => {
        let release: (order: Order) => void = () => {}
        const send = vi.fn(() => new Promise<Order>((resolve) => (release = resolve)))
        const client = new QueryClient()
        const data = input()

        const pending = enqueueOrder(data, { client, send })

        const stored = window.localStorage.getItem(OUTBOX_STORAGE_PREFIX + data.id)
        expect(stored).not.toBeNull()
        expect(JSON.parse(stored!)).toMatchObject({ id: data.id, status: 'sending' })
        release(persisted())
        await expect(pending).resolves.toBe('sent')
        await waitFor(() => expect(useOrderOutboxStore.getState().entries[data.id]).toBeUndefined())
        expect(window.localStorage.getItem(OUTBOX_STORAGE_PREFIX + data.id)).toBeNull()
    })

    it('confirmada, entra a la lista cargada y sale de la bandeja', async () => {
        const client = new QueryClient()
        const params = { page: 1, limit: 20 }
        client.setQueryData(['orders', BUSINESS, params], emptyList)
        const send = vi.fn().mockResolvedValue(persisted())

        await enqueueOrder(input(), { client, send })

        const list = client.getQueryData<OrdersResponse>(['orders', BUSINESS, params])
        expect(list?.orders.map((order) => order.id)).toEqual(['order-47'])
        expect(list?.total).toBe(1)
        await waitFor(() => expect(Object.keys(useOrderOutboxStore.getState().entries)).toEqual([]))
    })

    it('una falla pasajera programa el reintento con la MISMA llave (no duplica)', async () => {
        vi.useFakeTimers({ now: T0 })
        const client = new QueryClient()
        const send = vi
            .fn()
            .mockRejectedValueOnce(new ApiError({ message: 'Servicio no disponible', status: 503 }))
            .mockResolvedValueOnce(persisted())
        const data = input()

        await expect(enqueueOrder(data, { client, send, now: () => T0 })).resolves.toBe('retry')

        const waiting = useOrderOutboxStore.getState().entries[data.id]
        expect(waiting).toMatchObject({ status: 'waiting', attempts: 1 })
        expect(waiting.nextAttemptAt).toBeGreaterThan(T0)
        expect(notifyMock.error).toHaveBeenCalledWith(
            expect.objectContaining({ title: 'No pudimos confirmar la orden' }),
        )

        await expect(sendOutboxEntry(data.id, { client, send })).resolves.toBe('sent')
        expect(send).toHaveBeenCalledTimes(2)
        expect(send.mock.calls[0][2]).toBe(data.id)
        expect(send.mock.calls[1][2]).toBe(data.id)
        expect(notifyMock.success).toHaveBeenCalledWith(
            expect.objectContaining({ title: 'Orden enviada' }),
        )
    })

    it('avisa una sola vez aunque fallen varios reintentos', async () => {
        const client = new QueryClient()
        const send = vi
            .fn()
            .mockRejectedValue(new ApiError({ message: 'Servicio no disponible', status: 503 }))
        const data = input()

        await enqueueOrder(data, { client, send })
        await sendOutboxEntry(data.id, { client, send })
        await sendOutboxEntry(data.id, { client, send })

        expect(useOrderOutboxStore.getState().entries[data.id].attempts).toBe(3)
        expect(notifyMock.error).toHaveBeenCalledTimes(1)
    })

    it('sin respuesta del servidor (sin internet) la guarda con número temporal, sin error', async () => {
        const client = new QueryClient()
        const send = vi.fn().mockRejectedValue(new ApiError({ message: 'sin red' }))
        const data = input()

        await enqueueOrder(data, { client, send })
        await sendOutboxEntry(data.id, { client, send })

        const saved = useOrderOutboxStore.getState().entries[data.id]
        expect(saved).toMatchObject({ status: 'waiting', attempts: 2 })
        expect(saved.optimisticOrder.provisionalNumber).toBe(1)
        expect(notifyMock.error).not.toHaveBeenCalled()
        expect(notifyMock.info).toHaveBeenCalledTimes(1)
        expect(notifyMock.info).toHaveBeenCalledWith(
            expect.objectContaining({ title: 'Orden T-1 guardada sin conexión' }),
        )
    })

    it('un rechazo por datos la conserva para corregirla (no se pierde lo capturado)', async () => {
        const client = new QueryClient()
        const send = vi.fn().mockRejectedValue(
            new ApiError({
                message: 'Algunos productos ya no están disponibles.',
                status: 422,
                code: 'INVALID_ORDER_ITEMS',
            }),
        )
        const data = input()

        await expect(enqueueOrder(data, { client, send })).resolves.toBe('fix')

        const failed = useOrderOutboxStore.getState().entries[data.id]
        expect(failed.status).toBe('failed')
        expect(failed.draft.lines).toHaveLength(1)
        expect(failed.lastError).toMatchObject({ status: 422, code: 'INVALID_ORDER_ITEMS' })
        expect(notifyMock.error).toHaveBeenCalledWith(
            expect.objectContaining({ title: 'No se pudo crear la orden' }),
        )
        // Una rechazada no se reenvía sola.
        await expect(sendOutboxEntry(data.id, { client, send })).resolves.toBe('skipped')
        expect(send).toHaveBeenCalledTimes(1)
    })

    it('con la sesión vencida espera a que se vuelva a iniciar sesión', async () => {
        const client = new QueryClient()
        const send = vi.fn().mockRejectedValue(new ApiError({ message: 'x', status: 401 }))
        const data = input()

        await expect(enqueueOrder(data, { client, send })).resolves.toBe('auth')

        expect(useOrderOutboxStore.getState().entries[data.id].status).toBe('auth')
        expect(notifyMock.warning).toHaveBeenCalledWith(
            expect.objectContaining({ title: 'Tu sesión expiró' }),
        )
    })

    it('atascada: avisa y reporta a Sentry una sola vez, sin datos del cliente', async () => {
        const client = new QueryClient()
        const send = vi
            .fn()
            .mockRejectedValue(new ApiError({ message: 'Error interno', status: 500 }))
        const stuckOne = entry({ attempts: 7, createdAt: T0 })
        useOrderOutboxStore.getState().put(stuckOne)

        await sendOutboxEntry(stuckOne.id, { client, send, now: () => T0 + 1_000 })
        await sendOutboxEntry(stuckOne.id, { client, send, now: () => T0 + 2_000 })

        const after = useOrderOutboxStore.getState().entries[stuckOne.id]
        expect(after).toMatchObject({ status: 'waiting', attempts: 9, stuckReported: true })
        expect(notifyMock.warning).toHaveBeenCalledTimes(1)
        expect(notifyMock.warning).toHaveBeenCalledWith(
            expect.objectContaining({ title: 'Una orden no logra enviarse' }),
        )
        expect(sentryMock.captureMessage).toHaveBeenCalledTimes(1)
        const [, context] = sentryMock.captureMessage.mock.calls[0]
        expect(context.tags).toMatchObject({ feature: 'order-outbox', http_status: '500' })
        expect(context.extra).toMatchObject({ attempts: 8, idempotencyKey: stuckOne.id })
        expect(JSON.stringify(context)).not.toContain('Ana')
    })

    it('en corrección no se envía; si llega un fallo durante el envío, sigue en pausa', async () => {
        const client = new QueryClient()
        const paused = entry({ status: 'paused', attempts: 8 })
        useOrderOutboxStore.getState().put(paused)
        const send = vi.fn()
        await expect(sendOutboxEntry(paused.id, { client, send })).resolves.toBe('skipped')
        expect(send).not.toHaveBeenCalled()

        let fail: (error: unknown) => void = () => {}
        const slow = vi.fn(() => new Promise<Order>((_, reject) => (fail = reject)))
        const waiting = entry({ attempts: 8 })
        useOrderOutboxStore.getState().put(waiting)
        const pending = sendOutboxEntry(waiting.id, { client, send: slow })
        useOrderOutboxStore.getState().patch(waiting.id, { status: 'paused' })
        fail(new ApiError({ message: 'x', status: 500 }))
        await pending
        expect(useOrderOutboxStore.getState().entries[waiting.id].status).toBe('paused')
    })

    it('al recargar, una orden que se estaba corrigiendo vuelve a reintentarse', () => {
        const paused = entry({ status: 'paused', attempts: 8, nextAttemptAt: T0 + 60_000 })
        window.localStorage.setItem(OUTBOX_STORAGE_PREFIX + paused.id, JSON.stringify(paused))
        useOrderOutboxStore.setState({ entries: {}, hydrated: false })
        useOrderOutboxStore.getState().hydrate()
        expect(useOrderOutboxStore.getState().entries[paused.id].status).toBe('waiting')
    })

    it('no la reenvía si otra pestaña ya la confirmó', async () => {
        const client = new QueryClient()
        const waiting = entry()
        useOrderOutboxStore.getState().put(waiting)
        // La otra pestaña la confirmó y borró su registro.
        window.localStorage.removeItem(OUTBOX_STORAGE_PREFIX + waiting.id)
        const send = vi.fn()

        await expect(sendOutboxEntry(waiting.id, { client, send })).resolves.toBe('skipped')
        expect(send).not.toHaveBeenCalled()
        expect(useOrderOutboxStore.getState().entries[waiting.id]).toBeUndefined()
    })

    it('al recargar, una orden que quedó "enviando" se reintenta', () => {
        const stuck = entry({ status: 'sending', nextAttemptAt: T0 + 60_000 })
        window.localStorage.setItem(OUTBOX_STORAGE_PREFIX + stuck.id, JSON.stringify(stuck))
        window.localStorage.setItem(OUTBOX_STORAGE_PREFIX + 'basura', '{no es json')
        useOrderOutboxStore.setState({ entries: {}, hydrated: false })

        useOrderOutboxStore.getState().hydrate()

        const restored = useOrderOutboxStore.getState().entries[stuck.id]
        expect(restored.status).toBe('waiting')
        expect(restored.nextAttemptAt).toBeLessThanOrEqual(Date.now())
        expect(Object.keys(useOrderOutboxStore.getState().entries)).toEqual([stuck.id])
    })

    it('se entera de lo que hace otra pestaña', () => {
        const other = entry()
        useOrderOutboxStore
            .getState()
            .applyExternal(OUTBOX_STORAGE_PREFIX + other.id, JSON.stringify(other))
        expect(useOrderOutboxStore.getState().entries[other.id]).toBeDefined()
        useOrderOutboxStore.getState().applyExternal(OUTBOX_STORAGE_PREFIX + other.id, null)
        expect(useOrderOutboxStore.getState().entries[other.id]).toBeUndefined()
    })

    it('si el navegador no deja guardar, sigue funcionando en memoria', () => {
        const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new DOMException('lleno', 'QuotaExceededError')
        })
        const waiting = entry()
        useOrderOutboxStore.getState().put(waiting)
        expect(useOrderOutboxStore.getState().entries[waiting.id]).toBeDefined()
        expect(useOrderOutboxStore.getState().persistent).toBe(false)
        setItem.mockRestore()
    })
})

describe('órdenes tomadas sin internet', () => {
    it('sin conexión no intenta enviarla: le pone número temporal y avisa que se guardó', async () => {
        const client = new QueryClient()
        const send = vi.fn()
        const first = input()
        const second = input()

        await expect(enqueueOrder(first, { client, send, online: () => false })).resolves.toBe(
            'skipped',
        )
        await enqueueOrder(second, { client, send, online: () => false })

        expect(send).not.toHaveBeenCalled()
        const entries = useOrderOutboxStore.getState().entries
        expect(entries[first.id].optimisticOrder.provisionalNumber).toBe(1)
        expect(entries[second.id].optimisticOrder.provisionalNumber).toBe(2)
        expect(entries[first.id]).toMatchObject({ status: 'waiting', attempts: 0 })
        expect(notifyMock.info).toHaveBeenCalledWith(
            expect.objectContaining({ title: 'Orden T-2 guardada sin conexión' }),
        )
    })

    it('el número temporal vuelve a empezar cada día', async () => {
        const { nextProvisionalNumber } =
            await import('@/app/(protected)/dashboard/features/orders/outbox/provisionalNumbers')
        const monday = new Date(2026, 11, 7, 22, 0)
        const tuesday = new Date(2026, 11, 8, 9, 0)
        expect(nextProvisionalNumber(BUSINESS, monday)).toBe(1)
        expect(nextProvisionalNumber(BUSINESS, monday)).toBe(2)
        expect(nextProvisionalNumber('otro-negocio', monday)).toBe(1)
        expect(nextProvisionalNumber(BUSINESS, tuesday)).toBe(1)
    })

    it('al enviarla tarde manda cuánto esperó, para que quede con la hora en que se tomó', async () => {
        const client = new QueryClient()
        const send = vi.fn().mockResolvedValue(persisted())
        const late = entry({ createdAt: T0 })
        useOrderOutboxStore.getState().put(late)

        await sendOutboxEntry(late.id, { client, send, now: () => T0 + 2 * 60 * 60 * 1000 })

        expect(send).toHaveBeenCalledWith(BUSINESS, late.payload, late.id, {
            ageMs: 2 * 60 * 60 * 1000,
        })
    })

    it('un envío normal no manda antigüedad', async () => {
        const client = new QueryClient()
        const send = vi.fn().mockResolvedValue(persisted())
        const fresh = entry({ createdAt: T0 })
        useOrderOutboxStore.getState().put(fresh)

        await sendOutboxEntry(fresh.id, { client, send, now: () => T0 + 5_000 })

        expect(send).toHaveBeenCalledWith(BUSINESS, fresh.payload, fresh.id, undefined)
    })

    it('confirmada, avisa con qué número oficial quedó la temporal', async () => {
        const client = new QueryClient()
        const send = vi.fn().mockResolvedValue(persisted())
        const offline = entry({ optimisticOrder: optimistic('t', { provisionalNumber: 3 }) })
        useOrderOutboxStore.getState().put(offline)

        await sendOutboxEntry(offline.id, { client, send })

        expect(notifyMock.success).toHaveBeenCalledWith(
            expect.objectContaining({
                description: 'La orden T-3 ya quedó guardada como #047.',
            }),
        )
    })

    it('horas sin internet no la marcan como atascada ni la reportan', async () => {
        const client = new QueryClient()
        const send = vi.fn().mockRejectedValue(new ApiError({ message: 'sin red' }))
        const waiting = entry({ attempts: 20, createdAt: T0 })
        useOrderOutboxStore.getState().put(waiting)

        await sendOutboxEntry(waiting.id, { client, send, now: () => T0 + 3 * 60 * 60 * 1000 })

        expect(useOrderOutboxStore.getState().entries[waiting.id].stuckReported).toBeUndefined()
        expect(notifyMock.warning).not.toHaveBeenCalled()
        expect(sentryMock.captureMessage).not.toHaveBeenCalled()
    })

    it('con órdenes anteriores en camino, la nueva espera su turno (números en orden)', async () => {
        const client = new QueryClient()
        const send = vi.fn().mockResolvedValue(persisted())
        useOrderOutboxStore.getState().put(entry({ attempts: 1 }))
        const next = input()

        await expect(enqueueOrder(next, { client, send, online: () => true })).resolves.toBe(
            'skipped',
        )

        expect(send).not.toHaveBeenCalled()
        expect(useOrderOutboxStore.getState().entries[next.id]).toMatchObject({
            status: 'waiting',
        })
    })
})

describe('tarjetas temporales en la lista', () => {
    it('se ven encima de lo del servidor aunque la lista se recargue', () => {
        const pending = inFlightOutboxOrders([entry({ attempts: 2 })])
        const merged = mergeOutboxIntoList(
            { ...emptyList, orders: [persisted()], total: 1 },
            { page: 1, limit: 20 },
            pending,
        )
        expect(merged.orders.map((order) => order.creationState)).toEqual(['uncertain', undefined])
        expect(merged.total).toBe(2)
    })

    it('el primer envío se ve como "Guardando", los reintentos como "Sin confirmar"', () => {
        const [first] = inFlightOutboxOrders([entry({ status: 'sending', attempts: 0 })])
        const [retrying] = inFlightOutboxOrders([entry({ status: 'waiting', attempts: 1 })])
        expect(first.creationState).toBe('pending')
        expect(retrying.creationState).toBe('uncertain')
    })

    it('la que espera turno detrás de otra se ve "Guardando"; la tomada sin internet, no', () => {
        const [queued] = inFlightOutboxOrders([entry({ status: 'waiting', attempts: 0 })])
        const offline = entry({ status: 'waiting', attempts: 0 })
        const [taken] = inFlightOutboxOrders([
            { ...offline, optimisticOrder: { ...offline.optimisticOrder, provisionalNumber: 2 } },
        ])
        const [paused] = inFlightOutboxOrders([entry({ status: 'paused', attempts: 0 })])
        expect(queued.creationState).toBe('pending')
        expect(taken.creationState).toBe('uncertain')
        expect(paused.creationState).toBe('uncertain')
    })

    it('respeta página, filtro y búsqueda; las rechazadas no se mezclan', () => {
        const pending = inFlightOutboxOrders([entry(), entry({ status: 'failed' })])
        expect(pending).toHaveLength(1)
        expect(mergeOutboxIntoList(emptyList, { page: 2, limit: 20 }, pending).orders).toEqual([])
        expect(
            mergeOutboxIntoList(emptyList, { page: 1, limit: 20, status: 'READY' }, pending).orders,
        ).toEqual([])
        expect(
            mergeOutboxIntoList(emptyList, { page: 1, limit: 20, search: 'ana' }, pending).orders,
        ).toHaveLength(1)
    })

    it('en la comanda agrupada también agrega su tarjeta', () => {
        const pending = inFlightOutboxOrders([entry()])
        const merged = mergeOutboxIntoList(
            { ...emptyList, entries: [] },
            { page: 1, limit: 20, groupTables: true },
            pending,
        )
        expect(merged.entries).toEqual([{ type: 'order', orderId: pending[0].id }])
    })
})

describe('borrador autoguardado', () => {
    it('separa cuenta, negocio y mesa', () => {
        expect(orderDraftKey(USER, BUSINESS, undefined)).not.toBe(
            orderDraftKey(USER, BUSINESS, 't1'),
        )
        expect(orderDraftKey(undefined, BUSINESS, undefined)).toBeNull()
    })

    it('recupera lo capturado y lo olvida al vencer o al limpiarlo', () => {
        const key = orderDraftKey(USER, BUSINESS, undefined)
        saveOrderDraft(key, draft(), T0)
        expect(loadOrderDraft(key, T0 + 1_000)?.customerName).toBe('Ana')
        expect(loadOrderDraft(key, T0 + DRAFT_TTL_MS + 1)).toBeNull()

        saveOrderDraft(key, draft(), T0)
        clearOrderDraft(key)
        expect(loadOrderDraft(key, T0)).toBeNull()
    })

    it('un carrito vacío no deja borrador', () => {
        const key = orderDraftKey(USER, BUSINESS, undefined)
        saveOrderDraft(key, draft(), T0)
        saveOrderDraft(key, draft({ lines: [] }), T0)
        expect(window.localStorage.getItem(key!)).toBeNull()
    })
})

describe('aviso "Órdenes sin enviar"', () => {
    async function renderRuntime() {
        const { OrderOutboxRuntime } =
            await import('@/app/(protected)/dashboard/features/orders/outbox/OrderOutboxRuntime')
        const client = new QueryClient()
        const wrapper = ({ children }: { children: ReactNode }) => (
            <QueryClientProvider client={client}>{children}</QueryClientProvider>
        )
        render(<OrderOutboxRuntime />, { wrapper })
    }

    it('no aparece en el primer envío (la tarjeta ya dice "Guardando")', async () => {
        createRestaurantOrderMock.mockReturnValue(new Promise(() => {}))
        useOrderOutboxStore.getState().put(entry({ status: 'waiting', attempts: 0 }))
        await renderRuntime()
        expect(screen.queryByLabelText('Órdenes sin enviar')).not.toBeInTheDocument()
    })

    it('muestra la rechazada abierta con "Corregir y enviar" y su motivo', async () => {
        useOrderOutboxStore.getState().put(
            entry({
                status: 'failed',
                attempts: 1,
                lastError: { status: 422, message: 'El premio ya se usó.' },
            }),
        )
        await renderRuntime()
        expect(screen.getByText('1 orden sin enviar')).toBeInTheDocument()
        expect(screen.getByText('No se pudo crear: El premio ya se usó.')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: /corregir y enviar/i })).toBeInTheDocument()
    })

    it('con la sesión de nuevo activa reenvía sola la orden que la esperaba', async () => {
        createRestaurantOrderMock.mockResolvedValue(persisted())
        useOrderOutboxStore
            .getState()
            .put(entry({ status: 'auth', attempts: 1, nextAttemptAt: Date.now() + 60_000 }))
        await renderRuntime()
        await waitFor(() => expect(createRestaurantOrderMock).toHaveBeenCalled())
        expect(createRestaurantOrderMock.mock.calls[0][2]).toMatch(/^[a-f0-9]{32}$/)
        await waitFor(() =>
            expect(screen.queryByLabelText('Órdenes sin enviar')).not.toBeInTheDocument(),
        )
    })

    it('"Reintentar ahora" no espera el turno del reintento', async () => {
        createRestaurantOrderMock.mockReturnValue(new Promise(() => {}))
        const waiting = entry({
            status: 'waiting',
            attempts: 3,
            createdAt: Date.now(),
            nextAttemptAt: Date.now() + 60_000,
        })
        useOrderOutboxStore.getState().put(waiting)
        await renderRuntime()
        fireEvent.click(screen.getByRole('button', { name: /orden sin enviar/i }))
        expect(createRestaurantOrderMock).not.toHaveBeenCalled()
        fireEvent.click(screen.getByRole('button', { name: /reintentar ahora/i }))
        expect(createRestaurantOrderMock).toHaveBeenCalledWith(
            BUSINESS,
            waiting.payload,
            waiting.id,
            undefined,
        )
        await waitFor(() => expect(screen.getByText('Enviando…')).toBeInTheDocument())
    })

    it('tras un fallo pasajero, el motor reintenta solo hasta confirmarla', async () => {
        createRestaurantOrderMock
            .mockRejectedValueOnce(new ApiError({ message: 'Servicio no disponible', status: 503 }))
            .mockResolvedValueOnce(persisted())
        await renderRuntime()
        const { enqueueOrder: enqueue } =
            await import('@/app/(protected)/dashboard/features/orders/outbox/orderOutboxEngine')
        const data = input()
        await act(async () => {
            await enqueue(data, { client: new QueryClient() })
        })
        expect(useOrderOutboxStore.getState().entries[data.id]?.attempts).toBe(1)
        await waitFor(() => expect(createRestaurantOrderMock).toHaveBeenCalledTimes(2), {
            timeout: 3_000,
        })
        expect(createRestaurantOrderMock.mock.calls[1][2]).toBe(data.id)
        await waitFor(() => expect(useOrderOutboxStore.getState().entries[data.id]).toBeUndefined())
    })

    it('atascada: ofrece "Corregir y enviar" sin dejar de reintentar; corregirla la pausa', async () => {
        createRestaurantOrderMock.mockReturnValue(new Promise(() => {}))
        const stuckOne = entry({
            status: 'waiting',
            attempts: 8,
            createdAt: Date.now() - 3 * 60_000,
            nextAttemptAt: Date.now() + 25_000,
        })
        useOrderOutboxStore.getState().put(stuckOne)
        // El panel de "Nueva orden" consulta el tamaño de pantalla.
        vi.stubGlobal(
            'matchMedia',
            vi.fn(() => ({
                matches: false,
                addEventListener: vi.fn(),
                removeEventListener: vi.fn(),
            })),
        )
        await renderRuntime()

        // Se abre sola porque necesita atención.
        expect(screen.getByText('1 no logra enviarse')).toBeInTheDocument()
        expect(screen.getByText(/no ha logrado enviarse tras 8 intentos/i)).toBeInTheDocument()
        expect(screen.getByRole('button', { name: /reintentar ahora/i })).toBeInTheDocument()

        fireEvent.click(screen.getByRole('button', { name: /corregir y enviar/i }))
        expect(useOrderOutboxStore.getState().entries[stuckOne.id].status).toBe('paused')
        expect(
            await screen.findByText('En corrección: no se reintenta mientras tanto.'),
        ).toBeInTheDocument()
    })

    it('una orden que apenas empieza a fallar no ofrece corregirla', async () => {
        createRestaurantOrderMock.mockReturnValue(new Promise(() => {}))
        useOrderOutboxStore
            .getState()
            .put(
                entry({
                    status: 'waiting',
                    attempts: 2,
                    createdAt: Date.now(),
                    nextAttemptAt: Date.now() + 60_000,
                }),
            )
        await renderRuntime()
        fireEvent.click(screen.getByRole('button', { name: /orden sin enviar/i }))
        expect(screen.queryByRole('button', { name: /corregir y enviar/i })).not.toBeInTheDocument()
    })

    it('descartar pide confirmación y avisa que pudo haberse guardado', async () => {
        createRestaurantOrderMock.mockReturnValue(new Promise(() => {}))
        const waiting = entry({
            status: 'waiting',
            attempts: 2,
            createdAt: Date.now(),
            nextAttemptAt: Date.now() + 60_000,
        })
        useOrderOutboxStore.getState().put(waiting)
        await renderRuntime()
        fireEvent.click(screen.getByRole('button', { name: /orden sin enviar/i }))
        fireEvent.click(screen.getByRole('button', { name: /descartar/i }))
        expect(screen.getByText(/puede que el servidor ya la haya guardado/i)).toBeInTheDocument()
        act(() => {
            fireEvent.click(screen.getByRole('button', { name: /sí, descartar/i }))
        })
        expect(useOrderOutboxStore.getState().entries[waiting.id]).toBeUndefined()
    })
})
