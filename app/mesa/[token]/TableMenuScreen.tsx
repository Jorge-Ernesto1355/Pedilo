'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
    publicRecipe,
    removedIngredientIds,
} from '@/app/menu/[slug]/features/public-menu/publicRecipe'
import { useImageAvailable } from '@/app/components/ui/useImageAvailable'
import { flyToCart } from '@/app/components/ui/cart/flyToCart'
import dynamic from 'next/dynamic'
import { useRouter } from 'next/navigation'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
    ArrowLeftRight,
    ChevronDown,
    Clock,
    ChevronUp,
    QrCode,
    RefreshCw,
    ShoppingBag,
    Utensils,
} from 'lucide-react'
import { ApiError } from '@/app/auth/lib/client/api-error'
import { getUserFriendlyError } from '@/src/lib/errors/user-friendly-error'
import { CategoryTabs } from '@/app/menu/[slug]/features/public-menu/CategoryTabs'
import { ProductCard } from '@/app/menu/[slug]/features/public-menu/ProductCard'
import { CatalogEmptyState } from '@/app/menu/[slug]/features/public-menu/CatalogEmptyState'
import { LoadingMenu } from '@/app/menu/[slug]/features/public-menu/LoadingMenu'
import { ProductCustomizeDialogSkeleton } from '@/app/menu/[slug]/features/public-menu/ProductCustomizeDialogSkeleton'
import { useBusinessMenu } from '@/app/menu/[slug]/features/public-menu/useBusinessMenu'
import { useOrderCart } from '@/app/menu/[slug]/features/public-menu/useOrderCart'
import type { PublicProduct } from '@/app/menu/[slug]/features/public-menu/publicCatalog.types'
import type { CartLine } from '@/app/menu/[slug]/features/public-menu/types'
import { storeToken, useDinerSession } from './features/table-menu/useDinerSession'
import {
    cancelDinerOrder,
    cancelMoveRequest,
    createDinerOrder,
    getDinerStatus,
    type MoveOutcome,
    type TableOrdering,
} from './features/table-menu/tableDinerApi'
import { DinerActions } from './features/table-menu/DinerActions'
import { MoveTableDialog } from './features/table-menu/MoveTableDialog'
import { formatWait, useRetryCountdown } from './features/table-menu/useRetryCountdown'
import { DinerOrdersPanel } from './features/table-menu/DinerOrdersPanel'
import { TableCartSheet, type PriceChange } from './features/table-menu/TableCartSheet'
import { money } from './features/table-menu/money'

const LazyProductCustomizeDialog = dynamic(
    () =>
        import('@/app/menu/[slug]/features/public-menu/ProductCustomizeDialog').then(
            (module) => module.ProductCustomizeDialog,
        ),
    { loading: () => <ProductCustomizeDialogSkeleton /> },
)

/** Los pedidos del comensal se refrescan solos para ver el estado casi en tiempo real. */
const DINER_ORDERS_REFRESH_MS = 5_000

function isCode(error: unknown, code: string) {
    return error instanceof ApiError && error.code === code
}

/** Llave de idempotencia: un reintento del mismo envío no duplica el pedido. */
function newIdempotencyKey() {
    const bytes = new Uint8Array(16)
    crypto.getRandomValues(bytes)
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** Página de la mesa nueva después de un cambio: /mesa/<token>?cambio=<n>[&aprobado=1]. */
function tablePath(qrToken: string, tableNumber: number, approved = false) {
    return `/mesa/${encodeURIComponent(qrToken)}?cambio=${tableNumber}${approved ? '&aprobado=1' : ''}`
}

function initials(name: string) {
    return (
        name
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map((part) => part[0]?.toUpperCase())
            .join('') || 'P'
    )
}

export function TableMenuScreen({
    token,
    movedNotice,
}: {
    token: string
    /** Aviso al llegar después de cambiarse de mesa (viene en la URL). */
    movedNotice?: string
}) {
    const session = useDinerSession(token)
    const slug = session.data?.business.slug ?? ''
    const menuQuery = useBusinessMenu(slug)
    // Cada producto agregado va en su propia línea (aunque sea igual a otra): la cantidad solo se
    // cambia con el selector, en el detalle del producto o en el carrito.
    const cart = useOrderCart(undefined, { separateLines: true })
    const client = useQueryClient()
    const router = useRouter()
    const dinerToken = session.data?.dinerToken ?? null
    // Una sesión que ya se cambió de mesa no consulta esta mesa (se ofrece ir a la nueva).
    const movedAway = session.data?.movedTo ?? null
    const status = useQuery({
        queryKey: ['diner-orders', token, dinerToken],
        queryFn: () => getDinerStatus(token, dinerToken as string),
        enabled: Boolean(dinerToken) && !movedAway,
        refetchInterval: DINER_ORDERS_REFRESH_MS,
        retry: (count, error) =>
            count < 2 && !isCode(error, 'DINER_SESSION_INVALID') && !isCode(error, 'DINER_MOVED'),
    })
    const orders = status.data?.orders

    const [menuId, setMenuId] = useState('')
    const [activeCategory, setActiveCategory] = useState('')
    const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set())
    const [product, setProduct] = useState<PublicProduct | null>(null)
    const [editingLineKey, setEditingLineKey] = useState<string | null>(null)
    const [editingSelections, setEditingSelections] = useState<CartLine['selections']>([])
    const [editingQuantity, setEditingQuantity] = useState(1)
    const [editingRemoved, setEditingRemoved] = useState<CartLine['removedIngredients']>([])
    const [cartOpen, setCartOpen] = useState(false)
    const [submitting, setSubmitting] = useState(false)
    const [orderError, setOrderError] = useState<string | null>(null)
    const [priceChange, setPriceChange] = useState<PriceChange | null>(null)
    const [notice, setNotice] = useState('')
    const [moveOpen, setMoveOpen] = useState(false)
    // El servidor respondió "cerrado" al enviar: se respeta hasta la siguiente consulta.
    const [closedBySubmit, setClosedBySubmit] = useState<{
        message: string
        at: number
    } | null>(null)
    const cancel = useMutation({
        mutationFn: (orderId: string) =>
            cancelDinerOrder(token, session.data?.dinerToken as string, orderId),
        onSettled: () => void client.invalidateQueries({ queryKey: ['diner-orders', token] }),
    })
    const cancelRequest = useMutation({
        mutationFn: (requestId: string) =>
            cancelMoveRequest(token, session.data?.dinerToken as string, requestId),
        onSettled: () => void client.invalidateQueries({ queryKey: ['diner-orders', token] }),
    })
    // "El mesero debe activar la mesa": el servidor rechazó el pedido; espera a que la active.
    const [inactiveBySubmit, setInactiveBySubmit] = useState<number | null>(null)
    // 429 al enviar: cuenta regresiva con el tiempo que manda el servidor.
    const submitWait = useRetryCountdown()
    const pendingKey = useRef<string | null>(null)
    const renewing = useRef(false)

    // Si cambia el carrito, el siguiente envío es un pedido nuevo (llave nueva).
    useEffect(() => {
        pendingKey.current = null
    }, [cart.lines])

    // La cuenta se cerró mientras la página estaba abierta: sesión nueva, sin recargar.
    const { renew } = session
    useEffect(() => {
        if (!isCode(status.error, 'DINER_SESSION_INVALID') || renewing.current) return
        renewing.current = true
        void renew().finally(() => {
            renewing.current = false
        })
    }, [status.error, renew])

    // El mesero aprobó su cambio de mesa: se va a la página de la mesa nueva con su sesión.
    useEffect(() => {
        if (!isCode(status.error, 'DINER_MOVED') || !dinerToken) return
        const details = (status.error as ApiError).details as
            { tableNumber?: number; qrToken?: string } | undefined
        if (!details?.qrToken) return
        storeToken(details.qrToken, dinerToken)
        router.replace(tablePath(details.qrToken, details.tableNumber ?? 0, true))
    }, [status.error, dinerToken, router])

    const menus = useMemo(
        () => menuQuery.data?.menus.filter((menu) => menu.isActive) ?? [],
        [menuQuery.data],
    )
    const menu = menus.find((item) => item.id === menuId) ?? menus[0]
    const categories = useMemo(
        () =>
            menu?.categories
                .filter((category) => category.isActive)
                .sort((a, b) => a.sortOrder - b.sortOrder) ?? [],
        [menu],
    )

    // Un logo que ya no existe (borrado del almacenamiento) se trata como si no hubiera: iniciales.
    const savedLogoUrl = session.data?.business.logoUrl ?? null
    const logoUrl = useImageAvailable(savedLogoUrl) ? savedLogoUrl : null

    if (session.isLoading || (slug && menuQuery.isLoading)) return <LoadingMenu />

    if (session.isError || !session.data) {
        const gone = session.error instanceof ApiError && session.error.status === 404
        return (
            <main className="grid min-h-screen place-items-center bg-[#F5F8FC] px-5 py-10">
                <section
                    data-testid="table-unavailable"
                    className="w-full max-w-md rounded-[24px] border border-[#DCE5F3] bg-white p-7 text-center"
                >
                    <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-[#EAF0FF] text-[#2451C5]">
                        <QrCode className="size-6" />
                    </span>
                    <h1 className="mt-4 font-display text-xl font-bold text-[#12234A]">
                        {gone ? 'Este QR ya no funciona' : 'No pudimos abrir tu mesa'}
                    </h1>
                    <p className="mt-2 text-sm text-[#65738A]">
                        {gone
                            ? 'Pide al personal el QR actualizado de tu mesa.'
                            : getUserFriendlyError(session.error).description}
                    </p>
                    {!gone && (
                        <button
                            type="button"
                            onClick={() => void session.refetch()}
                            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#1E40AF] px-4 py-2.5 text-sm font-bold text-white"
                        >
                            <RefreshCw className="size-4" /> Reintentar
                        </button>
                    )}
                </section>
            </main>
        )
    }

    const { table, business } = session.data

    if (movedAway) {
        return (
            <main className="grid min-h-screen place-items-center bg-[#F5F8FC] px-5 py-10">
                <section
                    data-testid="diner-moved-away"
                    className="w-full max-w-md rounded-[24px] border border-[#DCE5F3] bg-white p-7 text-center"
                >
                    <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-[#EAF0FF] text-[#2451C5]">
                        <ArrowLeftRight className="size-6" />
                    </span>
                    <h1 className="mt-4 font-display text-xl font-bold text-[#12234A]">
                        Te cambiaste a la mesa {movedAway.number}
                    </h1>
                    <p className="mt-2 text-sm text-[#65738A]">
                        Tus pedidos y tu cuenta están en tu mesa nueva. Desde aquí ya no puedes
                        pedir.
                    </p>
                    <button
                        type="button"
                        data-testid="diner-go-to-table"
                        onClick={() => {
                            if (dinerToken) storeToken(movedAway.qrToken, dinerToken)
                            router.replace(`/mesa/${encodeURIComponent(movedAway.qrToken)}`)
                        }}
                        className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#1E40AF] px-4 py-2.5 text-sm font-bold text-white"
                    >
                        Ir a la mesa {movedAway.number}
                    </button>
                </section>
            </main>
        )
    }

    function finishMove(outcome: MoveOutcome) {
        setMoveOpen(false)
        if (outcome.status === 'REQUESTED') {
            void client.invalidateQueries({ queryKey: ['diner-orders', token] })
            return
        }
        if (dinerToken) storeToken(outcome.table.qrToken, dinerToken)
        router.replace(tablePath(outcome.table.qrToken, outcome.table.number))
    }

    const moveRequest = status.data?.moveRequest ?? null
    // Horario: lo decide el servidor; se actualiza con la consulta de cada 5 s.
    const serverOrdering: TableOrdering | null =
        status.data?.ordering ?? session.data.ordering ?? null
    const ordering: TableOrdering | null =
        closedBySubmit && status.dataUpdatedAt <= closedBySubmit.at
            ? {
                  acceptingOrders: false,
                  open: serverOrdering?.open ?? false,
                  reason: 'CLOSED',
                  message: closedBySubmit.message,
                  nextOpenAt: serverOrdering?.nextOpenAt ?? null,
              }
            : serverOrdering
    const acceptingOrders = ordering?.acceptingOrders ?? true
    const restaurantOpen = ordering?.open ?? true
    const closedMessage = acceptingOrders
        ? null
        : (ordering?.message ?? 'Por ahora no estamos recibiendo pedidos.')
    const activation = status.data?.activation ?? session.data.activation ?? null
    const waitingActivation =
        !closedMessage &&
        ((activation?.required === true && !activation.active) ||
            (inactiveBySubmit !== null && status.dataUpdatedAt <= inactiveBySubmit))
    const inactiveMessage = waitingActivation
        ? 'Pide al mesero que active tu mesa para empezar a pedir.'
        : null
    const waitMessage = submitWait.waiting
        ? `Demasiados intentos. Podrás enviar de nuevo en ${formatWait(submitWait.remaining)}.`
        : null
    const canOrder = acceptingOrders && !waitingActivation
    // Mismo máximo que valida el servidor (llega con la sesión); el servidor decide siempre.
    const maxPending = session.data.limits?.maxPendingPerDiner ?? 3
    const pendingCount = (orders ?? []).filter(
        (order) => order.status === 'PENDING_APPROVAL',
    ).length
    const limitMessage =
        pendingCount >= maxPending
            ? `Tienes ${maxPending} pedidos esperando confirmación; espera a que el mesero los acepte.`
            : null

    async function submitOrder(notes: string, acceptPriceChange: boolean) {
        if (submitting || cart.lines.length === 0 || !session.data) return
        setSubmitting(true)
        setOrderError(null)
        pendingKey.current ??= newIdempotencyKey()
        const payload = {
            items: cart.lines.map((line) => ({
                productId: line.product.id,
                quantity: line.quantity,
                ...removedIngredientIds(line),
                expectedUnitPrice: line.unitPrice,
                optionIds: line.selections
                    .filter((selection) => selection.kind !== 'combo-choice')
                    .flatMap((selection) =>
                        Array.from({ length: selection.quantity }, () => selection.id),
                    ),
                ...(line.selections.some((selection) => selection.kind === 'combo-choice')
                    ? {
                          comboChoiceIds: line.selections
                              .filter((selection) => selection.kind === 'combo-choice')
                              .flatMap((selection) =>
                                  Array.from({ length: selection.quantity }, () => selection.id),
                              ),
                      }
                    : {}),
            })),
            ...(notes ? { notes } : {}),
            expectedSubtotal: cart.total,
            ...(acceptPriceChange ? { acceptPriceChange: true } : {}),
        }
        try {
            let created
            try {
                created = await createDinerOrder(
                    token,
                    session.data.dinerToken,
                    payload,
                    pendingKey.current,
                )
            } catch (error) {
                // La cuenta anterior de la mesa ya se cerró: sesión nueva y un solo reintento.
                if (!isCode(error, 'DINER_SESSION_INVALID')) throw error
                const renewed = await session.renew()
                created = await createDinerOrder(
                    token,
                    renewed.dinerToken,
                    payload,
                    pendingKey.current,
                )
            }
            cart.clear()
            pendingKey.current = null
            setPriceChange(null)
            setCartOpen(false)
            setNotice(
                `Listo. Tu pedido #${created.orderNumber} le llegó al mesero; te avisamos aquí cuando lo confirme.`,
            )
            void client.invalidateQueries({ queryKey: ['diner-orders', token] })
            window.scrollTo({ top: 0, behavior: 'smooth' })
        } catch (error) {
            // Otra pestaña o dispositivo de la mesa ya llenó el máximo: refresca el estado.
            if (isCode(error, 'DINER_PENDING_LIMIT') || isCode(error, 'TABLE_PENDING_LIMIT'))
                void client.invalidateQueries({ queryKey: ['diner-orders', token] })
            // Cerró mientras elegía: el carrito se conserva para cuando vuelva a abrir.
            if (error instanceof ApiError && error.code === 'RESTAURANT_CLOSED') {
                setClosedBySubmit({ message: error.message, at: Date.now() })
                void client.invalidateQueries({ queryKey: ['diner-orders', token] })
                return
            }
            if (error instanceof ApiError && error.code === 'TABLE_NOT_ACTIVE') {
                setInactiveBySubmit(Date.now())
                void client.invalidateQueries({ queryKey: ['diner-orders', token] })
                return
            }
            // Demasiados intentos: el botón espera lo que indique el servidor (sin perder nada).
            if (submitWait.startFrom(error)) return
            if (error instanceof ApiError && error.code === 'ORDER_PRICE_CHANGED') {
                const details = error.details as
                    { expectedSubtotal?: number; currentSubtotal?: number } | undefined
                if (
                    typeof details?.expectedSubtotal === 'number' &&
                    typeof details.currentSubtotal === 'number'
                ) {
                    try {
                        const refreshed = await menuQuery.discountsQuery.refetch()
                        cart.syncDiscounts(refreshed.data ?? [])
                    } catch {
                        // El aviso de precio sigue visible; el comensal puede reintentar.
                    }
                    setPriceChange({
                        expectedSubtotal: details.expectedSubtotal,
                        currentSubtotal: details.currentSubtotal,
                    })
                    return
                }
            }
            setOrderError(
                getUserFriendlyError(error, {
                    fallback: {
                        title: 'No se pudo enviar',
                        description:
                            'No pudimos enviar tu pedido. Inténtalo de nuevo; no se duplicará.',
                    },
                }).description,
            )
        } finally {
            setSubmitting(false)
        }
    }

    return (
        <main className="min-h-screen bg-[#F5F8FC] text-[#12234A]">
            <header className="sticky top-0 z-30 border-b border-[#DCE5F3] bg-white">
                <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
                    <div className="flex min-w-0 items-center gap-3">
                        <span
                            aria-hidden="true"
                            className={`grid size-10 shrink-0 place-items-center overflow-hidden rounded-full bg-[#E8EEFF] text-sm font-bold text-[#2451C5] ${logoUrl ? 'bg-cover bg-center text-transparent' : ''}`}
                            style={logoUrl ? { backgroundImage: `url(${logoUrl})` } : undefined}
                        >
                            {logoUrl ? null : initials(business.name)}
                        </span>
                        <div className="min-w-0">
                            <p className="truncate font-bold leading-5">{business.name}</p>
                            <p className="text-xs text-[#65738A]">Pide desde tu mesa</p>
                        </div>
                    </div>
                    <div
                        data-testid="diner-table-badge"
                        className="shrink-0 rounded-xl bg-[#10224A] px-3 py-1.5 text-right text-white"
                    >
                        <p className="font-display text-lg font-bold leading-6">
                            Mesa {table.number}
                        </p>
                        <p className="text-[11px] text-white/75">
                            {table.capacity} {table.capacity === 1 ? 'persona' : 'personas'}
                        </p>
                    </div>
                </div>
            </header>

            <div className="mx-auto max-w-3xl space-y-5 px-4 py-5 pb-32 sm:py-7">
                {(notice || movedNotice) && (
                    <p
                        role="status"
                        data-testid="diner-notice"
                        className="rounded-xl border border-[#B8E2C8] bg-[#F3FAF5] px-4 py-3 text-sm font-semibold text-[#17643A]"
                    >
                        {notice || movedNotice}
                    </p>
                )}
                {closedMessage && (
                    <div
                        role="status"
                        data-testid="diner-closed"
                        className="flex items-start gap-3 rounded-2xl border border-[#F1D9B5] bg-[#FFF9F0] px-4 py-4 text-[#7A3E06]"
                    >
                        <Clock aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
                        <div>
                            <p className="font-bold">
                                {restaurantOpen
                                    ? 'Ya no estamos tomando pedidos'
                                    : 'Por ahora estamos cerrados'}
                            </p>
                            <p data-testid="diner-closed-message" className="mt-0.5 text-sm">
                                {closedMessage}
                            </p>
                            <p className="mt-1 text-sm text-[#8A5A1F]">
                                {restaurantOpen
                                    ? 'Aún puedes llamar al mesero o pedir tu cuenta.'
                                    : 'Puedes ver el menú; los pedidos se reactivan al abrir.'}
                            </p>
                        </div>
                    </div>
                )}
                {inactiveMessage && (
                    <div
                        role="status"
                        data-testid="diner-inactive"
                        className="flex items-start gap-3 rounded-2xl border border-[#C9D7EA] bg-[#F4F7FD] px-4 py-4 text-[#1E3A75]"
                    >
                        <Utensils aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
                        <div>
                            <p className="font-bold">Tu mesa aún no está activa</p>
                            <p className="mt-0.5 text-sm">
                                {inactiveMessage} Puedes llamarlo con el botón de abajo y, mientras,
                                ver el menú.
                            </p>
                        </div>
                    </div>
                )}
                {dinerToken && restaurantOpen && (
                    <DinerActions
                        token={token}
                        dinerToken={dinerToken}
                        pendingCalls={status.data?.calls ?? []}
                        onCallChanged={() =>
                            void client.invalidateQueries({ queryKey: ['diner-orders', token] })
                        }
                        onMoveTable={() => setMoveOpen(true)}
                    />
                )}
                {moveRequest?.status === 'PENDING' && (
                    <div
                        role="status"
                        data-testid="diner-move-request"
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#F6D3AE] bg-[#FFF8F0] px-4 py-3 text-sm text-[#9A4A05]"
                    >
                        <span className="font-semibold">
                            Esperando al mesero para pasarte a la mesa {moveRequest.toTableNumber}.
                        </span>
                        <button
                            type="button"
                            data-testid="diner-move-request-cancel"
                            disabled={cancelRequest.isPending}
                            onClick={() => cancelRequest.mutate(moveRequest.id)}
                            className="min-h-9 text-xs font-bold underline disabled:opacity-50"
                        >
                            Cancelar solicitud
                        </button>
                    </div>
                )}
                {moveRequest?.status === 'REJECTED' && (
                    <p
                        role="status"
                        data-testid="diner-move-rejected"
                        className="rounded-xl border border-[#DCE5F3] bg-white px-4 py-3 text-sm text-[#53647D]"
                    >
                        El mesero no aprobó el cambio a la mesa {moveRequest.toTableNumber}. Sigues
                        en la mesa {table.number}.
                    </p>
                )}
                <DinerOrdersPanel
                    orders={orders ?? []}
                    maxPending={maxPending}
                    cancellingId={cancel.isPending ? (cancel.variables ?? null) : null}
                    cancelError={
                        cancel.error
                            ? getUserFriendlyError(cancel.error, {
                                  fallback: { description: 'No pudimos cancelar el pedido.' },
                              }).description
                            : null
                    }
                    onCancel={(orderId) => cancel.mutate(orderId)}
                />

                {menuQuery.isError ? (
                    <div
                        role="alert"
                        className="rounded-2xl border border-[#F3C7C3] bg-[#FFF7F6] p-5 text-sm text-[#B42318]"
                    >
                        No pudimos cargar el menú.{' '}
                        <button
                            type="button"
                            className="font-bold underline"
                            onClick={() => void menuQuery.refetch()}
                        >
                            Reintentar
                        </button>
                    </div>
                ) : menus.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-[#DCE5F3] bg-white p-10 text-center">
                        <Utensils className="mx-auto text-[#2451C5]" />
                        <p className="mt-3 text-sm text-[#65738A]">
                            Este negocio todavía no tiene menús publicados.
                        </p>
                    </div>
                ) : (
                    <section aria-label="Menú">
                        {menus.length > 1 && (
                            <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
                                {menus.map((item) => (
                                    <button
                                        key={item.id}
                                        type="button"
                                        onClick={() => setMenuId(item.id)}
                                        className={`shrink-0 rounded-xl border px-4 py-2.5 text-sm font-bold ${item.id === menu?.id ? 'border-[#2451C5] bg-[#1E40AF] text-white' : 'border-[#DCE5F3] bg-white text-[#65738A]'}`}
                                    >
                                        {item.name}
                                    </button>
                                ))}
                            </div>
                        )}
                        {categories.length > 0 ? (
                            <>
                                <CategoryTabs
                                    categories={categories}
                                    activeCategory={activeCategory}
                                    onChange={(categoryId) => {
                                        setActiveCategory(categoryId)
                                        setCollapsed((current) => {
                                            if (!current.has(categoryId)) return current
                                            const next = new Set(current)
                                            next.delete(categoryId)
                                            return next
                                        })
                                    }}
                                />
                                <div className="mt-5 space-y-5">
                                    {categories.map((category) => {
                                        const isCollapsed = collapsed.has(category.id)
                                        return (
                                            <section
                                                key={category.id}
                                                id={`category-${category.id}`}
                                                className="scroll-mt-24 rounded-[24px] border border-[#DCE5F3] bg-white p-5 sm:p-7"
                                            >
                                                <div
                                                    className={`flex items-start justify-between gap-4 ${isCollapsed ? '' : 'mb-5'}`}
                                                >
                                                    <div>
                                                        <h2 className="font-display text-xl text-[#12234A]">
                                                            {category.name}
                                                        </h2>
                                                        {category.description && (
                                                            <p className="mt-1 text-sm text-[#65738A]">
                                                                {category.description}
                                                            </p>
                                                        )}
                                                    </div>
                                                    <button
                                                        type="button"
                                                        aria-expanded={!isCollapsed}
                                                        data-tooltip={
                                                            isCollapsed
                                                                ? 'Muestra los productos de esta categoría'
                                                                : 'Minimiza los productos de esta categoría'
                                                        }
                                                        onClick={() =>
                                                            setCollapsed((current) => {
                                                                const next = new Set(current)
                                                                if (next.has(category.id))
                                                                    next.delete(category.id)
                                                                else next.add(category.id)
                                                                return next
                                                            })
                                                        }
                                                        className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#DCE5F3] bg-white px-3 py-2 text-xs font-bold text-[#2451C5]"
                                                    >
                                                        {isCollapsed ? (
                                                            <ChevronDown className="size-4" />
                                                        ) : (
                                                            <ChevronUp className="size-4" />
                                                        )}
                                                        {isCollapsed ? 'Mostrar' : 'Minimizar'}
                                                    </button>
                                                </div>
                                                {!isCollapsed &&
                                                    (category.products.length > 0 ? (
                                                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
                                                            {category.products.map((item) => (
                                                                <ProductCard
                                                                    key={item.id}
                                                                    product={item}
                                                                    readOnly={!canOrder}
                                                                    onSelect={() => {
                                                                        setEditingLineKey(null)
                                                                        setEditingSelections([])
                                                                        setProduct(item)
                                                                    }}
                                                                    onAdd={() => {
                                                                        cart.add(item)
                                                                        flyToCart({
                                                                            productId: item.id,
                                                                        })
                                                                    }}
                                                                />
                                                            ))}
                                                        </div>
                                                    ) : (
                                                        <CatalogEmptyState
                                                            kind="category"
                                                            categoryName={category.name}
                                                        />
                                                    ))}
                                            </section>
                                        )
                                    })}
                                </div>
                            </>
                        ) : (
                            <CatalogEmptyState kind="menu" />
                        )}
                    </section>
                )}
            </div>

            {cart.totalItems > 0 && (
                <div className="fixed inset-x-0 bottom-0 z-40 border-t border-[#DCE5F3] bg-white px-4 py-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)]">
                    <button
                        type="button"
                        data-testid="table-cart-open"
                        onClick={() => {
                            setOrderError(null)
                            setCartOpen(true)
                        }}
                        data-cart-bar
                        className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3 rounded-xl bg-[#1E40AF] px-4 py-3 text-sm font-bold text-white"
                    >
                        <span className="inline-flex items-center gap-2">
                            <span data-cart-target className="inline-flex">
                                <ShoppingBag className="size-4" />
                            </span>
                            Ver pedido · {cart.totalItems}{' '}
                            {cart.totalItems === 1 ? 'producto' : 'productos'}
                        </span>
                        <span>{money(cart.total)}</span>
                    </button>
                </div>
            )}

            <TableCartSheet
                open={cartOpen}
                tableNumber={table.number}
                lines={cart.lines}
                total={cart.total}
                submitting={submitting}
                error={orderError}
                priceChange={priceChange}
                limitMessage={closedMessage ?? inactiveMessage ?? waitMessage ?? limitMessage}
                onClose={() => setCartOpen(false)}
                onChangeQuantity={cart.changeQuantity}
                onEditLine={(line) => {
                    setEditingLineKey(line.key)
                    setEditingSelections(line.selections)
                    setEditingQuantity(line.quantity)
                    setEditingRemoved(line.removedIngredients ?? [])
                    setProduct(line.product)
                }}
                onSubmit={(notes, acceptPriceChange) => void submitOrder(notes, acceptPriceChange)}
            />
            {dinerToken && (
                <MoveTableDialog
                    open={moveOpen}
                    token={token}
                    dinerToken={dinerToken}
                    tableNumber={table.number}
                    onClose={() => setMoveOpen(false)}
                    onDone={finishMove}
                />
            )}
            <LazyProductCustomizeDialog
                key={`${product?.id ?? 'empty'}:${editingLineKey ?? 'new'}`}
                product={product}
                initialSelections={editingSelections}
                editing={editingLineKey !== null}
                initialQuantity={editingLineKey ? editingQuantity : 1}
                withQuantity
                recipe={publicRecipe(product)}
                initialRemovedIngredients={editingLineKey ? editingRemoved : undefined}
                onClose={() => {
                    setProduct(null)
                    setEditingLineKey(null)
                    setEditingSelections([])
                }}
                onAdd={(selections, details) => {
                    if (!product) return
                    const choice = {
                        quantity: details?.quantity ?? 1,
                        removedIngredients: details?.removedIngredients ?? [],
                    }
                    if (editingLineKey) cart.edit(editingLineKey, selections, choice)
                    else {
                        cart.add(product, selections, choice)
                        flyToCart({ productId: product.id })
                    }
                }}
            />
        </main>
    )
}
