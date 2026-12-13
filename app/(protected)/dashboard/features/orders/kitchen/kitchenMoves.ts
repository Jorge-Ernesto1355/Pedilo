import { create } from 'zustand'
import type { Order, OrderStatus } from '@/src/lib/api/order-types'

// Cocina sin internet: cada movimiento (cambiar de etapa o entregar) se guarda en este
// dispositivo, se ve al instante en el tablero y se envía solo, en el orden en que se hizo,
// cuando vuelve la conexión. El servidor lo guarda con la hora en que se hizo.

export type KitchenMove = {
    id: string
    userId: string
    businessId: string
    /** Id del pedido en el servidor, o `optimistic-…` si se tomó sin internet y no ha entrado. */
    orderId: string
    kind: 'status' | 'handover'
    /** Solo en `status`: la etapa a la que se movió. */
    status?: OrderStatus
    /** La etapa que tenía justo antes (para deshacer sin mandar nada). */
    fromStatus: OrderStatus
    /** Cuándo se hizo, con el reloj de este dispositivo. */
    at: number
    attempts: number
    nextAttemptAt: number
}

export const KITCHEN_MOVES_STORAGE_KEY = 'pedilo:kitchen-moves:v1'
export const OPTIMISTIC_ORDER_PREFIX = 'optimistic-'

/** Un movimiento que esperó más que esto se envía con su antigüedad (ver placedAt del backend). */
export const CHANGE_AGE_THRESHOLD_MS = 30_000

export function isOptimisticOrderId(orderId: string) {
    return orderId.startsWith(OPTIMISTIC_ORDER_PREFIX)
}

function storage(): Storage | null {
    try {
        return typeof window === 'undefined' ? null : window.localStorage
    } catch {
        return null
    }
}

function isMove(value: unknown): value is KitchenMove {
    if (!value || typeof value !== 'object') return false
    const move = value as Partial<KitchenMove>
    return (
        typeof move.id === 'string' &&
        typeof move.userId === 'string' &&
        typeof move.businessId === 'string' &&
        typeof move.orderId === 'string' &&
        (move.kind === 'handover' || (move.kind === 'status' && typeof move.status === 'string')) &&
        typeof move.fromStatus === 'string' &&
        Number.isFinite(move.at)
    )
}

export function parseMoves(raw: string | null): KitchenMove[] {
    if (!raw) return []
    try {
        const value: unknown = JSON.parse(raw)
        if (!Array.isArray(value)) return []
        return value.filter(isMove).map((move) => ({
            ...move,
            attempts: Number.isFinite(move.attempts) ? move.attempts : 0,
            nextAttemptAt: Number.isFinite(move.nextAttemptAt) ? move.nextAttemptAt : 0,
        }))
    } catch {
        return []
    }
}

/**
 * Agrega un movimiento. Si regresa el pedido a la etapa que tenía antes de los movimientos que
 * siguen sin enviarse (un "Deshacer" o un ir y volver), se cancelan entre sí: no se manda nada.
 */
export function appendMove(moves: KitchenMove[], move: KitchenMove): KitchenMove[] {
    const queued = moves.filter(
        (item) => item.orderId === move.orderId && item.businessId === move.businessId,
    )
    if (
        move.kind === 'status' &&
        queued.length > 0 &&
        queued.every((item) => item.kind === 'status') &&
        queued[0].fromStatus === move.status
    ) {
        const ids = new Set(queued.map((item) => item.id))
        return moves.filter((item) => !ids.has(item.id))
    }
    return [...moves, move]
}

/** Cambia el id temporal de un pedido tomado sin internet por el que le dio el servidor. */
export function rekeyMoves(moves: KitchenMove[], fromId: string, toId: string) {
    if (!moves.some((move) => move.orderId === fromId)) return moves
    return moves.map((move) => (move.orderId === fromId ? { ...move, orderId: toId } : move))
}

function iso(at: number) {
    return new Date(at).toISOString()
}

/**
 * El tablero con los movimientos que aún no se envían. Un pedido cancelado (desde otra pantalla)
 * no se mueve: el envío lo detectará y descartará esos movimientos.
 */
export function applyMoves(orders: Order[], moves: KitchenMove[]): Order[] {
    if (moves.length === 0) return orders
    const byOrder = new Map<string, KitchenMove[]>()
    for (const move of moves) {
        const list = byOrder.get(move.orderId)
        if (list) list.push(move)
        else byOrder.set(move.orderId, [move])
    }
    return orders.map((order) => {
        const pending = byOrder.get(order.id)
        if (!pending || order.status === 'CANCELLED') return order
        let next: Order = { ...order, syncPending: true }
        for (const move of pending) {
            if (move.kind === 'handover') {
                next = { ...next, handedOverAt: next.handedOverAt ?? iso(move.at) }
                continue
            }
            if (!move.status || next.status === move.status) continue
            next = {
                ...next,
                status: move.status,
                updatedAt: iso(move.at),
                statusHistory: [
                    ...next.statusHistory,
                    { status: move.status, createdAt: iso(move.at) },
                ],
            }
        }
        return next
    })
}

// ---------------------------------------------------------------------------------------------
// Almacén: una sola llave para todos los negocios del dispositivo. Cada cambio se lee y escribe
// en el momento para no pisar lo que haya agregado otra pestaña.

type MovesState = {
    moves: KitchenMove[]
    hydrate: () => void
    update: (change: (moves: KitchenMove[]) => KitchenMove[]) => void
}

function readStored(): KitchenMove[] | null {
    const store = storage()
    if (!store) return null
    try {
        return parseMoves(store.getItem(KITCHEN_MOVES_STORAGE_KEY))
    } catch {
        return null
    }
}

function writeStored(moves: KitchenMove[]) {
    const store = storage()
    if (!store) return
    try {
        if (moves.length === 0) store.removeItem(KITCHEN_MOVES_STORAGE_KEY)
        else store.setItem(KITCHEN_MOVES_STORAGE_KEY, JSON.stringify(moves))
    } catch {
        // Almacenamiento lleno o bloqueado: los movimientos siguen en esta pestaña.
    }
}

export const useKitchenMovesStore = create<MovesState>((set, get) => ({
    moves: [],
    hydrate: () => set({ moves: readStored() ?? get().moves }),
    update: (change) => {
        const next = change(readStored() ?? get().moves)
        writeStored(next)
        set({ moves: next })
    },
}))

let listening = false
/** Carga lo guardado y escucha lo que cambien otras pestañas. */
export function startKitchenMoves() {
    if (listening || typeof window === 'undefined') return
    listening = true
    useKitchenMovesStore.getState().hydrate()
    window.addEventListener('storage', (event) => {
        if (event.key === KITCHEN_MOVES_STORAGE_KEY || event.key === null)
            useKitchenMovesStore.getState().hydrate()
    })
}

export function newMoveId() {
    try {
        return crypto.randomUUID()
    } catch {
        return `${Date.now()}-${Math.random().toString(36).slice(2)}`
    }
}

export function queueKitchenMove(
    move: Omit<KitchenMove, 'id' | 'attempts' | 'nextAttemptAt' | 'at'> & { at?: number },
) {
    const at = move.at ?? Date.now()
    useKitchenMovesStore
        .getState()
        .update((moves) =>
            appendMove(moves, { ...move, id: newMoveId(), at, attempts: 0, nextAttemptAt: 0 }),
        )
}

/** Lo llama la bandeja de órdenes al confirmar una orden tomada sin internet. */
export function rekeyKitchenMoves(fromId: string, toId: string) {
    const current = readStored() ?? useKitchenMovesStore.getState().moves
    if (!current.some((move) => move.orderId === fromId)) return
    useKitchenMovesStore.getState().update((moves) => rekeyMoves(moves, fromId, toId))
}

/** Para pruebas. */
export const __testing = {
    reset() {
        listening = false
        useKitchenMovesStore.setState({ moves: [] })
    },
}
