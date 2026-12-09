import type { OrderDraft } from './orderOutboxStore'

/**
 * Borrador de "Nueva orden" mientras se captura: si el panel se cierra por accidente o la
 * página se recarga, al volver a abrirlo sigue ahí. Uno por cuenta, negocio y mesa.
 */
const DRAFT_PREFIX = 'pedilo:order-draft:v1:'
/** Un borrador de ayer ya no es la orden de nadie. */
export const DRAFT_TTL_MS = 12 * 60 * 60 * 1000

type StoredDraft = { savedAt: number; draft: OrderDraft }

export function orderDraftKey(
    userId: string | undefined,
    businessId: string | null | undefined,
    tableId: string | undefined,
): string | null {
    if (!userId || !businessId) return null
    return `${DRAFT_PREFIX}${userId}:${businessId}:${tableId ?? 'counter'}`
}

export function hasDraftContent(draft: OrderDraft): boolean {
    return draft.lines.length > 0
}

export function loadOrderDraft(key: string | null, now = Date.now()): OrderDraft | null {
    if (!key) return null
    try {
        const raw = window.localStorage.getItem(key)
        if (!raw) return null
        const stored = JSON.parse(raw) as Partial<StoredDraft>
        if (
            typeof stored.savedAt !== 'number' ||
            !stored.draft ||
            !Array.isArray(stored.draft.lines) ||
            now - stored.savedAt > DRAFT_TTL_MS
        ) {
            window.localStorage.removeItem(key)
            return null
        }
        return hasDraftContent(stored.draft) ? stored.draft : null
    } catch {
        return null
    }
}

export function saveOrderDraft(key: string | null, draft: OrderDraft, now = Date.now()) {
    if (!key) return
    try {
        if (!hasDraftContent(draft)) {
            window.localStorage.removeItem(key)
            return
        }
        window.localStorage.setItem(
            key,
            JSON.stringify({ savedAt: now, draft } satisfies StoredDraft),
        )
    } catch {
        // Sin espacio o bloqueado: el borrador sigue en pantalla, solo no sobrevive a recargar.
    }
}

export function clearOrderDraft(key: string | null) {
    if (!key) return
    try {
        window.localStorage.removeItem(key)
    } catch {
        // Nada que limpiar.
    }
}
