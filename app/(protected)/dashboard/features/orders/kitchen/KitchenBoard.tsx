'use client'

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
    ChefHat,
    CloudOff,
    Hourglass,
    Maximize2,
    Minimize2,
    Timer,
    Volume2,
    VolumeX,
    WifiOff,
} from 'lucide-react'
import type { Order, OrderStatus } from '@/src/lib/api/order-types'
import { useAuthStore } from '@/store/authStore'
import { useOrderEventsStore } from '@/store/orderEventsStore'
import { DashboardErrorState } from '../../../components/DashboardErrorState'
import { getOrderSoundPreferenceKey } from '../services/orderEvents'
import { OrderDeliveryPanel } from '../delivery/OrderDeliveryPanel'
import { useKitchenOrders, useOrderHandOverMutation, useOrders } from '../useOrders'
import { KitchenTicket } from './KitchenTicket'
import { describeAction, KitchenNextActions, useEnterToAdvance } from './KitchenNextActions'
import {
    connectionState,
    SNAPSHOT_PER_COLUMN,
    useKitchenSnapshot,
    useOnlineStatus,
    type KitchenConnection,
} from './kitchenConnection'
import {
    buildActionQueue,
    buildKitchenColumns,
    canAdvanceOnBoard,
    DEFAULT_KITCHEN_TARGETS,
    KITCHEN_COLUMNS,
    KITCHEN_TARGET_LIMITS,
    kitchenTargetsKey,
    sanitizeTargets,
    type KitchenAction,
    type KitchenColumn,
    type KitchenTargets,
} from './kitchenRules'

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

export function KitchenBoard({
    onOpenOrder,
    onStatusChange,
    statusPendingIds,
    statusErrorOrderId,
    statusErrorMessage,
    onShowApprovals,
    viewSwitch,
    newOrderButton,
    businessName,
    currency,
    timezone,
}: {
    onOpenOrder: (orderId: string) => void
    /** Recibe el pedido para los avisos de lealtad al terminarlo. */
    onStatusChange: (orderId: string, status: OrderStatus, order: Order) => void
    statusPendingIds: Set<string>
    statusErrorOrderId: string | null
    statusErrorMessage?: string
    /** Pedidos por QR de mesa esperando que alguien los acepte (no llegan a cocina antes). */
    onShowApprovals: () => void
    viewSwitch: ReactNode
    newOrderButton: ReactNode
    businessName: string
    currency: string
    timezone: string
}) {
    const businessId = useAuthStore((state) => state.user?.businessId)
    const query = useKitchenOrders()
    const approvals = useOrders({ page: 1, limit: 1, status: 'PENDING_APPROVAL' })
    const handOver = useOrderHandOverMutation()
    const [handOverErrorId, setHandOverErrorId] = useState<string | null>(null)
    const recentOrderIds = useOrderEventsStore((state) => state.recentOrderIds)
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
    const readOnly = connection !== 'online'
    const snapshot = useKitchenSnapshot(businessId, query.data?.orders, query.dataUpdatedAt)
    // Sin respuesta del servidor y sin datos en pantalla: la copia guardada en el dispositivo.
    const usingSnapshot =
        !query.data &&
        Boolean(snapshot) &&
        (query.isError || query.failureCount > 0 || query.fetchStatus === 'paused' || !online)
    const visibleOrders = query.data?.orders ?? (usingSnapshot ? snapshot?.orders : undefined)
    const lastUpdatedAt = query.data ? query.dataUpdatedAt : (snapshot?.savedAt ?? null)
    const columns = useMemo(() => buildKitchenColumns(visibleOrders ?? []), [visibleOrders])
    const [tab, setTab] = useState<KitchenColumn | null>(null)
    // Móvil: arranca en la primera etapa con pedidos; luego manda la elección del usuario.
    const activeTab =
        tab ?? KITCHEN_COLUMNS.find((column) => columns[column].length > 0) ?? 'incoming'
    const pendingApprovals = approvals.data?.total ?? 0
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
    const runNext = useEnterToAdvance(queue, runAction, query.isSuccess && !readOnly)

    function advance(order: Order, column: KitchenColumn) {
        setHandOverErrorId(null)
        const next = nextStatusOf[column]
        if (next) {
            onStatusChange(order.id, next, order)
            return
        }
        handOver.handOver(order.id, { onError: () => setHandOverErrorId(order.id) })
    }

    function renderColumn(column: KitchenColumn) {
        const meta = columnMeta[column]
        const orders = columns[column]
        return orders.length === 0 ? (
            <p
                data-cy={`kitchen-empty-${column}`}
                className="rounded-xl border border-dashed border-[#C9D5E6] px-4 py-5 text-center text-sm font-semibold text-[#65738A]"
            >
                {meta.empty}
            </p>
        ) : (
            orders.map((order) => {
                const isDelivery = order.fulfillmentType === 'DELIVERY'
                const action =
                    meta.action && canAdvanceOnBoard(order, column)
                        ? { ...meta.action, onClick: () => advance(order, column) }
                        : null
                // Sin conexión los cambios no se pueden guardar: los botones esperan.
                return (
                    <KitchenTicket
                        key={order.id}
                        order={order}
                        column={column}
                        now={now}
                        targetMinutes={targets[column]}
                        isNew={recentOrderIds.includes(order.id)}
                        highlighted={movedId === order.id}
                        isUpdating={
                            statusPendingIds.has(order.id) || handOver.pendingOrderIds.has(order.id)
                        }
                        errorMessage={
                            statusErrorOrderId === order.id
                                ? statusErrorMessage
                                : handOverErrorId === order.id
                                  ? 'No se pudo entregar. Inténtalo de nuevo.'
                                  : undefined
                        }
                        action={action}
                        disabled={readOnly}
                        onOpen={() => onOpenOrder(order.id)}
                        footer={
                            isDelivery && !readOnly ? (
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
            })
        )
    }

    return (
        <div className="flex flex-col gap-3 px-3 py-3 sm:px-5 lg:h-full lg:min-h-0">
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
                <div className="flex flex-wrap items-center gap-2">
                    {pendingApprovals > 0 && (
                        <button
                            type="button"
                            data-cy="kitchen-approvals"
                            onClick={onShowApprovals}
                            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#F2B77E] bg-[#FFF1E3] px-3.5 text-sm font-bold text-[#9A4A05] transition hover:bg-[#FFE7CF]"
                        >
                            <Hourglass className="size-4" aria-hidden="true" />
                            {pendingApprovals === 1
                                ? '1 pedido de mesa por aceptar'
                                : `${pendingApprovals} pedidos de mesa por aceptar`}
                        </button>
                    )}
                    <SoundToggle businessId={businessId} />
                    <TargetsMenu targets={targets} onSave={saveTargets} />
                    <FullscreenToggle />
                    {newOrderButton}
                </div>
            </header>

            {!visibleOrders && connection === 'online' && query.failureCount === 0 ? (
                <BoardSkeleton />
            ) : !visibleOrders ? (
                <DashboardErrorState
                    title={
                        connection === 'offline'
                            ? 'Sin conexión a internet'
                            : 'Servicio no disponible'
                    }
                    description={
                        connection === 'offline'
                            ? 'No hay pedidos guardados en este dispositivo. El tablero se cargará solo en cuanto vuelva la conexión.'
                            : 'No pudimos comunicarnos con Pedilo. Reintentamos automáticamente; también puedes intentarlo ahora.'
                    }
                    onRetry={() => void query.refetch()}
                />
            ) : (
                <>
                    {readOnly && (
                        <ConnectionBanner
                            connection={connection}
                            lastUpdatedAt={lastUpdatedAt}
                            fromDevice={usingSnapshot}
                            onRetry={() => void query.refetch()}
                        />
                    )}
                    {/* Pantallas chicas: una etapa a la vez, con sus conteos siempre a la vista. */}
                    <div
                        role="tablist"
                        aria-label="Etapas de cocina"
                        className="sticky top-0 z-10 -mx-3 grid grid-cols-3 gap-1 bg-[#F3F7FB] px-3 py-1 sm:-mx-5 sm:px-5 lg:hidden"
                    >
                        {KITCHEN_COLUMNS.map((column) => (
                            <button
                                key={column}
                                type="button"
                                role="tab"
                                id={`kitchen-tab-${column}`}
                                aria-selected={activeTab === column}
                                aria-controls={`kitchen-column-${column}`}
                                onClick={() => setTab(column)}
                                className={`flex min-h-12 items-center justify-center gap-2 rounded-xl px-2 text-sm font-bold transition ${activeTab === column ? 'bg-[#12234A] text-white' : 'bg-white text-[#53647D]'}`}
                            >
                                {columnMeta[column].title}
                                <span
                                    className={`min-w-6 rounded-full px-1.5 py-0.5 text-xs tabular-nums ${activeTab === column ? 'bg-white text-[#12234A]' : 'bg-[#EEF2F7] text-[#53647D]'}`}
                                >
                                    {columns[column].length}
                                </span>
                            </button>
                        ))}
                    </div>
                    <div className="grid gap-3 lg:min-h-0 lg:flex-1 lg:grid-cols-3">
                        {KITCHEN_COLUMNS.map((column) => (
                            <section
                                key={column}
                                id={`kitchen-column-${column}`}
                                data-cy={`kitchen-column-${column}`}
                                aria-labelledby={`kitchen-heading-${column}`}
                                className={`flex-col rounded-2xl lg:flex lg:min-h-0 ${columnMeta[column].surface} ${activeTab === column ? 'flex' : 'hidden'}`}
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
                                    <span className="min-w-7 rounded-full bg-white px-2 py-0.5 text-center text-sm font-bold tabular-nums text-[#12234A]">
                                        {columns[column].length}
                                    </span>
                                </h2>
                                <h2 className="sr-only lg:hidden">{columnMeta[column].title}</h2>
                                {/* Scroll propio: una columna larga no mueve a las demás. El
                                    espacio inferior deja ver la última tarjeta sobre los
                                    avisos flotantes. */}
                                <div className="space-y-3 p-2 pb-20 sm:p-3 sm:pb-20 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain">
                                    {renderColumn(column)}
                                </div>
                            </section>
                        ))}
                    </div>
                    <KitchenNextActions
                        queue={queue}
                        onRunNext={() => void runNext()}
                        announcement={announcement}
                        paused={readOnly}
                    />
                </>
            )}
        </div>
    )
}

function ConnectionBanner({
    connection,
    lastUpdatedAt,
    fromDevice,
    onRetry,
}: {
    connection: KitchenConnection
    lastUpdatedAt: number | null
    /** Lo que se ve es la copia guardada en el dispositivo (no la última lectura en pantalla). */
    fromDevice: boolean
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
                    {fromDevice
                        ? `Se muestran hasta ${SNAPSHOT_PER_COLUMN} pedidos por etapa guardados en este dispositivo`
                        : 'Se muestran los últimos pedidos conocidos'}
                    {time ? ` (actualizado a las ${time})` : ''}. Los botones y Enter vuelven en
                    cuanto {offline ? 'regrese el internet' : 'responda el servidor'}.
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
                    id="kitchen-targets"
                    aria-label="Tiempos objetivo de cocina"
                    onSubmit={(event) => {
                        event.preventDefault()
                        if (invalid) return
                        onSave(sanitizeTargets(draft))
                        setOpen(false)
                    }}
                    className="absolute right-0 top-full z-30 mt-2 w-72 rounded-2xl border border-[#DCE5F3] bg-white p-4 shadow-[0_16px_35px_rgb(18_35_74_/_0.14)]"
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
