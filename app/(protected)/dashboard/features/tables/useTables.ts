'use client'

import {
    keepPreviousData,
    useInfiniteQuery,
    useMutation,
    useQuery,
    useQueryClient,
} from '@tanstack/react-query'
import { useAuthStore } from '@/store/authStore'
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
        retry: 1,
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
        retry: 1,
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
        retry: 1,
        placeholderData: keepPreviousData,
        // Hoy cambia solo (la cuenta se cierra, entran pedidos); un día pasado ya no.
        refetchInterval: (current) => (current.state.data?.isToday === false ? false : 30_000),
    })
}

/** Abrir y cerrar (cobrar) la cuenta de una mesa. */
export function useTableSessionMutations(tableId: string) {
    const client = useQueryClient()
    const refresh = () => {
        void client.invalidateQueries({ queryKey: ['tables'] })
        void client.invalidateQueries({ queryKey: ['table-alerts'] })
        void client.invalidateQueries({ queryKey: ['table'] })
        void client.invalidateQueries({ queryKey: ['table-history'] })
        void client.invalidateQueries({ queryKey: ['orders'] })
    }
    return {
        open: useMutation({ mutationFn: () => openTableSession(tableId), onSuccess: refresh }),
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
        retry: 1,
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
