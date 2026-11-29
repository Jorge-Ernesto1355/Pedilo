import { apiClient } from '@/src/lib/api/client'

/** Límites del backend (src/modules/tables/domain/tableRules.ts). */
export const TABLE_LIMITS = {
    number: { min: 1, max: 999 },
    capacity: { min: 1, max: 20 },
    maxActiveTables: 50,
    maxBatch: 20,
    defaultCapacity: 4,
} as const

/** Cuenta abierta de una mesa. Solo los pedidos aceptados suman al total. */
export type TableSession = {
    id: string
    openedAt: string
    /** Pedidos por QR esperando al mesero. */
    pendingApprovalCount: number
    /** Pedidos aceptados todavía en cocina. */
    inKitchenCount: number
    acceptedCount: number
    acceptedTotal: number
    /** Último movimiento (apertura o pedido más reciente). */
    lastActivityAt?: string
    /** "Cuenta antigua sin cerrar": quedó abierta mucho después del cierre. */
    stale?: boolean
    /** "Mesa libre: verificar": la abrió un pedido del QR y nadie del personal la ha visto. */
    needsVerification?: boolean
}

/** Ajustes de mesas del restaurante. */
export type TableSettings = {
    /** "El mesero debe activar la mesa": el QR no abre la cuenta por sí solo. */
    activationRequired: boolean
}

/** "Llamar al mesero" (WAITER) o "Pedir la cuenta" (BILL) pendiente. */
export type TableCall = {
    id: string
    tableId: string
    tableNumber: number
    type: 'WAITER' | 'BILL'
    status: 'PENDING' | 'ATTENDED'
    createdAt: string
    attendedAt: string | null
}

/** Un comensal pide pasarse a una mesa ocupada: lo aprueba el mesero. */
export type MoveRequest = {
    id: string
    fromTableId: string
    fromTableNumber: number
    toTableId: string
    toTableNumber: number
    toTableCapacity: number
    partySize: number
    status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED'
    createdAt: string
    decidedAt: string | null
}

/** Lo que lleva la mesa hoy: cuentas abiertas hoy y dinero cobrado (solo cuentas cerradas). */
export type TableToday = { accountsCount: number; revenue: number }

export type DiningTable = {
    id: string
    number: number
    capacity: number
    qrToken: string
    qrRotatedAt: string | null
    createdAt: string
    /** null = mesa libre. */
    session: TableSession | null
    /** Llamadas pendientes de la mesa, de la más antigua a la más nueva. */
    calls: TableCall[]
    /** Solicitudes de cambio pendientes que salen de o llegan a esta mesa. */
    moveRequests: MoveRequest[]
    /** Solo en el listado de mesas. */
    today?: TableToday
}

export type TableInput = { number: number; capacity: number }
export type TablesBatchInput = { from: number; to: number; capacity: number }

// El restaurante sale de la sesión en el backend: las rutas no llevan businessId.
export async function listTables() {
    return (await apiClient.get<{ tables: DiningTable[] }>('/businesses/tables')).data.tables
}

export async function createTable(input: TableInput) {
    return (await apiClient.post<{ table: DiningTable }>('/businesses/tables', input)).data.table
}

export async function createTablesBatch(input: TablesBatchInput) {
    return (await apiClient.post<{ tables: DiningTable[] }>('/businesses/tables/batch', input)).data
        .tables
}

export async function updateTable(tableId: string, patch: Partial<TableInput>) {
    return (
        await apiClient.patch<{ table: DiningTable }>(
            `/businesses/tables/${encodeURIComponent(tableId)}`,
            patch,
        )
    ).data.table
}

export async function deleteTable(tableId: string) {
    await apiClient.delete(`/businesses/tables/${encodeURIComponent(tableId)}`)
}

export async function regenerateTableQr(tableId: string) {
    return (
        await apiClient.post<{ table: DiningTable }>(
            `/businesses/tables/${encodeURIComponent(tableId)}/qr`,
        )
    ).data.table
}

export async function getTable(tableId: string) {
    return (
        await apiClient.get<{ table: DiningTable }>(
            `/businesses/tables/${encodeURIComponent(tableId)}`,
        )
    ).data.table
}

export async function openTableSession(tableId: string) {
    return (
        await apiClient.post<{ session: TableSession }>(
            `/businesses/tables/${encodeURIComponent(tableId)}/session`,
        )
    ).data.session
}

/** "Mesa libre: verificar" → el mesero confirma que hay comensales en la mesa. */
export async function verifyTableSession(tableId: string) {
    await apiClient.post(`/businesses/tables/${encodeURIComponent(tableId)}/session/verify`)
}

export async function getTableSettings() {
    return (await apiClient.get<{ settings: TableSettings }>('/businesses/tables/settings')).data
        .settings
}

export async function updateTableSettings(settings: TableSettings) {
    return (
        await apiClient.put<{ settings: TableSettings }>('/businesses/tables/settings', settings)
    ).data.settings
}

/** Una cuenta ya cerrada de la mesa ("Cuentas anteriores"). */
export type PastTableSession = {
    id: string
    openedAt: string
    closedAt: string
    closedByName: string | null
    /** Pedidos aceptados (los que se cobraron) y su total. */
    acceptedCount: number
    acceptedTotal: number
    /** Rechazados o cancelados. */
    discardedCount: number
    /** El mesero la unió a la cuenta de otra mesa (sus pedidos quedaron allá). */
    mergedIntoTableNumber: number | null
    /** Llegó completa desde otra mesa. */
    movedFromTableNumber: number | null
}

export const PAST_SESSIONS_PAGE_SIZE = 10

export async function listPastTableSessions(tableId: string, cursor?: string) {
    return (
        await apiClient.get<{ sessions: PastTableSession[]; nextCursor: string | null }>(
            `/businesses/tables/${encodeURIComponent(tableId)}/sessions`,
            { params: { limit: PAST_SESSIONS_PAGE_SIZE, ...(cursor ? { cursor } : {}) } },
        )
    ).data
}

/** Una cuenta del resumen del día. */
export type TableDayAccount = Omit<PastTableSession, 'closedAt'> & {
    /** null mientras la cuenta sigue abierta. */
    closedAt: string | null
    open: boolean
}

/** Resumen de una mesa en un día (00:00–23:59 de la hora del restaurante). */
export type TableDaySummary = {
    /** AAAA-MM-DD, día del restaurante. */
    date: string
    isToday: boolean
    timezone: string
    from: string
    to: string
    /** Veces que estuvo ocupada: cuentas abiertas ese día. */
    accountsCount: number
    /** Dinero cobrado de cuentas ya cerradas. */
    revenue: number
    /** Lo que lleva la cuenta abierta (todavía no cobrado). */
    openTotal: number
    accounts: TableDayAccount[]
}

export async function getTableDaySummary(tableId: string, date?: string) {
    return (
        await apiClient.get<{ summary: TableDaySummary }>(
            `/businesses/tables/${encodeURIComponent(tableId)}/day-summary`,
            { params: date ? { date } : {} },
        )
    ).data.summary
}

/** Cobrar y liberar la mesa (falla si hay pedidos por aceptar o en cocina). */
export async function closeTableSession(tableId: string) {
    await apiClient.post(`/businesses/tables/${encodeURIComponent(tableId)}/session/close`)
}

/** "Atendida": cierra la llamada (registra quién y cuándo). */
export async function attendTableCall(callId: string) {
    return (
        await apiClient.post<{ call: TableCall }>(
            `/businesses/tables/calls/${encodeURIComponent(callId)}/attend`,
        )
    ).data.call
}

export async function decideMoveRequest(requestId: string, approve: boolean) {
    return (
        await apiClient.post<{ request: MoveRequest; stale: boolean; movedOrderIds: string[] }>(
            `/businesses/tables/move-requests/${encodeURIComponent(requestId)}/${approve ? 'approve' : 'reject'}`,
        )
    ).data
}

export type StaffMoveMode = 'FULL' | 'MERGE' | 'PARTIAL'

export type StaffMoveInput = {
    toTableId: string
    mode: StaffMoveMode
    orderIds?: string[]
    dinerSessionIds?: string[]
    /** Personas que se mueven (se compara con la capacidad de la mesa destino). */
    partySize: number
    /** Mover aunque la mesa destino no alcance (el mesero lo confirmó). */
    force?: boolean
    reason?: string | null
}

/** "Cambiar de mesa" del mesero: cuenta completa, unir cuentas o solo una parte. */
export async function staffMoveTable(fromTableId: string, input: StaffMoveInput) {
    return (
        await apiClient.post<{
            move: {
                fromTableId: string
                toTable: { id: string; number: number; capacity: number }
                orderIds: string[]
                originClosed: boolean
            }
        }>(`/businesses/tables/${encodeURIComponent(fromTableId)}/move`, input)
    ).data.move
}

export type PendingApproval = {
    orderId: string
    orderNumber: number
    tableId: string
    tableNumber: number
    total: number
    itemCount: number
    createdAt: string
}

export type TableAlerts = {
    calls: TableCall[]
    pendingApprovals: PendingApproval[]
    moveRequests: MoveRequest[]
}

/** Todo lo que espera al mesero (llamadas, pedidos por aceptar y solicitudes). */
export async function getTableAlerts() {
    return (await apiClient.get<TableAlerts>('/businesses/tables/alerts')).data
}

export function formatCapacity(capacity: number) {
    return `${capacity} ${capacity === 1 ? 'persona' : 'personas'}`
}
