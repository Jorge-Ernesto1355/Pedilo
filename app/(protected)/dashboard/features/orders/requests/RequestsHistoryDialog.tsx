'use client'

import { ChevronDown, LoaderCircle, RotateCw, X } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { useId, useRef, useState } from 'react'
import type { Order, OrderRequestsView } from '@/src/lib/api/order-types'
import { formatMoney } from '../../dashboard-data/formatters'
import { KitchenItem } from '../kitchen/KitchenTicket'
import { useOrders } from '../useOrders'
import {
    formatDateTime,
    FULFILLMENT_LABEL,
    itemCount,
    paymentSummary,
    requestGrandTotal,
    requestOrigin,
} from './requestRules'
import { orderNumberLabel } from './useOrderRequests'
import { useModalFocus } from './useModalFocus'

type HistoryView = Exclude<OrderRequestsView, 'pending'>
const PAGE_SIZE = 20

/** Solicitudes ya respondidas: cuándo llegaron, cuándo se decidió, el motivo y el pedido. */
export function RequestsHistoryDialog({
    timezone,
    currency,
    onClose,
}: {
    timezone: string
    currency: string
    onClose: () => void
}) {
    const reducedMotion = useReducedMotion()
    const ref = useRef<HTMLElement>(null)
    const titleId = useId()
    const [view, setView] = useState<HistoryView>('approved')
    const [pages, setPages] = useState(1)
    useModalFocus(ref, onClose)
    const query = useOrders({ page: 1, limit: PAGE_SIZE * pages, requests: view })
    const orders = query.data?.orders ?? []
    const total = query.data?.total ?? 0

    return (
        <div
            className="fixed inset-0 z-[70] grid items-end bg-[#10224A]/35 sm:place-items-center sm:p-6"
            role="presentation"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget) onClose()
            }}
        >
            <motion.section
                ref={ref}
                tabIndex={-1}
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                data-cy="requests-history"
                initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, ease: 'easeOut' }}
                className="flex max-h-[92svh] w-full flex-col overflow-hidden rounded-t-3xl border border-[#DCE5F3] bg-white outline-none sm:max-h-[min(760px,88svh)] sm:max-w-2xl sm:rounded-3xl"
            >
                <header className="shrink-0 border-b border-[#EEF2F8] px-5 pb-3 pt-5 sm:px-6">
                    <div className="flex items-start justify-between gap-3">
                        <div>
                            <p className="text-xs font-bold uppercase tracking-[.15em] text-[#65738A]">
                                Pedidos de Menú Público
                            </p>
                            <h2
                                id={titleId}
                                className="mt-1 font-display text-2xl font-semibold tracking-[-.04em] text-[#12234A]"
                            >
                                Historial de solicitudes
                            </h2>
                        </div>
                        <button
                            type="button"
                            onClick={onClose}
                            aria-label="Cerrar historial"
                            data-autofocus=""
                            className="grid size-11 shrink-0 place-items-center rounded-xl text-[#8996A9] transition hover:bg-[#F5F8FC] hover:text-[#12234A]"
                        >
                            <X className="size-5" aria-hidden="true" />
                        </button>
                    </div>
                    <div
                        role="tablist"
                        aria-label="Decisión"
                        className="mt-4 flex gap-1 border-b border-transparent"
                    >
                        {(
                            [
                                ['approved', 'Aceptadas'],
                                ['rejected', 'Rechazadas'],
                            ] as const
                        ).map(([value, label]) => (
                            <button
                                key={value}
                                type="button"
                                role="tab"
                                aria-selected={view === value}
                                data-cy={`requests-history-${value}`}
                                onClick={() => {
                                    setView(value)
                                    setPages(1)
                                }}
                                className={`min-h-10 rounded-lg px-3.5 text-sm font-bold transition ${
                                    view === value
                                        ? 'bg-[#12234A] text-white'
                                        : 'text-[#53647D] hover:bg-[#F5F8FC] hover:text-[#12234A]'
                                }`}
                            >
                                {label}
                            </button>
                        ))}
                    </div>
                </header>

                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 sm:px-6">
                    {query.isLoading ? (
                        <div
                            className="grid gap-2"
                            aria-busy="true"
                            aria-label="Cargando historial"
                        >
                            {[0, 1, 2].map((key) => (
                                <div
                                    key={key}
                                    className="h-[72px] animate-pulse rounded-xl bg-[#F1F4F8]"
                                />
                            ))}
                        </div>
                    ) : query.isError && orders.length === 0 ? (
                        <div className="grid justify-items-start gap-3 py-6">
                            <p className="text-[15px] font-semibold text-[#243556]">
                                No pudimos cargar el historial.
                            </p>
                            <button
                                type="button"
                                onClick={() => void query.refetch()}
                                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#DCE5F3] px-4 text-sm font-bold text-[#243556] hover:bg-[#F5F8FC]"
                            >
                                <RotateCw className="size-4" aria-hidden="true" />
                                Reintentar
                            </button>
                        </div>
                    ) : orders.length === 0 ? (
                        <p className="py-10 text-center text-[15px] text-[#65738A]">
                            {view === 'approved'
                                ? 'Todavía no has aceptado solicitudes.'
                                : 'No has rechazado ninguna solicitud.'}
                        </p>
                    ) : (
                        <ul className="grid gap-2">
                            {orders.map((order) => (
                                <HistoryRow
                                    key={order.id}
                                    order={order}
                                    view={view}
                                    timezone={timezone}
                                    currency={currency}
                                />
                            ))}
                        </ul>
                    )}
                    {orders.length > 0 && orders.length < total && (
                        <button
                            type="button"
                            onClick={() => setPages((current) => current + 1)}
                            disabled={query.isFetching}
                            className="mx-auto mt-4 flex min-h-11 items-center gap-2 rounded-xl border border-[#DCE5F3] px-4 text-sm font-bold text-[#243556] hover:bg-[#F5F8FC] disabled:opacity-60"
                        >
                            {query.isFetching && (
                                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                            )}
                            Ver más
                        </button>
                    )}
                </div>
            </motion.section>
        </div>
    )
}

function HistoryRow({
    order,
    view,
    timezone,
    currency,
}: {
    order: Order
    view: HistoryView
    timezone: string
    currency: string
}) {
    const [open, setOpen] = useState(false)
    const panelId = useId()
    const decidedAt = view === 'approved' ? order.approvedAt : order.rejectedAt
    const count = itemCount(order)
    return (
        <li className="rounded-xl border border-[#DCE5F3]">
            <button
                type="button"
                aria-expanded={open}
                aria-controls={panelId}
                onClick={() => setOpen((current) => !current)}
                data-cy="requests-history-row"
                className="grid w-full grid-cols-[1fr_auto] gap-x-3 gap-y-1 px-4 py-3 text-left transition hover:bg-[#F8FAFE]"
            >
                <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                    <span className="font-display text-base font-semibold text-[#12234A]">
                        {orderNumberLabel(order)}
                    </span>
                    <span className="min-w-0 truncate text-[15px] font-semibold text-[#243556]">
                        {order.customerName?.trim() || 'Cliente sin nombre'}
                    </span>
                    <span className="text-xs font-bold text-[#65738A]">{requestOrigin(order)}</span>
                </span>
                <span className="flex items-center gap-2 text-sm font-semibold tabular-nums text-[#243556]">
                    {formatMoney(requestGrandTotal(order), currency)}
                    <ChevronDown
                        className={`size-4 text-[#8996A9] transition ${open ? 'rotate-180' : ''}`}
                        aria-hidden="true"
                    />
                </span>
                <span className="col-span-2 text-[13px] text-[#65738A]">
                    Recibido {formatDateTime(order.createdAt, timezone)} ·{' '}
                    {view === 'approved' ? 'Aceptado' : 'Rechazado'}{' '}
                    {formatDateTime(decidedAt, timezone)}
                </span>
                {view === 'rejected' && (
                    <span className="col-span-2 text-[13px] font-semibold text-[#B42318]">
                        Motivo: {order.rejectedReason || 'Sin motivo registrado'}
                    </span>
                )}
            </button>
            {open && (
                <div id={panelId} className="border-t border-[#EEF2F8] px-4 py-3">
                    <p className="text-[13px] text-[#65738A]">
                        {count === 1 ? '1 producto' : `${count} productos`} ·{' '}
                        {FULFILLMENT_LABEL[order.fulfillmentType]} · {paymentSummary(order).method}
                        {order.customerPhone ? ` · ${order.customerPhone}` : ''}
                    </p>
                    <ul className="mt-2 grid gap-2">
                        {order.items.map((item, index) => (
                            <KitchenItem
                                key={item.id ?? `${item.productId}-${index}`}
                                item={item}
                                compact
                            />
                        ))}
                    </ul>
                    {order.notes && (
                        <p className="mt-2 text-sm text-[#7A3A04]">Nota: {order.notes}</p>
                    )}
                </div>
            )}
        </li>
    )
}
