'use client'

import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useConnectivity } from '@/src/lib/offline/useConnectivity'
import { notify } from '@/src/lib/notifications/notify'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import {
    ArrowRight,
    Armchair,
    BadgePercent,
    Bike,
    CalendarDays,
    ChefHat,
    ChevronDown,
    ClipboardList,
    CircleX,
    Clock3,
    LoaderCircle,
    MapPin,
    Package,
    Phone,
    RefreshCw,
    Search,
    ShoppingBag,
    StickyNote,
    Utensils,
    UserRound,
    X,
    CreditCard,
} from 'lucide-react'
import { ApiError } from '@/app/auth/lib/client/api-error'
import {
    ORDER_PERIODS,
    ORDER_STATUSES,
    type Order,
    type OrderPeriod,
    type OrderStatus,
} from '@/src/lib/api/order-types'
import {
    useOrder,
    useOrders,
    useOrderStatusCounts,
    useOrderStatusMutation,
} from '../../features/orders/useOrders'
import { DashboardErrorState } from '../../components/DashboardErrorState'
import { OrdersSkeleton } from '../../components/DashboardSkeletons'
import { ComandaTour } from '../../features/orders/comanda-tour/ComandaTour'
import { EmptyState } from '../../components/EmptyState'
import { useOrderEventsStore } from '@/store/orderEventsStore'
import {
    groupOrderOptions,
    orderNumberLabel,
    removedIngredientsLabel,
} from '../../features/orders/orderDisplay'
import { CustomerDiscountPanel } from '../../features/orders/CustomerDiscountPanel'
import { TableOrderDecision } from '../../features/orders/tables/TableOrderDecision'
import { TableAccountCard } from '../../features/orders/tables/TableAccountCard'
import { nextStatus, statusMeta } from '../../features/orders/orderStatusMeta'
import {
    formatBusinessDate,
    formatBusinessTime,
    formatMoney,
} from '../../features/dashboard-data/formatters'
import {
    getPaymentCard,
    type PaymentCard,
} from '../../../create-menu/features/payment-card/paymentCardApi'
import {
    createTransferCardMessage,
    normalizeMexicanWhatsAppNumber,
} from '../../../../menu/[slug]/features/public-menu/whatsapp'
import { useCurrentBusiness } from '../../../create-menu/features/business-profile/useCurrentBusiness'
import { LazyNewRestaurantOrderDrawer } from '../../features/orders/LazyNewRestaurantOrderDrawer'
import { LazyEditOrderModal, preloadEditOrderModal } from '../../features/orders/LazyEditOrderModal'
import { useWarmOrdersOffline } from '../../features/orders/useWarmOrdersOffline'
import {
    LazyAssignOrderCustomerModal,
    preloadAssignOrderCustomerModal,
} from '../../features/orders/LazyAssignOrderCustomerModal'
import { Confirm, OrderDeliveryPanel } from '../../features/orders/delivery/OrderDeliveryPanel'
import {
    canCancelOrder,
    cancelNeedsConfirmation,
    deliveryAddressLine,
    deliveryMapsUrl,
} from '../../features/orders/delivery/deliveryDispatch'

import type { LoyaltyProgram } from '@/app/components/loyalty/loyaltyOwnerApi'
import { useLoyaltyProgram } from '../../features/customers/loyalty/useCustomerLoyalty'
import {
    useLoyaltyStatusNotice,
    useStampOrder,
} from '../../features/orders/loyalty/useOrderLoyalty'
import {
    OrderLoyaltyChip,
    OrderLoyaltyDiscount,
} from '../../features/orders/loyalty/OrderLoyaltyChip'
import { OrderCustomerReward } from '../../features/orders/loyalty/OrderCustomerReward'
import { KitchenBoard } from '../../features/orders/kitchen/KitchenBoard'
import { packagingCount } from '@/src/lib/orders/packaging'
import { isFailing } from '@/src/lib/retry/queryFailure'
import { isTransientError } from '@/src/lib/retry/retryPolicy'

type OrdersView = 'kitchen' | 'history'

type OrderLoyaltyProps = {
    program: LoyaltyProgram | undefined
    stamp: ReturnType<typeof useStampOrder>
}

const periodLabels: Record<OrderPeriod, string> = {
    today: 'Hoy',
    '7d': 'Últimos 7 días',
    '30d': 'Últimos 30 días',
    lastMonth: 'Último mes',
}

function itemPriceSummary(item: Order['items'][number]) {
    const finalUnitPrice = item.unitPriceFinal ?? item.unitPrice ?? 0
    const originalUnitPrice = item.unitPriceOriginal ?? finalUnitPrice
    return {
        finalUnitPrice,
        originalUnitPrice,
        hasProductDiscount: originalUnitPrice > finalUnitPrice,
    }
}

const fulfillmentLabels: Record<Order['fulfillmentType'], string> = {
    DINE_IN: 'Comer aquí',
    PICKUP: 'Para llevar / recoger',
    DELIVERY: 'A domicilio',
}

function statusErrorMessage(error: unknown) {
    if (error instanceof ApiError && error.code === 'ORDER_INVALID_STATUS_TRANSITION')
        return 'La orden cambió en otra sesión. Actualiza la lista e inténtalo de nuevo.'
    if (error instanceof ApiError && error.code === 'ORDER_NOT_FOUND')
        return 'La orden ya no existe o no está disponible.'
    if (isTransientError(error))
        return 'Lo intentamos varias veces y no se guardó. La orden volvió a su estado anterior.'
    return 'No pudimos actualizar el estado. Inténtalo nuevamente.'
}

function displayCustomerName(name: string | null) {
    if (!name) return 'Cliente sin nombre'
    return name
        .trim()
        .split(/\s+/)
        .map((part) =>
            part ? `${part[0]?.toUpperCase() ?? ''}${part.slice(1).toLowerCase()}` : part,
        )
        .join(' ')
}

function displayPhone(phone: string | null) {
    if (!phone) return null
    const digits = phone.replace(/\D/g, '')
    if (digits.length === 10)
        return `+52 ${digits.slice(0, 2)} ${digits.slice(2, 6)} ${digits.slice(6)}`
    if (digits.length === 12 && digits.startsWith('52'))
        return `+52 ${digits.slice(2, 4)} ${digits.slice(4, 8)} ${digits.slice(8)}`
    return phone
}

function averagePreparationMinutes(orders: Order[]) {
    const durations = orders.flatMap((order) => {
        const preparing = order.statusHistory.find((entry) => entry.status === 'PREPARING')
        const ready = order.statusHistory.find((entry) => entry.status === 'READY')
        if (!preparing || !ready) return []
        const minutes =
            (new Date(ready.createdAt).getTime() - new Date(preparing.createdAt).getTime()) / 60000
        return minutes >= 0 ? [minutes] : []
    })
    if (!durations.length) return null
    return Math.round(durations.reduce((sum, value) => sum + value, 0) / durations.length)
}

export default function OrdersPage() {
    // Cocina (tablero por etapas) es la vista principal; el historial completo con búsqueda y
    // filtros vive en ?vista=historial.
    const searchParams = useSearchParams()
    const router = useRouter()
    const pathname = usePathname()
    // El historial (búsqueda, filtros, páginas) necesita internet: sin conexión se ve la cocina.
    const { online } = useConnectivity()
    // Todo lo que Pedidos abre aparte queda descargado para usarse sin internet.
    useWarmOrdersOffline()
    const view: OrdersView =
        online && searchParams.get('vista') === 'historial' ? 'history' : 'kitchen'
    const [page, setPage] = useState(1)
    const [status, setStatus] = useState<OrderStatus | undefined>()
    const [period, setPeriod] = useState<OrderPeriod | undefined>()
    const [search, setSearch] = useState('')
    const [debouncedSearch, setDebouncedSearch] = useState('')
    const [selectedId, setSelectedId] = useState<string | null>(null)
    const [editingOrder, setEditingOrder] = useState<Order | null>(null)
    const [assigningCustomerOrder, setAssigningCustomerOrder] = useState<Order | null>(null)
    const [newOrderOpen, setNewOrderOpen] = useState(false)
    const [mutationErrorOrderId, setMutationErrorOrderId] = useState<string | null>(null)
    const [limit] = useState(10)
    const unseenOrderIds = useOrderEventsStore((state) => state.unseenOrderIds)
    const recentOrderIds = useOrderEventsStore((state) => state.recentOrderIds)
    const markReviewed = useOrderEventsStore((state) => state.markReviewed)
    useEffect(() => {
        const timer = window.setTimeout(() => {
            setPage(1)
            setDebouncedSearch(search.trim())
        }, 350)

        return () => window.clearTimeout(timer)
    }, [search])
    const query = useOrders(
        {
            page,
            limit,
            status,
            search: debouncedSearch || undefined,
            period,
            // Una sola tarjeta por cuenta de mesa, con todas sus rondas.
            groupTables: true,
        },
        { enabled: view === 'history' },
    )
    const statusCounts = useOrderStatusCounts(
        {
            period,
            search: debouncedSearch || undefined,
            groupTables: true,
        },
        { enabled: view === 'history' },
    )
    const detail = useOrder(selectedId)
    // En Cocina la tarjeta que cambia de columna ya confirma el cambio: solo se avisan errores.
    const mutation = useOrderStatusMutation({
        notifySuccess: view === 'history',
        refetchAfterSuccess: view === 'history',
    })
    const business = useCurrentBusiness()
    // La tarjeta solo hace falta para el botón "Enviar tarjeta" de pedidos por transferencia:
    // se consulta únicamente cuando hay uno a la vista (o abierto en el detalle).
    const needsPaymentCard =
        (query.data?.orders.some((order) => order.paymentMethod === 'TRANSFER') ?? false) ||
        detail.data?.paymentMethod === 'TRANSFER'
    const paymentCardQuery = useQuery({
        queryKey: ['payment-card'],
        queryFn: getPaymentCard,
        enabled: needsPaymentCard,
        staleTime: 60_000,
    })
    // Tarjeta de lealtad: chip "Dar sello" y avisos al finalizar (solo con programa activo).
    const loyaltyProgramQuery = useLoyaltyProgram()
    const loyaltyContext = {
        restaurantName: business.data?.name ?? 'Restaurante',
        rewardLabel: loyaltyProgramQuery.data?.rewardLabel ?? 'tu premio',
    }
    const stampOrder = useStampOrder(loyaltyContext)
    const loyaltyNotice = useLoyaltyStatusNotice(loyaltyContext, stampOrder)
    const orderLoyalty: OrderLoyaltyProps = {
        program: loyaltyProgramQuery.active ? loyaltyProgramQuery.data : undefined,
        stamp: stampOrder,
    }
    const currency = 'MXN'
    const timezone = 'America/Mazatlan'
    const totalPages = query.data ? Math.max(1, Math.ceil(query.data.total / limit)) : 1
    const visiblePages = Array.from({ length: totalPages }, (_, index) => index + 1).filter(
        (value) =>
            totalPages <= 7 || value === 1 || value === totalPages || Math.abs(value - page) <= 1,
    )

    useEffect(() => {
        const markVisibleOrders = () => {
            if (!query.isSuccess || query.isFetching || document.visibilityState !== 'visible')
                return
            const visibleIds = new Set(query.data.orders.map((order) => order.id))
            markReviewed(unseenOrderIds.filter((id) => visibleIds.has(id)))
        }
        markVisibleOrders()
        document.addEventListener('visibilitychange', markVisibleOrders)
        return () => document.removeEventListener('visibilitychange', markVisibleOrders)
    }, [markReviewed, query.data, query.isFetching, query.isSuccess, unseenOrderIds])

    function changeView(next: OrdersView) {
        const params = new URLSearchParams(searchParams.toString())
        if (next === 'history') params.set('vista', 'historial')
        else params.delete('vista')
        const search = params.toString()
        router.replace(search ? `${pathname}?${search}` : pathname, { scroll: false })
    }

    function changeStatus(
        orderId: string,
        next: OrderStatus,
        knownOrder?: Order,
        callbacks?: { onError?: () => void },
    ) {
        setMutationErrorOrderId(null)
        const order =
            knownOrder ??
            query.data?.orders.find((item) => item.id === orderId) ??
            (detail.data?.id === orderId ? detail.data : undefined)
        mutation.mutateStatus(
            { orderId, status: next },
            {
                onError: () => {
                    setMutationErrorOrderId(orderId)
                    callbacks?.onError?.()
                },
                onSuccess: (update) => {
                    setMutationErrorOrderId(null)
                    loyaltyNotice(update, order)
                },
            },
        )
    }

    function clearSearch() {
        setSearch('')
        setDebouncedSearch('')
        setPage(1)
    }

    function showUnseenOrders() {
        setStatus(undefined)
        setPeriod(undefined)
        setPage(1)
        clearSearch()
    }

    const viewSwitch = (
        <OrdersViewSwitch view={view} onChange={changeView} historyDisabled={!online} />
    )
    const newOrderButton = (
        <button
            type="button"
            onClick={() => setNewOrderOpen(true)}
            data-cy="new-order-button"
            // En el celular es la acción principal: fila propia, a todo lo ancho y más alta,
            // antes que los demás controles. Desde sm vuelve a su tamaño junto a ellos.
            className="order-first inline-flex h-14 w-full items-center justify-center rounded-2xl bg-[#1D5BFF] px-5 text-lg font-bold text-white shadow-[0_7px_18px_rgb(29_91_255_/_0.28)] transition hover:bg-[#174BD4] focus:outline-none focus:ring-4 focus:ring-[#1D5BFF]/15 sm:order-none sm:h-11 sm:w-auto sm:rounded-full sm:text-sm"
        >
            + Nueva orden
        </button>
    )
    // Detalle, edición, cliente y captura: los mismos en las dos vistas.
    const overlays = (
        <>
            {selectedId && (
                <OrderDetailModal
                    order={detail.data}
                    isLoading={detail.isLoading}
                    currency={currency}
                    timezone={timezone}
                    isUpdating={mutation.pendingOrderIds.has(selectedId)}
                    hasMutationError={mutationErrorOrderId === selectedId}
                    errorMessage={mutation.error ? statusErrorMessage(mutation.error) : undefined}
                    onClose={() => setSelectedId(null)}
                    onStatusChange={changeStatus}
                    onEdit={setEditingOrder}
                    onAssignCustomer={setAssigningCustomerOrder}
                    paymentCard={paymentCardQuery.data?.paymentCard ?? null}
                    businessName={business.data?.name ?? 'Restaurante'}
                    loyalty={orderLoyalty}
                />
            )}
            {newOrderOpen && (
                <LazyNewRestaurantOrderDrawer open onClose={() => setNewOrderOpen(false)} />
            )}
            {editingOrder && (
                <LazyEditOrderModal
                    order={editingOrder}
                    onClose={() => setEditingOrder(null)}
                    onSaved={(updated) => {
                        setEditingOrder(null)
                        setSelectedId(updated.id)
                    }}
                />
            )}
            {assigningCustomerOrder && (
                <LazyAssignOrderCustomerModal
                    order={assigningCustomerOrder}
                    onClose={() => setAssigningCustomerOrder(null)}
                    onSaved={(updated) => {
                        setAssigningCustomerOrder(null)
                        setSelectedId(updated.id)
                    }}
                />
            )}
        </>
    )

    if (view === 'kitchen')
        return (
            // Escritorio: el tablero ocupa exactamente la pantalla bajo la navegación (85 px + 1
            // de borde) y cada columna hace scroll por su cuenta. Pantallas chicas: scroll normal
            // con pestañas.
            <main className="bg-[#F3F7FB] lg:h-[calc(100svh-86px)] lg:overflow-hidden">
                <KitchenBoard
                    onOpenOrder={(orderId) => {
                        // El detalle se lee del servidor; lo que cocina necesita ya está en la
                        // tarjeta.
                        if (!online) {
                            notify.info({
                                title: 'El detalle necesita internet',
                                description:
                                    'Lo que hay que preparar ya está en la tarjeta. El detalle completo se abre cuando vuelva la conexión.',
                                dedupeKey: 'offline:order-detail',
                            })
                            return
                        }
                        setSelectedId(orderId)
                    }}
                    onStatusChange={(orderId, next, order, callbacks) =>
                        changeStatus(orderId, next, order, callbacks)
                    }
                    statusPendingIds={mutation.pendingOrderIds}
                    statusErrorOrderId={mutationErrorOrderId}
                    statusErrorMessage={
                        mutation.error ? statusErrorMessage(mutation.error) : undefined
                    }
                    viewSwitch={viewSwitch}
                    newOrderButton={newOrderButton}
                    businessName={business.data?.name ?? 'Restaurante'}
                    currency={currency}
                    timezone={timezone}
                />
                {overlays}
                {/* Primera vez en la Comanda: recorrido con escenas de ejemplo (no toca pedidos). */}
                <ComandaTour />
            </main>
        )

    // isPending (no isLoading): mientras la query está deshabilitada por falta de businessId
    // no hay datos ni petición; pintar la lista vacía y saltar luego al skeleton parpadea.
    if (query.isPending && !isFailing(query)) return <OrdersSkeleton />

    const averageMinutes = averagePreparationMinutes(query.data?.orders ?? [])
    // useOrderStatusCounts sigue el orden de ORDER_STATUSES.
    const countFor = (value: OrderStatus) => {
        const entry = statusCounts[ORDER_STATUSES.indexOf(value)]
        return entry?.isLoading ? null : (entry?.data?.total ?? 0)
    }
    // Los filtros de domicilio y de mesa (por aceptar / rechazados) solo aparecen cuando hay
    // pedidos en esos estados (o están activos).
    const showDeliveryFilter = (value: OrderStatus) =>
        status === value || (countFor(value) ?? 0) > 0
    const countsLoading = statusCounts.some((item) => item.isLoading)
    // El último conteo es el de "Todos": con cuentas de mesa no se puede sumar por estado
    // (una cuenta con rondas en varios estados contaría varias veces).
    const allStatusesCount = statusCounts[ORDER_STATUSES.length]?.data?.total ?? 0
    const ordersById = new Map((query.data?.orders ?? []).map((order) => [order.id, order]))
    const entries =
        query.data?.entries ??
        (query.data?.orders ?? []).map((order) => ({ type: 'order' as const, orderId: order.id }))
    const updateStatusFilter = (nextStatus?: OrderStatus) => {
        setPage(1)
        setStatus(nextStatus)
    }

    return (
        <main className="min-h-[calc(100svh-85px)] bg-[#F3F7FB]">
            <div className="mx-auto max-w-[1440px] space-y-7 px-5 py-8 sm:px-8 lg:px-12 lg:py-10">
                {unseenOrderIds.length > 0 &&
                    !unseenOrderIds.some((id) =>
                        query.data?.orders.some((order) => order.id === id),
                    ) && (
                        <aside
                            className="flex flex-col gap-3 rounded-xl border border-[#F0D28D] bg-[#FFFAEA] px-4 py-3 text-sm text-[#6E5012] sm:flex-row sm:items-center sm:justify-between"
                            role="status"
                        >
                            <span>
                                {unseenOrderIds.length === 1
                                    ? 'Llegó una nueva orden que no aparece en esta página o con los filtros actuales.'
                                    : `Llegaron ${unseenOrderIds.length} nuevas órdenes que no aparecen en esta página o con los filtros actuales.`}
                            </span>
                            <button
                                type="button"
                                onClick={showUnseenOrders}
                                className="min-h-9 shrink-0 rounded-lg bg-[#2438A8] px-3 text-xs font-semibold text-white transition hover:bg-[#1D2F91] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2438A8] focus-visible:ring-offset-2"
                            >
                                Ver nuevas órdenes
                            </button>
                        </aside>
                    )}
                <header className="flex flex-col gap-7 xl:flex-row xl:items-start xl:justify-between">
                    <div className="flex min-w-0 gap-4">
                        <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-[#E4EDFF] text-[#1D5BFF]">
                            <ChefHat className="size-7" aria-hidden="true" />
                        </span>
                        <div>
                            <p className="text-xs font-bold uppercase tracking-[.24em] text-[#71819A]">
                                Comanda de cocina
                            </p>
                            <h1 className="mt-2 font-display text-4xl font-bold tracking-[-.055em] text-[#12234A]">
                                Pedidos
                            </h1>
                            <div className="mt-3">{viewSwitch}</div>
                            <p className="mt-2 max-w-xl text-sm text-[#65738A]">
                                Aquí tienes todos los pedidos en curso. Solo presiona “Preparar”
                                cuando estés listo.
                            </p>
                        </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 xl:max-w-[620px] xl:justify-end">
                        <StatusPill
                            label="Todos"
                            count={
                                countsLoading ? null : allStatusesCount || query.data?.total || 0
                            }
                            active={!status}
                            onClick={() => updateStatusFilter()}
                        />
                        {showDeliveryFilter('PENDING_APPROVAL') && (
                            <StatusPill
                                label="Por aceptar"
                                count={countFor('PENDING_APPROVAL')}
                                dot="bg-[#E07A12]"
                                active={status === 'PENDING_APPROVAL'}
                                onClick={() => updateStatusFilter('PENDING_APPROVAL')}
                            />
                        )}
                        <StatusPill
                            label="Pendientes"
                            count={countFor('PENDING')}
                            dot="bg-[#F5A000]"
                            active={status === 'PENDING'}
                            onClick={() => updateStatusFilter('PENDING')}
                        />
                        <StatusPill
                            label="En preparación"
                            count={countFor('PREPARING')}
                            dot="bg-[#315FE8]"
                            active={status === 'PREPARING'}
                            onClick={() => updateStatusFilter('PREPARING')}
                        />
                        <StatusPill
                            label="Listas"
                            count={countFor('READY')}
                            dot="bg-[#39A86B]"
                            active={status === 'READY'}
                            onClick={() => updateStatusFilter('READY')}
                        />
                        {showDeliveryFilter('OUT_FOR_DELIVERY') && (
                            <StatusPill
                                label="En camino"
                                count={countFor('OUT_FOR_DELIVERY')}
                                dot="bg-[#1497A1]"
                                active={status === 'OUT_FOR_DELIVERY'}
                                onClick={() => updateStatusFilter('OUT_FOR_DELIVERY')}
                            />
                        )}
                        {showDeliveryFilter('DELIVERED') && (
                            <StatusPill
                                label="Entregados"
                                count={countFor('DELIVERED')}
                                dot="bg-[#23794A]"
                                active={status === 'DELIVERED'}
                                onClick={() => updateStatusFilter('DELIVERED')}
                            />
                        )}
                        <StatusPill
                            label="Cancelados"
                            count={countFor('CANCELLED')}
                            dot="bg-[#D64545]"
                            active={status === 'CANCELLED'}
                            onClick={() => updateStatusFilter('CANCELLED')}
                        />
                        {showDeliveryFilter('REJECTED') && (
                            <StatusPill
                                label="Rechazados"
                                count={countFor('REJECTED')}
                                dot="bg-[#8996A9]"
                                active={status === 'REJECTED'}
                                onClick={() => updateStatusFilter('REJECTED')}
                            />
                        )}
                    </div>
                </header>
                <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
                    <label className="relative block min-w-0 flex-1 sm:max-w-[520px]">
                        <Search
                            aria-hidden="true"
                            className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[#8996A9]"
                        />
                        <input
                            type="search"
                            value={search}
                            onChange={(event) => setSearch(event.target.value)}
                            placeholder="Buscar pedido, nombre o teléfono..."
                            aria-label="Buscar pedidos por número, nombre o teléfono"
                            className="h-11 w-full rounded-xl border border-[#D7E1EF] bg-white py-2.5 pl-10 pr-10 text-sm text-[#243556] outline-none transition placeholder:text-[#8996A9] focus:border-[#2451C5] focus:ring-2 focus:ring-[#2451C5]/15"
                        />
                        {search && (
                            <button
                                data-tooltip="Borra la búsqueda"
                                type="button"
                                onClick={clearSearch}
                                className="absolute right-1 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-lg text-[#8996A9] transition hover:bg-[#F2F5FA] hover:text-[#243556] focus:outline-none focus:ring-2 focus:ring-[#2451C5]/20 sm:right-2 sm:size-7"
                                aria-label="Limpiar búsqueda"
                            >
                                <X className="size-4" />
                            </button>
                        )}
                    </label>
                    {query.isFetching && debouncedSearch && (
                        <span
                            className="inline-flex items-center gap-2 px-1 text-xs text-[#8996A9]"
                            role="status"
                        >
                            <LoaderCircle className="size-3.5 animate-spin" />
                            Buscando…
                        </span>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                        <label className="relative">
                            <CalendarDays
                                className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[#71819A]"
                                aria-hidden="true"
                            />
                            <select
                                value={period ?? ''}
                                onChange={(event) => {
                                    setPage(1)
                                    setPeriod(
                                        (event.target.value || undefined) as
                                            OrderPeriod | undefined,
                                    )
                                }}
                                className="h-11 appearance-none rounded-full border border-[#D7E1EF] bg-white py-2.5 pl-10 pr-10 text-sm font-semibold text-[#243556] shadow-[0_4px_14px_rgb(20_48_105_/_0.05)] outline-none transition hover:border-[#B9CDFD] focus:border-[#2451C5] focus:ring-2 focus:ring-[#2451C5]/15"
                                aria-label="Filtrar pedidos por periodo"
                            >
                                <option value="">Todos los periodos</option>
                                {ORDER_PERIODS.map((item) => (
                                    <option key={item} value={item}>
                                        {periodLabels[item]}
                                    </option>
                                ))}
                            </select>
                            <ChevronDown
                                className="pointer-events-none absolute right-3.5 top-1/2 size-4 -translate-y-1/2 text-[#71819A]"
                                aria-hidden="true"
                            />
                        </label>
                        <button
                            data-tooltip="Vuelve a cargar los pedidos"
                            type="button"
                            onClick={() => void query.refetch()}
                            className="grid size-11 place-items-center rounded-full border border-[#D7E1EF] bg-white text-[#65738A] shadow-[0_4px_14px_rgb(20_48_105_/_0.05)] transition hover:border-[#B9CDFD] hover:text-[#2451C5] focus:outline-none focus:ring-2 focus:ring-[#2451C5]/15"
                            aria-label="Actualizar pedidos"
                        >
                            <RefreshCw
                                className={`size-4 ${query.isFetching ? 'animate-spin' : ''}`}
                            />
                        </button>
                        {newOrderButton}
                    </div>
                </div>
                <select
                    value={status ?? ''}
                    onChange={(event) =>
                        updateStatusFilter(
                            (event.target.value || undefined) as OrderStatus | undefined,
                        )
                    }
                    className="sr-only"
                    aria-label="Filtrar pedidos por estado"
                >
                    <option value="">Todos los estados</option>
                    {ORDER_STATUSES.map((item) => (
                        <option key={item} value={item}>
                            {statusMeta[item].label}
                        </option>
                    ))}
                </select>
                {isFailing(query) ? (
                    <DashboardErrorState screen="orders" onRetry={() => void query.refetch()} />
                ) : query.data?.orders.length === 0 ? (
                    <EmptyState
                        icon={ShoppingBag}
                        title={debouncedSearch ? 'No encontramos pedidos' : 'Aún no tienes pedidos'}
                        description={
                            debouncedSearch
                                ? 'Prueba con otro número, nombre o teléfono.'
                                : 'Cuando tus clientes realicen un pedido, aparecerá aquí.'
                        }
                    />
                ) : (
                    <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                        {entries.map((entry) => {
                            if (entry.type === 'table') {
                                const rounds = entry.orderIds.flatMap((id) => {
                                    const round = ordersById.get(id)
                                    return round ? [round] : []
                                })
                                if (!rounds.length) return null
                                return (
                                    <TableAccountCard
                                        key={`table-${entry.session.id}`}
                                        session={entry.session}
                                        rounds={rounds}
                                        currency={currency}
                                        timezone={timezone}
                                        pendingOrderIds={mutation.pendingOrderIds}
                                        errorOrderId={mutationErrorOrderId}
                                        errorMessage={
                                            mutation.error
                                                ? statusErrorMessage(mutation.error)
                                                : undefined
                                        }
                                        recentOrderIds={recentOrderIds}
                                        onOpenOrder={setSelectedId}
                                        onStatusChange={changeStatus}
                                    />
                                )
                            }
                            const order = ordersById.get(entry.orderId)
                            if (!order) return null
                            return (
                                <OrderCard
                                    key={order.id}
                                    order={order}
                                    currency={currency}
                                    timezone={timezone}
                                    isUpdating={mutation.pendingOrderIds.has(order.id)}
                                    hasMutationError={mutationErrorOrderId === order.id}
                                    errorMessage={
                                        mutation.error
                                            ? statusErrorMessage(mutation.error)
                                            : undefined
                                    }
                                    isNew={recentOrderIds.includes(order.id)}
                                    onOpen={() => setSelectedId(order.id)}
                                    onStatusChange={changeStatus}
                                    paymentCard={paymentCardQuery.data?.paymentCard ?? null}
                                    businessName={business.data?.name ?? 'Restaurante'}
                                    loyalty={orderLoyalty}
                                />
                            )
                        })}
                    </div>
                )}
                {query.data && totalPages > 1 && (
                    <div className="flex items-center justify-between gap-4">
                        <p className="text-xs text-[#8996A9]">
                            Página {page} de {totalPages}
                        </p>
                        <div className="flex flex-wrap justify-end gap-2">
                            <button
                                type="button"
                                disabled={page <= 1}
                                onClick={() => setPage((value) => value - 1)}
                                className="rounded-lg border border-[#D7E1EF] px-3 py-2 text-sm text-[#243556] transition hover:border-[#B9CDFD] disabled:opacity-40"
                            >
                                Anterior
                            </button>
                            {visiblePages.map((value) => (
                                <button
                                    key={value}
                                    type="button"
                                    aria-current={value === page ? 'page' : undefined}
                                    onClick={() => setPage(value)}
                                    className={`min-w-9 rounded-lg border px-3 py-2 text-sm transition ${value === page ? 'border-[#2451C5] bg-[#2451C5] font-bold text-white' : 'border-[#D7E1EF] text-[#243556] hover:border-[#B9CDFD]'}`}
                                >
                                    {value}
                                </button>
                            ))}
                            <button
                                type="button"
                                disabled={page >= totalPages}
                                onClick={() => setPage((value) => value + 1)}
                                className="rounded-lg border border-[#D7E1EF] px-3 py-2 text-sm text-[#243556] transition hover:border-[#B9CDFD] disabled:opacity-40"
                            >
                                Siguiente
                            </button>
                        </div>
                    </div>
                )}
                {overlays}
                <footer className="flex flex-col gap-3 border-t border-[#DCE5F3] pt-5 text-sm text-[#65738A] sm:flex-row sm:items-center sm:justify-between">
                    <span className="inline-flex items-center gap-2 text-base font-semibold text-[#53647D]">
                        <ClipboardList className="size-5" />
                        <strong className="text-xl font-bold text-[#12234A]">
                            {query.data?.total ?? 0}
                        </strong>{' '}
                        {query.data?.total === 1 ? 'pedido' : 'pedidos'} en total
                    </span>
                    {averageMinutes !== null && (
                        <span className="inline-flex items-center gap-2 rounded-full border border-[#DCE5F3] bg-white px-4 py-2 font-semibold shadow-[0_4px_14px_rgb(20_48_105_/_0.04)]">
                            <Clock3 className="size-4 text-[#71819A]" /> Tiempo promedio de
                            preparación: {averageMinutes} min
                        </span>
                    )}
                </footer>
            </div>
        </main>
    )
}

function OrdersViewSwitch({
    view,
    onChange,
    historyDisabled,
}: {
    view: OrdersView
    onChange: (view: OrdersView) => void
    /** Sin internet: el historial no puede cargar. */
    historyDisabled: boolean
}) {
    const options: { value: OrdersView; label: string }[] = [
        { value: 'kitchen', label: 'Cocina' },
        { value: 'history', label: 'Historial' },
    ]
    return (
        <div
            role="group"
            aria-label="Vista de pedidos"
            className="inline-flex rounded-xl border border-[#D7E1EF] bg-white p-1"
        >
            {options.map((option) => (
                <button
                    key={option.value}
                    type="button"
                    aria-pressed={view === option.value}
                    disabled={option.value === 'history' && historyDisabled}
                    title={
                        option.value === 'history' && historyDisabled
                            ? 'El historial necesita internet'
                            : undefined
                    }
                    onClick={() => onChange(option.value)}
                    className={`min-h-9 rounded-lg px-3.5 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-40 ${view === option.value ? 'bg-[#12234A] text-white' : 'text-[#53647D] hover:text-[#12234A] disabled:hover:text-[#53647D]'}`}
                >
                    {option.label}
                </button>
            ))}
        </div>
    )
}

function StatusPill({
    label,
    count,
    dot,
    active,
    onClick,
}: {
    label: string
    count: number | null
    dot?: string
    active: boolean
    onClick: () => void
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            className={`inline-flex h-10 items-center gap-2 rounded-full border px-3.5 text-sm font-semibold transition focus:outline-none focus:ring-2 focus:ring-[#1D5BFF]/25 ${active ? 'border-[#1D5BFF] bg-[#1D5BFF] text-white shadow-[0_6px_16px_rgb(29_91_255_/_0.18)]' : 'border-[#D7E1EF] bg-white text-[#53647D] shadow-[0_4px_14px_rgb(20_48_105_/_0.04)] hover:border-[#B9CDFD] hover:text-[#1D5BFF]'}`}
        >
            {dot && (
                <span
                    className={`size-2 rounded-full ${active ? 'bg-white' : dot}`}
                    aria-hidden="true"
                />
            )}
            {label}
            <span
                className={`grid min-w-6 place-items-center rounded-full px-1.5 py-0.5 text-xs ${active ? 'bg-white text-[#1D5BFF]' : 'bg-[#EEF2F7] text-[#65738A]'}`}
            >
                {count ?? '–'}
            </span>
        </button>
    )
}

function OrderCard({
    order,
    currency,
    timezone,
    isUpdating,
    hasMutationError,
    errorMessage,
    isNew,
    onOpen,
    onStatusChange,
    paymentCard,
    businessName,
    loyalty,
}: {
    order: Order
    currency: string
    timezone: string
    isUpdating: boolean
    hasMutationError: boolean
    errorMessage?: string
    isNew: boolean
    onOpen: () => void
    onStatusChange: (orderId: string, status: OrderStatus) => void
    paymentCard: PaymentCard | null
    businessName: string
    loyalty?: OrderLoyaltyProps
}) {
    const meta = statusMeta[order.status]
    const next = nextStatus(order.status)
    const headerClass = {
        PENDING: 'bg-[#FFF4D6]',
        PREPARING: 'bg-[#EAF2FF]',
        READY: 'bg-[#E3F7EA]',
        OUT_FOR_DELIVERY: 'bg-[#E3F4F5]',
        DELIVERED: 'bg-[#E9F5EE]',
        CANCELLED: 'bg-[#E7EDF3]',
        PENDING_APPROVAL: 'bg-[#FFEBD6]',
        REJECTED: 'bg-[#E7EDF3]',
    }[order.status]
    const [confirmingCancel, setConfirmingCancel] = useState(false)
    const requestCancel = () => {
        if (cancelNeedsConfirmation(order)) setConfirmingCancel(true)
        else onStatusChange(order.id, 'CANCELLED')
    }
    const isCreating = order.creationState === 'pending'
    const isUncertain = order.creationState === 'uncertain'
    const number = orderNumberLabel(order)
    const transferPhone = normalizeMexicanWhatsAppNumber(order.customerPhone)
    const canSendTransferCard =
        order.paymentMethod === 'TRANSFER' && paymentCard?.isActive && transferPhone
    const transferUrl = canSendTransferCard
        ? `https://wa.me/${transferPhone}?text=${encodeURIComponent(createTransferCardMessage({ customerName: order.customerName ?? 'cliente', businessName, bankName: paymentCard.bankName, clabe: paymentCard.clabe, beneficiaryName: paymentCard.beneficiaryName, orderNumber: order.orderNumber, total: order.total }))}`
        : null

    return (
        <article
            className={`flex h-full flex-col overflow-hidden rounded-[22px] border bg-white shadow-[0_8px_22px_rgb(20_48_105_/_0.045)] transition hover:-translate-y-0.5 hover:shadow-[0_12px_30px_rgb(20_48_105_/_0.08)] ${isNew ? 'border-[#7D9EF4] ring-2 ring-[#DCE6FF] motion-safe:animate-[order-arrival_500ms_ease-out]' : isUpdating ? 'border-[#B9CDFD]' : 'border-[#DCE5F3]'}`}
        >
            <button
                type="button"
                onClick={onOpen}
                disabled={isCreating || isUncertain}
                className={`flex w-full items-center justify-between gap-3 px-4 py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1D5BFF] ${headerClass}`}
            >
                <span className="flex items-center gap-2.5">
                    <span className="font-display text-lg font-bold tracking-[-.03em] text-[#12234A]">
                        {isCreating ? 'Nueva orden' : number}
                    </span>
                    {isNew && !isCreating && (
                        <span className="rounded-full bg-[#2451C5] px-2 py-1 text-[10px] font-bold text-white">
                            Nueva orden
                        </span>
                    )}
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-[#53647D]">
                        <Clock3 className="size-3.5" />
                        {formatBusinessTime(order.createdAt ?? '', timezone)}
                    </span>
                </span>
                <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold ${meta.badge}`}
                >
                    <span className={`size-2 rounded-full ${meta.dot}`} />
                    {meta.label}
                </span>
            </button>
            <div className="flex-1 p-4">
                <button
                    type="button"
                    onClick={onOpen}
                    disabled={isCreating || isUncertain}
                    className="mb-4 block w-full text-left outline-none focus-visible:ring-2 focus-visible:ring-[#1D5BFF] focus-visible:ring-offset-2"
                >
                    {order.table ? (
                        <span
                            data-cy="order-table"
                            className="flex items-center gap-2 text-sm font-bold text-[#243556]"
                        >
                            <Armchair className="size-4 text-[#71819A]" />
                            Mesa {order.table.number}
                            {order.customerName && (
                                <span className="truncate font-semibold text-[#65738A]">
                                    · {displayCustomerName(order.customerName)}
                                </span>
                            )}
                        </span>
                    ) : (
                        <span className="flex items-center gap-2 text-sm font-bold text-[#243556]">
                            <UserRound className="size-4 text-[#71819A]" />
                            {displayCustomerName(order.customerName)}
                        </span>
                    )}
                    <span
                        data-cy="order-fulfillment"
                        className="mt-1 inline-flex items-center gap-1.5 rounded-md bg-[#F1F5F8] px-2 py-1 text-xs font-semibold text-[#53647D]"
                    >
                        {order.fulfillmentType === 'DELIVERY' ? (
                            <Bike className="size-3.5" />
                        ) : (
                            <Utensils className="size-3.5" />
                        )}
                        {fulfillmentLabels[order.fulfillmentType]}
                    </span>
                    {order.fulfillmentType === 'DELIVERY' && order.delivery && (
                        <span
                            data-cy="order-delivery-address"
                            className="mt-1 flex items-start gap-1.5 text-xs leading-5 text-[#53647D]"
                        >
                            <MapPin className="mt-0.5 size-3.5 shrink-0" />
                            <span className="line-clamp-2 break-words">
                                {deliveryAddressLine(order.delivery)}
                            </span>
                        </span>
                    )}
                    {displayPhone(order.customerPhone) && (
                        <span className="mt-1 flex items-center gap-2 text-xs text-[#71819A]">
                            <Phone className="size-3.5" />
                            {displayPhone(order.customerPhone)}
                        </span>
                    )}
                    {order.notes?.trim() && (
                        <span className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-[#F4D99B] bg-[#FFF8E8] px-2.5 py-1 text-[11px] font-bold text-[#9A6500]">
                            <StickyNote className="size-3.5" /> Tiene nota
                        </span>
                    )}
                    {order.discountAmount && order.discountAmount > 0 ? (
                        <span className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-[#B8E2C8] bg-[#F3FAF5] px-2.5 py-1 text-[11px] font-bold text-[#23794A]">
                            <BadgePercent className="size-3.5" aria-hidden="true" /> Cupón canjeado
                            · −{formatMoney(order.discountAmount, currency)}
                        </span>
                    ) : null}
                    <OrderLoyaltyDiscount
                        order={order}
                        format={(value) => formatMoney(value, currency)}
                    />
                </button>
                <div className="max-h-[192px] min-h-[192px] space-y-3 overflow-y-auto pr-1 [scrollbar-color:#B9CDFD_transparent] [scrollbar-width:thin]">
                    {order.items.map((item, index) => (
                        <div
                            key={item.id ?? `${item.productId}-${index}`}
                            className="flex items-center gap-3"
                        >
                            <span className="grid size-14 shrink-0 place-items-center rounded-xl bg-[#F0F3F6] text-[#8A99AB]">
                                <Utensils className="size-5" />
                            </span>
                            <div className="min-w-0 text-sm">
                                <p className="truncate text-[#243556]">
                                    <span className="mr-1 text-xs text-[#8996A9]">
                                        {item.quantity}x
                                    </span>
                                    <span className="font-bold">
                                        {item.productName ?? item.name ?? item.productId}
                                    </span>
                                </p>
                                {removedIngredientsLabel(item.removedIngredients) && (
                                    <p className="mt-1 truncate text-xs font-semibold text-[#B42318]">
                                        {removedIngredientsLabel(item.removedIngredients)}
                                    </p>
                                )}
                                {groupOrderOptions(item.options).length > 0 && (
                                    <div className="mt-1 space-y-0.5 text-xs text-[#71819A]">
                                        {groupOrderOptions(item.options).map((group) => (
                                            <p key={group.name} className="truncate">
                                                <span className="font-semibold text-[#53647D]">
                                                    {group.name}:{' '}
                                                </span>
                                                {group.options
                                                    .map(
                                                        (option) =>
                                                            `${option.name}${option.quantity > 1 ? ` × ${option.quantity}` : ''}`,
                                                    )
                                                    .join(', ')}
                                            </p>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>
                    ))}
                </div>
            </div>
            {order.fulfillmentType === 'DELIVERY' && !isCreating && !isUncertain && (
                <OrderDeliveryPanel
                    order={order}
                    businessName={businessName}
                    currency={currency}
                    timezone={timezone}
                />
            )}
            {order.status === 'PENDING_APPROVAL' && (
                <p
                    data-cy="order-awaiting-approval"
                    className="border-t border-[#F6D3AE] bg-[#FFF8F0] px-4 py-2.5 text-xs font-semibold text-[#9A4A05]"
                >
                    Pedido desde el QR de la mesa. No llega a cocina hasta que lo aceptes.
                </p>
            )}
            {order.status === 'REJECTED' && (
                <p
                    data-cy="order-rejected-reason"
                    className="border-t border-[#E3E9F1] bg-[#F7F9FC] px-4 py-2.5 text-xs text-[#53647D]"
                >
                    <span className="font-bold">Rechazado.</span>{' '}
                    {order.rejectedReason ? `Motivo: ${order.rejectedReason}` : 'Sin motivo.'}
                </p>
            )}
            <div className="mt-auto flex flex-wrap items-center justify-between gap-3 bg-[#F1F5F8] px-4 py-3">
                <div className="flex min-w-0 items-center gap-3">
                    <span className="inline-flex min-w-0 items-center gap-1.5 text-xs font-semibold text-[#53647D]">
                        <Utensils className="size-3.5 shrink-0" />
                        {order.items.length}{' '}
                        {order.items.length === 1 ? 'producto' : 'productos'}{' '}
                    </span>
                    <strong className="shrink-0 font-display text-xl font-bold tracking-[-.03em] text-[#12234A]">
                        {formatMoney(order.total, currency)}
                    </strong>
                    {order.fulfillmentType === 'DELIVERY' && (order.deliveryFee ?? 0) > 0 && (
                        <span
                            data-cy="order-delivery-fee"
                            className="shrink-0 text-xs font-semibold text-[#65738A]"
                        >
                            + {formatMoney(order.deliveryFee ?? 0, currency)} envío
                        </span>
                    )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                    {loyalty && !isCreating && !isUncertain && (
                        <OrderLoyaltyChip
                            order={order}
                            program={loyalty.program}
                            stamp={loyalty.stamp}
                            variant="card"
                        />
                    )}
                    {order.paymentMethod === 'TRANSFER' &&
                        paymentCard?.isActive &&
                        (transferUrl ? (
                            <a
                                data-cy="order-send-transfer-card"
                                href={transferUrl}
                                target="_blank"
                                rel="noreferrer"
                                onClick={(event) => event.stopPropagation()}
                                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[#B8DDC6] bg-[#F3FBF5] px-3 text-xs font-bold text-[#17643A]"
                            >
                                <CreditCard className="size-3.5" /> Enviar tarjeta
                            </a>
                        ) : (
                            <button
                                data-cy="order-send-transfer-card-disabled"
                                type="button"
                                disabled
                                title="El cliente no tiene teléfono registrado"
                                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[#D7E1EF] px-3 text-xs font-bold text-[#8996A9]"
                            >
                                <CreditCard className="size-3.5" /> Enviar tarjeta
                            </button>
                        ))}
                    {isCreating ? (
                        <span
                            className="inline-flex animate-[saving-reveal_160ms_ease-out_600ms_both] items-center gap-1.5 text-xs font-semibold text-[#65738A]"
                            role="status"
                        >
                            <LoaderCircle className="size-3.5 animate-spin" /> Guardando orden…
                        </span>
                    ) : isUncertain ? (
                        <span
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#9A6500]"
                            role="status"
                        >
                            <RefreshCw className="size-3.5" aria-hidden="true" /> Sin confirmar · se
                            reintenta sola
                        </span>
                    ) : order.status === 'PENDING_APPROVAL' ? (
                        <TableOrderDecision orderId={order.id} orderNumber={order.orderNumber} />
                    ) : next ? (
                        <button
                            type="button"
                            disabled={isUpdating}
                            onClick={() => onStatusChange(order.id, next)}
                            className={`inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3 text-xs font-bold transition hover:-translate-y-0.5 focus:outline-none focus:ring-2 focus:ring-[#1D5BFF]/30 disabled:cursor-wait disabled:opacity-60 ${meta.button}`}
                        >
                            {isUpdating ? (
                                <LoaderCircle className="size-3.5 animate-spin" />
                            ) : (
                                <ChefHat className="size-3.5" />
                            )}
                            {isUpdating ? 'Actualizando…' : meta.actionLabel}
                        </button>
                    ) : null}
                    {/* Ya lista, la orden está hecha: en el historial no se ofrece cancelarla. */}
                    {!isCreating &&
                        !isUncertain &&
                        order.status !== 'READY' &&
                        canCancelOrder(order) && (
                            <button
                                data-tooltip="Cancela este pedido"
                                type="button"
                                disabled={isUpdating}
                                onClick={requestCancel}
                                className="grid size-10 place-items-center rounded-xl border border-[#F3C2BD] text-[#B42318] transition hover:bg-[#FFF3F1] focus:outline-none focus:ring-2 focus:ring-[#B42318]/20 disabled:cursor-wait disabled:opacity-50"
                                aria-label={`Cancelar pedido #${order.orderNumber}`}
                                title="Cancelar pedido"
                            >
                                <X className="size-4" />
                            </button>
                        )}
                </div>
            </div>
            {confirmingCancel && (
                <div className="border-t border-[#E8EEF6] px-4 py-3" data-cy="order-cancel-confirm">
                    <Confirm
                        text={`${order.dispatch?.courier?.name ?? 'Un repartidor'} ya tomó esta entrega. Si cancelas el pedido, pierde la entrega.`}
                        confirmLabel="Sí, cancelar pedido"
                        confirmCy="order-cancel-confirm-yes"
                        onConfirm={() => {
                            setConfirmingCancel(false)
                            onStatusChange(order.id, 'CANCELLED')
                        }}
                        onCancel={() => setConfirmingCancel(false)}
                        busy={isUpdating}
                        buttonSize="min-h-10 px-3 text-xs"
                        tone="danger"
                    />
                </div>
            )}
            {hasMutationError && errorMessage && (
                <p
                    role="alert"
                    className="border-t border-[#F3C2BD] bg-[#FFF9F8] px-4 py-2.5 text-xs font-medium text-[#B42318] sm:px-5"
                >
                    {errorMessage}
                </p>
            )}
        </article>
    )
}

function OrderDetailModal({
    order,
    isLoading,
    currency,
    timezone,
    isUpdating,
    hasMutationError,
    errorMessage,
    onClose,
    onStatusChange,
    onEdit,
    onAssignCustomer,
    paymentCard,
    businessName,
    loyalty,
}: {
    order?: Order
    isLoading: boolean
    currency: string
    timezone: string
    isUpdating: boolean
    hasMutationError: boolean
    errorMessage?: string
    onClose: () => void
    onStatusChange: (orderId: string, status: OrderStatus) => void
    onEdit: (order: Order) => void
    onAssignCustomer: (order: Order) => void
    paymentCard: PaymentCard | null
    businessName: string
    loyalty?: OrderLoyaltyProps
}) {
    const [confirmingCancel, setConfirmingCancel] = useState(false)
    const transferPhone = normalizeMexicanWhatsAppNumber(order?.customerPhone)
    const transferUrl =
        order && paymentCard?.isActive && order.paymentMethod === 'TRANSFER' && transferPhone
            ? `https://wa.me/${transferPhone}?text=${encodeURIComponent(createTransferCardMessage({ customerName: order.customerName ?? 'cliente', businessName, bankName: paymentCard.bankName, clabe: paymentCard.clabe, beneficiaryName: paymentCard.beneficiaryName, orderNumber: order.orderNumber, total: order.total }))}`
            : null
    return (
        <div className="fixed inset-0 z-50 grid place-items-center bg-[#10224A]/35 p-4 pb-[calc(var(--mobile-nav-h)+1rem)] backdrop-blur-[2px]">
            <section
                role="dialog"
                aria-modal="true"
                aria-labelledby="order-detail-title"
                className="max-h-[min(92svh,calc(100svh-var(--mobile-nav-h)-2rem))] w-full max-w-2xl overflow-y-auto rounded-3xl border border-[#DCE5F3] bg-white p-5 shadow-[0_25px_80px_rgb(16_34_74_/_0.2)] sm:p-7"
            >
                <div className="flex items-start justify-between gap-4">
                    <div>
                        <p className="text-xs font-bold uppercase tracking-[.15em] text-[#2451C5]">
                            Detalle de orden
                        </p>
                        <h2
                            id="order-detail-title"
                            className="mt-1 font-display text-2xl tracking-[-.05em] text-[#12234A]"
                        >
                            Pedido #{order?.orderNumber ?? '…'}
                        </h2>
                    </div>
                    <button
                        data-tooltip="Cierra el detalle del pedido"
                        type="button"
                        onClick={onClose}
                        aria-label="Cerrar detalle"
                        className="grid size-10 place-items-center rounded-xl text-[#65738A] transition hover:bg-[#F2F5FA] hover:text-[#12234A] focus:outline-none focus:ring-2 focus:ring-[#2451C5]/20"
                    >
                        <X className="size-5" />
                    </button>
                </div>
                {isLoading ? (
                    <OrderDetailSkeleton />
                ) : order ? (
                    <div className="mt-6 space-y-6">
                        <div
                            className={`flex flex-col gap-4 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between ${statusMeta[order.status].panel}`}
                        >
                            <div>
                                <p className="text-xs font-semibold uppercase tracking-[.12em] text-[#65738A]">
                                    Estado actual
                                </p>
                                <div className="mt-2 flex flex-wrap items-center gap-2">
                                    <span
                                        className={`inline-flex items-center gap-2 rounded-full border px-3 py-2 text-sm font-bold ${statusMeta[order.status].badge}`}
                                    >
                                        <span
                                            className={`size-2 rounded-full ${statusMeta[order.status].dot}`}
                                        />
                                        {statusMeta[order.status].label}
                                    </span>
                                    <span className="text-sm text-[#65738A]">
                                        {statusMeta[order.status].description}
                                    </span>
                                    {order.status === 'REJECTED' && order.rejectedReason && (
                                        <span
                                            data-cy="order-detail-rejected-reason"
                                            className="w-full text-sm text-[#53647D]"
                                        >
                                            Motivo: {order.rejectedReason}
                                        </span>
                                    )}
                                </div>
                            </div>
                            <p className="font-display text-2xl text-[#12234A]">
                                {formatMoney(order.total, currency)}
                            </p>
                        </div>
                        <section
                            aria-label="Información del pedido"
                            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
                        >
                            <div className="flex min-w-0 items-start gap-3 rounded-xl border border-[#E8EEF6] bg-white p-3.5">
                                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-[#EEF3FF] text-[#315FE8]">
                                    <Utensils className="size-4" aria-hidden="true" />
                                </span>
                                <div className="min-w-0">
                                    <p className="text-xs font-medium text-[#8996A9]">Modalidad</p>
                                    <p className="mt-1 break-words text-sm font-semibold leading-5 text-[#243556]">
                                        {order.table ? (
                                            <span data-cy="order-detail-table">
                                                Mesa {order.table.number} ·{' '}
                                                {fulfillmentLabels[order.fulfillmentType]}
                                            </span>
                                        ) : (
                                            fulfillmentLabels[order.fulfillmentType]
                                        )}
                                    </p>
                                </div>
                            </div>
                            <div className="flex min-w-0 items-start gap-3 rounded-xl border border-[#E8EEF6] bg-white p-3.5">
                                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-[#F1F5F8] text-[#65738A]">
                                    <UserRound className="size-4" aria-hidden="true" />
                                </span>
                                <div className="min-w-0">
                                    <p className="text-xs font-medium text-[#8996A9]">Cliente</p>
                                    <p className="mt-1 break-words text-sm font-semibold leading-5 text-[#243556]">
                                        {displayCustomerName(order.customerName)}
                                    </p>
                                    {!order.customerName &&
                                        (order.status === 'PENDING' ||
                                            order.status === 'PREPARING') && (
                                            <button
                                                type="button"
                                                data-cy="order-detail-assign-customer"
                                                onClick={() => onAssignCustomer(order)}
                                                onPointerEnter={preloadAssignOrderCustomerModal}
                                                onFocus={preloadAssignOrderCustomerModal}
                                                onTouchStart={preloadAssignOrderCustomerModal}
                                                className="mt-1 text-xs font-bold text-[#2451C5] underline-offset-2 hover:underline focus:outline-none focus-visible:underline"
                                            >
                                                Seleccionar cliente
                                            </button>
                                        )}
                                    {order.customerPhone && (
                                        <p className="mt-1 flex items-center gap-1.5 break-all text-xs leading-5 text-[#65738A]">
                                            <Phone
                                                className="size-3.5 shrink-0"
                                                aria-hidden="true"
                                            />
                                            {displayPhone(order.customerPhone)}
                                        </p>
                                    )}
                                </div>
                            </div>
                            <div className="flex min-w-0 items-start gap-3 rounded-xl border border-[#E8EEF6] bg-white p-3.5">
                                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-[#F1F5F8] text-[#65738A]">
                                    <Clock3 className="size-4" aria-hidden="true" />
                                </span>
                                <div className="min-w-0">
                                    <p className="text-xs font-medium text-[#8996A9]">Recibida</p>
                                    <p className="mt-1 break-words text-sm font-semibold leading-5 text-[#243556]">
                                        {formatBusinessDate(order.createdAt, timezone)}
                                    </p>
                                </div>
                            </div>
                        </section>
                        {order.fulfillmentType === 'DELIVERY' && order.delivery && (
                            <section
                                data-cy="order-detail-delivery"
                                aria-label="Dirección de entrega"
                                className="flex items-start gap-3 rounded-xl border border-[#E8EEF6] bg-white p-3.5"
                            >
                                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-[#EAF7F8] text-[#0E6E76]">
                                    <MapPin className="size-4" aria-hidden="true" />
                                </span>
                                <div className="min-w-0 flex-1 text-sm">
                                    <p className="text-xs font-medium text-[#8996A9]">
                                        Entregar en
                                    </p>
                                    <p className="mt-1 break-words font-semibold leading-5 text-[#243556]">
                                        {deliveryAddressLine(order.delivery)}
                                    </p>
                                    {order.delivery.reference && (
                                        <p className="mt-0.5 break-words text-xs leading-5 text-[#65738A]">
                                            Referencia: {order.delivery.reference}
                                        </p>
                                    )}
                                    <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#53647D]">
                                        <span>
                                            {order.delivery.distanceKm.toLocaleString('es-MX')} km ·
                                            Envío {formatMoney(order.deliveryFee ?? 0, currency)}
                                        </span>
                                        <span>
                                            El cliente paga{' '}
                                            <strong className="text-[#243556]">
                                                {formatMoney(
                                                    order.total + (order.deliveryFee ?? 0),
                                                    currency,
                                                )}
                                            </strong>
                                        </span>
                                        <a
                                            href={deliveryMapsUrl(order.delivery)}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="font-bold text-[#2451C5] underline-offset-2 hover:underline"
                                        >
                                            Ver en el mapa
                                        </a>
                                    </p>
                                </div>
                            </section>
                        )}
                        {order.fulfillmentType === 'DELIVERY' && (
                            <OrderDeliveryPanel
                                order={order}
                                businessName={businessName}
                                currency={currency}
                                timezone={timezone}
                                variant="detail"
                            />
                        )}
                        {order.notes?.trim() && (
                            <aside className="flex items-start gap-3 rounded-xl border border-[#F0DDAF] bg-[#FFFAEC] p-3.5 text-sm text-[#6E5012]">
                                <StickyNote className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                                <div className="min-w-0">
                                    <p className="text-xs font-semibold">Nota del cliente</p>
                                    <p className="mt-1 break-words leading-5">{order.notes}</p>
                                </div>
                            </aside>
                        )}
                        {order.discountAmount && order.discountAmount > 0 ? (
                            <aside className="flex items-start gap-3 rounded-xl border border-[#B8E2C8] bg-[#F6FCF7] p-3.5 text-sm text-[#205E3E]">
                                <BadgePercent
                                    className="mt-0.5 size-4 shrink-0"
                                    aria-hidden="true"
                                />
                                <div className="min-w-0">
                                    <p className="text-xs font-semibold">Cupón canjeado</p>
                                    <p className="mt-1 break-words leading-5 text-[#53647D]">
                                        El cliente ahorró{' '}
                                        <strong className="font-bold text-[#23794A]">
                                            {formatMoney(order.discountAmount, currency)}
                                        </strong>{' '}
                                        en este pedido.
                                    </p>
                                </div>
                            </aside>
                        ) : null}
                        {order.loyaltyDiscountAmount && order.loyaltyDiscountAmount > 0 ? (
                            <OrderLoyaltyDiscount
                                order={order}
                                format={(value) => formatMoney(value, currency)}
                            />
                        ) : null}
                        {loyalty && <OrderCustomerReward order={order} program={loyalty.program} />}
                        {loyalty && (
                            <div data-cy="order-detail-loyalty" className="empty:hidden">
                                <OrderLoyaltyChip
                                    order={order}
                                    program={loyalty.program}
                                    stamp={loyalty.stamp}
                                    variant="detail"
                                />
                            </div>
                        )}
                        <CustomerDiscountPanel order={order} currency={currency} />
                        <div>
                            <div className="mb-3 flex items-center justify-between">
                                <h3 className="font-display text-lg text-[#12234A]">Productos</h3>
                                <span className="text-sm text-[#65738A]">
                                    {formatMoney(order.subtotal, currency)}
                                </span>
                            </div>
                            <div className="divide-y divide-[#E8EEF6] rounded-2xl border border-[#E8EEF6] px-4">
                                {order.items.map((item, index) => (
                                    <div
                                        key={item.id ?? `${item.productId}-${index}`}
                                        className="flex items-start justify-between gap-4 py-3 text-sm"
                                    >
                                        <div className="min-w-0 flex-1">
                                            <p className="font-semibold text-[#243556]">
                                                {item.quantity} ×{' '}
                                                {item.productName ?? item.name ?? item.productId}
                                            </p>
                                            {removedIngredientsLabel(item.removedIngredients) && (
                                                <p className="mt-1 text-xs font-semibold text-[#B42318]">
                                                    {removedIngredientsLabel(
                                                        item.removedIngredients,
                                                    )}
                                                </p>
                                            )}
                                            {groupOrderOptions(item.options).length > 0 && (
                                                <div className="mt-2 space-y-2">
                                                    {groupOrderOptions(item.options).map(
                                                        (group) => (
                                                            <div key={group.name}>
                                                                <p className="text-xs font-semibold text-[#53647D]">
                                                                    {group.name}
                                                                </p>
                                                                <ul className="mt-0.5 space-y-0.5 text-xs leading-5 text-[#71819A]">
                                                                    {group.options.map((option) => (
                                                                        <li
                                                                            key={`${option.name}-${option.price ?? 'no-price'}`}
                                                                            className="flex flex-wrap items-baseline justify-between gap-x-3"
                                                                        >
                                                                            <span>
                                                                                {option.quantity > 1
                                                                                    ? `${option.quantity} × `
                                                                                    : ''}
                                                                                {option.name}
                                                                            </span>
                                                                            {option.price !==
                                                                                undefined &&
                                                                                option.price >
                                                                                    0 && (
                                                                                    <span className="text-[#8996A9]">
                                                                                        +{' '}
                                                                                        {formatMoney(
                                                                                            option.price *
                                                                                                option.quantity *
                                                                                                item.quantity,
                                                                                            currency,
                                                                                        )}
                                                                                    </span>
                                                                                )}
                                                                        </li>
                                                                    ))}
                                                                </ul>
                                                            </div>
                                                        ),
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                        {(() => {
                                            const prices = itemPriceSummary(item)
                                            return (
                                                <span className="shrink-0 text-right">
                                                    {prices.hasProductDiscount && (
                                                        <span className="block text-xs text-[#8996A9] line-through">
                                                            {formatMoney(
                                                                prices.originalUnitPrice,
                                                                currency,
                                                            )}{' '}
                                                            c/u
                                                        </span>
                                                    )}
                                                    <span
                                                        className={`block font-semibold ${prices.hasProductDiscount ? 'text-[#16803D]' : 'text-[#243556]'}`}
                                                    >
                                                        {formatMoney(
                                                            prices.finalUnitPrice,
                                                            currency,
                                                        )}{' '}
                                                        c/u
                                                    </span>
                                                    {prices.hasProductDiscount &&
                                                        item.discountLabel && (
                                                            <span className="block text-[11px] font-bold text-[#16803D]">
                                                                {item.discountLabel}
                                                            </span>
                                                        )}
                                                    {item.quantity > 1 && (
                                                        <span className="mt-0.5 block text-xs font-semibold text-[#53647D]">
                                                            {formatMoney(
                                                                item.subtotal ??
                                                                    prices.finalUnitPrice *
                                                                        item.quantity,
                                                                currency,
                                                            )}
                                                        </span>
                                                    )}
                                                </span>
                                            )
                                        })()}
                                    </div>
                                ))}
                            </div>
                            <OrderPackagingRow order={order} currency={currency} />
                        </div>
                        <OrderTimeline
                            history={order.statusHistory}
                            timezone={timezone}
                            currentStatus={order.status}
                        />
                        <div className="sticky -bottom-5 z-10 -mx-5 -mb-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#E8EEF6] bg-white px-5 py-4 sm:-bottom-7 sm:-mx-7 sm:-mb-7 sm:px-7">
                            <div className="flex flex-wrap gap-2">
                                {(order.status === 'PENDING' || order.status === 'PREPARING') && (
                                    <button
                                        type="button"
                                        onClick={() => onEdit(order)}
                                        onPointerEnter={preloadEditOrderModal}
                                        onFocus={preloadEditOrderModal}
                                        onTouchStart={preloadEditOrderModal}
                                        className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#B9CDFD] bg-[#EEF3FF] px-4 text-sm font-bold text-[#2451C5] transition hover:bg-[#E4ECFF]"
                                    >
                                        Editar orden
                                    </button>
                                )}
                                {order.paymentMethod === 'TRANSFER' &&
                                    paymentCard?.isActive &&
                                    (transferUrl ? (
                                        <a
                                            data-cy="order-detail-send-transfer-card"
                                            href={transferUrl}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#B8DDC6] bg-[#F3FBF5] px-4 text-sm font-bold text-[#17643A]"
                                        >
                                            <CreditCard className="size-4" /> Enviar tarjeta
                                        </a>
                                    ) : (
                                        <button
                                            data-cy="order-detail-send-transfer-card-disabled"
                                            type="button"
                                            disabled
                                            title="El cliente no tiene teléfono registrado"
                                            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#D7E1EF] px-4 text-sm font-bold text-[#8996A9]"
                                        >
                                            <CreditCard className="size-4" /> Enviar tarjeta
                                        </button>
                                    ))}
                                {order.status === 'PENDING_APPROVAL' && (
                                    <div data-cy="order-detail-table-decision">
                                        <TableOrderDecision
                                            orderId={order.id}
                                            orderNumber={order.orderNumber}
                                        />
                                    </div>
                                )}
                                {nextStatus(order.status) && (
                                    <button
                                        type="button"
                                        disabled={isUpdating}
                                        onClick={() =>
                                            onStatusChange(order.id, nextStatus(order.status)!)
                                        }
                                        className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-bold transition hover:-translate-y-0.5 disabled:cursor-wait disabled:opacity-60 ${statusMeta[order.status].button}`}
                                    >
                                        {isUpdating ? (
                                            <LoaderCircle className="size-4 animate-spin" />
                                        ) : (
                                            <ArrowRight className="size-4" />
                                        )}
                                        {isUpdating
                                            ? 'Actualizando…'
                                            : statusMeta[order.status].actionLabel}
                                    </button>
                                )}
                                {canCancelOrder(order) && (
                                    <button
                                        type="button"
                                        disabled={isUpdating}
                                        onClick={() => {
                                            if (cancelNeedsConfirmation(order))
                                                setConfirmingCancel(true)
                                            else onStatusChange(order.id, 'CANCELLED')
                                        }}
                                        className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#F3C2BD] px-4 text-sm font-bold text-[#B42318] transition hover:bg-[#FFF3F1] disabled:opacity-50"
                                    >
                                        <CircleX className="size-4" />
                                        Cancelar
                                    </button>
                                )}
                            </div>
                            {confirmingCancel && (
                                <div className="w-full" data-cy="order-detail-cancel-confirm">
                                    <Confirm
                                        text={`${order.dispatch?.courier?.name ?? 'Un repartidor'} ya tomó esta entrega. Si cancelas el pedido, pierde la entrega.`}
                                        confirmLabel="Sí, cancelar pedido"
                                        confirmCy="order-detail-cancel-confirm-yes"
                                        onConfirm={() => {
                                            setConfirmingCancel(false)
                                            onStatusChange(order.id, 'CANCELLED')
                                        }}
                                        onCancel={() => setConfirmingCancel(false)}
                                        busy={isUpdating}
                                        buttonSize="min-h-11 px-4 text-sm"
                                        tone="danger"
                                    />
                                </div>
                            )}
                            {hasMutationError && errorMessage && (
                                <p role="alert" className="text-xs font-medium text-[#B42318]">
                                    {errorMessage}
                                </p>
                            )}
                        </div>
                    </div>
                ) : null}
            </section>
        </div>
    )
}

function SkeletonBlock({ className }: { className: string }) {
    return (
        <div aria-hidden="true" className={`animate-pulse rounded-md bg-[#E8EEF6] ${className}`} />
    )
}

function OrderDetailSkeleton() {
    return (
        <div
            role="status"
            aria-busy="true"
            aria-label="Cargando detalle de la orden"
            className="mt-6 space-y-6"
        >
            <div className="flex flex-col gap-4 rounded-2xl border border-[#E8EEF6] bg-[#F7F9FD] p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <SkeletonBlock className="h-3 w-24" />
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                        <SkeletonBlock className="h-9 w-28 rounded-full" />
                        <SkeletonBlock className="h-4 w-40" />
                    </div>
                </div>
                <SkeletonBlock className="h-8 w-24" />
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {[0, 1, 2].map((i) => (
                    <div
                        key={i}
                        className="flex min-w-0 items-start gap-3 rounded-xl border border-[#E8EEF6] bg-white p-3.5"
                    >
                        <SkeletonBlock className="size-9 shrink-0 rounded-lg" />
                        <div className="min-w-0 flex-1">
                            <SkeletonBlock className="h-3 w-16" />
                            <SkeletonBlock className="mt-2 h-4 w-28" />
                        </div>
                    </div>
                ))}
            </div>
            <div>
                <div className="mb-3 flex items-center justify-between">
                    <SkeletonBlock className="h-6 w-24" />
                    <SkeletonBlock className="h-4 w-16" />
                </div>
                <div className="divide-y divide-[#E8EEF6] rounded-2xl border border-[#E8EEF6] px-4">
                    {[0, 1, 2].map((i) => (
                        <div key={i} className="flex items-start justify-between gap-4 py-3">
                            <div className="min-w-0 flex-1">
                                <SkeletonBlock className="h-4 w-48 max-w-full" />
                                <SkeletonBlock className="mt-2.5 h-3 w-24" />
                                <SkeletonBlock className="mt-1.5 h-3 w-36 max-w-full" />
                            </div>
                            <div className="flex flex-col items-end gap-1.5">
                                <SkeletonBlock className="h-4 w-16" />
                                <SkeletonBlock className="h-3 w-12" />
                            </div>
                        </div>
                    ))}
                </div>
            </div>
            <div>
                <div className="mb-4">
                    <SkeletonBlock className="h-3 w-20" />
                    <SkeletonBlock className="mt-2 h-6 w-44" />
                </div>
                <div className="space-y-4">
                    {[0, 1, 2].map((i) => (
                        <div key={i} className="flex items-start gap-3">
                            <SkeletonBlock className="size-8 shrink-0 rounded-full" />
                            <div className="flex-1">
                                <SkeletonBlock className="h-4 w-32" />
                                <SkeletonBlock className="mt-2 h-3 w-44 max-w-full" />
                            </div>
                        </div>
                    ))}
                </div>
            </div>
            <div className="sticky -bottom-5 z-10 -mx-5 -mb-5 flex flex-wrap items-center gap-2 border-t border-[#E8EEF6] bg-white px-5 py-4 sm:-bottom-7 sm:-mx-7 sm:-mb-7 sm:px-7">
                <SkeletonBlock className="h-11 w-32 rounded-xl" />
                <SkeletonBlock className="h-11 w-36 rounded-xl" />
                <SkeletonBlock className="h-11 w-28 rounded-xl" />
            </div>
        </div>
    )
}

function OrderTimeline({
    history,
    timezone,
    currentStatus,
}: {
    history: Order['statusHistory']
    timezone: string
    currentStatus: OrderStatus
}) {
    const entries = [...(history ?? [])].sort(
        (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
    )
    return (
        <section aria-labelledby="order-history-title">
            <div className="mb-4 flex items-end justify-between gap-4">
                <div>
                    <p className="text-xs font-bold uppercase tracking-[.14em] text-[#2451C5]">
                        Trazabilidad
                    </p>
                    <h3
                        id="order-history-title"
                        className="mt-1 font-display text-lg text-[#12234A]"
                    >
                        Historial de la orden
                    </h3>
                </div>
                <span className="text-xs text-[#8996A9]">Datos del pedido</span>
            </div>
            {entries.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#D7E1EF] p-4 text-sm text-[#65738A]">
                    El backend no devolvió cambios de estado para esta orden.
                </div>
            ) : (
                <ol>
                    {entries.map((entry, index) => {
                        const meta = statusMeta[entry.status]
                        const Icon = meta.icon
                        const isLast = index === entries.length - 1
                        const isCurrent = entry.status === currentStatus && isLast
                        return (
                            <li
                                key={entry.id ?? `${entry.status}-${entry.createdAt}-${index}`}
                                className="relative grid grid-cols-[2rem_1fr] gap-x-3"
                            >
                                {!isLast && (
                                    <span
                                        aria-hidden="true"
                                        className="absolute left-4 top-9 bottom-1 w-px -translate-x-1/2 bg-[#E3EAF4]"
                                    />
                                )}
                                <span
                                    className={`grid size-8 place-items-center rounded-full ${meta.badge} ${isCurrent ? 'ring-4 ring-[#2451C5]/10' : ''}`}
                                >
                                    <Icon className="size-4" />
                                </span>
                                <div className={isLast ? 'min-w-0' : 'min-w-0 pb-6'}>
                                    <div className="flex min-h-8 flex-wrap items-center gap-x-2 gap-y-0.5">
                                        <p
                                            className={`text-sm font-bold leading-5 ${isCurrent ? 'text-[#12234A]' : 'text-[#243556]'}`}
                                        >
                                            {meta.label}
                                        </p>
                                        {isCurrent && (
                                            <span className="rounded-md bg-[#E8F0FF] px-1.5 py-0.5 text-[10px] font-bold uppercase leading-none tracking-wide text-[#2451C5]">
                                                Actual
                                            </span>
                                        )}
                                        <time
                                            dateTime={entry.createdAt}
                                            className="text-xs font-medium leading-5 text-[#8996A9] sm:ml-auto"
                                        >
                                            {formatBusinessTime(entry.createdAt, timezone)}
                                        </time>
                                    </div>
                                    <p className="-mt-1 text-xs leading-5 text-[#8996A9]">
                                        {meta.description}
                                    </p>
                                </div>
                            </li>
                        )
                    })}
                </ol>
            )}
        </section>
    )
}

/** Detalle: desechables de un pedido para llevar / a domicilio (ya incluidos en el total). */
function OrderPackagingRow({ order, currency }: { order: Order; currency: string }) {
    const pieces = order.table ? 0 : packagingCount(order.items)
    const fee = order.packagingFee ?? 0
    if (pieces === 0 && fee === 0) return null
    return (
        <div
            data-cy="order-detail-packaging"
            className="mt-2 flex items-center justify-between gap-3 rounded-xl bg-[#FFF8EE] px-4 py-2.5 text-sm"
        >
            <span className="flex items-center gap-2 font-semibold text-[#8A4300]">
                <Package className="size-4 shrink-0" aria-hidden="true" />
                Desechables
                {pieces > 0 && (
                    <span className="font-normal text-[#9A6B3F]">
                        · {pieces} {pieces === 1 ? 'pieza' : 'piezas'}
                    </span>
                )}
            </span>
            <span className="font-semibold tabular-nums text-[#243556]">
                {order.packagingWaived ? 'Sin cobro' : formatMoney(fee, currency)}
            </span>
        </div>
    )
}
