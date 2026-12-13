import { QueryClient } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Cocina sin internet: los movimientos (cambiar de etapa, entregar) se guardan en el dispositivo,
// se ven al instante y se envían en orden, con su hora, cuando vuelve la conexión.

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

import { ApiError } from '@/app/auth/lib/client/api-error'
import type { Order, OrderStatus } from '@/src/lib/api/order-types'
import {
    __testing as movesTesting,
    appendMove,
    applyMoves,
    KITCHEN_MOVES_STORAGE_KEY,
    parseMoves,
    queueKitchenMove,
    rekeyKitchenMoves,
    useKitchenMovesStore,
    type KitchenMove,
} from '@/app/(protected)/dashboard/features/orders/kitchen/kitchenMoves'
import {
    __testing as senderTesting,
    drainKitchenMoves,
} from '@/app/(protected)/dashboard/features/orders/kitchen/kitchenMoveSender'
import {
    canAdvanceOnBoard,
    canDragOnBoard,
} from '@/app/(protected)/dashboard/features/orders/kitchen/kitchenRules'

const USER = 'user-1'
const BUSINESS = 'business-1'
const scope = { userId: USER, businessId: BUSINESS }

function order(id: string, status: OrderStatus, extra: Partial<Order> = {}): Order {
    return {
        id,
        orderNumber: 12,
        status,
        fulfillmentType: 'DINE_IN',
        customerName: 'Ana',
        notes: null,
        subtotal: 0,
        total: 0,
        items: [],
        statusHistory: [{ status: 'PENDING', createdAt: '2026-12-08T10:00:00.000Z' }],
        ...extra,
    } as Order
}

function move(partial: Partial<KitchenMove>): KitchenMove {
    return {
        id: partial.id ?? Math.random().toString(36).slice(2),
        userId: USER,
        businessId: BUSINESS,
        orderId: 'o1',
        kind: 'status',
        status: 'PREPARING',
        fromStatus: 'PENDING',
        at: 0,
        attempts: 0,
        nextAttemptAt: 0,
        ...partial,
    }
}

describe('cola de movimientos', () => {
    it('un ir y volver (o Deshacer) se cancela sin mandar nada', () => {
        const first = move({ id: 'a', status: 'PREPARING', fromStatus: 'PENDING' })
        const second = move({ id: 'b', status: 'READY', fromStatus: 'PREPARING' })
        const back = move({ id: 'c', status: 'PREPARING', fromStatus: 'READY' })
        expect(appendMove([first], second).map((item) => item.id)).toEqual(['a', 'b'])
        // Regresar a Preparando no es la etapa que tenía antes de la cola: se manda.
        expect(appendMove([first, second], back)).toHaveLength(3)
        const undo = move({ id: 'd', status: 'PENDING', fromStatus: 'PREPARING' })
        expect(appendMove([first], undo)).toEqual([])
        // Los de otro pedido no se tocan.
        const other = move({ id: 'e', orderId: 'o2' })
        expect(appendMove([first, other], undo).map((item) => item.id)).toEqual(['e'])
    })

    it('el tablero muestra los movimientos con su hora y marca lo que no se ha enviado', () => {
        const at = Date.parse('2026-12-08T10:05:00.000Z')
        const [moved, untouched] = applyMoves(
            [order('o1', 'PENDING'), order('o2', 'PENDING')],
            [
                move({ status: 'PREPARING', at }),
                move({ status: 'READY', fromStatus: 'PREPARING', at: at + 60_000 }),
                move({
                    kind: 'handover',
                    status: undefined,
                    fromStatus: 'READY',
                    at: at + 120_000,
                }),
            ],
        )
        expect(moved.status).toBe('READY')
        expect(moved.syncPending).toBe(true)
        expect(moved.handedOverAt).toBe('2026-12-08T10:07:00.000Z')
        expect(moved.statusHistory.map((entry) => entry.status)).toEqual([
            'PENDING',
            'PREPARING',
            'READY',
        ])
        expect(moved.statusHistory.at(-1)?.createdAt).toBe('2026-12-08T10:06:00.000Z')
        expect(untouched.syncPending).toBeUndefined()
    })

    it('un pedido cancelado en otra pantalla no se mueve', () => {
        const [cancelled] = applyMoves([order('o1', 'CANCELLED')], [move({})])
        expect(cancelled.status).toBe('CANCELLED')
    })

    it('se guarda en el dispositivo y pasa al pedido real cuando la orden entra', () => {
        movesTesting.reset()
        window.localStorage.clear()
        queueKitchenMove({
            ...scope,
            orderId: 'optimistic-k1',
            kind: 'status',
            status: 'PREPARING',
            fromStatus: 'PENDING',
        })
        const saved = parseMoves(window.localStorage.getItem(KITCHEN_MOVES_STORAGE_KEY))
        expect(saved).toHaveLength(1)
        rekeyKitchenMoves('optimistic-k1', 'server-1')
        expect(useKitchenMovesStore.getState().moves[0].orderId).toBe('server-1')
        expect(parseMoves(window.localStorage.getItem(KITCHEN_MOVES_STORAGE_KEY))[0].orderId).toBe(
            'server-1',
        )
    })

    it('se mueve la orden tomada sin internet (T-n) y la que se está guardando; la que se reintenta sin número, no', () => {
        const offlineTaken = order('optimistic-k1', 'PENDING', {
            creationState: 'uncertain',
            provisionalNumber: 3,
        })
        const saving = order('optimistic-k2', 'PENDING', { creationState: 'pending' })
        const retrying = order('optimistic-k3', 'PENDING', { creationState: 'uncertain' })
        expect(canDragOnBoard(offlineTaken)).toBe(true)
        expect(canAdvanceOnBoard(offlineTaken, 'incoming')).toBe(true)
        // Guardándose: «Preparar» no espera a que el servidor confirme.
        expect(canDragOnBoard(saving)).toBe(true)
        expect(canAdvanceOnBoard(saving, 'incoming')).toBe(true)
        expect(canDragOnBoard(retrying)).toBe(false)
        expect(canAdvanceOnBoard(retrying, 'incoming')).toBe(false)
    })
})

describe('envío al volver la conexión', () => {
    let now = 0
    beforeEach(() => {
        movesTesting.reset()
        senderTesting.reset()
        window.localStorage.clear()
        notifyMock.warning.mockReset()
        now = 1_000_000
    })

    function deps(overrides: Record<string, unknown> = {}) {
        const sendStatus = vi.fn(async (orderId: string, status: OrderStatus) => ({
            id: orderId,
            orderNumber: 12,
            status,
            updatedAt: new Date(now).toISOString(),
            statusRevision: 2,
        }))
        const sendHandOver = vi.fn(async (orderId: string) =>
            order(orderId, 'READY', { handedOverAt: new Date(now).toISOString() }),
        )
        return {
            client: new QueryClient(),
            sendStatus,
            sendHandOver,
            readOrder: vi.fn(async (orderId: string) => order(orderId, 'PENDING')),
            online: () => true,
            now: () => now,
            outboxHas: () => false,
            ...overrides,
        }
    }

    function seed(moves: KitchenMove[]) {
        useKitchenMovesStore.getState().update(() => moves)
    }

    it('envía en el orden en que se hicieron, con la antigüedad de los que esperaron', async () => {
        seed([
            move({
                id: 'b',
                orderId: 'o1',
                status: 'READY',
                fromStatus: 'PREPARING',
                at: now - 50_000,
            }),
            move({ id: 'a', orderId: 'o1', status: 'PREPARING', at: now - 90_000 }),
            move({
                id: 'c',
                orderId: 'o2',
                kind: 'handover',
                status: undefined,
                fromStatus: 'READY',
                at: now - 10_000,
            }),
        ])
        const d = deps()
        await expect(drainKitchenMoves(scope, d)).resolves.toBe('done')
        expect(d.sendStatus.mock.calls).toEqual([
            ['o1', 'PREPARING', { ageMs: 90_000 }],
            ['o1', 'READY', { ageMs: 50_000 }],
        ])
        // Esperó menos de 30 s: el servidor usa su propia hora.
        expect(d.sendHandOver.mock.calls).toEqual([['o2', {}]])
        expect(useKitchenMovesStore.getState().moves).toEqual([])
    })

    it('sin internet no manda nada; un fallo pasajero espera su turno y conserva el movimiento', async () => {
        seed([move({ id: 'a' })])
        const offline = deps({ online: () => false })
        await expect(drainKitchenMoves(scope, offline)).resolves.toBe('waiting')
        expect(offline.sendStatus).not.toHaveBeenCalled()

        const failing = deps({
            sendStatus: vi.fn(async () => {
                throw new ApiError({ message: 'caído', status: 503 })
            }),
        })
        await expect(drainKitchenMoves(scope, failing)).resolves.toBe('waiting')
        const [kept] = useKitchenMovesStore.getState().moves
        expect(kept.attempts).toBe(1)
        expect(kept.nextAttemptAt).toBeGreaterThan(now)
    })

    it('los movimientos de una orden que aún no entra esperan; los demás se envían', async () => {
        seed([
            move({ id: 'a', orderId: 'optimistic-k1', at: now - 5_000 }),
            move({ id: 'b', orderId: 'o2', at: now - 1_000 }),
        ])
        const d = deps({ outboxHas: (id: string) => id === 'k1' })
        await expect(drainKitchenMoves(scope, d)).resolves.toBe('waiting')
        expect(d.sendStatus.mock.calls.map((call) => call[0])).toEqual(['o2'])
        expect(useKitchenMovesStore.getState().moves.map((item) => item.id)).toEqual(['a'])

        // La orden se descartó: sus movimientos ya no tienen a qué aplicarse.
        const discarded = deps({ outboxHas: () => false })
        await expect(drainKitchenMoves(scope, discarded)).resolves.toBe('done')
        expect(discarded.sendStatus).not.toHaveBeenCalled()
    })

    it('si otra pantalla ya lo dejó igual, cuenta como hecho sin avisar', async () => {
        seed([move({ id: 'a', status: 'PREPARING' })])
        const d = deps({
            sendStatus: vi.fn(async () => {
                throw new ApiError({
                    message: 'x',
                    status: 409,
                    code: 'ORDER_INVALID_STATUS_TRANSITION',
                })
            }),
            readOrder: vi.fn(async () => order('o1', 'PREPARING')),
        })
        await expect(drainKitchenMoves(scope, d)).resolves.toBe('done')
        expect(notifyMock.warning).not.toHaveBeenCalled()
    })

    it('si lo cancelaron mientras tanto, descarta sus movimientos y avisa', async () => {
        seed([
            move({ id: 'a', status: 'PREPARING', at: now - 2_000 }),
            move({ id: 'b', status: 'READY', fromStatus: 'PREPARING', at: now - 1_000 }),
            move({ id: 'c', orderId: 'o2', at: now - 500 }),
        ])
        const d = deps({
            sendStatus: vi.fn(async (orderId: string, status: OrderStatus) => {
                if (orderId === 'o1')
                    throw new ApiError({
                        message: 'x',
                        status: 409,
                        code: 'ORDER_INVALID_STATUS_TRANSITION',
                    })
                return { id: orderId, orderNumber: 13, status, updatedAt: '', statusRevision: 2 }
            }),
            readOrder: vi.fn(async () => order('o1', 'CANCELLED')),
        })
        await expect(drainKitchenMoves(scope, d)).resolves.toBe('done')
        expect(d.sendStatus.mock.calls.map((call) => call[0])).toEqual(['o1', 'o2'])
        expect(notifyMock.warning).toHaveBeenCalledWith(
            expect.objectContaining({
                title: 'No se aplicó un cambio del pedido #012',
                description: expect.stringContaining('Lo cancelaron'),
            }),
        )
        expect(useKitchenMovesStore.getState().moves).toEqual([])
    })
})
