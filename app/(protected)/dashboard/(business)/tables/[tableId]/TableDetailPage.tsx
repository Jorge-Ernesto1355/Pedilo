'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
    ArrowLeft,
    ArrowLeftRight,
    CircleCheck,
    Clock3,
    Plus,
    ReceiptText,
    Users,
} from 'lucide-react'
import { notify } from '@/src/lib/notifications/notify'
import { Modal } from '@/app/components/ui/Modal'
import { normalizeApiError } from '@/app/auth/lib/client/api-error'
import { getUserFriendlyError } from '@/src/lib/errors/user-friendly-error'
import type { Order, OrderStatus } from '@/src/lib/api/order-types'
import { useOrders } from '../../../features/orders/useOrders'
import { useScopedOutboxEntries } from '../../../features/orders/outbox/useOrderOutbox'
import { outboxDisplayOrder } from '../../../features/orders/outbox/outboxCache'
import { TableOrderDecision } from '../../../features/orders/tables/TableOrderDecision'
import { LazyNewRestaurantOrderDrawer } from '../../../features/orders/LazyNewRestaurantOrderDrawer'
import {
    TABLES_REFRESH_MS,
    tableSessionOrdersParams,
    useTable,
    useTables,
    useTableSessionMutations,
} from '../../../features/tables/useTables'
import { StaffMoveDialog, type StaffMoveResult } from '../../../features/tables/StaffMoveDialog'
import {
    formatCapacity,
    type DiningTable,
    type TableSession,
} from '../../../features/tables/tablesApi'
import { TableAlerts } from '../../../features/tables/TableAlerts'
import { formatBusinessTime, formatMoney } from '../../../features/dashboard-data/formatters'
import {
    TABLE_TIMEZONE as TIMEZONE,
    TableOrderRow,
} from '../../../features/tables/TableOrderRow'
import { TableSessionHistory } from '../../../features/tables/TableSessionHistory'
import { TableDaySummary } from '../../../features/tables/TableDaySummary'
import { CashChangeCalculator } from '../../../features/tables/CashChangeCalculator'
import {
    CancelTableOrderButton,
    CancelTableOrderDialog,
} from '../../../features/tables/CancelTableOrder'
import { TableDetailSkeleton } from '../../../components/DashboardSkeletons'
import { DashboardErrorState } from '@/app/(protected)/dashboard/components/DashboardErrorState'
import { isFailing } from '@/src/lib/retry/queryFailure'

const ACCEPTED: OrderStatus[] = ['PENDING', 'PREPARING', 'READY']

/** Cuenta que se muestra mientras el servidor la abre (todavía sin id real). */
const OPTIMISTIC_SESSION_ID = 'optimistic-session'

/** Suma a la cuenta los pedidos del mesero que todavía van en camino al servidor. */
function withUnconfirmed(session: TableSession, orders: Order[]): TableSession {
    if (orders.length === 0) return session
    return {
        ...session,
        inKitchenCount: session.inKitchenCount + orders.length,
        acceptedCount: session.acceptedCount + orders.length,
        acceptedTotal: orders.reduce((sum, order) => sum + order.total, session.acceptedTotal),
    }
}

/** Pedidos de esta mesa en la bandeja que el servidor aún no confirma (los fallidos no). */
function useTableInFlightOrders(tableId: string) {
    const entries = useScopedOutboxEntries()
    return useMemo(
        () =>
            entries
                .filter(
                    (entry) =>
                        entry.status !== 'failed' && entry.optimisticOrder.table?.id === tableId,
                )
                .sort((a, b) => b.createdAt - a.createdAt)
                .map(outboxDisplayOrder),
        [entries, tableId],
    )
}

function errorText(error: unknown, title: string) {
    return getUserFriendlyError(normalizeApiError(error), { fallback: { title } }).description
}

export function TableDetailPage({ tableId }: { tableId: string }) {
    const table = useTable(tableId)
    const serverSession = table.data?.session ?? null
    const orders = useOrders(
        serverSession
            ? tableSessionOrdersParams(serverSession.id)
            : { page: 1, limit: 100, tableSessionId: undefined },
        { enabled: Boolean(serverSession), refetchInterval: TABLES_REFRESH_MS },
    )
    const { open, close, verify } = useTableSessionMutations(tableId)
    // Optimista: "Abrir cuenta" o un pedido nuevo ocupan la mesa al instante; si el servidor
    // los rechaza, la mesa vuelve a verse libre sola (el pedido queda en "Órdenes sin enviar").
    const inFlight = useTableInFlightOrders(tableId)
    // Los que ya traen la cuenta los mezcla la lista del servidor; los demás se agregan aquí.
    const looseOrders = serverSession ? inFlight.filter((order) => !order.tableSessionId) : inFlight
    const optimisticSession = !serverSession && (open.isPending || inFlight.length > 0)
    // Desde que se tocó "Abrir cuenta" o desde el pedido más antiguo en camino.
    const optimisticOpenedAt = open.submittedAt
        ? new Date(open.submittedAt).toISOString()
        : inFlight.reduce<string>((earliest, order) => {
              const createdAt = order.createdAt ?? earliest
              return !earliest || createdAt < earliest ? createdAt : earliest
          }, '')
    const session: TableSession | null = serverSession
        ? withUnconfirmed(
              serverSession,
              inFlight.filter(
                  (order) => !order.tableSessionId || order.tableSessionId === serverSession.id,
              ),
          )
        : optimisticSession
          ? withUnconfirmed(
                {
                    id: OPTIMISTIC_SESSION_ID,
                    openedAt: optimisticOpenedAt,
                    pendingApprovalCount: 0,
                    inKitchenCount: 0,
                    acceptedCount: 0,
                    acceptedTotal: 0,
                },
                inFlight,
            )
          : null
    const allTables = useTables()
    const router = useRouter()
    const [moving, setMoving] = useState(false)
    const [ordering, setOrdering] = useState(false)
    const [closing, setClosing] = useState(false)
    // Se guarda una copia del pedido: la fila puede desaparecer con el diálogo abierto.
    const [cancelling, setCancelling] = useState<{
        order: Order
        accountTotal: number
        attempt: number
        open: boolean
    } | null>(null)

    if (table.isPending && !isFailing(table)) return <TableDetailSkeleton />

    if (isFailing(table) || !table.data) {
        return (
            <main className="bg-[#F6F8FC] px-4 py-6 sm:px-8 lg:px-12">
                <div className="mx-auto max-w-5xl space-y-4">
                    <BackLink />
                    <DashboardErrorState
                        screen="tables"
                        title="No pudimos cargar esta mesa"
                        description={errorText(table.error, 'Mesa no disponible')}
                        onRetry={() => table.refetch()}
                    />
                </div>
            </main>
        )
    }

    const current = table.data
    const sessionOrders = serverSession
        ? [...looseOrders, ...(orders.data?.orders ?? [])]
        : looseOrders
    const pending = sessionOrders.filter((order) => order.status === 'PENDING_APPROVAL')
    const accepted = sessionOrders.filter((order) => ACCEPTED.includes(order.status))
    const discarded = sessionOrders.filter(
        (order) => order.status === 'REJECTED' || order.status === 'CANCELLED',
    )

    return (
        <main className="bg-[#F6F8FC] px-4 py-6 sm:px-8 lg:px-12">
            <div className="mx-auto max-w-5xl space-y-6">
                <BackLink />
                <header className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                        {session ? (
                            <p
                                data-testid="table-detail-session-label"
                                data-optimistic={optimisticSession}
                                className="text-xs font-bold uppercase tracking-[.16em] text-[#2451C5]"
                            >
                                {optimisticSession ? 'Abriendo cuenta…' : 'Cuenta abierta'}
                            </p>
                        ) : (
                            <p
                                data-testid="table-detail-free-badge"
                                className="inline-flex items-center gap-1.5 rounded-md bg-[#16803D] px-2.5 py-1 text-xs font-bold uppercase tracking-[.12em] text-white"
                            >
                                <CircleCheck className="size-4" aria-hidden="true" />
                                Mesa libre
                            </p>
                        )}
                        <h1
                            data-testid="table-detail-title"
                            className="mt-1 text-3xl font-black tracking-[-.04em] text-[#10224A]"
                        >
                            Mesa {current.number}
                        </h1>
                        <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[#65738A]">
                            <span className="inline-flex items-center gap-1.5">
                                <Users className="size-4 text-[#8996A9]" />
                                {formatCapacity(current.capacity)}
                            </span>
                            {session && (
                                <span className="inline-flex items-center gap-1.5">
                                    <Clock3 className="size-4 text-[#8996A9]" />
                                    Abierta desde {formatBusinessTime(session.openedAt, TIMEZONE)}
                                </span>
                            )}
                        </p>
                    </div>
                    <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
                        {session && (
                            <button
                                type="button"
                                data-testid="table-move-open"
                                disabled={optimisticSession}
                                onClick={() => setMoving(true)}
                                className="inline-flex min-h-14 flex-1 items-center justify-center gap-2 rounded-xl border border-[#C9D7EA] bg-white px-4 text-sm font-bold text-[#243556] transition hover:border-[#9EB3D8] disabled:opacity-60 sm:min-h-12 sm:flex-none"
                            >
                                <ArrowLeftRight className="size-4 text-[#2451C5]" />
                                Cambiar de mesa
                            </button>
                        )}
                        {session ? (
                            <button
                                type="button"
                                data-testid="table-close-open"
                                disabled={optimisticSession}
                                onClick={() => {
                                    close.reset()
                                    setClosing(true)
                                }}
                                className="inline-flex min-h-14 flex-1 items-center justify-center gap-2 rounded-xl border border-[#C9D7EA] bg-white px-4 text-sm font-bold text-[#243556] transition hover:border-[#9EB3D8] disabled:opacity-60 sm:min-h-12 sm:flex-none"
                            >
                                <ReceiptText className="size-4 text-[#2451C5]" />
                                Cerrar cuenta
                            </button>
                        ) : (
                            <button
                                type="button"
                                data-testid="table-open-session"
                                disabled={open.isPending}
                                onClick={() => open.mutate()}
                                className="inline-flex min-h-14 flex-1 items-center justify-center gap-2 rounded-xl border-2 border-[#C9D7EA] bg-white px-5 text-base font-bold text-[#243556] transition hover:border-[#9EB3D8] disabled:opacity-60 sm:min-h-12 sm:flex-none sm:px-6"
                            >
                                <ReceiptText className="size-5 text-[#2451C5]" aria-hidden="true" />
                                Abrir cuenta
                            </button>
                        )}
                        <button
                            type="button"
                            data-testid="table-add-order"
                            onClick={() => setOrdering(true)}
                            className={`inline-flex min-h-14 flex-1 items-center justify-center gap-2 rounded-xl bg-[#1E40AF] px-5 text-base font-bold text-white transition hover:bg-[#183991] sm:min-h-12 sm:flex-none sm:px-6 ${session ? 'col-span-2' : ''}`}
                        >
                            <Plus className="size-5" />
                            Agregar pedido
                        </button>
                    </div>
                </header>

                <TableAlerts table={current} />

                {session?.needsVerification && (
                    <div
                        role="status"
                        data-testid="table-detail-verify"
                        className="flex flex-col gap-3 rounded-xl border border-[#F2C79B] bg-[#FFF8F0] px-4 py-3 text-sm text-[#7A3E06] sm:flex-row sm:items-center sm:justify-between"
                    >
                        <p>
                            <strong>Mesa libre: verificar.</strong> Un pedido del QR abrió esta
                            cuenta. Confirma que de verdad hay comensales sentados antes de
                            preparar.
                        </p>
                        <button
                            type="button"
                            data-testid="table-verify"
                            disabled={verify.isPending}
                            onClick={() => verify.mutate()}
                            className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-xl border border-[#E8B98A] bg-white px-3 text-sm font-bold text-[#7A3E06] disabled:opacity-60"
                        >
                            Sí hay comensales
                        </button>
                    </div>
                )}

                {session?.stale && (
                    <p
                        role="status"
                        data-testid="table-detail-stale"
                        className="rounded-xl border border-[#DCE5F3] bg-[#F6F8FC] px-4 py-3 text-sm text-[#243556]"
                    >
                        <strong>Cuenta antigua sin cerrar.</strong> Sigue abierta desde{' '}
                        {new Date(session.openedAt).toLocaleString('es-MX', {
                            weekday: 'short',
                            hour: 'numeric',
                            minute: '2-digit',
                        })}
                        . Revisa si quedó algo por cobrar y ciérrala; nunca se cierra sola.
                    </p>
                )}

                {open.error && (
                    <p
                        role="alert"
                        className="rounded-xl bg-[#FFF4F2] px-4 py-3 text-sm text-[#B42318]"
                    >
                        {errorText(open.error, 'No se pudo abrir la cuenta')}
                    </p>
                )}

                {!session ? (
                    <section
                        data-testid="table-detail-free"
                        className="flex flex-col items-center gap-4 rounded-2xl border border-[#9FD8B3] border-t-4 border-t-[#1F9D55] bg-[#F3FBF6] px-6 py-8 text-center sm:flex-row sm:items-center sm:gap-5 sm:px-8 sm:text-left"
                    >
                        <span
                            aria-hidden="true"
                            className="grid size-14 shrink-0 place-items-center rounded-full bg-[#16803D] text-white"
                        >
                            <CircleCheck className="size-7" />
                        </span>
                        <div>
                            <h2 className="text-2xl font-black tracking-[-.03em] text-[#14532D]">
                                Esta mesa está libre
                            </h2>
                            <p className="mt-1 text-base font-semibold text-[#16803D]">
                                Lista para recibir comensales
                            </p>
                            <p className="mt-2 max-w-md text-sm text-[#53647D]">
                                Cuando un comensal escanee el QR y pida, o cuando agregues un
                                pedido, aquí verás la cuenta.
                            </p>
                        </div>
                    </section>
                ) : (
                    <>
                        <section
                            aria-label="Resumen de la cuenta"
                            className="grid grid-cols-2 rounded-2xl border border-[#DCE5F3] bg-white sm:grid-cols-3"
                        >
                            <Stat
                                label="Cuenta"
                                hint="Solo pedidos aceptados"
                                value={formatMoney(session.acceptedTotal, 'MXN')}
                                testId="table-detail-total"
                                strong
                                className="col-span-2 border-b border-[#E8EEF6] sm:col-span-1 sm:border-b-0 sm:border-r"
                            />
                            <Stat
                                label="Por aceptar"
                                value={String(session.pendingApprovalCount)}
                                testId="table-detail-pending"
                                alert={session.pendingApprovalCount > 0}
                                className="border-r border-[#E8EEF6]"
                            />
                            <Stat
                                label="En cocina"
                                value={String(session.inKitchenCount)}
                                testId="table-detail-kitchen"
                            />
                        </section>

                        {orders.isLoading && sessionOrders.length === 0 ? (
                            <OrdersPlaceholder />
                        ) : orders.isError ? (
                            <div
                                role="alert"
                                className="rounded-2xl border border-[#F3C7C3] bg-[#FFF7F6] p-4 text-sm text-[#B42318]"
                            >
                                No pudimos cargar los pedidos de la mesa.{' '}
                                <button
                                    type="button"
                                    className="font-bold underline"
                                    onClick={() => void orders.refetch()}
                                >
                                    Reintentar
                                </button>
                            </div>
                        ) : (
                            <>
                                {pending.length > 0 && (
                                    <OrderSection
                                        title="Por aceptar"
                                        description="Pedidos desde el QR. No llegan a cocina ni suman a la cuenta hasta que los aceptes."
                                        testId="table-detail-pending-orders"
                                        tone="alert"
                                    >
                                        {pending.map((order) => (
                                            <TableOrderRow key={order.id} order={order}>
                                                <div className="mt-3 border-t border-[#F6D3AE] pt-3">
                                                    <TableOrderDecision
                                                        orderId={order.id}
                                                        orderNumber={order.orderNumber}
                                                        layout="wide"
                                                    />
                                                </div>
                                            </TableOrderRow>
                                        ))}
                                    </OrderSection>
                                )}
                                <OrderSection
                                    title="En la cuenta"
                                    testId="table-detail-accepted-orders"
                                >
                                    {accepted.length === 0 ? (
                                        <p className="text-sm text-[#65738A]">
                                            Aún no hay pedidos aceptados.
                                        </p>
                                    ) : (
                                        accepted.map((order) => (
                                            <TableOrderRow key={order.id} order={order}>
                                                {!order.creationState && (
                                                    <CancelTableOrderButton
                                                        onClick={() =>
                                                            setCancelling((previous) => ({
                                                                order,
                                                                accountTotal: session.acceptedTotal,
                                                                attempt:
                                                                    (previous?.attempt ?? 0) + 1,
                                                                open: true,
                                                            }))
                                                        }
                                                    />
                                                )}
                                            </TableOrderRow>
                                        ))
                                    )}
                                </OrderSection>
                                {discarded.length > 0 && (
                                    <OrderSection
                                        title="No suman a la cuenta"
                                        testId="table-detail-discarded-orders"
                                    >
                                        {discarded.map((order) => (
                                            <TableOrderRow key={order.id} order={order} muted />
                                        ))}
                                    </OrderSection>
                                )}
                            </>
                        )}
                    </>
                )}

                <TableDaySummary tableId={current.id} />
                <TableSessionHistory tableId={current.id} />
            </div>

            {serverSession && (
                <StaffMoveDialog
                    open={moving}
                    table={current}
                    tables={allTables.data ?? []}
                    orders={sessionOrders}
                    onClose={() => setMoving(false)}
                    onMoved={(result: StaffMoveResult) => {
                        setMoving(false)
                        notify.success({
                            title: 'Cambio de mesa listo',
                            description: result.originClosed
                                ? `La cuenta ahora está en la mesa ${result.toTable.number}.`
                                : `Se movieron ${result.orderIds.length} ${result.orderIds.length === 1 ? 'pedido' : 'pedidos'} a la mesa ${result.toTable.number}.`,
                        })
                        if (result.originClosed)
                            router.push(`/dashboard/tables/${result.toTable.id}`)
                    }}
                />
            )}
            {ordering && (
                <LazyNewRestaurantOrderDrawer
                    open
                    onClose={() => setOrdering(false)}
                    table={{
                        id: current.id,
                        number: current.number,
                        sessionId: serverSession?.id ?? null,
                    }}
                />
            )}
            {cancelling && (
                <CancelTableOrderDialog
                    key={cancelling.attempt}
                    open={cancelling.open}
                    order={
                        sessionOrders.find((order) => order.id === cancelling.order.id) ??
                        cancelling.order
                    }
                    accountTotal={session?.acceptedTotal ?? cancelling.accountTotal}
                    onClose={() =>
                        setCancelling((current) => current && { ...current, open: false })
                    }
                />
            )}
            <CloseSessionModal
                open={closing}
                table={current}
                pending={close.isPending}
                error={close.error ? errorText(close.error, 'No se pudo cerrar la cuenta') : ''}
                onClose={() => setClosing(false)}
                onConfirm={() => close.mutate(undefined, { onSuccess: () => setClosing(false) })}
            />
        </main>
    )
}

function BackLink() {
    return (
        <Link
            href="/dashboard/tables"
            prefetch={false}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#53647D] hover:text-[#10224A]"
        >
            <ArrowLeft className="size-4" /> Mesas
        </Link>
    )
}

function Stat({
    label,
    hint,
    value,
    testId,
    strong,
    alert,
    className = '',
}: {
    label: string
    hint?: string
    value: string
    testId: string
    strong?: boolean
    alert?: boolean
    className?: string
}) {
    return (
        <div className={`min-w-0 px-4 py-4 sm:px-5 ${className}`}>
            <p className="text-xs font-semibold text-[#65738A]">{label}</p>
            <p
                data-testid={testId}
                className={`mt-1 truncate font-display font-bold tracking-[-.03em] ${strong ? 'text-2xl text-[#10224A]' : 'text-xl'} ${alert ? 'text-[#B4540A]' : strong ? '' : 'text-[#243556]'}`}
            >
                {value}
            </p>
            {hint && <p className="mt-0.5 hidden text-[11px] text-[#8996A9] sm:block">{hint}</p>}
        </div>
    )
}

function OrderSection({
    title,
    description,
    testId,
    tone,
    children,
}: {
    title: string
    description?: string
    testId: string
    tone?: 'alert'
    children: React.ReactNode
}) {
    return (
        <section data-testid={testId} className="space-y-3">
            <div>
                <h2
                    className={`text-sm font-bold uppercase tracking-[.12em] ${tone === 'alert' ? 'text-[#B4540A]' : 'text-[#53647D]'}`}
                >
                    {title}
                </h2>
                {description && <p className="mt-1 text-sm text-[#65738A]">{description}</p>}
            </div>
            <div className="grid gap-3 md:grid-cols-2">{children}</div>
        </section>
    )
}

function OrdersPlaceholder() {
    return (
        <div className="grid gap-3 md:grid-cols-2" aria-busy="true" aria-label="Cargando pedidos">
            {Array.from({ length: 2 }, (_, index) => (
                <div key={index} className="h-36 animate-pulse rounded-2xl bg-[#E4ECF6]" />
            ))}
        </div>
    )
}

function CloseSessionModal({
    open,
    table,
    pending,
    error,
    onClose,
    onConfirm,
}: {
    open: boolean
    table: DiningTable
    pending: boolean
    error: string
    onClose: () => void
    onConfirm: () => void
}) {
    const session = table.session
    return (
        <Modal
            open={open}
            onClose={onClose}
            closeDisabled={pending}
            title={`¿Cerrar la cuenta de la mesa ${table.number}?`}
            description="Hazlo cuando ya cobraste. La mesa quedará libre para los siguientes comensales."
            testId="table-close-modal"
            footer={
                <div className="flex w-full gap-2">
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={pending}
                        className="inline-flex items-center justify-center rounded-xl border border-[#C9D7EA] px-4 py-2.5 text-sm font-bold text-[#243556] transition hover:bg-[#F3F6FB] disabled:opacity-50"
                    >
                        Cancelar
                    </button>
                    <button
                        type="button"
                        data-testid="table-close-confirm"
                        disabled={pending}
                        onClick={onConfirm}
                        className="inline-flex flex-1 items-center justify-center rounded-xl bg-[#1E40AF] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#183991] disabled:cursor-wait disabled:opacity-60"
                    >
                        {pending ? 'Cerrando…' : 'Cerrar cuenta'}
                    </button>
                </div>
            }
        >
            <div className="flex items-baseline justify-between rounded-xl bg-[#F6F8FC] px-4 py-3">
                <span className="text-sm font-semibold text-[#53647D]">Total a cobrar</span>
                <strong className="font-display text-2xl text-[#10224A]">
                    {formatMoney(session?.acceptedTotal ?? 0, 'MXN')}
                </strong>
            </div>
            <CashChangeCalculator total={session?.acceptedTotal ?? 0} />
            {error && (
                <p
                    role="alert"
                    data-testid="table-close-error"
                    className="mt-3 rounded-xl bg-[#FFF4F2] px-3 py-2 text-sm text-[#B42318]"
                >
                    {error}
                </p>
            )}
        </Modal>
    )
}
