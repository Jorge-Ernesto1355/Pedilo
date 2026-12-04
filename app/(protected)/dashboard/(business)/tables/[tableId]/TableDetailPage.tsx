'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
    ArrowLeft,
    ArrowLeftRight,
    Clock3,
    Plus,
    ReceiptText,
    RefreshCw,
    Users,
} from 'lucide-react'
import { notify } from '@/src/lib/notifications/notify'
import { Modal } from '@/app/components/ui/Modal'
import { normalizeApiError } from '@/app/auth/lib/client/api-error'
import { getUserFriendlyError } from '@/src/lib/errors/user-friendly-error'
import type { Order, OrderStatus } from '@/src/lib/api/order-types'
import { useOrders } from '../../../features/orders/useOrders'
import { TableOrderDecision } from '../../../features/orders/tables/TableOrderDecision'
import { LazyNewRestaurantOrderDrawer } from '../../../features/orders/LazyNewRestaurantOrderDrawer'
import {
    TABLES_REFRESH_MS,
    useTable,
    useTables,
    useTableSessionMutations,
} from '../../../features/tables/useTables'
import { StaffMoveDialog, type StaffMoveResult } from '../../../features/tables/StaffMoveDialog'
import { formatCapacity, type DiningTable } from '../../../features/tables/tablesApi'
import { TableAlerts } from '../../../features/tables/TableAlerts'
import { formatBusinessTime, formatMoney } from '../../../features/dashboard-data/formatters'
import {
    TABLE_TIMEZONE as TIMEZONE,
    TableOrderRow,
} from '../../../features/tables/TableOrderRow'
import { TableSessionHistory } from '../../../features/tables/TableSessionHistory'
import { TableDaySummary } from '../../../features/tables/TableDaySummary'
import {
    CancelTableOrderButton,
    CancelTableOrderDialog,
} from '../../../features/tables/CancelTableOrder'
import { TableDetailSkeleton } from '../../../components/DashboardSkeletons'

const ACCEPTED: OrderStatus[] = ['PENDING', 'PREPARING', 'READY']

function errorText(error: unknown, title: string) {
    return getUserFriendlyError(normalizeApiError(error), { fallback: { title } }).description
}

export function TableDetailPage({ tableId }: { tableId: string }) {
    const table = useTable(tableId)
    const session = table.data?.session ?? null
    const orders = useOrders(
        { page: 1, limit: 100, tableSessionId: session?.id },
        { enabled: Boolean(session), refetchInterval: TABLES_REFRESH_MS },
    )
    const { open, close, verify } = useTableSessionMutations(tableId)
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

    if (table.isLoading) return <TableDetailSkeleton />

    if (table.isError || !table.data) {
        return (
            <main className="bg-[#F6F8FC] px-4 py-6 sm:px-8 lg:px-12">
                <div className="mx-auto max-w-5xl space-y-4">
                    <BackLink />
                    <div
                        role="alert"
                        className="rounded-2xl border border-[#F3C7C3] bg-[#FFF7F6] p-5 text-sm text-[#B42318]"
                    >
                        <p className="font-bold">No pudimos cargar esta mesa.</p>
                        <p className="mt-1">{errorText(table.error, 'Mesa no disponible')}</p>
                        <button
                            type="button"
                            onClick={() => void table.refetch()}
                            className="mt-3 inline-flex items-center gap-2 rounded-xl bg-white px-3 py-2 font-bold ring-1 ring-[#F3C7C3]"
                        >
                            <RefreshCw className="size-4" /> Reintentar
                        </button>
                    </div>
                </div>
            </main>
        )
    }

    const current = table.data
    const sessionOrders = session ? (orders.data?.orders ?? []) : []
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
                        <p className="text-xs font-bold uppercase tracking-[.16em] text-[#2451C5]">
                            {session ? 'Cuenta abierta' : 'Mesa libre'}
                        </p>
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
                                onClick={() => setMoving(true)}
                                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-[#C9D7EA] bg-white px-4 py-2.5 text-sm font-bold text-[#243556] transition hover:border-[#9EB3D8] sm:flex-none"
                            >
                                <ArrowLeftRight className="size-4 text-[#2451C5]" />
                                Cambiar de mesa
                            </button>
                        )}
                        {session ? (
                            <button
                                type="button"
                                data-testid="table-close-open"
                                onClick={() => {
                                    close.reset()
                                    setClosing(true)
                                }}
                                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-[#C9D7EA] bg-white px-4 py-2.5 text-sm font-bold text-[#243556] transition hover:border-[#9EB3D8] sm:flex-none"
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
                                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-[#C9D7EA] bg-white px-4 py-2.5 text-sm font-bold text-[#243556] transition hover:border-[#9EB3D8] disabled:opacity-60 sm:flex-none"
                            >
                                Abrir cuenta
                            </button>
                        )}
                        <button
                            type="button"
                            data-testid="table-add-order"
                            onClick={() => setOrdering(true)}
                            className={`inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#1E40AF] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#183991] sm:flex-none ${session ? 'col-span-2' : ''}`}
                        >
                            <Plus className="size-4" />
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
                        className="rounded-2xl border border-dashed border-[#C9D7EA] bg-white p-8 text-center"
                    >
                        <h2 className="font-bold text-[#10224A]">Esta mesa está libre</h2>
                        <p className="mx-auto mt-1 max-w-md text-sm text-[#65738A]">
                            Cuando un comensal escanee el QR y pida, o cuando agregues un pedido,
                            aquí verás la cuenta.
                        </p>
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

                        {orders.isLoading ? (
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
                                                <CancelTableOrderButton
                                                    onClick={() =>
                                                        setCancelling((previous) => ({
                                                            order,
                                                            accountTotal: session.acceptedTotal,
                                                            attempt: (previous?.attempt ?? 0) + 1,
                                                            open: true,
                                                        }))
                                                    }
                                                />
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

            {session && (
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
                        sessionId: session?.id ?? null,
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
