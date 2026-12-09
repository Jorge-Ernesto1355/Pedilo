'use client'

import { useQuery } from '@tanstack/react-query'
import {
    AlertTriangle,
    BellRing,
    Check,
    CheckCircle2,
    ChevronDown,
    ChevronRight,
    Clock3,
    History,
    LoaderCircle,
    RotateCw,
} from 'lucide-react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Order } from '@/src/lib/api/order-types'
import { useAuthStore } from '@/store/authStore'
import { useOrderEventsStore } from '@/store/orderEventsStore'
import { formatMoney } from '../../dashboard-data/formatters'
import { ENTER_COOLDOWN_MS } from '../kitchen/KitchenNextActions'
import { isTypingTarget } from '../keyboard'
import { orderCatalogQueryOptions } from '../orderCatalog'
import { RejectRequestDialog } from './RejectRequestDialog'
import { RequestDetailPanel } from './RequestDetailPanel'
import { RequestsHistoryDialog } from './RequestsHistoryDialog'
import {
    formatWaiting,
    itemCount,
    requestGrandTotal,
    requestOrigin,
    sortRequests,
    waitingMinutes,
} from './requestRules'
import {
    orderNumberLabel,
    usePendingRequests,
    useRequestDecisions,
    type DecisionState,
} from './useOrderRequests'

/**
 * "Pedidos de Menú Público", arriba de las columnas de cocina. Las solicitudes de clientes
 * esperan aquí (nunca en las columnas) hasta que alguien las acepta o rechaza. Discreta: sin
 * pendientes es una línea ("Todo al día"); con pendientes, un aviso visible que se despliega
 * para ver las tarjetas solo si el negocio quiere.
 */
export function RequestsTray({
    now,
    timezone,
    currency,
    readOnly,
    onSentToKitchen,
}: {
    now: number
    timezone: string
    currency: string
    /** Sin conexión: se puede revisar, no responder. */
    readOnly: boolean
    /** Aceptada: la tarjeta (`from`) vuela al final de Entrando. */
    onSentToKitchen: (order: Order, from: HTMLElement | null) => void
}) {
    const businessId = useAuthStore((state) => state.user?.businessId)
    const reducedMotion = useReducedMotion() ?? false
    const query = usePendingRequests()
    const cardRefs = useRef(new Map<string, HTMLElement>())
    const sentRef = useRef(onSentToKitchen)
    useEffect(() => {
        sentRef.current = onSentToKitchen
    })
    const decisions = useRequestDecisions({
        onAccepted: (order) => sentRef.current(order, cardRefs.current.get(order.id) ?? null),
    })
    const { states, markTaken, clear, isSettled } = decisions
    // Las que se están aceptando ya están en Entrando (optimista): aunque una recarga las
    // traiga todavía pendientes, no se muestran aquí.
    const requests = useMemo(
        () =>
            sortRequests(
                (query.data?.orders ?? []).filter(
                    (order) => states[order.id]?.phase !== 'accepting',
                ),
            ),
        [query.data, states],
    )
    const accepting = Object.values(states).filter((state) => state.phase === 'accepting').length
    const total = query.data ? Math.max(query.data.total - accepting, requests.length) : null

    // Lo que está abierto se guarda completo: si otra persona responde, el panel sigue
    // mostrando el pedido y explica qué pasó.
    const [selected, setSelected] = useState<Order | null>(null)
    const [rejecting, setRejecting] = useState(false)
    const [historyOpen, setHistoryOpen] = useState(false)
    const selectedState: DecisionState | undefined = selected ? states[selected.id] : undefined
    const live = selected ? requests.find((order) => order.id === selected.id) : undefined
    const shown = live ?? selected

    // Otra pantalla respondió la solicitud abierta: deja de estar en la lista confirmada.
    useEffect(() => {
        if (!selected || !query.isSuccess || query.isFetching) return
        if (live || states[selected.id] || isSettled(selected.id)) return
        void markTaken(selected)
    }, [isSettled, live, markTaken, query.isFetching, query.isSuccess, selected, states])

    const catalog = useQuery({
        ...orderCatalogQueryOptions(businessId),
        enabled: Boolean(businessId) && Boolean(selected),
    })
    const images = useMemo(() => {
        const map = new Map<string, string>()
        for (const menu of catalog.data?.menus ?? [])
            for (const category of menu.categories)
                for (const product of category.products)
                    if (product.imageUrl) map.set(product.id, product.imageUrl)
        return map
    }, [catalog.data])

    // Llegadas: resalta la tarjeta, sube el contador y lo anuncia a lectores de pantalla.
    const recentOrderIds = useOrderEventsStore((state) => state.recentOrderIds)
    const markReviewed = useOrderEventsStore((state) => state.markReviewed)
    const unseenOrderIds = useOrderEventsStore((state) => state.unseenOrderIds)
    const [arrivals, setArrivals] = useState<string[]>([])
    const known = useRef<Set<string> | null>(null)
    const [announcement, setAnnouncement] = useState('')
    useEffect(() => {
        if (!query.isSuccess) return
        const ids = new Set(requests.map((order) => order.id))
        const previous = known.current
        known.current = ids
        if (!previous) return
        const fresh = requests.filter((order) => !previous.has(order.id))
        if (fresh.length === 0) return
        setArrivals((current) => [...current, ...fresh.map((order) => order.id)])
        setAnnouncement(
            fresh.length === 1
                ? `Nueva solicitud: pedido ${orderNumberLabel(fresh[0]!)}`
                : `${fresh.length} solicitudes nuevas`,
        )
    }, [query.isSuccess, requests])
    useEffect(() => {
        if (arrivals.length === 0) return
        const timer = window.setTimeout(() => setArrivals([]), 4_000)
        return () => window.clearTimeout(timer)
    }, [arrivals])
    // Las solicitudes a la vista cuentan como vistas para el contador de Pedidos.
    useEffect(() => {
        if (!query.isSuccess || document.visibilityState !== 'visible') return
        const ids = new Set(requests.map((order) => order.id))
        const seen = unseenOrderIds.filter((id) => ids.has(id))
        if (seen.length) markReviewed(seen)
    }, [markReviewed, query.isSuccess, requests, unseenOrderIds])

    // Cerrar no cambia nada: la solicitud sigue esperando (solo se olvida un aviso de error).
    const close = () => {
        const phase = selected ? states[selected.id]?.phase : undefined
        if (selected && (phase === 'taken' || phase === 'failed')) clear(selected.id)
        setRejecting(false)
        setSelected(null)
    }

    // Optimista: el panel se cierra y la tarjeta vuela a Entrando sin esperar al servidor. Si
    // falla, la solicitud regresa a la bandeja con el error en su tarjeta.
    const accept = (order: Order) => {
        if (readOnly) return
        setRejecting(false)
        setSelected(null)
        // Sin aviso visual de éxito (la tarjeta vuela a Entrando); sí para lectores de pantalla.
        setAnnouncement(`Pedido ${orderNumberLabel(order)} aceptado y enviado a cocina`)
        void decisions.accept(order)
    }
    const reject = async (order: Order, reason: string) => {
        if (readOnly) return
        // Si falla, el modal sigue abierto con el error; si alguien más respondió, el panel
        // lo explica (el modal se oculta solo).
        if (await decisions.reject(order, reason)) {
            setRejecting(false)
            setSelected(null)
        }
    }

    const loading = !query.data && query.isLoading
    const failed = !query.data && query.isError
    const pending = requests.length > 0
    const count = total ?? requests.length
    const oldestMinutes = pending ? waitingMinutes(requests[0]!, now) : 0
    const arriving =
        arrivals.length > 0 || requests.some((order) => recentOrderIds.includes(order.id))
    // Plegada por defecto: solo el aviso. Las tarjetas se ven cuando alguien las pide, y al
    // quedar al día se vuelve a plegar (la próxima solicitud llega como aviso, no abierta).
    const [expanded, setExpanded] = useState(false)
    if (expanded && query.isSuccess && !pending) setExpanded(false)
    // Una aceptación que falló se deja ver aunque la bandeja estuviera plegada.
    const acceptFailed = requests.some((order) => {
        const state = states[order.id]
        return state?.phase === 'failed' && state.action === 'accept'
    })
    const [showedFailure, setShowedFailure] = useState(false)
    if (acceptFailed !== showedFailure) {
        setShowedFailure(acceptFailed)
        if (acceptFailed) setExpanded(true)
    }
    const open = expanded && pending

    // Teclado: P abre la lista con el foco en "Aceptar" del más antiguo; Enter acepta y el
    // foco pasa solo al siguiente, así se aceptan uno tras otro sin mouse.
    const listRef = useRef<HTMLOListElement>(null)
    const alertRef = useRef<HTMLButtonElement>(null)
    const emptyRef = useRef<HTMLDivElement>(null)
    /** Posición a enfocar cuando la lista se pinte (tras abrirla o aceptar una). */
    const pendingFocus = useRef<number | null>(null)
    const lastKeyAccept = useRef(-Infinity)

    /** Enfoca "Aceptar" de la tarjeta en `index` (o su detalle si no se puede aceptar). */
    const focusRequest = (index: number) => {
        const order = requests[Math.min(index, requests.length - 1)]
        const card = order ? cardRefs.current.get(order.id) : undefined
        if (!card) return false
        const target =
            card.querySelector<HTMLButtonElement>(
                '[data-cy="request-card-accept"]:not(:disabled)',
            ) ?? card.querySelector<HTMLButtonElement>('button')
        target?.focus()
        return Boolean(target)
    }

    const acceptFromCard = (order: Order, press: { viaKeyboard: boolean; at: number }) => {
        if (press.viaKeyboard) {
            // Dos Enter casi juntos se toman como uno: no acepta dos pedidos por accidente.
            if (press.at - lastKeyAccept.current < ENTER_COOLDOWN_MS) return
            lastKeyAccept.current = press.at
        }
        const card = cardRefs.current.get(order.id)
        if (card?.contains(document.activeElement))
            pendingFocus.current = requests.findIndex((item) => item.id === order.id)
        accept(order)
    }

    const moveFocus = (key: string) => {
        const current = requests.findIndex((order) =>
            cardRefs.current.get(order.id)?.contains(document.activeElement),
        )
        if (current < 0) return false
        const next =
            key === 'Home'
                ? 0
                : key === 'End'
                  ? requests.length - 1
                  : current + (key === 'ArrowRight' ? 1 : -1)
        if (next >= 0 && next < requests.length) focusRequest(next)
        return true
    }

    const closeList = () => {
        setExpanded(false)
        alertRef.current?.focus()
    }

    const onShortcut = () => {
        if (!query.isSuccess) return
        if (!pending) {
            setAnnouncement('No tienes pedidos pendientes por aceptar.')
            emptyRef.current?.focus()
            return
        }
        if (!open) {
            setExpanded(true)
            pendingFocus.current = 0
        } else if (listRef.current?.contains(document.activeElement)) closeList()
        else focusRequest(0)
    }
    const shortcutRef = useRef(onShortcut)
    useEffect(() => {
        shortcutRef.current = onShortcut
    })
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key.toLowerCase() !== 'p') return
            if (event.repeat || event.isComposing || event.defaultPrevented) return
            if (event.altKey || event.ctrlKey || event.metaKey) return
            if (isTypingTarget(event.target)) return
            // Con un modal abierto (detalle, rechazo, historial) el teclado es de ese modal.
            if (document.querySelector('[aria-modal="true"]')) return
            event.preventDefault()
            shortcutRef.current()
        }
        document.addEventListener('keydown', onKeyDown)
        return () => document.removeEventListener('keydown', onKeyDown)
    }, [])
    // Tras pintar, el foco va a donde quedó pendiente. Si ya no quedan solicitudes, a la línea
    // "Todo al día", donde Enter no hace nada (no se pone a mover pedidos de cocina).
    useEffect(() => {
        const index = pendingFocus.current
        if (index === null || !query.isSuccess) return
        if (!pending) {
            pendingFocus.current = null
            emptyRef.current?.focus()
            return
        }
        if (open && focusRequest(index)) pendingFocus.current = null
    })

    return (
        <section aria-labelledby="requests-tray-title" data-cy="requests-tray" className="shrink-0">
            <h2 id="requests-tray-title" className="sr-only">
                Pedidos de Menú Público
            </h2>
            <p className="sr-only" aria-live="polite">
                {announcement}
            </p>

            {loading ? (
                <div
                    className="h-9 w-72 max-w-full animate-pulse rounded-lg bg-[#F1F4F8]"
                    aria-busy="true"
                    aria-label="Cargando solicitudes"
                />
            ) : failed ? (
                <div
                    role="alert"
                    data-cy="requests-load-error"
                    className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-sm"
                >
                    <p className="flex items-center gap-2 font-semibold text-[#243556]">
                        <AlertTriangle className="size-4 text-[#B54708]" aria-hidden="true" />
                        No pudimos cargar las solicitudes. Reintentamos solos en unos segundos.
                    </p>
                    <button
                        type="button"
                        onClick={() => void query.refetch()}
                        disabled={query.isFetching}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 font-bold text-[#2451C5] hover:bg-[#EAF0FF] disabled:opacity-60"
                    >
                        {query.isFetching ? (
                            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                        ) : (
                            <RotateCw className="size-4" aria-hidden="true" />
                        )}
                        Reintentar
                    </button>
                </div>
            ) : !pending ? (
                <div
                    ref={emptyRef}
                    tabIndex={-1}
                    data-enter-shortcut="off"
                    data-cy="requests-empty"
                    className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-sm text-[#65738A] outline-none"
                >
                    <p className="flex items-center gap-2">
                        <CheckCircle2
                            className="size-4 shrink-0 text-[#23814C]"
                            aria-hidden="true"
                        />
                        <span>
                            <strong className="font-semibold text-[#243556]">Todo al día.</strong>{' '}
                            No tienes solicitudes pendientes del menú público.
                        </span>
                    </p>
                    <HistoryButton onClick={() => setHistoryOpen(true)} disabled={readOnly} />
                </div>
            ) : (
                <div
                    className={`overflow-hidden rounded-2xl border border-[#F0C28F] bg-[#FFF6EC] ${
                        arriving ? 'motion-safe:animate-[request-arrive_1.4s_ease-out_2]' : ''
                    }`}
                >
                    <div className="flex items-stretch">
                        <button
                            type="button"
                            ref={alertRef}
                            onClick={() => setExpanded((current) => !current)}
                            aria-expanded={open}
                            aria-keyshortcuts="P"
                            aria-controls="requests-tray-list"
                            data-cy="requests-alert"
                            className="flex min-h-14 min-w-0 flex-1 items-center gap-3 px-3 py-2 text-left transition hover:bg-[#FFEFDC] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-[#E07A12]/25 sm:px-4"
                        >
                            <span className="relative grid size-9 shrink-0 place-items-center rounded-xl bg-[#E07A12] text-white">
                                <BellRing className="size-[18px]" aria-hidden="true" />
                                <span
                                    key={count}
                                    data-cy="requests-count"
                                    aria-hidden="true"
                                    className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-[#12234A] px-1 text-xs font-bold tabular-nums ring-2 ring-[#FFF6EC] motion-safe:animate-[kitchen-count-bump_320ms_ease-out]"
                                >
                                    {count}
                                </span>
                            </span>
                            <span className="min-w-0 flex-1">
                                <span className="block text-[15px] font-bold leading-5 text-[#12234A]">
                                    {count === 1
                                        ? 'Tienes 1 pedido pendiente por aceptar'
                                        : `Tienes ${count} pedidos pendientes por aceptar`}
                                </span>
                                <span className="mt-0.5 block text-[13px] leading-5 text-[#7A4A1A]">
                                    Del menú público ·{' '}
                                    {count === 1 ? 'espera' : 'el más antiguo espera'}{' '}
                                    <span
                                        className={`font-semibold tabular-nums ${
                                            oldestMinutes >= 10 ? 'text-[#B42318]' : ''
                                        }`}
                                    >
                                        {formatWaiting(oldestMinutes)}
                                    </span>
                                </span>
                            </span>
                            <span className="hidden shrink-0 items-center gap-1 rounded-lg bg-white px-3 py-2 text-sm font-bold text-[#9A4A05] shadow-[inset_0_0_0_1px_#F0C28F] sm:inline-flex">
                                {open ? 'Ocultar' : 'Ver pedidos'}
                                <Kbd className="hidden lg:inline">P</Kbd>
                                <ChevronDown
                                    className={`size-4 transition ${open ? 'rotate-180' : ''}`}
                                    aria-hidden="true"
                                />
                            </span>
                            <ChevronDown
                                className={`size-5 shrink-0 text-[#9A4A05] transition sm:hidden ${
                                    open ? 'rotate-180' : ''
                                }`}
                                aria-hidden="true"
                            />
                        </button>
                        <HistoryButton
                            onClick={() => setHistoryOpen(true)}
                            disabled={readOnly}
                            className="border-l border-[#F3D6B5] px-3 hover:bg-[#FFEFDC]"
                        />
                    </div>

                    <AnimatePresence initial={false}>
                        {open && (
                            <motion.div
                                id="requests-tray-list"
                                key="list"
                                initial={reducedMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
                                animate={
                                    reducedMotion ? { opacity: 1 } : { height: 'auto', opacity: 1 }
                                }
                                exit={reducedMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
                                transition={{ duration: 0.2, ease: 'easeOut' }}
                                className="border-t border-[#F3D6B5]"
                            >
                                <ol
                                    ref={listRef}
                                    onKeyDown={(event) => {
                                        if (event.key === 'Escape') {
                                            event.preventDefault()
                                            closeList()
                                        } else if (
                                            ['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(
                                                event.key,
                                            ) &&
                                            moveFocus(event.key)
                                        )
                                            event.preventDefault()
                                    }}
                                    aria-label="Solicitudes pendientes, de la más antigua a la más reciente"
                                    className="flex snap-x snap-mandatory gap-2 overflow-x-auto overscroll-x-contain px-3 py-3 [scrollbar-width:thin] sm:px-4"
                                >
                                    <AnimatePresence initial={false} mode="popLayout">
                                        {requests.map((order) => (
                                            <motion.li
                                                key={order.id}
                                                layout={reducedMotion ? false : 'position'}
                                                initial={
                                                    reducedMotion
                                                        ? { opacity: 0 }
                                                        : { opacity: 0, x: 24, scale: 0.96 }
                                                }
                                                animate={{ opacity: 1, x: 0, scale: 1 }}
                                                exit={
                                                    reducedMotion
                                                        ? { opacity: 0 }
                                                        : { opacity: 0, y: -12, scale: 0.94 }
                                                }
                                                transition={{
                                                    type: 'spring',
                                                    stiffness: 520,
                                                    damping: 38,
                                                }}
                                                className="flex shrink-0 snap-start"
                                            >
                                                <RequestCard
                                                    order={order}
                                                    state={states[order.id]}
                                                    now={now}
                                                    currency={currency}
                                                    arriving={
                                                        arrivals.includes(order.id) ||
                                                        recentOrderIds.includes(order.id)
                                                    }
                                                    active={selected?.id === order.id}
                                                    readOnly={readOnly}
                                                    cardRef={(element) => {
                                                        if (element)
                                                            cardRefs.current.set(order.id, element)
                                                        else cardRefs.current.delete(order.id)
                                                    }}
                                                    onOpen={() => setSelected(order)}
                                                    onAccept={(press) =>
                                                        acceptFromCard(order, press)
                                                    }
                                                />
                                            </motion.li>
                                        ))}
                                    </AnimatePresence>
                                </ol>
                                <p
                                    data-cy="requests-keyboard-hint"
                                    className="hidden flex-wrap items-center gap-x-4 gap-y-1 px-4 pb-3 text-xs font-semibold text-[#7A4A1A] lg:flex"
                                >
                                    <span className="inline-flex items-center gap-1.5">
                                        <Kbd>Enter</Kbd> acepta el marcado y pasa al siguiente
                                    </span>
                                    <span className="inline-flex items-center gap-1.5">
                                        <Kbd>←</Kbd>
                                        <Kbd>→</Kbd> cambiar de pedido
                                    </span>
                                    <span className="inline-flex items-center gap-1.5">
                                        <Kbd>Tab</Kbd> y <Kbd>Enter</Kbd> ver el pedido
                                    </span>
                                    <span className="inline-flex items-center gap-1.5">
                                        <Kbd>P</Kbd> o <Kbd>Esc</Kbd> cerrar
                                    </span>
                                </p>
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>
            )}

            <AnimatePresence>
                {shown && (
                    <RequestDetailPanel
                        key={shown.id}
                        order={shown}
                        state={selectedState}
                        now={now}
                        timezone={timezone}
                        currency={currency}
                        images={images}
                        readOnly={readOnly}
                        keyboardActive={!rejecting}
                        onAccept={() => accept(shown)}
                        onReject={() => {
                            if (selectedState?.phase === 'failed') clear(shown.id)
                            setRejecting(true)
                        }}
                        onClose={close}
                    />
                )}
            </AnimatePresence>
            {shown && rejecting && selectedState?.phase !== 'taken' && (
                <RejectRequestDialog
                    order={shown}
                    busy={selectedState?.phase === 'rejecting'}
                    error={
                        selectedState?.phase === 'failed' && selectedState.action === 'reject'
                            ? selectedState.message
                            : null
                    }
                    onConfirm={(reason) => void reject(shown, reason)}
                    onCancel={() => {
                        if (selectedState?.phase === 'failed') clear(shown.id)
                        setRejecting(false)
                    }}
                />
            )}
            {historyOpen && (
                <RequestsHistoryDialog
                    timezone={timezone}
                    currency={currency}
                    onClose={() => setHistoryOpen(false)}
                />
            )}
        </section>
    )
}

/** `className` reemplaza la forma (radio, relleno) según dónde vaya el botón. */
function HistoryButton({
    onClick,
    disabled = false,
    className = 'rounded-lg px-2 hover:bg-[#EAF0FF]',
}: {
    onClick: () => void
    /** Sin conexión: el historial se lee del servidor. */
    disabled?: boolean
    className?: string
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={disabled}
            title={disabled ? 'El historial necesita conexión' : undefined}
            data-cy="requests-history-open"
            aria-label="Historial de solicitudes"
            className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 text-sm font-bold text-[#2451C5] transition disabled:cursor-not-allowed disabled:opacity-40 ${className}`}
        >
            <History className="size-4" aria-hidden="true" />
            <span className="hidden sm:inline">Historial</span>
        </button>
    )
}

const PREVIEW_ITEMS = 3

/**
 * Tarjeta de una solicitud: lo esencial y los primeros productos para decidir de un vistazo.
 * "Aceptar" va directo (sin abrir el detalle); el resto de la tarjeta abre el detalle, donde
 * también se rechaza.
 */
function RequestCard({
    order,
    state,
    now,
    currency,
    arriving,
    active,
    readOnly,
    cardRef,
    onOpen,
    onAccept,
}: {
    order: Order
    state: DecisionState | undefined
    now: number
    currency: string
    arriving: boolean
    active: boolean
    readOnly: boolean
    cardRef: (element: HTMLElement | null) => void
    onOpen: () => void
    /** `viaKeyboard`: pulsado con Enter o Espacio (no con el mouse o el dedo); `at`: cuándo. */
    onAccept: (press: { viaKeyboard: boolean; at: number }) => void
}) {
    const minutes = waitingMinutes(order, now)
    const count = itemCount(order)
    const label = orderNumberLabel(order)
    const waitTone =
        minutes >= 10 ? 'text-[#B42318]' : minutes >= 5 ? 'text-[#B54708]' : 'text-[#65738A]'
    const accepting = state?.phase === 'accepting'
    const rejecting = state?.phase === 'rejecting'
    const failed = state?.phase === 'failed' ? state : null
    const status = accepting
        ? { label: 'Aceptando…', tone: 'text-[#1E40AF]' }
        : rejecting
          ? { label: 'Rechazando…', tone: 'text-[#B42318]' }
          : failed
            ? { label: 'No se pudo enviar', tone: 'text-[#B42318]' }
            : { label: 'Pendiente', tone: 'text-[#9A4A05]' }
    const preview = order.items.slice(0, PREVIEW_ITEMS)
    const hidden = order.items.length - preview.length
    return (
        <article
            ref={cardRef}
            data-cy="request-card"
            data-request-card={order.id}
            className={`flex h-full w-[272px] flex-col overflow-hidden rounded-xl border bg-white transition has-[:focus-visible]:border-[#1E40AF] has-[:focus-visible]:shadow-[0_0_0_3px_rgb(30_64_175_/_0.16)] ${
                active ? 'border-[#E07A12]' : 'border-[#EBD9C6] hover:border-[#E3B88C]'
            } ${arriving ? 'motion-safe:animate-[request-arrive_1.4s_ease-out_2]' : ''}`}
        >
            {/* Primero en el orden del teclado, abajo a la vista: desde "Aceptar", Tab va a "Ver
                pedido" de esta misma tarjeta (y no a la siguiente o fuera de la bandeja). */}
            <div className="order-last px-3 pb-3">
                {/* Con el detalle abierto, el error se explica allí. */}
                {failed?.action === 'accept' && !active && (
                    <p
                        role="alert"
                        className="mb-1.5 text-xs font-semibold leading-4 text-[#B42318]"
                    >
                        No se pudo aceptar. La solicitud sigue esperando.
                    </p>
                )}
                <button
                    type="button"
                    onClick={(event) =>
                        onAccept({ viaKeyboard: event.detail === 0, at: event.timeStamp })
                    }
                    onKeyDown={(event) => {
                        // Mantener Enter presionado no acepta varios pedidos seguidos.
                        if (event.repeat && (event.key === 'Enter' || event.key === ' '))
                            event.preventDefault()
                    }}
                    disabled={readOnly || accepting || rejecting}
                    aria-label={`Aceptar pedido ${label} y enviarlo a cocina`}
                    title={readOnly ? 'Sin conexión: no se puede responder ahora' : undefined}
                    data-cy="request-card-accept"
                    data-busy={accepting}
                    className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#1E40AF] px-4 text-base font-bold text-white transition hover:bg-[#183991] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#1E40AF]/30 disabled:opacity-50 data-[busy=true]:cursor-wait data-[busy=true]:opacity-100"
                >
                    {accepting ? (
                        <>
                            <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
                            Aceptando…
                        </>
                    ) : (
                        <>
                            <Check className="size-5" aria-hidden="true" />
                            {failed?.action === 'accept' ? 'Reintentar aceptar' : 'Aceptar'}
                        </>
                    )}
                </button>
            </div>
            <button
                type="button"
                onClick={onOpen}
                aria-haspopup="dialog"
                aria-label={`Pedido ${label} de ${order.customerName?.trim() || 'cliente sin nombre'}, esperando ${formatWaiting(minutes)}. Ver detalle`}
                className="grid flex-1 content-start gap-1.5 px-3.5 pb-2.5 pt-3 text-left transition hover:bg-[#FFFBF6] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-[#E07A12]/25"
            >
                <span className="flex items-center justify-between gap-2">
                    <span className="font-display text-lg font-semibold tracking-[-.03em] text-[#12234A]">
                        {label}
                    </span>
                    <span
                        className={`inline-flex items-center gap-1 text-sm font-bold tabular-nums ${waitTone}`}
                    >
                        <Clock3 className="size-3.5" aria-hidden="true" />
                        {formatWaiting(minutes)}
                    </span>
                </span>
                <span className="truncate text-[15px] font-semibold text-[#243556]">
                    {order.customerName?.trim() || 'Cliente sin nombre'}
                </span>
                <span className="grid gap-0.5 text-sm text-[#243556]">
                    {preview.map((item, index) => (
                        <span key={item.id ?? `${item.productId}-${index}`} className="truncate">
                            <span className="font-bold tabular-nums">{item.quantity}×</span>{' '}
                            {item.productName}
                        </span>
                    ))}
                    {hidden > 0 && (
                        <span className="text-[13px] font-semibold text-[#65738A]">
                            + {hidden === 1 ? '1 producto más' : `${hidden} productos más`}
                        </span>
                    )}
                </span>
                <span className="mt-0.5 flex items-center justify-between gap-2 text-sm text-[#65738A]">
                    <span>
                        {count === 1 ? '1 producto' : `${count} productos`} ·{' '}
                        <span className="font-semibold tabular-nums text-[#243556]">
                            {formatMoney(requestGrandTotal(order), currency)}
                        </span>
                    </span>
                    <span className="text-xs font-bold text-[#2451C5]">{requestOrigin(order)}</span>
                </span>
                <span className="flex items-center justify-between gap-2 border-t border-[#F3EADF] pt-2 text-xs font-bold">
                    <span className={`inline-flex items-center gap-1.5 ${status.tone}`}>
                        {accepting || rejecting ? (
                            <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                            <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
                        )}
                        {status.label}
                    </span>
                    <span className="inline-flex items-center gap-0.5 text-[#53647D]">
                        Ver pedido
                        <ChevronRight className="size-3.5" aria-hidden="true" />
                    </span>
                </span>
            </button>
        </article>
    )
}

function Kbd({ children, className = '' }: { children: ReactNode; className?: string }) {
    return (
        <kbd
            className={`rounded border border-[#F0C28F] bg-white px-1 py-px font-sans text-[10px] font-extrabold uppercase leading-4 tracking-[.04em] text-[#9A4A05] ${className}`}
        >
            {children}
        </kbd>
    )
}
