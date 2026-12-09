import { create } from 'zustand'
import type { CartLine } from '@/app/menu/[slug]/features/public-menu/types'
import type {
    CreateRestaurantOrderPayload,
    Order,
    RestaurantFulfillmentType,
} from '@/src/lib/api/order-types'

/** Todo lo capturado en "Nueva orden": basta para volver a abrirla tal como estaba. */
export type OrderDraft = {
    lines: CartLine[]
    customerName: string
    customerPhone: string
    notes: string
    fulfillmentType: RestaurantFulfillmentType
    loyaltyRewardId: string | null
    /** El personal quitó el cobro de desechables. */
    packagingWaived?: boolean
    table?: { id: string; number: number; sessionId: string | null }
}

/**
 * - `sending`: hay un envío en curso.
 * - `waiting`: el último envío falló de forma pasajera; se reintenta en `nextAttemptAt`.
 * - `auth`: la sesión venció; se reenvía al volver a iniciar sesión.
 * - `failed`: el servidor la rechazó por sus datos; espera a que alguien la corrija.
 * - `paused`: alguien la está corrigiendo; no se reintenta para no mandar dos órdenes.
 */
export type OutboxStatus = 'sending' | 'waiting' | 'auth' | 'failed' | 'paused'

export type OutboxEntry = {
    /** También es la llave de idempotencia: reenviarla nunca duplica la orden. */
    id: string
    userId: string
    businessId: string
    payload: CreateRestaurantOrderPayload
    /** Tarjeta temporal que se muestra en Pedidos mientras no se confirme. */
    optimisticOrder: Order
    draft: OrderDraft
    status: OutboxStatus
    /** Envíos fallidos hasta ahora. */
    attempts: number
    nextAttemptAt: number
    lastError: { status?: number; code?: string; message: string } | null
    createdAt: number
    /** Ya se avisó (y se reportó) que no logra entrar. */
    stuckReported?: boolean
}

/**
 * Cada orden va en su propia llave de localStorage: dos pestañas que escriben a la vez nunca
 * se pisan la bandeja completa (una escritura de la lista entera podría borrar la orden que
 * acaba de agregar la otra).
 */
export const OUTBOX_STORAGE_PREFIX = 'pedilo:order-outbox:v1:'

function storage(): Storage | null {
    try {
        return typeof window === 'undefined' ? null : window.localStorage
    } catch {
        return null
    }
}

function isEntry(value: unknown): value is OutboxEntry {
    if (!value || typeof value !== 'object') return false
    const entry = value as Partial<OutboxEntry>
    return (
        typeof entry.id === 'string' &&
        typeof entry.businessId === 'string' &&
        typeof entry.userId === 'string' &&
        Boolean(entry.payload) &&
        Boolean(entry.optimisticOrder) &&
        Boolean(entry.draft)
    )
}

export function parseOutboxEntry(raw: string | null): OutboxEntry | null {
    if (!raw) return null
    try {
        const parsed: unknown = JSON.parse(raw)
        return isEntry(parsed) ? parsed : null
    } catch {
        return null
    }
}

/** Lee la versión guardada (puede haberla cambiado otra pestaña). */
export function readStoredEntry(id: string): OutboxEntry | null | undefined {
    const store = storage()
    if (!store) return undefined
    try {
        return parseOutboxEntry(store.getItem(OUTBOX_STORAGE_PREFIX + id))
    } catch {
        return undefined
    }
}

type OutboxState = {
    entries: Record<string, OutboxEntry>
    hydrated: boolean
    /** false si el navegador no deja guardar: la bandeja vive solo en esta pestaña. */
    persistent: boolean
    hydrate: () => void
    put: (entry: OutboxEntry) => void
    patch: (id: string, changes: Partial<OutboxEntry>) => void
    remove: (id: string) => void
    /** Cambio hecho por otra pestaña (evento `storage`). */
    applyExternal: (key: string, raw: string | null) => void
}

function write(entry: OutboxEntry): boolean {
    const store = storage()
    if (!store) return false
    try {
        store.setItem(OUTBOX_STORAGE_PREFIX + entry.id, JSON.stringify(entry))
        return true
    } catch {
        // Cuota llena o almacenamiento bloqueado: la orden sigue en memoria.
        return false
    }
}

function erase(id: string) {
    try {
        storage()?.removeItem(OUTBOX_STORAGE_PREFIX + id)
    } catch {
        // Nada que hacer: el registro en memoria ya se quitó.
    }
}

export const useOrderOutboxStore = create<OutboxState>((set, get) => ({
    entries: {},
    hydrated: false,
    persistent: true,
    hydrate: () => {
        const store = storage()
        const entries: Record<string, OutboxEntry> = { ...get().entries }
        if (store) {
            try {
                for (let index = 0; index < store.length; index += 1) {
                    const key = store.key(index)
                    if (!key?.startsWith(OUTBOX_STORAGE_PREFIX)) continue
                    const entry = parseOutboxEntry(store.getItem(key))
                    if (!entry) continue
                    // Una orden "enviando" de una pestaña que se cerró a medio envío (o que se
                    // estaba corrigiendo): se reintenta ya, con la misma llave, sin duplicarse.
                    entries[entry.id] =
                        (entry.status === 'sending' || entry.status === 'paused') &&
                        !entries[entry.id]
                            ? { ...entry, status: 'waiting', nextAttemptAt: Date.now() }
                            : (entries[entry.id] ?? entry)
                }
            } catch {
                // Almacenamiento ilegible: se trabaja solo en memoria.
            }
        }
        set({ entries, hydrated: true, persistent: Boolean(store) })
    },
    put: (entry) => {
        const persisted = write(entry)
        set((state) => ({
            entries: { ...state.entries, [entry.id]: entry },
            persistent: state.persistent && persisted,
        }))
    },
    patch: (id, changes) => {
        const current = get().entries[id]
        if (!current) return
        const next = { ...current, ...changes }
        const persisted = write(next)
        set((state) => ({
            entries: { ...state.entries, [id]: next },
            persistent: state.persistent && persisted,
        }))
    },
    remove: (id) => {
        erase(id)
        set((state) => {
            if (!state.entries[id]) return state
            const entries = { ...state.entries }
            delete entries[id]
            return { entries }
        })
    },
    applyExternal: (key, raw) => {
        if (!key.startsWith(OUTBOX_STORAGE_PREFIX)) return
        const id = key.slice(OUTBOX_STORAGE_PREFIX.length)
        const entry = parseOutboxEntry(raw)
        set((state) => {
            const entries = { ...state.entries }
            if (entry) entries[id] = entry
            else delete entries[id]
            return { entries }
        })
    },
}))

/** Órdenes de este usuario y negocio (la bandeja de otra cuenta no se toca). */
export function selectScopedEntries(
    entries: Record<string, OutboxEntry>,
    userId: string | undefined,
    businessId: string | null | undefined,
): OutboxEntry[] {
    if (!userId || !businessId) return []
    return Object.values(entries)
        .filter((entry) => entry.userId === userId && entry.businessId === businessId)
        .sort((a, b) => a.createdAt - b.createdAt)
}
