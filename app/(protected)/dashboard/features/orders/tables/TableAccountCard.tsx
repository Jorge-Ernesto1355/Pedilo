'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Armchair, ArrowRight, ChefHat, Clock3, LoaderCircle, StickyNote, X } from 'lucide-react'
import type { Order, OrderListTableSession, OrderStatus } from '@/src/lib/api/order-types'
import { formatBusinessTime, formatMoney } from '../../dashboard-data/formatters'
import { Confirm } from '../delivery/OrderDeliveryPanel'
import { groupOrderOptions, removedIngredientsLabel } from '../orderDisplay'
import { nextStatus, statusMeta } from '../orderStatusMeta'
import { TableOrderDecision } from './TableOrderDecision'

// Estados que suman a la cuenta (los mismos que cuenta el backend).
const ACCOUNTED: readonly OrderStatus[] = ['PENDING', 'PREPARING', 'READY']
// Qué atender primero: lo que espera al mesero, luego cocina.
const URGENCY: readonly OrderStatus[] = ['PENDING_APPROVAL', 'PENDING', 'PREPARING']

const HEADER_TONE: Partial<Record<OrderStatus, string>> = {
    PENDING_APPROVAL: 'bg-[#FFEBD6]',
    PENDING: 'bg-[#FFF4D6]',
    PREPARING: 'bg-[#EAF2FF]',
    READY: 'bg-[#E3F7EA]',
}

type Round = { order: Order; number: number }

type Props = {
    session: OrderListTableSession
    /** Todas las rondas de la cuenta, de la más antigua a la más reciente. */
    rounds: Order[]
    currency: string
    timezone: string
    pendingOrderIds: ReadonlySet<string>
    errorOrderId: string | null
    errorMessage?: string
    recentOrderIds: readonly string[]
    onOpenOrder: (orderId: string) => void
    onStatusChange: (orderId: string, status: OrderStatus) => void
}

/**
 * Una cuenta de mesa en la comanda: una sola tarjeta con todas sus rondas. Lo que necesita
 * atención (por aceptar, pendiente, en preparación) va arriba y completo; lo ya listo y lo
 * descartado queda en renglones compactos para que cocina vea de un vistazo qué es nuevo.
 */
export function TableAccountCard({
    session,
    rounds,
    currency,
    timezone,
    pendingOrderIds,
    errorOrderId,
    errorMessage,
    recentOrderIds,
    onOpenOrder,
    onStatusChange,
}: Props) {
    const [confirmingCancelId, setConfirmingCancelId] = useState<string | null>(null)
    const numbered: Round[] = rounds.map((order, index) => ({ order, number: index + 1 }))
    const active = numbered
        .filter(({ order }) => URGENCY.includes(order.status))
        .sort(
            (a, b) =>
                URGENCY.indexOf(a.order.status) - URGENCY.indexOf(b.order.status) ||
                b.number - a.number,
        )
    const ready = numbered.filter(({ order }) => order.status === 'READY')
    const discarded = numbered.filter(
        ({ order }) => order.status === 'CANCELLED' || order.status === 'REJECTED',
    )
    const urgent = URGENCY.find((status) => active.some(({ order }) => order.status === status))
    const accountStatus: OrderStatus = urgent ?? (ready.length ? 'READY' : 'CANCELLED')
    const meta = statusMeta[accountStatus]
    const accountTotal = rounds
        .filter((order) => ACCOUNTED.includes(order.status))
        .reduce((sum, order) => sum + order.total, 0)
    const isNew = rounds.some((order) => recentOrderIds.includes(order.id))
    const pad = (order: Order) => String(order.orderNumber).padStart(3, '0')

    return (
        <article
            data-cy="table-account-card"
            data-table-number={session.tableNumber}
            data-account-status={accountStatus}
            className={`flex h-full flex-col overflow-hidden rounded-[22px] border bg-white shadow-[0_8px_22px_rgb(20_48_105_/_0.045)] ${isNew ? 'border-[#7D9EF4] ring-2 ring-[#DCE6FF] motion-safe:animate-[order-arrival_500ms_ease-out]' : 'border-[#DCE5F3]'}`}
        >
            <header
                className={`flex items-center justify-between gap-3 px-4 py-3 ${HEADER_TONE[accountStatus] ?? 'bg-[#E7EDF3]'}`}
            >
                <div className="min-w-0">
                    <p
                        data-cy="order-table"
                        className="flex items-center gap-2 font-display text-lg font-bold tracking-[-.03em] text-[#12234A]"
                    >
                        <Armchair className="size-4 shrink-0 text-[#53647D]" aria-hidden="true" />
                        Mesa {session.tableNumber}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1.5 text-xs font-medium text-[#53647D]">
                        <Clock3 className="size-3.5" aria-hidden="true" />
                        {session.open ? 'Cuenta abierta desde' : 'Cuenta cerrada · abrió'}{' '}
                        {formatBusinessTime(session.openedAt, timezone)}
                    </p>
                </div>
                <span
                    data-cy="table-account-status"
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold ${meta.badge}`}
                >
                    <span className={`size-2 rounded-full ${meta.dot}`} />
                    {meta.label}
                </span>
            </header>

            <div className="flex-1 divide-y divide-[#E8EEF6]">
                {active.map(({ order, number }) => {
                    const isUpdating = pendingOrderIds.has(order.id)
                    const next = nextStatus(order.status)
                    const roundMeta = statusMeta[order.status]
                    const fresh = recentOrderIds.includes(order.id)
                    return (
                        <section
                            key={order.id}
                            data-cy="table-account-round"
                            data-order-status={order.status}
                            data-order-number={order.orderNumber}
                            aria-label={`Ronda ${number}, pedido #${pad(order)}`}
                            className={`px-4 py-3.5 ${order.status === 'PENDING_APPROVAL' ? 'bg-[#FFFBF6]' : ''}`}
                        >
                            <div className="flex items-start justify-between gap-3">
                                <button
                                    type="button"
                                    onClick={() => onOpenOrder(order.id)}
                                    className="min-w-0 text-left outline-none focus-visible:ring-2 focus-visible:ring-[#1D5BFF] focus-visible:ring-offset-2"
                                >
                                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                        <span className="font-display text-base font-bold tracking-[-.02em] text-[#12234A]">
                                            Ronda {number}
                                        </span>
                                        <span className="text-xs font-semibold text-[#71819A]">
                                            #{pad(order)} ·{' '}
                                            {formatBusinessTime(order.createdAt, timezone)}
                                        </span>
                                        {fresh && (
                                            <span className="rounded-full bg-[#2451C5] px-2 py-0.5 text-[10px] font-bold text-white">
                                                Nueva
                                            </span>
                                        )}
                                    </span>
                                </button>
                                <span
                                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-bold ${roundMeta.badge}`}
                                >
                                    <span className={`size-1.5 rounded-full ${roundMeta.dot}`} />
                                    {roundMeta.label}
                                </span>
                            </div>

                            <ul className="mt-2.5 space-y-1.5 text-sm text-[#243556]">
                                {order.items.map((item, index) => (
                                    <li key={item.id ?? `${item.productId}-${index}`}>
                                        <span className="mr-1.5 text-xs font-semibold text-[#71819A]">
                                            {item.quantity}×
                                        </span>
                                        <span className="font-bold">
                                            {item.productName ?? item.name ?? item.productId}
                                        </span>
                                        {removedIngredientsLabel(item.removedIngredients) && (
                                            <span className="block pl-6 text-xs font-semibold text-[#B42318]">
                                                {removedIngredientsLabel(item.removedIngredients)}
                                            </span>
                                        )}
                                        {groupOrderOptions(item.options).map((group) => (
                                            <span
                                                key={group.name}
                                                className="block pl-6 text-xs text-[#71819A]"
                                            >
                                                <span className="font-semibold text-[#53647D]">
                                                    {group.name}:{' '}
                                                </span>
                                                {group.options
                                                    .map(
                                                        (option) =>
                                                            `${option.name}${option.quantity > 1 ? ` × ${option.quantity}` : ''}`,
                                                    )
                                                    .join(', ')}
                                            </span>
                                        ))}
                                    </li>
                                ))}
                            </ul>
                            {order.notes?.trim() && (
                                <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-[#FFF8E8] px-2.5 py-1.5 text-xs font-semibold text-[#7A5200]">
                                    <StickyNote className="mt-0.5 size-3.5 shrink-0" />
                                    <span className="min-w-0 break-words">{order.notes}</span>
                                </p>
                            )}

                            {order.status === 'PENDING_APPROVAL' ? (
                                <div className="mt-3 space-y-2">
                                    <p
                                        data-cy="order-awaiting-approval"
                                        className="text-xs font-semibold text-[#9A4A05]"
                                    >
                                        Pedido desde el QR de la mesa. No llega a cocina hasta que
                                        lo aceptes.
                                    </p>
                                    <TableOrderDecision
                                        orderId={order.id}
                                        orderNumber={order.orderNumber}
                                        layout="wide"
                                    />
                                </div>
                            ) : (
                                <div className="mt-3 flex items-center justify-between gap-3">
                                    <strong className="font-display text-base font-bold text-[#12234A]">
                                        {formatMoney(order.total, currency)}
                                    </strong>
                                    <div className="flex items-center gap-2">
                                        {next && (
                                            <button
                                                type="button"
                                                disabled={isUpdating}
                                                onClick={() => onStatusChange(order.id, next)}
                                                className={`inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3 text-xs font-bold transition hover:-translate-y-0.5 focus:outline-none focus:ring-2 focus:ring-[#1D5BFF]/30 disabled:cursor-wait disabled:opacity-60 ${roundMeta.button}`}
                                            >
                                                {isUpdating ? (
                                                    <LoaderCircle className="size-3.5 animate-spin" />
                                                ) : (
                                                    <ChefHat className="size-3.5" />
                                                )}
                                                {isUpdating
                                                    ? 'Actualizando…'
                                                    : roundMeta.actionLabel}
                                            </button>
                                        )}
                                        <button
                                            data-tooltip="Cancela este pedido"
                                            type="button"
                                            disabled={isUpdating}
                                            onClick={() => setConfirmingCancelId(order.id)}
                                            className="grid size-10 place-items-center rounded-xl border border-[#F3C2BD] text-[#B42318] transition hover:bg-[#FFF3F1] focus:outline-none focus:ring-2 focus:ring-[#B42318]/20 disabled:cursor-wait disabled:opacity-50"
                                            aria-label={`Cancelar pedido #${order.orderNumber}`}
                                            title="Cancelar pedido"
                                        >
                                            <X className="size-4" />
                                        </button>
                                    </div>
                                </div>
                            )}

                            {confirmingCancelId === order.id && (
                                <div className="mt-3" data-cy="order-cancel-confirm">
                                    <Confirm
                                        text={`¿Cancelar la ronda ${number} (pedido #${pad(order)})? Ya no suma a la cuenta de la mesa ${session.tableNumber}.`}
                                        confirmLabel="Sí, cancelar ronda"
                                        confirmCy="order-cancel-confirm-yes"
                                        onConfirm={() => {
                                            setConfirmingCancelId(null)
                                            onStatusChange(order.id, 'CANCELLED')
                                        }}
                                        onCancel={() => setConfirmingCancelId(null)}
                                        busy={isUpdating}
                                        buttonSize="min-h-10 px-3 text-xs"
                                        tone="danger"
                                    />
                                </div>
                            )}
                            {errorOrderId === order.id && errorMessage && (
                                <p
                                    role="alert"
                                    className="mt-3 rounded-lg bg-[#FFF4F2] px-3 py-2 text-xs font-medium text-[#B42318]"
                                >
                                    {errorMessage}
                                </p>
                            )}
                        </section>
                    )
                })}

                {[...ready, ...discarded].map(({ order, number }) => {
                    const done = order.status === 'READY'
                    const roundMeta = statusMeta[order.status]
                    return (
                        <button
                            key={order.id}
                            type="button"
                            data-cy="table-account-round"
                            data-order-status={order.status}
                            data-order-number={order.orderNumber}
                            onClick={() => onOpenOrder(order.id)}
                            aria-label={`Ronda ${number}, pedido #${pad(order)}, ${roundMeta.label}. Ver detalle`}
                            className={`block w-full px-4 py-2.5 text-left outline-none transition hover:bg-[#F7F9FC] focus-visible:bg-[#F7F9FC] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1D5BFF] ${done ? '' : 'opacity-70'}`}
                        >
                            <span className="flex items-center justify-between gap-3">
                                <span className="text-sm font-bold text-[#53647D]">
                                    Ronda {number}{' '}
                                    <span className="text-xs font-semibold text-[#8996A9]">
                                        #{pad(order)} ·{' '}
                                        {formatBusinessTime(order.createdAt, timezone)}
                                    </span>
                                </span>
                                <span
                                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-bold ${roundMeta.badge}`}
                                >
                                    <span className={`size-1.5 rounded-full ${roundMeta.dot}`} />
                                    {roundMeta.label}
                                </span>
                            </span>
                            <span
                                className={`mt-1 block truncate text-xs text-[#71819A] ${done ? '' : 'line-through'}`}
                            >
                                {order.items
                                    .map(
                                        (item) =>
                                            `${item.quantity}× ${item.productName ?? item.name ?? item.productId}`,
                                    )
                                    .join(', ')}
                            </span>
                            {order.status === 'REJECTED' && (
                                <span
                                    data-cy="order-rejected-reason"
                                    className="mt-1 block text-xs text-[#53647D]"
                                >
                                    <span className="font-bold">Rechazado.</span>{' '}
                                    {order.rejectedReason
                                        ? `Motivo: ${order.rejectedReason}`
                                        : 'Sin motivo.'}
                                </span>
                            )}
                            {order.status === 'CANCELLED' && order.cancelledReason && (
                                <span
                                    data-cy="order-cancelled-reason"
                                    className="mt-1 block text-xs text-[#53647D]"
                                >
                                    Motivo: {order.cancelledReason}
                                </span>
                            )}
                        </button>
                    )
                })}
            </div>

            <footer className="flex items-center justify-between gap-3 bg-[#F1F5F8] px-4 py-3">
                <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#53647D]">
                        Cuenta · {rounds.length} {rounds.length === 1 ? 'ronda' : 'rondas'}
                    </p>
                    <strong
                        data-cy="table-account-total"
                        className="font-display text-xl font-bold tracking-[-.03em] text-[#12234A]"
                    >
                        {formatMoney(accountTotal, currency)}
                    </strong>
                </div>
                <Link
                    href={`/dashboard/tables/${session.tableId}`}
                    prefetch={false}
                    data-cy="table-account-link"
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[#C9D7EA] bg-white px-3 text-xs font-bold text-[#243556] transition hover:border-[#9EB3D8] focus:outline-none focus:ring-2 focus:ring-[#1D5BFF]/20"
                >
                    Ver cuenta
                    <ArrowRight className="size-3.5 text-[#2451C5]" aria-hidden="true" />
                </Link>
            </footer>
        </article>
    )
}
