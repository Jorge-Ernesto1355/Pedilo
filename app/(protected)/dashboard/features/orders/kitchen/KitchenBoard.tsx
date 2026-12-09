'use client'

import {
    useCallback,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
    type ReactNode,
} from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import {
    Ban,
    ChefHat,
    CloudOff,
    Info,
    Maximize2,
    Minimize2,
    Timer,
    Volume2,
    VolumeX,
    WifiOff,
} from 'lucide-react'
import type { Order, OrderStatus } from '@/src/lib/api/order-types'
import { notify } from '@/src/lib/notifications/notify'
import { useAuthStore } from '@/store/authStore'
import { useOrderEventsStore } from '@/store/orderEventsStore'
import { DashboardErrorState } from '../../../components/DashboardErrorState'
import { getOrderSoundPreferenceKey } from '../services/orderEvents'
import { OrderDeliveryPanel } from '../delivery/OrderDeliveryPanel'
import { useKitchenOrders, useOrderHandOverMutation } from '../useOrders'
import { useOutboxPendingOrders } from '../outbox/useOrderOutbox'
import { applyMoves, isOptimisticOrderId, queueKitchenMove } from './kitchenMoves'
import { useKitchenMoves } from './useKitchenMoves'
import { RequestsTray } from '../requests/RequestsTray'
import { orderNumberLabel } from '../orderDisplay'
import { KitchenTicket } from './KitchenTicket'
import { describeAction, KitchenNextActions, useEnterToAdvance } from './KitchenNextActions'
import {
    connectionState,
    useKitchenSnapshot,
    useOnlineStatus,
    type KitchenConnection,
} from './kitchenConnection'
import {
    applyManualOrder,
    buildActionQueue,
    buildKitchenColumns,
    canAdvanceOnBoard,
    canDragOnBoard,
    DEFAULT_KITCHEN_TARGETS,
    EMPTY_MANUAL_ORDER,
    forgetPlace,
    KITCHEN_COLUMNS,
    KITCHEN_STAGE_LABEL,
    KITCHEN_TARGET_LIMITS,
    kitchenDropRule,
    kitchenOrderKey,
    kitchenTargetsKey,
    placeInColumn,
    pruneManualOrder,
    READY_AUTO_HAND_OVER_MS,
    sanitizeManualOrder,
    sanitizeTargets,
    shouldAutoHandOver,
    type KitchenAction,
    type KitchenColumn,
    type KitchenManualOrder,
    type KitchenTargets,
} from './kitchenRules'
import { settleSpring, useKitchenDrag, type KitchenDrop } from './useKitchenDrag'
import {
    COLUMN_ACCENT,
    DragOverlay,
    DropSlot,
    FlightOverlay,
    useCardFlight,
} from './KitchenDragLayer'

const columnMeta: Record<
    KitchenColumn,
    {
        title: string
        empty: string
        dot: string
        surface: string
        action: { label: string; className: string } | null
    }
> = {
    incoming: {
        title: 'Entrando',
        empty: 'No hay pedidos nuevos',
        dot: 'bg-[#F5A000]',
        surface: 'bg-[#EEF2F7]',
        action: {
            label: 'Empezar a preparar',
            className: 'bg-[#2451C5] text-white hover:bg-[#1E40AF] focus-visible:ring-[#2451C5]/30',
        },
    },
    preparing: {
        title: 'Preparando',
        empty: 'No hay pedidos en preparación',
        dot: 'bg-[#315FE8]',
        // La columna de trabajo activo es la que más destaca.
        surface: 'bg-[#E4ECFF]',
        action: {
            label: 'Marcar como listo',
            className: 'bg-[#1F7A47] text-white hover:bg-[#18653A] focus-visible:ring-[#1F7A47]/30',
        },
    },
    ready: {
        title: 'Listos',
        empty: 'No hay pedidos pendientes de entrega',
        dot: 'bg-[#39A86B]',
        surface: 'bg-[#EEF2F7]',
        action: {
            label: 'Entregar pedido',
            className: 'bg-[#12234A] text-white hover:bg-[#0B1733] focus-visible:ring-[#12234A]/30',
        },
    },
}

const nextStatusOf: Partial<Record<KitchenColumn, OrderStatus>> = {
    incoming: 'PREPARING',
    preparing: 'READY',
}

/** Reloj del tablero: los tiempos se muestran en minutos, basta refrescar cada 15 s. */
function useNow(intervalMs = 15_000) {
    const [now, setNow] = useState(() => Date.now())
    useEffect(() => {
        const timer = window.setInterval(() => setNow(Date.now()), intervalMs)
        return () => window.clearInterval(timer)
    }, [intervalMs])
    return now
}

function useKitchenTargets(businessId: string | null | undefined) {
    const [targets, setTargets] = useState<KitchenTargets>(DEFAULT_KITCHEN_TARGETS)
    useEffect(() => {
        if (!businessId) return
        try {
            const saved = window.localStorage.getItem(kitchenTargetsKey(businessId))
            // Preferencia del dispositivo: se lee una sola vez al montar.
            // eslint-disable-next-line react-hooks/set-state-in-effect
            if (saved) setTargets(sanitizeTargets(JSON.parse(saved)))
        } catch {
            // Sin almacenamiento se usan los tiempos iniciales.
        }
    }, [businessId])
    function save(next: KitchenTargets) {
        setTargets(next)
        if (!businessId) return
        try {
            window.localStorage.setItem(kitchenTargetsKey(businessId), JSON.stringify(next))
        } catch {
            // Se mantiene para esta sesión.
        }
    }
    return [targets, save] as const
}

/** Orden manual de cada columna (prioridades), guardado en este dispositivo. */
function useKitchenManualOrder(businessId: string | null | undefined) {
    const [order, setOrder] = useState<KitchenManualOrder>(EMPTY_MANUAL_ORDER)
    const latest = useRef(order)
    useEffect(() => {
        if (!businessId) return
        try {
            const saved = window.localStorage.getItem(kitchenOrderKey(businessId))
            if (!saved) return
            const value = sanitizeManualOrder(JSON.parse(saved))
            latest.current = value
            // Preferencia del dispositivo: se lee una sola vez al montar.
            // eslint-disable-next-line react-hooks/set-state-in-effect
            setOrder(value)
        } catch {
            // Sin almacenamiento: orden de llegada.
        }
    }, [businessId])
    const update = useCallback(
        (change: (current: KitchenManualOrder) => KitchenManualOrder) => {
            const next = change(latest.current)
            if (next === latest.current) return
            latest.current = next
            setOrder(next)
            if (!businessId) return
            try {
                window.localStorage.setItem(kitchenOrderKey(businessId), JSON.stringify(next))
            } catch {
                // Se mantiene para esta sesión.
            }
        },
        [businessId],
    )
    return [order, update, latest] as const
}

type StatusChangeCallbacks = { onError?: () => void }

export function KitchenBoard({
    onOpenOrder,
    onStatusChange,
    statusPendingIds,
    statusErrorOrderId,
    statusErrorMessage,
    viewSwitch,
    newOrderButton,
    businessName,
    currency,
    timezone,
}: {
    onOpenOrder: (orderId: string) => void
    /** Recibe el pedido para los avisos de lealtad al terminarlo. */
    onStatusChange: (
        orderId: string,
        status: OrderStatus,
        order: Order,
        callbacks?: StatusChangeCallbacks,
    ) => void
    statusPendingIds: Set<string>
    statusErrorOrderId: string | null
    statusErrorMessage?: string
    viewSwitch: ReactNode
    newOrderButton: ReactNode
    businessName: string
    currency: string
    timezone: string
}) {
    const businessId = useAuthStore((state) => state.user?.businessId)
    const userId = useAuthStore((state) => state.user?.id)
    const query = useKitchenOrders()
    const handOver = useOrderHandOverMutation()
    const [handOverErrorId, setHandOverErrorId] = useState<string | null>(null)
    const recentOrderIds = useOrderEventsStore((state) => state.recentOrderIds)
    const unseenOrderIds = useOrderEventsStore((state) => state.unseenOrderIds)
    const markReviewed = useOrderEventsStore((state) => state.markReviewed)
    // Los pedidos nuevos que ya aparecen en el tablero cuentan como vistos: así el contador de
    // Pedidos baja sin tener que entrar al historial.
    useEffect(() => {
        const markVisibleOrders = () => {
            if (!query.isSuccess || query.isFetching || document.visibilityState !== 'visible')
                return
            const boardIds = new Set(query.data.orders.map((order) => order.id))
            markReviewed(unseenOrderIds.filter((id) => boardIds.has(id)))
        }
        markVisibleOrders()
        document.addEventListener('visibilitychange', markVisibleOrders)
        return () => document.removeEventListener('visibilitychange', markVisibleOrders)
    }, [markReviewed, query.data, query.isFetching, query.isSuccess, unseenOrderIds])
    const now = useNow()
    const [targets, saveTargets] = useKitchenTargets(businessId)
    // Conexión: sin red, o con red pero el servidor no responde (la lista falla o los avisos en
    // vivo no logran reconectar). Mientras tanto el tablero queda en solo lectura.
    const online = useOnlineStatus()
    const liveStatus = useOrderEventsStore((state) => state.connectionStatus)
    const liveAttempts = useOrderEventsStore((state) => state.reconnectAttempts)
    const connection = connectionState({
        online,
        // Dos fallas seguidas (no un parpadeo de red) o los avisos en vivo sin reconectar.
        serverFailing:
            query.isError ||
            query.failureCount >= 2 ||
            (liveStatus === 'reconnecting' && liveAttempts >= 2),
    })
    // Sin internet la cocina sigue trabajando: los movimientos se guardan en el dispositivo y se
    // envían al volver. Solo con el servidor caído (con internet) el tablero queda en lectura.
    const offline = connection === 'offline'
    const readOnly = connection === 'unavailable'
    const snapshot = useKitchenSnapshot(businessId, query.data?.orders, query.dataUpdatedAt)
    // Sin respuesta del servidor y sin datos en pantalla: la copia guardada en el dispositivo.
    const usingSnapshot =
        !query.data &&
        Boolean(snapshot) &&
        (query.isError || query.failureCount > 0 || query.fetchStatus === 'paused' || !online)
    // Sobre la copia guardada también se ven las órdenes tomadas sin internet (con la lista del
    // servidor ya llegan mezcladas desde useOrders).
    // Sin internet el tablero siempre se muestra (aunque no haya copia): ahí aparecen los
    // pedidos que se toman mientras tanto.
    const pendingOrders = useOutboxPendingOrders()
    const offlineBoard = !query.data && connection === 'offline'
    const snapshotOrders = useMemo(() => {
        if (!usingSnapshot && !offlineBoard) return undefined
        const saved = usingSnapshot ? (snapshot?.orders ?? []) : []
        const known = new Set(saved.map((order) => order.id))
        return [...pendingOrders.filter((order) => !known.has(order.id)), ...saved]
    }, [offlineBoard, pendingOrders, snapshot, usingSnapshot])
    // Encima, lo que la cocina movió y aún no se envía.
    const moves = useKitchenMoves()
    const rawOrders = query.data?.orders ?? snapshotOrders
    const visibleOrders = useMemo(
        () => (rawOrders ? applyMoves(rawOrders, moves) : undefined),
        [moves, rawOrders],
    )
    // Sin internet se trabaja también sobre la copia guardada (sin lectura del servidor).
    const boardReady = query.isSuccess || (offline && visibleOrders !== undefined)
    const queuedOrderIds = useMemo(() => new Set(moves.map((move) => move.orderId)), [moves])
    const lastUpdatedAt = query.data ? query.dataUpdatedAt : (snapshot?.savedAt ?? null)
    const [manualOrder, updateManualOrder] = useKitchenManualOrder(businessId)
    const fifoColumns = useMemo(() => buildKitchenColumns(visibleOrders ?? []), [visibleOrders])
    // Prioridades que la cocina acomodó a mano; lo nuevo llega al final de su columna.
    const columns = useMemo(
        () => applyManualOrder(fifoColumns, manualOrder),
        [fifoColumns, manualOrder],
    )
    // Los pedidos que ya salieron del tablero se olvidan (solo con datos del servidor).
    useEffect(() => {
        if (!query.isSuccess) return
        const onBoard = new Set(query.data.orders.map((order) => order.id))
        updateManualOrder((current) => pruneManualOrder(current, onBoard))
    }, [query.data, query.isSuccess, updateManualOrder])
    const [tab, setTab] = useState<KitchenColumn | null>(null)
    // Móvil: arranca en la primera etapa con pedidos; luego manda la elección del usuario.
    const activeTab =
        tab ?? KITCHEN_COLUMNS.find((column) => columns[column].length > 0) ?? 'incoming'
    const busyIds = useMemo(
        () => new Set([...statusPendingIds, ...handOver.pendingOrderIds]),
        [statusPendingIds, handOver.pendingOrderIds],
    )
    // Próximos movimientos: se recalcula con cada cambio de pedidos, de estado en curso o de
    // reloj (un pedido recién empezado entra a la cola pasado un minuto).
    const queue = useMemo(
        () => (readOnly ? [] : buildActionQueue(columns, { now, busyIds })),
        [columns, now, busyIds, readOnly],
    )
    // Listos por más de 5 min: se dan por entregados solos (una vez por pedido; si el servidor
    // lo rechaza, la tarjeta vuelve y se entrega a mano). Sin conexión se espera.
    const autoHandedOver = useRef(new Set<string>())
    const requestHandOverRef = useRef(requestHandOver)
    useLayoutEffect(() => {
        requestHandOverRef.current = requestHandOver
    })
    useEffect(() => {
        if (readOnly || !boardReady) return
        for (const order of columns.ready) {
            if (autoHandedOver.current.has(order.id) || !shouldAutoHandOver(order, now)) continue
            autoHandedOver.current.add(order.id)
            requestHandOverRef.current(order)
        }
    }, [boardReady, columns.ready, now, readOnly])

    /**
     * Sin internet (o si el pedido ya tiene cambios esperando, o aún no entra) el movimiento se
     * guarda en el dispositivo y se envía después, en orden. Si no, va directo al servidor.
     */
    function shouldQueue(order: Order) {
        return offline || queuedOrderIds.has(order.id) || isOptimisticOrderId(order.id)
    }

    function changeStatus(
        orderId: string,
        status: OrderStatus,
        order: Order,
        callbacks?: StatusChangeCallbacks,
    ) {
        if (userId && businessId && shouldQueue(order)) {
            queueKitchenMove({
                userId,
                businessId,
                orderId,
                kind: 'status',
                status,
                fromStatus: order.status,
            })
            return
        }
        onStatusChange(orderId, status, order, callbacks)
    }

    function requestHandOver(order: Order, callbacks?: { onError?: () => void }) {
        if (userId && businessId && shouldQueue(order)) {
            queueKitchenMove({
                userId,
                businessId,
                orderId: order.id,
                kind: 'handover',
                fromStatus: order.status,
            })
            return
        }
        if (callbacks) handOver.handOver(order.id, callbacks)
        else handOver.handOver(order.id)
    }
    const rootRef = useRef<HTMLDivElement>(null)
    const reducedMotion = useReducedMotion() ?? false
    const flight = useCardFlight(rootRef, reducedMotion)
    const [movedId, setMovedId] = useState<string | null>(null)
    const [announcement, setAnnouncement] = useState('')
    useEffect(() => {
        if (!movedId) return
        const timer = window.setTimeout(() => setMovedId(null), 1_600)
        return () => window.clearTimeout(timer)
    }, [movedId])

    function runAction(action: KitchenAction) {
        advance(action.order, action.from)
        setMovedId(action.order.id)
        setAnnouncement(`Pedido ${describeAction(action)}`)
    }
    const runNext = useEnterToAdvance(queue, runAction, boardReady && !readOnly)

    function advance(order: Order, column: KitchenColumn) {
        setHandOverErrorId(null)
        const next = nextStatusOf[column]
        if (next) {
            const to: KitchenColumn = column === 'incoming' ? 'preparing' : 'ready'
            // Llega al final de su nueva columna, como al arrastrarlo.
            updateManualOrder((current) => forgetPlace(current, to, order.id))
            flight.launch(order.id, to)
            changeStatus(order.id, next, order)
            return
        }
        requestHandOver(order, { onError: () => setHandOverErrorId(order.id) })
    }

    // -----------------------------------------------------------------------------------------
    // Arrastrar y soltar

    const [overlayHeight, setOverlayHeight] = useState<number | null>(null)
    // Copia del pedido al levantarlo: si otra pantalla lo cambia, la tarjeta flotante no se vacía.
    const [draggedOrder, setDraggedOrder] = useState<Order | null>(null)
    const findIn = (column: KitchenColumn, orderId: string) =>
        columns[column].find((order) => order.id === orderId)

    const drag = useKitchenDrag({
        rootRef,
        enabled: boardReady && !readOnly,
        reducedMotion,
        canDrag: (orderId) => {
            const order = visibleOrders?.find((item) => item.id === orderId)
            return Boolean(order && canDragOnBoard(order) && !busyIds.has(orderId))
        },
        decide: (orderId, from, to) => {
            const order = findIn(from, orderId)
            if (!order) return { allowed: false, reason: 'El pedido cambió en otra pantalla' }
            if (readOnly && from !== to)
                return { allowed: false, reason: 'El servidor no responde: los cambios esperan' }
            const rule = kitchenDropRule(order, from, to)
            return rule.allowed ? { allowed: true, reason: null } : rule
        },
        countIn: (column, orderId) =>
            columns[column].filter((order) => order.id !== orderId).length,
        onStart: (state) => {
            const order = findIn(state.from, state.orderId) ?? null
            setDraggedOrder(order)
            setOverlayHeight(null)
            if (order)
                setAnnouncement(
                    `Moviendo el pedido ${orderNumberLabel(order)}. Suéltalo en otra etapa o en otro lugar de ${KITCHEN_STAGE_LABEL[state.from]}. Escape cancela.`,
                )
        },
        onDrop: (drop) => handleDrop(drop),
        onReject: (state) => setAnnouncement(`No se movió: ${state.reason ?? 'no disponible'}`),
        onCancel: () => setAnnouncement('Movimiento cancelado'),
    })
    const dragState = drag.state

    // El pedido ya aparece en su nueva columna: la tarjeta real toma el lugar de la flotante.
    const { finishCommit } = drag
    useLayoutEffect(() => {
        if (dragState?.phase !== 'committing' || !dragState.target) return
        if (columns[dragState.target.column].some((order) => order.id === dragState.orderId))
            finishCommit()
    }, [columns, dragState, finishCommit])
    // Otra pantalla lo movió (o se entregó solo) mientras se arrastraba: se suelta.
    useLayoutEffect(() => {
        if (dragState?.phase !== 'dragging') return
        if (columns[dragState.from].some((order) => order.id === dragState.orderId)) return
        finishCommit()
        const order = draggedOrder
        notify.info({
            title: order ? `El pedido ${orderNumberLabel(order)} cambió` : 'El pedido cambió',
            description: 'Otra pantalla lo movió mientras lo arrastrabas.',
        })
    }, [columns, draggedOrder, dragState, finishCommit])
    // Tarjetas que cambian de columna sin arrastrarlas (botón, Enter, Deshacer).
    const { flight: activeFlight, land } = flight
    useLayoutEffect(() => {
        if (!activeFlight || activeFlight.launched) return
        land(columns[activeFlight.column].some((order) => order.id === activeFlight.orderId))
    }, [activeFlight, columns, land])
    // Al pasar sobre otra etapa, su final (donde quedará el pedido) se deja ver.
    const hoverColumn =
        dragState?.phase === 'dragging' &&
        dragState.allowed &&
        dragState.target?.via === 'column' &&
        dragState.target.column !== dragState.from
            ? dragState.target.column
            : null
    useEffect(() => {
        if (!hoverColumn) return
        const timer = window.setTimeout(() => {
            const scroller = rootRef.current
                ?.querySelector(`[data-kitchen-list="${hoverColumn}"]`)
                ?.closest<HTMLElement>('[data-kitchen-scroll]')
            if (!scroller || scroller.scrollHeight <= scroller.clientHeight + 1) return
            scroller.scrollTo({
                top: scroller.scrollHeight,
                behavior: reducedMotion ? 'auto' : 'smooth',
            })
        }, 280)
        return () => window.clearTimeout(timer)
    }, [hoverColumn, reducedMotion])

    // -----------------------------------------------------------------------------------------
    // Soltar y deshacer. El cambio se aplica al instante; el aviso ofrece deshacerlo.

    const latestRef = useRef({ columns, busyIds, readOnly })
    useLayoutEffect(() => {
        latestRef.current = { columns, busyIds, readOnly }
    })
    const undoToast = useRef<{ id: string; orderId: string } | null>(null)
    const pendingUndo = useRef<{ orderId: string; run: () => void } | null>(null)

    function offerUndo(options: {
        title: string
        description?: string
        orderId: string
        run: () => void
    }) {
        if (undoToast.current) notify.dismiss(undoToast.current.id)
        let id = ''
        id = notify.info({
            title: options.title,
            description: options.description,
            duration: 6_000,
            dedupeKey: `kitchen-undo:${options.orderId}:${Date.now()}`,
            button: {
                title: 'Deshacer',
                onClick: () => {
                    notify.dismiss(id)
                    if (undoToast.current?.id === id) undoToast.current = null
                    undoActions.current.run(options.run)
                },
            },
        })
        undoToast.current = { id, orderId: options.orderId }
    }

    function dismissUndo(orderId: string) {
        if (undoToast.current?.orderId !== orderId) return
        notify.dismiss(undoToast.current.id)
        undoToast.current = null
    }

    function handleDrop({ orderId, from, to, index }: KitchenDrop): 'done' | 'committing' {
        const order = findIn(from, orderId)
        if (!order) return 'done'
        const label = orderNumberLabel(order)
        if (from === to) {
            const previous = manualOrder[from]
            updateManualOrder((current) =>
                placeInColumn(current, columns[from], from, orderId, index),
            )
            setMovedId(orderId)
            setAnnouncement(
                `Pedido ${label} en el lugar ${index + 1} de ${KITCHEN_STAGE_LABEL[from]}`,
            )
            offerUndo({
                title: `Pedido ${label} reordenado`,
                description: `Ahora va en el lugar ${index + 1} de ${KITCHEN_STAGE_LABEL[from]}.`,
                orderId,
                run: () => undoActions.current.reorder(orderId, from, previous),
            })
            return 'done'
        }
        const rule = kitchenDropRule(order, from, to)
        if (!rule.allowed || rule.kind !== 'move') return 'done'
        // Su lugar en la columna de origen queda guardado: si falla o se deshace, vuelve ahí.
        const sourceIds = columns[from].map((item) => item.id)
        const previousTarget = manualOrder[to]
        updateManualOrder((current) => ({
            ...current,
            [from]: sourceIds,
            [to]: [...columns[to].map((item) => item.id).filter((id) => id !== orderId), orderId],
        }))
        setMovedId(orderId)
        changeStatus(orderId, rule.status, order, {
            onError: () => {
                updateManualOrder((current) => ({ ...current, [to]: previousTarget }))
                dismissUndo(orderId)
            },
        })
        setAnnouncement(`Pedido ${label} movido a ${KITCHEN_STAGE_LABEL[to]}`)
        offerUndo({
            title: `Pedido ${label} movido a ${KITCHEN_STAGE_LABEL[to]}`,
            orderId,
            run: () => undoActions.current.move(orderId, from, to, sourceIds),
        })
        return 'committing'
    }

    function undoMove(
        orderId: string,
        from: KitchenColumn,
        to: KitchenColumn,
        sourceIds: string[],
    ) {
        const { columns: current, busyIds: busy, readOnly: serverDown } = latestRef.current
        const order = current[to].find((item) => item.id === orderId)
        if (!order) {
            notify.info({
                title: 'Ya no se puede deshacer',
                description: 'El pedido cambió mientras tanto.',
            })
            return
        }
        if (serverDown) {
            notify.warning({
                title: 'El servidor no responde',
                description: 'Podrás moverlo en cuanto vuelva a responder.',
            })
            return
        }
        // El movimiento todavía se está guardando: se deshace en cuanto termine.
        if (busy.has(orderId)) {
            pendingUndo.current = {
                orderId,
                run: () => undoActions.current.move(orderId, from, to, sourceIds),
            }
            return
        }
        const rule = kitchenDropRule(order, to, from)
        if (!rule.allowed || rule.kind !== 'move') {
            notify.warning({
                title: 'No se puede deshacer',
                description: rule.allowed ? undefined : rule.reason,
            })
            return
        }
        const previousTarget = manualOrder[to]
        flight.launch(orderId, from)
        updateManualOrder((manual) => ({
            ...manual,
            [from]: sourceIds,
            [to]: manual[to].filter((id) => id !== orderId),
        }))
        setMovedId(orderId)
        changeStatus(orderId, rule.status, order, {
            onError: () => updateManualOrder((manual) => ({ ...manual, [to]: previousTarget })),
        })
        setAnnouncement(
            `Se deshizo: el pedido ${orderNumberLabel(order)} regresó a ${KITCHEN_STAGE_LABEL[from]}`,
        )
    }

    function undoReorder(orderId: string, column: KitchenColumn, previous: string[]) {
        const order = latestRef.current.columns[column].find((item) => item.id === orderId)
        if (!order) {
            notify.info({
                title: 'Ya no se puede deshacer',
                description: 'El pedido cambió mientras tanto.',
            })
            return
        }
        updateManualOrder((manual) => ({ ...manual, [column]: previous }))
        setMovedId(orderId)
        setAnnouncement(`Se deshizo: el pedido ${orderNumberLabel(order)} volvió a su lugar`)
    }

    // Los avisos viven más que este render: siempre llaman a la versión más reciente.
    const undoActions = useRef({
        move: undoMove,
        reorder: undoReorder,
        run: (action: () => void) => action(),
    })
    useLayoutEffect(() => {
        undoActions.current = {
            move: undoMove,
            reorder: undoReorder,
            run: (action) => action(),
        }
    })
    useEffect(() => {
        const waiting = pendingUndo.current
        if (!waiting || busyIds.has(waiting.orderId)) return
        pendingUndo.current = null
        waiting.run()
    }, [busyIds])

    // -----------------------------------------------------------------------------------------
    // Render

    /** Cómo responde una columna mientras se arrastra un pedido. */
    function dropLook(column: KitchenColumn) {
        if (!dragState || dragState.phase === 'returning') return null
        if (column === dragState.from) return 'source' as const
        const order = findIn(dragState.from, dragState.orderId) ?? draggedOrder
        const allowed = order ? kitchenDropRule(order, dragState.from, column).allowed : false
        const over = dragState.target?.column === column
        if (allowed) return over ? ('valid-over' as const) : ('valid' as const)
        return over ? ('invalid-over' as const) : ('invalid' as const)
    }

    /** Hueco de la tarjeta arrastrada en esta columna (de dónde salió o a dónde llegará). */
    function slotFor(column: KitchenColumn, arrived: boolean) {
        const state = dragState
        if (!state || arrived) return null
        const toward = state.phase !== 'returning' && state.target !== null && state.allowed
        if (toward && state.target?.via === 'column') {
            if (state.target.column !== column) return null
            return {
                index: state.index,
                mode: column === state.from ? ('reorder' as const) : ('target' as const),
            }
        }
        // Celular: sobre la pestaña de otra etapa, el hueco de origen se cierra (ya se va).
        if (toward || state.phase === 'committing') return null
        return column === state.from ? { index: state.fromIndex, mode: 'origin' as const } : null
    }

    function renderTicket(order: Order, column: KitchenColumn, clone = false) {
        const meta = columnMeta[column]
        const isDelivery = order.fulfillmentType === 'DELIVERY'
        const action =
            meta.action && canAdvanceOnBoard(order, column)
                ? { ...meta.action, onClick: () => advance(order, column) }
                : null
        // Sin conexión los cambios no se pueden guardar: los botones esperan.
        return (
            <KitchenTicket
                order={order}
                column={column}
                currency={currency}
                now={now}
                targetMinutes={targets[column]}
                isNew={!clone && recentOrderIds.includes(order.id)}
                highlighted={!clone && movedId === order.id}
                isUpdating={
                    !clone &&
                    (statusPendingIds.has(order.id) || handOver.pendingOrderIds.has(order.id))
                }
                errorMessage={
                    clone
                        ? undefined
                        : statusErrorOrderId === order.id
                          ? statusErrorMessage
                          : handOverErrorId === order.id
                            ? 'No se pudo entregar. Inténtalo de nuevo.'
                            : undefined
                }
                action={action}
                disabled={readOnly}
                onOpen={() => onOpenOrder(order.id)}
                footer={
                    isDelivery && !readOnly && !offline ? (
                        <OrderDeliveryPanel
                            order={order}
                            businessName={businessName}
                            currency={currency}
                            timezone={timezone}
                        />
                    ) : undefined
                }
            />
        )
    }

    function renderColumn(column: KitchenColumn) {
        const meta = columnMeta[column]
        const state = dragState
        const arrived =
            state?.phase === 'committing' &&
            state.target?.column === column &&
            columns[column].some((order) => order.id === state.orderId)
        const orders =
            state && !arrived
                ? columns[column].filter((order) => order.id !== state.orderId)
                : columns[column]
        const slot = slotFor(column, arrived)
        const layoutTransition = reducedMotion ? { duration: 0 } : settleSpring
        const items: ReactNode[] = orders.map((order, index) => {
            const draggable =
                boardReady && !readOnly && canDragOnBoard(order) && !busyIds.has(order.id)
            const flying = activeFlight?.orderId === order.id && activeFlight.column === column
            return (
                <motion.div
                    key={order.id}
                    layout="position"
                    transition={layoutTransition}
                    data-kitchen-card={order.id}
                    onPointerDown={
                        draggable
                            ? (event) => drag.onPointerDown(event, order.id, column, index)
                            : undefined
                    }
                    className={`rounded-2xl ${draggable ? 'cursor-grab touch-manipulation select-none [-webkit-touch-callout:none]' : ''} ${movedId === order.id ? 'motion-safe:animate-[kitchen-landed_700ms_ease-out]' : ''}`}
                    style={flying ? { visibility: 'hidden' } : undefined}
                >
                    {/* Táctil: se hunde un poco mientras se mantiene presionada; al levantarse
                        empieza el arrastre. */}
                    <div
                        className={`rounded-2xl transition-transform duration-200 ease-out ${drag.pressingId === order.id ? 'scale-[.985]' : ''}`}
                    >
                        {renderTicket(order, column)}
                    </div>
                </motion.div>
            )
        })
        if (slot && state)
            items.splice(
                Math.min(slot.index, items.length),
                0,
                <DropSlot
                    key="drop-slot"
                    column={column}
                    mode={slot.mode}
                    height={slot.mode === 'target' ? (overlayHeight ?? state.height) : state.height}
                    instantExit={state.phase !== 'dragging'}
                    reducedMotion={reducedMotion}
                />,
            )
        return (
            <>
                {column === 'ready' && (
                    <p
                        data-cy="kitchen-ready-auto-note"
                        className="flex items-start gap-2 px-1 text-xs font-medium leading-5 text-[#53647D]"
                    >
                        <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                        <span>
                            Después de {READY_AUTO_HAND_OVER_MS / 60_000} min en Listos, el pedido
                            se da por entregado y sale de aquí. Lo encuentras en el historial.
                        </span>
                    </p>
                )}
                <div data-kitchen-list={column} className="relative flex flex-col gap-3">
                    <AnimatePresence initial={false}>{items}</AnimatePresence>
                    {orders.length === 0 && !slot && (
                        <p
                            data-cy={`kitchen-empty-${column}`}
                            className="rounded-xl border border-dashed border-[#C9D5E6] px-4 py-5 text-center text-sm font-semibold text-[#65738A]"
                        >
                            {meta.empty}
                        </p>
                    )}
                </div>
            </>
        )
    }

    const overlayOrder = dragState
        ? (visibleOrders?.find((order) => order.id === dragState.orderId) ?? draggedOrder)
        : null
    // La tarjeta flotante adelanta cómo se verá en la etapa de destino.
    const overlayColumn =
        dragState && dragState.phase !== 'returning' && dragState.target && dragState.allowed
            ? dragState.target.column
            : (dragState?.from ?? 'incoming')
    const overlayBadge =
        dragState?.phase === 'dragging' &&
        dragState.target &&
        dragState.target.column !== dragState.from
            ? dragState.allowed
                ? { kind: 'move' as const, column: dragState.target.column }
                : { kind: 'blocked' as const, reason: dragState.reason ?? 'No disponible' }
            : null
    const flightOrder = activeFlight
        ? visibleOrders?.find((order) => order.id === activeFlight.orderId)
        : undefined

    return (
        <div ref={rootRef} className="flex flex-col gap-3 px-3 py-3 sm:px-5 lg:h-full lg:min-h-0">
            <header className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                    <span className="grid size-10 place-items-center rounded-xl bg-[#E4EDFF] text-[#1D5BFF]">
                        <ChefHat className="size-5" aria-hidden="true" />
                    </span>
                    <h1 className="font-display text-2xl font-bold tracking-[-.04em] text-[#12234A]">
                        Cocina
                    </h1>
                    {viewSwitch}
                </div>
                {/* En el celular ocupa todo el ancho: "Nueva orden" va primero y a lo ancho. */}
                <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                    <SoundToggle businessId={businessId} />
                    <TargetsMenu targets={targets} onSave={saveTargets} />
                    <FullscreenToggle />
                    {newOrderButton}
                </div>
            </header>

            {/* Solicitudes de clientes: esperan aquí, nunca en las columnas, hasta aceptarlas. */}
            <RequestsTray
                now={now}
                timezone={timezone}
                currency={currency}
                readOnly={readOnly || offline}
                onSentToKitchen={(order, from) => flight.launch(order.id, 'incoming', from)}
            />

            {!visibleOrders && connection === 'online' && query.failureCount === 0 ? (
                <BoardSkeleton />
            ) : !visibleOrders ? (
                <DashboardErrorState
                    screen="orders"
                    title={connection === 'offline' ? 'Sin conexión a internet' : undefined}
                    description={
                        connection === 'offline'
                            ? 'No hay pedidos guardados en este dispositivo. El tablero se cargará solo en cuanto vuelva la conexión.'
                            : 'No pudimos comunicarnos con Pedilo. Reintentamos automáticamente; también puedes intentarlo ahora.'
                    }
                    onRetry={() => void query.refetch()}
                />
            ) : (
                <>
                    {(readOnly || offline) && (
                        <ConnectionBanner
                            connection={connection}
                            lastUpdatedAt={lastUpdatedAt}
                            fromDevice={usingSnapshot}
                            noSavedCopy={offlineBoard && !usingSnapshot}
                            onRetry={() => void query.refetch()}
                        />
                    )}
                    {/* Pantallas chicas: una etapa a la vez, con sus conteos siempre a la vista. */}
                    {/* Mientras se arrastra, las pestañas de otras etapas reciben el pedido. */}
                    <div
                        role="tablist"
                        aria-label="Etapas de cocina"
                        data-kitchen-tabs=""
                        className="sticky top-0 z-10 -mx-3 grid grid-cols-3 gap-1 bg-[#F3F7FB] px-3 py-1 sm:-mx-5 sm:px-5 lg:hidden"
                    >
                        {KITCHEN_COLUMNS.map((column) => {
                            const look = dropLook(column)
                            const over = look === 'valid-over' && dragState?.target?.via === 'tab'
                            const accent = COLUMN_ACCENT[column]
                            return (
                                <button
                                    key={column}
                                    type="button"
                                    role="tab"
                                    id={`kitchen-tab-${column}`}
                                    data-kitchen-drop-tab={column}
                                    aria-selected={activeTab === column}
                                    aria-controls={`kitchen-column-${column}`}
                                    onClick={() => setTab(column)}
                                    className={`flex min-h-12 items-center justify-center gap-2 rounded-xl px-2 text-sm font-bold outline-2 -outline-offset-2 transition-[background-color,color,opacity,transform,outline-color] duration-200 ease-out ${over ? `${accent.solid} scale-[1.04] text-white outline-transparent` : activeTab === column ? 'bg-[#12234A] text-white outline-transparent' : 'bg-white text-[#53647D] outline-transparent'} ${look === 'valid' ? `outline-dashed ${accent.ring}` : ''} ${look === 'invalid' || look === 'invalid-over' ? 'opacity-40' : ''}`}
                                >
                                    {(look === 'invalid' || look === 'invalid-over') && (
                                        <Ban className="size-3.5 shrink-0" aria-hidden="true" />
                                    )}
                                    {columnMeta[column].title}
                                    <span
                                        key={columns[column].length}
                                        className={`min-w-6 rounded-full px-1.5 py-0.5 text-xs tabular-nums motion-safe:animate-[kitchen-count-bump_320ms_ease-out] ${activeTab === column || over ? 'bg-white text-[#12234A]' : 'bg-[#EEF2F7] text-[#53647D]'}`}
                                    >
                                        {columns[column].length}
                                    </span>
                                </button>
                            )
                        })}
                    </div>
                    <div className="grid gap-3 lg:min-h-0 lg:flex-1 lg:grid-cols-3">
                        {KITCHEN_COLUMNS.map((column) => {
                            const look = dropLook(column)
                            const accent = COLUMN_ACCENT[column]
                            const surface =
                                look === 'valid-over' ? accent.over : columnMeta[column].surface
                            const outline =
                                look === 'valid-over'
                                    ? `outline-solid ${accent.ring}`
                                    : look === 'valid'
                                      ? `outline-dashed ${accent.ring}`
                                      : look === 'invalid-over'
                                        ? 'outline-dashed outline-[#E5867E]'
                                        : 'outline-transparent'
                            const muted = look === 'invalid' || look === 'invalid-over'
                            return (
                                <section
                                    key={column}
                                    id={`kitchen-column-${column}`}
                                    data-cy={`kitchen-column-${column}`}
                                    data-kitchen-drop={column}
                                    data-drop-state={look ?? undefined}
                                    aria-labelledby={`kitchen-heading-${column}`}
                                    className={`relative flex-col rounded-2xl outline-2 -outline-offset-2 transition-[background-color,outline-color,opacity] duration-200 ease-out lg:flex lg:min-h-0 ${surface} ${outline} ${muted ? 'opacity-60' : ''} ${activeTab === column ? 'flex' : 'hidden'}`}
                                >
                                    <h2
                                        id={`kitchen-heading-${column}`}
                                        className="hidden items-center justify-between gap-2 px-4 pb-2 pt-3 lg:flex"
                                    >
                                        <span className="flex items-center gap-2 text-sm font-extrabold uppercase tracking-[.14em] text-[#12234A]">
                                            <span
                                                className={`size-2.5 rounded-full ${columnMeta[column].dot}`}
                                                aria-hidden="true"
                                            />
                                            {columnMeta[column].title}
                                        </span>
                                        <span className="flex items-center gap-2">
                                            <AnimatePresence initial={false}>
                                                {(look === 'valid-over' || muted) && (
                                                    <motion.span
                                                        key={
                                                            look === 'valid-over'
                                                                ? 'drop'
                                                                : 'blocked'
                                                        }
                                                        initial={{ opacity: 0, x: 6 }}
                                                        animate={{ opacity: 1, x: 0 }}
                                                        exit={{ opacity: 0, x: 4 }}
                                                        transition={{ duration: 0.16 }}
                                                        className={`flex items-center gap-1 text-xs font-bold normal-case tracking-normal ${muted ? 'text-[#8F1D14]' : accent.text}`}
                                                    >
                                                        {muted && (
                                                            <Ban
                                                                className="size-3.5"
                                                                aria-hidden="true"
                                                            />
                                                        )}
                                                        {muted
                                                            ? 'No disponible'
                                                            : 'Suelta para mover'}
                                                    </motion.span>
                                                )}
                                            </AnimatePresence>
                                            <span
                                                key={columns[column].length}
                                                className="min-w-7 rounded-full bg-white px-2 py-0.5 text-center text-sm font-bold tabular-nums text-[#12234A] motion-safe:animate-[kitchen-count-bump_320ms_ease-out]"
                                            >
                                                {columns[column].length}
                                            </span>
                                        </span>
                                    </h2>
                                    <h2 className="sr-only lg:hidden">
                                        {columnMeta[column].title}
                                    </h2>
                                    {/* Encima de una etapa que no acepta el pedido: por qué. */}
                                    <AnimatePresence>
                                        {look === 'invalid-over' && dragState?.reason && (
                                            <motion.p
                                                role="status"
                                                initial={{ opacity: 0, y: -6, scale: 0.98 }}
                                                animate={{ opacity: 1, y: 0, scale: 1 }}
                                                exit={{ opacity: 0, y: -4 }}
                                                transition={{
                                                    type: 'spring',
                                                    stiffness: 520,
                                                    damping: 34,
                                                }}
                                                className="pointer-events-none absolute inset-x-3 top-3 z-10 flex items-center gap-2 rounded-xl border border-[#F3C2BD] bg-white px-3 py-2.5 text-sm font-bold text-[#8F1D14] shadow-[0_10px_24px_-12px_rgba(143,29,20,0.35)] lg:top-12"
                                            >
                                                <Ban
                                                    className="size-4 shrink-0"
                                                    aria-hidden="true"
                                                />
                                                {dragState.reason}
                                            </motion.p>
                                        )}
                                    </AnimatePresence>
                                    {/* Scroll propio: una columna larga no mueve a las demás. El
                                    espacio inferior deja ver la última tarjeta sobre los
                                    avisos flotantes. */}
                                    <motion.div
                                        layoutScroll
                                        data-kitchen-scroll=""
                                        className="flex flex-col gap-3 p-2 pb-20 sm:p-3 sm:pb-20 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain"
                                    >
                                        {renderColumn(column)}
                                    </motion.div>
                                </section>
                            )
                        })}
                    </div>
                    <KitchenNextActions
                        queue={queue}
                        onRunNext={() => void runNext()}
                        announcement={announcement}
                        paused={readOnly}
                    />
                </>
            )}
            {dragState && overlayOrder && (
                <DragOverlay
                    motionValues={drag.motion}
                    width={dragState.width}
                    reducedMotion={reducedMotion}
                    badge={overlayBadge}
                    onHeight={setOverlayHeight}
                >
                    {renderTicket(overlayOrder, overlayColumn, true)}
                </DragOverlay>
            )}
            {activeFlight && flightOrder && (
                <FlightOverlay motionValues={flight.motion}>
                    {renderTicket(flightOrder, activeFlight.column, true)}
                </FlightOverlay>
            )}
        </div>
    )
}

function ConnectionBanner({
    connection,
    lastUpdatedAt,
    fromDevice,
    noSavedCopy,
    onRetry,
}: {
    connection: KitchenConnection
    lastUpdatedAt: number | null
    /** Lo que se ve es la copia guardada en el dispositivo (no la última lectura en pantalla). */
    fromDevice: boolean
    /** Sin internet y sin copia guardada: solo se ven los pedidos tomados mientras tanto. */
    noSavedCopy: boolean
    onRetry: () => void
}) {
    const offline = connection === 'offline'
    const Icon = offline ? WifiOff : CloudOff
    const time = lastUpdatedAt
        ? new Date(lastUpdatedAt).toLocaleTimeString('es-MX', {
              hour: '2-digit',
              minute: '2-digit',
          })
        : null
    return (
        <div
            role="alert"
            data-cy="kitchen-connection"
            data-connection={connection}
            className={`flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border px-3.5 py-2.5 ${offline ? 'border-[#F1C46A] bg-[#FFF9E8] text-[#6E4B00]' : 'border-[#F3C2BD] bg-[#FFF3F1] text-[#8F1D14]'}`}
        >
            <Icon className="size-5 shrink-0" aria-hidden="true" />
            <div className="min-w-0 flex-1 text-sm">
                <p className="font-bold">
                    {offline ? 'Sin conexión a internet' : 'Servicio no disponible'}
                </p>
                <p className="mt-0.5 leading-5">
                    {noSavedCopy
                        ? 'Este dispositivo no tenía pedidos guardados de antes.'
                        : `${
                              fromDevice
                                  ? 'Se muestran los pedidos guardados en este dispositivo'
                                  : 'Se muestran los últimos pedidos conocidos'
                          }${time ? ` (actualizado a las ${time})` : ''}.`}{' '}
                    {offline
                        ? 'Puedes seguir tomando pedidos, moverlos de etapa y entregarlos: todo se guarda en este dispositivo y se envía solo cuando vuelva el internet.'
                        : 'Los botones y Enter vuelven en cuanto responda el servidor.'}
                </p>
            </div>
            {!offline && (
                <button
                    type="button"
                    onClick={onRetry}
                    className="min-h-10 shrink-0 rounded-lg border border-current px-3 text-sm font-bold"
                >
                    Reintentar
                </button>
            )}
        </div>
    )
}

function SoundToggle({ businessId }: { businessId: string | null | undefined }) {
    const soundEnabled = useOrderEventsStore((state) => state.soundEnabled)
    const setSoundEnabled = useOrderEventsStore((state) => state.setSoundEnabled)
    return (
        <button
            type="button"
            aria-pressed={soundEnabled}
            aria-label="Sonido de nuevos pedidos"
            title={soundEnabled ? 'Sonido activado' : 'Sonido desactivado'}
            onClick={() => {
                const next = !soundEnabled
                setSoundEnabled(next)
                if (!businessId) return
                try {
                    window.localStorage.setItem(
                        getOrderSoundPreferenceKey(businessId),
                        String(next),
                    )
                } catch {
                    // La preferencia queda activa en esta sesión.
                }
            }}
            className="grid size-11 place-items-center rounded-xl border border-[#D7E1EF] bg-white text-[#53647D] transition hover:border-[#B9CDFD] hover:text-[#2451C5]"
        >
            {soundEnabled ? (
                <Volume2 className="size-5" aria-hidden="true" />
            ) : (
                <VolumeX className="size-5" aria-hidden="true" />
            )}
        </button>
    )
}

function FullscreenToggle() {
    const [active, setActive] = useState(false)
    const [supported, setSupported] = useState(false)
    useEffect(() => {
        // Solo existe en el navegador; se detecta al montar.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setSupported(Boolean(document.documentElement.requestFullscreen))
        const sync = () => setActive(Boolean(document.fullscreenElement))
        document.addEventListener('fullscreenchange', sync)
        return () => document.removeEventListener('fullscreenchange', sync)
    }, [])
    if (!supported) return null
    return (
        <button
            type="button"
            aria-pressed={active}
            aria-label={active ? 'Salir de pantalla completa' : 'Pantalla completa'}
            title={active ? 'Salir de pantalla completa' : 'Pantalla completa'}
            onClick={() => {
                if (document.fullscreenElement) void document.exitFullscreen()
                else void document.documentElement.requestFullscreen().catch(() => undefined)
            }}
            className="grid size-11 place-items-center rounded-xl border border-[#D7E1EF] bg-white text-[#53647D] transition hover:border-[#B9CDFD] hover:text-[#2451C5]"
        >
            {active ? (
                <Minimize2 className="size-5" aria-hidden="true" />
            ) : (
                <Maximize2 className="size-5" aria-hidden="true" />
            )}
        </button>
    )
}

const targetLabels: Record<KitchenColumn, string> = {
    incoming: 'Entrando: para empezar',
    preparing: 'Preparando: desde que se recibió',
    ready: 'Listos: para entregar',
}

function TargetsMenu({
    targets,
    onSave,
}: {
    targets: KitchenTargets
    onSave: (targets: KitchenTargets) => void
}) {
    const [open, setOpen] = useState(false)
    const [draft, setDraft] = useState<Record<KitchenColumn, string>>(() => toDraft(targets))
    const panelRef = useRef<HTMLDivElement>(null)
    const formRef = useRef<HTMLFormElement>(null)
    // En pantallas chicas el panel puede salirse por un lado: se recorre lo
    // necesario para quedar completo dentro de la ventana.
    useLayoutEffect(() => {
        if (!open) return
        function place() {
            const form = formRef.current
            if (!form) return
            const margin = 12
            form.style.transform = ''
            const rect = form.getBoundingClientRect()
            const viewport = document.documentElement.clientWidth
            let next = 0
            if (rect.left < margin) next = margin - rect.left
            else if (rect.right > viewport - margin) next = viewport - margin - rect.right
            form.style.transform = next ? `translateX(${next}px)` : ''
        }
        place()
        window.addEventListener('resize', place)
        return () => window.removeEventListener('resize', place)
    }, [open])
    useEffect(() => {
        if (!open) return
        const close = (event: PointerEvent) => {
            if (!panelRef.current?.contains(event.target as Node)) setOpen(false)
        }
        const escape = (event: KeyboardEvent) => {
            if (event.key === 'Escape') setOpen(false)
        }
        document.addEventListener('pointerdown', close)
        document.addEventListener('keydown', escape)
        return () => {
            document.removeEventListener('pointerdown', close)
            document.removeEventListener('keydown', escape)
        }
    }, [open])
    const invalid = KITCHEN_COLUMNS.some((column) => {
        const value = Number(draft[column])
        return (
            !Number.isInteger(value) ||
            value < KITCHEN_TARGET_LIMITS.min ||
            value > KITCHEN_TARGET_LIMITS.max
        )
    })
    return (
        <div ref={panelRef} className="relative">
            <button
                type="button"
                aria-expanded={open}
                aria-controls="kitchen-targets"
                onClick={() => {
                    setDraft(toDraft(targets))
                    setOpen((current) => !current)
                }}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#D7E1EF] bg-white px-3.5 text-sm font-bold text-[#53647D] transition hover:border-[#B9CDFD] hover:text-[#2451C5]"
            >
                <Timer className="size-4" aria-hidden="true" />
                Tiempos
            </button>
            {open && (
                <form
                    ref={formRef}
                    id="kitchen-targets"
                    aria-label="Tiempos objetivo de cocina"
                    onSubmit={(event) => {
                        event.preventDefault()
                        if (invalid) return
                        onSave(sanitizeTargets(draft))
                        setOpen(false)
                    }}
                    className="absolute right-0 top-full z-30 mt-2 w-72 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-[#DCE5F3] bg-white p-4 shadow-[0_16px_35px_rgb(18_35_74_/_0.14)]"
                >
                    <p className="text-sm font-bold text-[#12234A]">Tiempo objetivo (minutos)</p>
                    <p className="mt-1 text-xs leading-5 text-[#65738A]">
                        Al 75 % se marca “Por vencer”; al superarlo, “Retrasado”. Se guarda en este
                        dispositivo.
                    </p>
                    <div className="mt-3 space-y-2.5">
                        {KITCHEN_COLUMNS.map((column) => (
                            <label
                                key={column}
                                className="flex items-center justify-between gap-3 text-sm font-semibold text-[#243556]"
                            >
                                {targetLabels[column]}
                                <input
                                    type="number"
                                    inputMode="numeric"
                                    min={KITCHEN_TARGET_LIMITS.min}
                                    max={KITCHEN_TARGET_LIMITS.max}
                                    value={draft[column]}
                                    onChange={(event) =>
                                        setDraft((current) => ({
                                            ...current,
                                            [column]: event.target.value,
                                        }))
                                    }
                                    className="h-10 w-16 rounded-lg border border-[#D7E1EF] px-2 text-center font-bold text-[#12234A] outline-none focus:border-[#2451C5] focus:ring-2 focus:ring-[#2451C5]/15"
                                />
                            </label>
                        ))}
                    </div>
                    <div className="mt-4 flex gap-2">
                        <button
                            type="button"
                            onClick={() => setDraft(toDraft(DEFAULT_KITCHEN_TARGETS))}
                            className="min-h-10 flex-1 rounded-xl border border-[#D7E1EF] text-sm font-bold text-[#243556]"
                        >
                            Restablecer
                        </button>
                        <button
                            type="submit"
                            disabled={invalid}
                            className="min-h-10 flex-1 rounded-xl bg-[#2451C5] text-sm font-bold text-white disabled:opacity-45"
                        >
                            Guardar
                        </button>
                    </div>
                </form>
            )}
        </div>
    )
}

function toDraft(targets: KitchenTargets): Record<KitchenColumn, string> {
    return {
        incoming: String(targets.incoming),
        preparing: String(targets.preparing),
        ready: String(targets.ready),
    }
}

function BoardSkeleton() {
    return (
        <div
            role="status"
            aria-label="Cargando cocina"
            className="grid gap-3 lg:min-h-0 lg:flex-1 lg:grid-cols-3"
        >
            <span className="sr-only">Cargando cocina…</span>
            {KITCHEN_COLUMNS.map((column, index) => (
                <div
                    key={column}
                    aria-hidden="true"
                    className={`space-y-3 rounded-2xl bg-[#EEF2F7] p-3 ${index > 0 ? 'hidden lg:block' : ''}`}
                >
                    <div className="h-5 w-28 animate-pulse rounded bg-[#DCE5F3]" />
                    {[0, 1].map((item) => (
                        <div key={item} className="space-y-3 rounded-2xl bg-white p-4">
                            <div className="flex justify-between">
                                <div className="h-7 w-20 animate-pulse rounded bg-[#E8EEF8]" />
                                <div className="h-7 w-16 animate-pulse rounded bg-[#E8EEF8]" />
                            </div>
                            <div className="h-4 w-3/4 animate-pulse rounded bg-[#F0F3F8]" />
                            <div className="h-4 w-1/2 animate-pulse rounded bg-[#F0F3F8]" />
                            <div className="h-12 animate-pulse rounded-xl bg-[#EEF3FF]" />
                        </div>
                    ))}
                </div>
            ))}
        </div>
    )
}
