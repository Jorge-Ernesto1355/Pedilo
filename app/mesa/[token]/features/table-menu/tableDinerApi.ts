import { normalizeApiError } from '@/app/auth/lib/client/api-error'
import { publicApiClient } from '@/src/lib/api/publicClient'

/** Horario del restaurante según el servidor (la hora del dispositivo no cuenta). */
export type TableOrdering = {
    /** Se pueden enviar pedidos nuevos. */
    acceptingOrders: boolean
    /** Dentro del turno (aún se puede llamar al mesero o pedir la cuenta). */
    open: boolean
    reason: string
    /** Aviso para el comensal cuando no se aceptan pedidos. */
    message: string | null
    nextOpenAt: string | null
}

/** "El mesero debe activar la mesa": si aplica y si la mesa ya tiene la cuenta abierta. */
export type TableActivation = { required: boolean; active: boolean }

export type DinerTable = {
    table: { number: number; capacity: number }
    business: { name: string; slug: string; logoUrl: string | null }
    ordering?: TableOrdering | null
    activation?: TableActivation | null
}

export type DinerOrderStatus =
    'PENDING_APPROVAL' | 'PENDING' | 'PREPARING' | 'READY' | 'REJECTED' | 'CANCELLED'

export type DinerOrder = {
    id: string
    orderNumber: number
    status: DinerOrderStatus
    total: number
    createdAt: string
    rejectedReason: string | null
    /** true si lo quitó el restaurante (no el propio comensal). Opcional: servidores previos. */
    cancelledByStaff?: boolean
    cancelledReason?: string | null
    items: { name: string; quantity: number }[]
}

export type DinerOrderPayload = {
    items: Array<{
        productId: string
        quantity: number
        optionIds: string[]
        comboChoiceIds?: string[]
        expectedUnitPrice?: number
    }>
    notes?: string
    expectedSubtotal?: number
    acceptPriceChange?: boolean
}

const DINER_HEADER = 'X-Diner-Session'

async function request<T>(call: () => Promise<{ data: T }>) {
    try {
        return (await call()).data
    } catch (error) {
        throw normalizeApiError(error)
    }
}

const path = (token: string, rest = '') => `/public/tables/${encodeURIComponent(token)}${rest}`

/** Abre (o reutiliza) la sesión anónima del comensal en esta mesa. Sin registro. */
/** Límites que valida el servidor (vienen de él: un solo lugar de configuración). */
export type DinerLimits = { maxPendingPerDiner: number }

/** Mesa a la que se cambió el comensal (si vuelve a abrir el QR de la mesa que dejó). */
export type MovedTo = { number: number; qrToken: string }

export function startDinerSession(token: string, dinerToken: string | null) {
    return request(() =>
        publicApiClient.post<
            DinerTable & { dinerToken: string; limits: DinerLimits; movedTo: MovedTo | null }
        >(path(token, '/diner-session'), dinerToken ? { dinerToken } : {}),
    )
}

export type TableCallType = 'WAITER' | 'BILL'
export type DinerCall = { type: TableCallType; createdAt: string }
export type DinerMoveRequest = {
    id: string
    toTableNumber: number
    partySize: number
    status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED'
    createdAt: string
    decidedAt: string | null
}
export type DinerStatus = {
    ordering?: TableOrdering | null
    activation?: TableActivation | null
    orders: DinerOrder[]
    /** Llamadas pendientes de la mesa (de cualquier comensal). */
    calls: DinerCall[]
    moveRequest: DinerMoveRequest | null
}

/** Pedidos del comensal, llamadas pendientes de la mesa y su solicitud de cambio. */
export function getDinerStatus(token: string, dinerToken: string) {
    return request(() =>
        publicApiClient.get<DinerStatus>(path(token, '/orders'), {
            headers: { [DINER_HEADER]: dinerToken },
        }),
    )
}

export function requestTableCall(token: string, dinerToken: string, type: TableCallType) {
    return request(() =>
        publicApiClient.post<{ call: DinerCall; created: boolean; cooldownSeconds: number }>(
            path(token, '/calls'),
            { type },
            { headers: { [DINER_HEADER]: dinerToken } },
        ),
    )
}

export type MoveOption = { number: number; capacity: number; occupied: boolean }

export function getMoveOptions(token: string, dinerToken: string, partySize: number) {
    return request(() =>
        publicApiClient.get<{ tables: MoveOption[] }>(path(token, '/move-options'), {
            params: { partySize },
            headers: { [DINER_HEADER]: dinerToken },
        }),
    ).then((body) => body.tables)
}

export type MoveOutcome =
    | { status: 'MOVED'; table: { number: number; capacity: number; qrToken: string } }
    | { status: 'REQUESTED'; request: DinerMoveRequest }

export function moveToTable(
    token: string,
    dinerToken: string,
    input: { tableNumber: number; partySize: number },
) {
    return request(() =>
        publicApiClient.post<MoveOutcome>(path(token, '/move'), input, {
            headers: { [DINER_HEADER]: dinerToken },
        }),
    )
}

export function cancelMoveRequest(token: string, dinerToken: string, requestId: string) {
    return request(() =>
        publicApiClient.post(
            path(token, `/move-requests/${encodeURIComponent(requestId)}/cancel`),
            undefined,
            { headers: { [DINER_HEADER]: dinerToken } },
        ),
    )
}

export function createDinerOrder(
    token: string,
    dinerToken: string,
    payload: DinerOrderPayload,
    idempotencyKey: string,
) {
    return request(() =>
        publicApiClient.post<{ order: DinerOrder }>(path(token, '/orders'), payload, {
            headers: { [DINER_HEADER]: dinerToken, 'Idempotency-Key': idempotencyKey },
        }),
    ).then((body) => body.order)
}

/** Cancela un pedido propio mientras sigue esperando al mesero. */
export function cancelDinerOrder(token: string, dinerToken: string, orderId: string) {
    return request(() =>
        publicApiClient.post(
            path(token, `/orders/${encodeURIComponent(orderId)}/cancel`),
            undefined,
            {
                headers: { [DINER_HEADER]: dinerToken },
            },
        ),
    )
}
