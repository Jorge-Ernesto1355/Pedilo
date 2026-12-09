import { dehydrate, hydrate, type QueryClient, type QueryKey } from '@tanstack/react-query'
import { offlineGet, offlineSet } from './offlineDb'

// Lo que «Nueva orden» necesita para capturar sin internet se guarda en el dispositivo cada vez
// que llega del servidor, y se carga al abrir el panel de control: el catálogo (productos,
// precios, extras), «Lo más pedido» y las recetas que ya se vieron (para "sin cebolla").
// Los pedidos no: el tablero de cocina guarda su propia copia (kitchenConnection.ts).

/** Una copia más vieja que esto ya no se usa (precios y productos pudieron cambiar mucho). */
export const PERSISTED_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000
/** Espera tras el último cambio antes de guardar (varias recetas seguidas, una escritura). */
export const PERSIST_DEBOUNCE_MS = 1_500

export function persistedQueriesKey(userId: string, businessId: string) {
    return `queries:v1:${userId}:${businessId}`
}

/** ¿Esta consulta se guarda para usarse sin internet? Solo las del negocio activo. */
export function shouldPersistQuery(queryKey: QueryKey, businessId: string): boolean {
    const [root, scope, kind] = queryKey
    if (scope !== businessId) return false
    if (root === 'restaurant-order-catalog' || root === 'new-order-most-ordered') return true
    return root === 'inventory' && kind === 'recipe'
}

/** Prefijos de lo que se guarda: en memoria tampoco se descartan mientras no haya internet. */
export function persistedQueryPrefixes(businessId: string): QueryKey[] {
    return [
        ['restaurant-order-catalog', businessId],
        ['new-order-most-ordered', businessId],
        ['inventory', businessId, 'recipe'],
    ]
}

type PersistedQueries = { savedAt: number; state: ReturnType<typeof dehydrate> }

function isPersisted(value: unknown): value is PersistedQueries {
    if (!value || typeof value !== 'object') return false
    const candidate = value as Partial<PersistedQueries>
    return (
        typeof candidate.savedAt === 'number' &&
        Boolean(candidate.state) &&
        Array.isArray(candidate.state?.queries)
    )
}

/**
 * Carga la copia guardada. Lo que ya está en memoria y es más nuevo no se toca (hydrate solo
 * reemplaza datos más viejos); lo cargado se ve como viejo y se vuelve a pedir en cuanto se use
 * con conexión.
 */
export async function restorePersistedQueries(
    client: QueryClient,
    userId: string,
    businessId: string,
    now = Date.now(),
): Promise<number> {
    const stored = await offlineGet<unknown>(persistedQueriesKey(userId, businessId))
    if (!isPersisted(stored) || now - stored.savedAt > PERSISTED_MAX_AGE_MS) return 0
    const queries = stored.state.queries.filter((query) =>
        shouldPersistQuery(query.queryKey, businessId),
    )
    hydrate(client, { mutations: [], queries })
    return queries.length
}

export function savePersistedQueries(
    client: QueryClient,
    userId: string,
    businessId: string,
    now = Date.now(),
): Promise<void> {
    const state = dehydrate(client, {
        shouldDehydrateQuery: (query) =>
            query.state.status === 'success' &&
            query.state.data !== undefined &&
            shouldPersistQuery(query.queryKey, businessId),
        shouldDehydrateMutation: () => false,
    })
    return offlineSet(persistedQueriesKey(userId, businessId), {
        savedAt: now,
        state,
    } satisfies PersistedQueries)
}

/**
 * Guarda de nuevo cada vez que llega del servidor algo de lo que se conserva. Devuelve la
 * función para dejar de escuchar.
 */
export function watchPersistedQueries(
    client: QueryClient,
    userId: string,
    businessId: string,
): () => void {
    let timer: ReturnType<typeof setTimeout> | null = null
    const unsubscribe = client.getQueryCache().subscribe((event) => {
        if (event.type !== 'updated' || event.action.type !== 'success') return
        if (!shouldPersistQuery(event.query.queryKey, businessId)) return
        if (timer) clearTimeout(timer)
        timer = setTimeout(() => {
            timer = null
            void savePersistedQueries(client, userId, businessId)
        }, PERSIST_DEBOUNCE_MS)
    })
    return () => {
        if (timer) clearTimeout(timer)
        unsubscribe()
    }
}
