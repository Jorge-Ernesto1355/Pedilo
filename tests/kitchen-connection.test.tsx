import { renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { readOrderEventStream } from '@/app/(protected)/dashboard/features/orders/services/orderEvents'
import type { Order, OrderStatus } from '@/src/lib/api/order-types'
import {
    buildSnapshot,
    connectionState,
    kitchenSnapshotKey,
    parseSnapshot,
    SNAPSHOT_MAX_AGE_MS,
    SNAPSHOT_PER_COLUMN,
    useKitchenSnapshot,
} from '@/app/(protected)/dashboard/features/orders/kitchen/kitchenConnection'

const T0 = new Date('2026-11-29T18:00:00.000Z').getTime()

function order(orderNumber: number, status: OrderStatus, minute: number): Order {
    const at = new Date(T0 + minute * 60_000).toISOString()
    return {
        id: `o${orderNumber}`,
        orderNumber,
        status,
        customerId: 'customer-1',
        subtotal: 120,
        total: 120,
        customerName: 'Ana López',
        customerPhone: '6681234567',
        notes: 'Sin picante',
        fulfillmentType: 'PICKUP',
        paymentMethod: 'TRANSFER',
        createdAt: at,
        statusHistory: [{ status: 'PENDING', createdAt: at }],
        items: [
            {
                id: `i${orderNumber}`,
                productId: 'p1',
                productName: 'Tacos',
                quantity: 2,
                unitPrice: 60,
                subtotal: 120,
                options: [{ id: 'x', name: 'Queso', groupName: 'Extras', price: 10 }],
                removedIngredients: [{ ingredientId: 'onion', name: 'Cebolla' }],
            },
        ],
    }
}

describe('connection state', () => {
    it('tells "no internet" apart from "service unavailable"', () => {
        expect(connectionState({ online: false, serverFailing: true })).toBe('offline')
        expect(connectionState({ online: true, serverFailing: true })).toBe('unavailable')
        expect(connectionState({ online: true, serverFailing: false })).toBe('online')
    })
})

describe('device snapshot', () => {
    const many = [
        ...Array.from({ length: SNAPSHOT_PER_COLUMN + 4 }, (_, index) =>
            order(100 + index, 'PENDING', index),
        ),
        ...Array.from({ length: 3 }, (_, index) => order(200 + index, 'PREPARING', index)),
        order(300, 'READY', 1),
        { ...order(301, 'READY', 2), handedOverAt: new Date(T0).toISOString() },
    ]

    it(`keeps up to ${SNAPSHOT_PER_COLUMN} orders per stage, the ones waiting the longest`, () => {
        const snapshot = buildSnapshot(many, T0)
        const numbers = snapshot.orders.map((item) => item.orderNumber)
        expect(numbers.filter((value) => value < 200)).toEqual(
            Array.from({ length: SNAPSHOT_PER_COLUMN }, (_, index) => 100 + index),
        )
        expect(numbers.filter((value) => value >= 200 && value < 300)).toHaveLength(3)
        // Ya entregados no se guardan.
        expect(numbers.filter((value) => value >= 300)).toEqual([300])
    })

    it('stores what the kitchen needs, never phones, amounts or payment data', () => {
        const [saved] = buildSnapshot([order(100, 'PENDING', 0)], T0).orders
        expect(saved).toMatchObject({
            orderNumber: 100,
            customerName: 'Ana López',
            notes: 'Sin picante',
            items: [
                {
                    productName: 'Tacos',
                    quantity: 2,
                    removedIngredients: [{ ingredientId: 'onion', name: 'Cebolla' }],
                    options: [{ name: 'Queso', groupName: 'Extras' }],
                },
            ],
        })
        const json = JSON.stringify(saved)
        expect(json).not.toContain('6681234567')
        expect(json).not.toContain('TRANSFER')
        expect(json).not.toContain('customer-1')
        expect(saved?.items[0]).not.toHaveProperty('unitPrice')
    })

    it('ignores broken or too old copies', () => {
        const raw = JSON.stringify(buildSnapshot([order(100, 'PENDING', 0)], T0))
        expect(parseSnapshot(raw, T0 + 60_000)?.orders).toHaveLength(1)
        expect(parseSnapshot(raw, T0 + SNAPSHOT_MAX_AGE_MS + 1)).toBeNull()
        expect(parseSnapshot('{nope', T0)).toBeNull()
        expect(parseSnapshot(null, T0)).toBeNull()
    })

    afterEach(() => window.localStorage.clear())

    it('saves each confirmed board and gives it back when the board opens again', () => {
        const orders = [order(100, 'PENDING', 0)]
        const first = renderHook(() => useKitchenSnapshot('business-1', orders, Date.now()))
        first.unmount()
        expect(window.localStorage.getItem(kitchenSnapshotKey('business-1'))).toContain(
            '"orderNumber":100',
        )

        const reopened = renderHook(() => useKitchenSnapshot('business-1', undefined, 0))
        expect(reopened.result.current?.orders.map((item) => item.orderNumber)).toEqual([100])
    })
})

describe('live updates watchdog', () => {
    afterEach(() => vi.unstubAllGlobals())

    function serveStream(body: ReadableStream<Uint8Array>) {
        vi.stubGlobal(
            'fetch',
            vi.fn().mockResolvedValue({
                ok: true,
                status: 200,
                headers: new Headers({ 'content-type': 'text/event-stream' }),
                body,
            }),
        )
    }

    it('gives up a silent connection so the board can report the service as unavailable', async () => {
        // El servidor dejó de responder sin cerrar la conexión: no llega ni el latido.
        serveStream(new ReadableStream<Uint8Array>({ start: () => undefined }))
        await expect(
            readOrderEventStream({
                signal: new AbortController().signal,
                onOpen: () => undefined,
                onOrder: () => undefined,
                idleTimeoutMs: 40,
            }),
        ).rejects.toThrow('El servidor dejó de responder.')
    })

    it('heartbeats keep a quiet connection alive', async () => {
        const encoder = new TextEncoder()
        let beats = 0
        serveStream(
            new ReadableStream<Uint8Array>({
                start(controller) {
                    const timer = setInterval(() => {
                        beats += 1
                        controller.enqueue(encoder.encode(': heartbeat\n\n'))
                        if (beats === 5) {
                            clearInterval(timer)
                            controller.close()
                        }
                    }, 20)
                },
            }),
        )
        // 5 latidos cada 20 ms con límite de 40 ms: nunca se corta por silencio.
        await expect(
            readOrderEventStream({
                signal: new AbortController().signal,
                onOpen: () => undefined,
                onOrder: () => undefined,
                idleTimeoutMs: 40,
            }),
        ).rejects.toThrow('El stream de eventos se cerró.')
        expect(beats).toBe(5)
    })
})
