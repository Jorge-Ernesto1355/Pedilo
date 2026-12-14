'use client'

import {
    keepPreviousData,
    useInfiniteQuery,
    useMutation,
    useQuery,
    useQueryClient,
    type QueryClient,
} from '@tanstack/react-query'
import { useAuthStore } from '@/store/authStore'
import type { Order, OrdersResponse } from '@/src/lib/api/order-types'
import {
    attendTableCall,
    closeTableSession,
    decideMoveRequest,
    createTable,
    createTablesBatch,
    deleteTable,
    getTable,
    getTableDaySummary,
    getTableSettings,
    listPastTableSessions,
    listTables,
    openTableSession,
    regenerateTableQr,
    updateTable,
    updateTableSettings,
    verifyTableSession,
    type DiningTable,
    type TableInput,
    type TableSession,
    type TablesBatchInput,
} from './tablesApi'

export function tablesQueryKey(businessId: string | null | undefined) {
    return ['tables', businessId ?? 'none'] as const
}

/** Mesas con su estado. Se refresca seguido: los comensales piden sin avisar al panel. */
export function useTables() {
    const businessId = useAuthStore((state) => state.user?.businessId)
    return useQuery({
        queryKey: tablesQueryKey(businessId),
        queryFn: listTables,
        // Mientras se hidrata la sesión la clave sería 'none' y luego cambiaría: dos lecturas.
        enabled: Boolean(businessId),
        refetchInterval: TABLES_REFRESH_MS,
    })
}

export const TABLES_REFRESH_MS = 5_000

export function tableQueryKey(businessId: string | null | undefined, tableId: string) {
    return ['table', businessId ?? 'none', tableId] as const
}

export function useTable(tableId: string) {
    const businessId = useAuthStore((state) => state.user?.businessId)
    return useQuery({
        queryKey: tableQueryKey(businessId, tableId),
        queryFn: () => getTable(tableId),
        enabled: Boolean(businessId),
        refetchInterval: TABLES_REFRESH_MS,
    })
}

/**
 * Resumen del día de la mesa (hoy si `date` es undefined). La clave empieza con "table", así
 * que cada aviso en vivo de mesas y cada apertura o cierre de cuenta lo vuelve a consultar.
 */
export function useTableDaySummary(tableId: string, date: string | undefined) {
    const businessId = useAuthStore((state) => state.user?.businessId)
    return useQuery({
        queryKey: ['table', 'day', businessId ?? 'none', tableId, date ?? 'today'],
        queryFn: () => getTableDaySummary(tableId, date),
        enabled: Boolean(businessId),
        placeholderData: keepPreviousData,
        // Hoy cambia solo (la cuenta se cierra, entran pedidos); un día pasado ya no.
        refetchInterval: (current) => (current.state.data?.isToday === false ? false : 30_000),
    })
}

/** Abrir y cerrar (cobrar) la cuenta de una mesa. */
/** Pedidos de una cuenta de mesa, como los pide el detalle de la mesa. */
export function tableSessionOrdersParams(sessionId: string) {
    return { page: 1, limit: 100, tableSessionId: sessionId }
}

/**
 * Cambia la cuenta de una mesa en la caché (detalle y cuadrícula) sin esperar a recargar: así
 * la mesa se ve ocupada en cuanto el servidor responde, sin un instante de "libre" en medio.
 */
export function patchTableSession(
    client: QueryClient,
    businessId: string | null | undefined,
    tableId: string,
    update: (session: TableSession | null) => TableSession | null,
) {
    client.setQueryData<DiningTable>(tableQueryKey(businessId, tableId), (table) =>
        table ? { ...table, session: update(table.session) } : table,
    )
    client.setQueryData<DiningTable[]>(tablesQueryKey(businessId), (tables) =>
        tables?.map((table) =>
            table.id === tableId ? { ...table, session: update(table.session) } : table,
        ),
    )
}

/** Deja lista la lista de pedidos de una cuenta recién abierta (sin esqueleto de carga). */
export function seedTableSessionOrders(
    client: QueryClient,
    businessId: string | null | undefined,
    sessionId: string,
    orders: Order[],
) {
    const params = tableSessionOrdersParams(sessionId)
    const key = ['orders', businessId, params]
    if (client.getQueryData(key)) return
    client.setQueryData<OrdersResponse>(key, {
        orders,
        page: params.page,
        limit: params.limit,
        total: orders.length,
    })
}

/** Un pedido del mesero ya confirmado: abre la cuenta si estaba libre y suma a su total. */
export function addConfirmedOrderToTable(
    client: QueryClient,
    businessId: string | null | undefined,
    order: Order,
) {
    const tableId = order.table?.id
    const sessionId = order.tableSessionId
    if (!tableId || !sessionId) return
    patchTableSession(client, businessId, tableId, (session) => {
        if (!session)
            return {
                id: sessionId,
                openedAt: order.createdAt ?? new Date().toISOString(),
                pendingApprovalCount: 0,
                inKitchenCount: 1,
                acceptedCount: 1,
                acceptedTotal: order.total,
            }
        if (session.id !== sessionId) return session
        return {
            ...session,
            inKitchenCount: session.inKitchenCount + 1,
            acceptedCount: session.acceptedCount + 1,
            acceptedTotal: session.acceptedTotal + order.total,
        }
    })
    seedTableSessionOrders(client, businessId, sessionId, [order])
}

export function useTableSessionMutations(tableId: string) {
    const client = useQueryClient()
    const businessId = useAuthStore((state) => state.user?.businessId)
    const refresh = () => {
        void client.invalidateQueries({ queryKey: ['tables'] })
        void client.invalidateQueries({ queryKey: ['table-alerts'] })
        void client.invalidateQueries({ queryKey: ['table'] })
        void client.invalidateQueries({ queryKey: ['table-history'] })
        void client.invalidateQueries({ queryKey: ['orders'] })
    }
    return {
        // Optimista: mientras se abre, el detalle ya la muestra ocupada (`open.isPending`); al
        // responder, la cuenta real entra a la caché antes de recargar.
        open: useMutation({
            mutationFn: () => openTableSession(tableId),
            onSuccess: (session) => {
                patchTableSession(client, businessId, tableId, (current) => current ?? session)
                seedTableSessionOrders(client, businessId, session.id, [])
                refresh()
            },
        }),
        close: useMutation({ mutationFn: () => closeTableSession(tableId), onSuccess: refresh }),
        verify: useMutation({ mutationFn: () => verifyTableSession(tableId), onSuccess: refresh }),
    }
}

/**
 * "Cuentas anteriores" de la mesa, de la más reciente a la más vieja. No se pide nada hasta
 * que el mesero abre la sección (`enabled`); "Cargar más" trae la siguiente página.
 */
export function usePastTableSessions(tableId: string, enabled: boolean) {
    const businessId = useAuthStore((state) => state.user?.businessId)
    return useInfiniteQuery({
        queryKey: ['table-history', businessId ?? 'none', tableId],
        queryFn: ({ pageParam }) => listPastTableSessions(tableId, pageParam),
        initialPageParam: undefined as string | undefined,
        getNextPageParam: (page) => page.nextCursor ?? undefined,
        enabled,
        staleTime: 60_000,
    })
}

export const tableSettingsQueryKey = ['table-settings'] as const

/** Ajuste "El mesero debe activar la mesa". */
export function useTableSettings() {
    const client = useQueryClient()
    const query = useQuery({ queryKey: tableSettingsQueryKey, queryFn: getTableSettings })
    const update = useMutation({
        mutationFn: updateTableSettings,
        onSuccess: (settings) => client.setQueryData(tableSettingsQueryKey, settings),
    })
    return { query, update }
}

function sortByNumber(tables: DiningTable[]) {
    return [...tables].sort((a, b) => a.number - b.number)
}

/** Mutaciones de mesas: actualizan la lista en caché con la respuesta del servidor. */
export function useTableMutations() {
    const client = useQueryClient()
    const businessId = useAuthStore((state) => state.user?.businessId)
    const key = tablesQueryKey(businessId)

    const replace = (table: DiningTable) =>
        client.setQueryData<DiningTable[]>(key, (current) =>
            sortByNumber((current ?? []).map((entry) => (entry.id === table.id ? table : entry))),
        )
    const add = (tables: DiningTable[]) =>
        client.setQueryData<DiningTable[]>(key, (current) =>
            sortByNumber([...(current ?? []), ...tables]),
        )

    return {
        create: useMutation({
            mutationFn: (input: TableInput) => createTable(input),
            onSuccess: (table) => add([table]),
        }),
        createBatch: useMutation({
            mutationFn: (input: TablesBatchInput) => createTablesBatch(input),
            onSuccess: add,
        }),
        update: useMutation({
            mutationFn: ({ id, patch }: { id: string; patch: Partial<TableInput> }) =>
                updateTable(id, patch),
            onSuccess: replace,
        }),
        remove: useMutation({
            mutationFn: (tableId: string) => deleteTable(tableId),
            onSuccess: (_result, tableId) =>
                client.setQueryData<DiningTable[]>(key, (current) =>
                    (current ?? []).filter((entry) => entry.id !== tableId),
                ),
        }),
        regenerateQr: useMutation({
            mutationFn: (tableId: string) => regenerateTableQr(tableId),
            onSuccess: replace,
        }),
    }
}

/** Avisos de las mesas: atender llamadas y responder solicitudes de cambio. */
export function useTableAlertActions() {
    const client = useQueryClient()
    const refresh = () => {
        void client.invalidateQueries({ queryKey: ['tables'] })
        void client.invalidateQueries({ queryKey: ['table-alerts'] })
        void client.invalidateQueries({ queryKey: ['table'] })
        void client.invalidateQueries({ queryKey: ['orders'] })
    }
    return {
        attend: useMutation({ mutationFn: attendTableCall, onSettled: refresh }),
        decide: useMutation({
            mutationFn: ({ requestId, approve }: { requestId: string; approve: boolean }) =>
                decideMoveRequest(requestId, approve),
            onSettled: refresh,
        }),
    }
}
