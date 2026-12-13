import type { Order } from '@/src/lib/api/order-types'

// Reglas del tablero de cocina (KDS). Solo presentación: los cambios de estado los valida el
// backend. Base operativa FIFO: el pedido que lleva más tiempo esperando va primero, así el
// orden no salta con el paso del tiempo y los pedidos nuevos llegan al final de su columna.

export type KitchenColumn = 'incoming' | 'preparing' | 'ready'
export type Urgency = 'normal' | 'warning' | 'critical'

export const KITCHEN_COLUMNS: KitchenColumn[] = ['incoming', 'preparing', 'ready']

/** Minutos objetivo por columna. Advertencia desde el 75 % del objetivo; crítico al superarlo. */
export type KitchenTargets = Record<KitchenColumn, number>

export const DEFAULT_KITCHEN_TARGETS: KitchenTargets = {
    // Desde que se recibió hasta empezar a prepararlo.
    incoming: 5,
    // Desde que se recibió hasta tenerlo listo (lo que espera el cliente).
    preparing: 20,
    // Desde que quedó listo hasta entregarlo.
    ready: 8,
}

export const KITCHEN_TARGET_LIMITS = { min: 1, max: 180 }

const MINUTE = 60_000

function time(iso: string | undefined | null) {
    const value = iso ? new Date(iso).getTime() : NaN
    return Number.isFinite(value) ? value : null
}

/** Último momento en que el pedido entró a `status` (el historial puede repetirlo). */
function enteredStatusAt(order: Order, status: Order['status']) {
    for (let index = order.statusHistory.length - 1; index >= 0; index -= 1) {
        const entry = order.statusHistory[index]
        if (entry?.status === status) return time(entry.createdAt)
    }
    return null
}

/**
 * Cuándo llegó a cocina. Un pedido por QR de mesa llega al aceptarlo (entra a PENDING), no al
 * crearlo; el resto, al crearse.
 */
export function receivedAt(order: Order) {
    const firstPending = order.statusHistory.find((entry) => entry.status === 'PENDING')
    return time(firstPending?.createdAt) ?? time(order.createdAt) ?? 0
}

export function preparingSince(order: Order) {
    return enteredStatusAt(order, 'PREPARING')
}

export function readySince(order: Order) {
    return enteredStatusAt(order, 'READY') ?? time(order.updatedAt) ?? receivedAt(order)
}

export function columnOf(order: Order): KitchenColumn | null {
    // Un pedido que se está guardando (captura en esta pantalla) ya aparece en Entrando.
    if (order.status === 'PENDING') return 'incoming'
    if (order.status === 'PREPARING') return 'preparing'
    if (order.status === 'READY' && !order.handedOverAt) return 'ready'
    return null
}

/** Momento desde el que corre el reloj principal de la columna. */
export function clockStart(order: Order, column: KitchenColumn) {
    return column === 'ready' ? readySince(order) : receivedAt(order)
}

export function elapsedMinutes(from: number, now: number) {
    return Math.max(0, Math.floor((now - from) / MINUTE))
}

export function urgencyFor(minutes: number, target: number): Urgency {
    if (minutes >= target) return 'critical'
    if (minutes >= Math.max(1, Math.floor(target * 0.75))) return 'warning'
    return 'normal'
}

/** "Ahora", "7 min", "1 h 05 min". */
export function formatElapsed(minutes: number) {
    if (minutes < 1) return 'Ahora'
    if (minutes < 60) return `${minutes} min`
    const hours = Math.floor(minutes / 60)
    return `${hours} h ${String(minutes % 60).padStart(2, '0')} min`
}

export type KitchenBoardColumns = Record<KitchenColumn, Order[]>

/**
 * Reparte los pedidos activos en columnas, FIFO dentro de cada una: Entrando y Preparando por
 * llegada (el más antiguo arriba, que también es el más urgente porque todos comparten
 * objetivo); Listos por el tiempo que llevan esperando entrega. Desempate estable por número.
 */
export function buildKitchenColumns(orders: Order[]): KitchenBoardColumns {
    const columns: KitchenBoardColumns = { incoming: [], preparing: [], ready: [] }
    const seen = new Set<string>()
    for (const order of orders) {
        if (seen.has(order.id)) continue
        seen.add(order.id)
        const column = columnOf(order)
        if (column) columns[column].push(order)
    }
    for (const column of KITCHEN_COLUMNS) {
        columns[column].sort(
            (left, right) =>
                clockStart(left, column) - clockStart(right, column) ||
                left.orderNumber - right.orderNumber,
        )
    }
    return columns
}

export function sanitizeTargets(value: unknown): KitchenTargets {
    const source = value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
    const result = { ...DEFAULT_KITCHEN_TARGETS }
    for (const column of KITCHEN_COLUMNS) {
        const raw = Number(source[column])
        if (
            Number.isInteger(raw) &&
            raw >= KITCHEN_TARGET_LIMITS.min &&
            raw <= KITCHEN_TARGET_LIMITS.max
        )
            result[column] = raw
    }
    return result
}

/** Preferencia del dispositivo (la pantalla de cocina), como la del sonido. */
export function kitchenTargetsKey(businessId: string) {
    return `pedilo:kitchen-targets:${businessId}`
}

// ---------------------------------------------------------------------------------------------
// Cola de próximos movimientos (Enter). Orden predecible: primero arrancar lo que entra, luego
// terminar lo que se prepara, luego entregar lo listo; dentro de cada etapa, FIFO (que también
// es el orden de urgencia, porque todos los pedidos de una etapa comparten objetivo). El paso del
// tiempo no reordena la cola.

export type KitchenActionTarget = 'preparing' | 'ready' | 'delivered'

export type KitchenAction = {
    order: Order
    from: KitchenColumn
    to: KitchenActionTarget
}

const ACTION_TARGET: Record<KitchenColumn, KitchenActionTarget> = {
    incoming: 'preparing',
    preparing: 'ready',
    ready: 'delivered',
}

export const KITCHEN_STAGE_LABEL: Record<KitchenColumn | KitchenActionTarget, string> = {
    incoming: 'Entrando',
    preparing: 'Preparando',
    ready: 'Listo',
    delivered: 'Entregado',
}

/**
 * Un pedido recién empezado no se ofrece a Enter como "Listo" hasta pasado este tiempo: así
 * pulsar Enter varias veces no termina algo que se acaba de empezar. Su botón sí lo permite.
 */
export const MIN_PREPARING_BEFORE_QUEUE_MS = 60_000

/**
 * Listos que nadie marcó como entregados: pasado este tiempo se dan por entregados solos y
 * salen del tablero (siguen en el historial).
 */
export const READY_AUTO_HAND_OVER_MS = 5 * 60_000

/** ¿Ya pasó el tiempo para darlo por entregado solo? Los de domicilio siguen su propio flujo. */
export function shouldAutoHandOver(order: Order, now: number) {
    return (
        columnOf(order) === 'ready' &&
        canAdvanceOnBoard(order, 'ready') &&
        now - readySince(order) >= READY_AUTO_HAND_OVER_MS
    )
}

/** ¿Este pedido puede avanzar desde el tablero? (botón o cola) */
export function canAdvanceOnBoard(order: Order, column: KitchenColumn) {
    if (!canMoveUnconfirmed(order)) return false
    // A domicilio sale de Listos con el flujo del repartidor, no con "Entregar".
    if (column === 'ready' && order.fulfillmentType === 'DELIVERY') return false
    return true
}

export function buildActionQueue(
    columns: KitchenBoardColumns,
    options: { now: number; busyIds: ReadonlySet<string> },
): KitchenAction[] {
    const queue: KitchenAction[] = []
    // KITCHEN_COLUMNS ya va en orden de etapa y cada columna ya está en FIFO.
    for (const column of KITCHEN_COLUMNS) {
        for (const order of columns[column]) {
            if (options.busyIds.has(order.id) || !canAdvanceOnBoard(order, column)) continue
            if (column === 'preparing') {
                const since = preparingSince(order)
                if (since !== null && options.now - since < MIN_PREPARING_BEFORE_QUEUE_MS) continue
            }
            queue.push({ order, from: column, to: ACTION_TARGET[column] })
        }
    }
    return queue
}

// ---------------------------------------------------------------------------------------------
// Arrastrar y soltar. Solo se avanza o regresa una etapa a la vez (el backend aplica las mismas
// reglas). Entregar sigue siendo con su botón: soltar no saca pedidos del tablero.

/** Estado que guarda cada columna al recibir un pedido arrastrado. */
export const KITCHEN_COLUMN_STATUS: Record<KitchenColumn, Order['status']> = {
    incoming: 'PENDING',
    preparing: 'PREPARING',
    ready: 'READY',
}

/** Entregas a domicilio ya pedidas o en curso: el repartidor ya cuenta con el pedido. */
const ACTIVE_DISPATCH = new Set(['PENDING', 'ACCEPTED', 'PICKED_UP'])

export type KitchenDropRule =
    | { allowed: true; kind: 'reorder' }
    | { allowed: true; kind: 'move'; status: Order['status']; back: boolean }
    | { allowed: false; reason: string }

/** ¿Se puede soltar este pedido en `to`? Misma columna: reordenar prioridades. */
export function kitchenDropRule(
    order: Order,
    from: KitchenColumn,
    to: KitchenColumn,
): KitchenDropRule {
    if (from === to) return { allowed: true, kind: 'reorder' }
    const step = KITCHEN_COLUMNS.indexOf(to) - KITCHEN_COLUMNS.indexOf(from)
    if (Math.abs(step) !== 1)
        return {
            allowed: false,
            reason:
                step > 0
                    ? `Primero pasa por ${KITCHEN_STAGE_LABEL.preparing}`
                    : `Regrésalo primero a ${KITCHEN_STAGE_LABEL.preparing}`,
        }
    const back = step < 0
    if (back && order.dispatch && ACTIVE_DISPATCH.has(order.dispatch.status))
        return { allowed: false, reason: 'Ya tiene una entrega a domicilio en curso' }
    return { allowed: true, kind: 'move', status: KITCHEN_COLUMN_STATUS[to], back }
}

/** ¿Se puede tomar esta tarjeta para arrastrarla? */
export function canDragOnBoard(order: Order) {
    return canMoveUnconfirmed(order)
}

/**
 * Una orden que aún no entra al servidor se puede mover mientras se guarda (o si se tomó sin
 * internet y tiene número temporal): el movimiento queda en el dispositivo y se envía en cuanto
 * el servidor la confirma, así la cocina no espera a que termine de guardarse para empezarla.
 * La que falló y se está reintentando sin número temporal espera su envío.
 */
function canMoveUnconfirmed(order: Order) {
    return order.creationState !== 'uncertain' || order.provisionalNumber !== undefined
}

// ---------------------------------------------------------------------------------------------
// Orden manual dentro de cada columna (prioridades de cocina). Se guarda en el dispositivo, como
// los tiempos objetivo. Lo que no tiene lugar guardado (pedidos nuevos, movidos con botón o desde
// otra pantalla) va al final, en orden de llegada: así un pedido nuevo nunca se cuela delante.

export type KitchenManualOrder = Record<KitchenColumn, string[]>

export const EMPTY_MANUAL_ORDER: KitchenManualOrder = { incoming: [], preparing: [], ready: [] }

export function kitchenOrderKey(businessId: string) {
    return `pedilo:kitchen-order:${businessId}`
}

export function sanitizeManualOrder(value: unknown): KitchenManualOrder {
    const source = value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
    const result: KitchenManualOrder = { incoming: [], preparing: [], ready: [] }
    for (const column of KITCHEN_COLUMNS) {
        const list = source[column]
        if (Array.isArray(list))
            result[column] = [...new Set(list.filter((id): id is string => typeof id === 'string'))]
    }
    return result
}

/** Aplica el orden manual sobre columnas ya en FIFO (el FIFO desempata lo que no tiene lugar). */
export function applyManualOrder(
    columns: KitchenBoardColumns,
    manual: KitchenManualOrder,
): KitchenBoardColumns {
    const result = { ...columns }
    for (const column of KITCHEN_COLUMNS) {
        const list = manual[column]
        if (list.length === 0) continue
        const rank = new Map(list.map((id, index) => [id, index]))
        result[column] = columns[column]
            .map((order, fifo) => ({ order, fifo, rank: rank.get(order.id) ?? Infinity }))
            .sort((left, right) => left.rank - right.rank || left.fifo - right.fifo)
            .map((entry) => entry.order)
    }
    return result
}

/** Coloca `orderId` en `index` de la columna, tomando como base lo que se ve ahora. */
export function placeInColumn(
    manual: KitchenManualOrder,
    visible: Order[],
    column: KitchenColumn,
    orderId: string,
    index: number,
): KitchenManualOrder {
    const ids = visible.map((order) => order.id).filter((id) => id !== orderId)
    ids.splice(Math.max(0, Math.min(index, ids.length)), 0, orderId)
    return { ...manual, [column]: ids }
}

/**
 * Quita el lugar guardado de un pedido en una columna: al llegar a ella (con botón, Enter u otra
 * pantalla) va al final. Su lugar en la columna de origen se conserva: si el cambio falla o se
 * deshace, vuelve exactamente a donde estaba.
 */
export function forgetPlace(
    manual: KitchenManualOrder,
    column: KitchenColumn,
    orderId: string,
): KitchenManualOrder {
    if (!manual[column].includes(orderId)) return manual
    return { ...manual, [column]: manual[column].filter((id) => id !== orderId) }
}

/** Olvida los pedidos que ya salieron del tablero. */
export function pruneManualOrder(
    manual: KitchenManualOrder,
    onBoard: ReadonlySet<string>,
): KitchenManualOrder {
    let changed = false
    const result = { ...manual }
    for (const column of KITCHEN_COLUMNS) {
        const kept = manual[column].filter((id) => onBoard.has(id))
        if (kept.length !== manual[column].length) {
            result[column] = kept
            changed = true
        }
    }
    return changed ? result : manual
}
