'use client'

import { useState } from 'react'
import { ChevronDown, History, RefreshCw } from 'lucide-react'
import type { OrderStatus } from '@/src/lib/api/order-types'
import { useOrders } from '../orders/useOrders'
import { formatBusinessTime, formatMoney } from '../dashboard-data/formatters'
import { TABLE_TIMEZONE, TableOrderRow } from './TableOrderRow'
import { usePastTableSessions } from './useTables'
import type { PastTableSession } from './tablesApi'

const CHARGED: OrderStatus[] = ['PENDING', 'PREPARING', 'READY']

function formatDay(value: string) {
    const format = (timeZone?: string) =>
        new Intl.DateTimeFormat('es-MX', {
            weekday: 'short',
            day: 'numeric',
            month: 'short',
            ...(timeZone ? { timeZone } : {}),
        }).format(new Date(value))
    try {
        return format(TABLE_TIMEZONE)
    } catch {
        return format()
    }
}

function plural(count: number, one: string, many: string) {
    return `${count} ${count === 1 ? one : many}`
}

/**
 * "Cuentas anteriores" de la mesa. No carga nada hasta que el mesero la abre; cada cuenta
 * carga sus pedidos solo al tocarla.
 */
export function TableSessionHistory({ tableId }: { tableId: string }) {
    const [open, setOpen] = useState(false)
    const history = usePastTableSessions(tableId, open)
    const sessions = history.data?.pages.flatMap((page) => page.sessions) ?? []

    return (
        <section
            aria-labelledby="table-history-title"
            data-testid="table-history"
            className="space-y-3 border-t border-[#E3EAF4] pt-6"
        >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <h2
                        id="table-history-title"
                        className="text-sm font-bold uppercase tracking-[.12em] text-[#53647D]"
                    >
                        Cuentas anteriores
                    </h2>
                    <p className="mt-1 text-sm text-[#65738A]">
                        Las cuentas que ya se cerraron en esta mesa, de la más reciente a la más
                        vieja.
                    </p>
                </div>
                <button
                    type="button"
                    data-testid="table-history-toggle"
                    aria-expanded={open}
                    aria-controls="table-history-list"
                    onClick={() => setOpen((value) => !value)}
                    className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl border border-[#C9D7EA] bg-white px-4 text-sm font-bold text-[#243556] transition hover:border-[#9EB3D8]"
                >
                    <History className="size-4 text-[#2451C5]" />
                    {open ? 'Ocultar cuentas anteriores' : 'Ver cuentas anteriores'}
                </button>
            </div>

            {open && (
                <div id="table-history-list" className="space-y-3">
                    {history.isLoading ? (
                        <div className="space-y-2" aria-busy="true" aria-label="Cargando cuentas">
                            {Array.from({ length: 3 }, (_, index) => (
                                <div
                                    key={index}
                                    className="h-[72px] animate-pulse rounded-2xl bg-[#E4ECF6]"
                                />
                            ))}
                        </div>
                    ) : history.isError ? (
                        <div
                            role="alert"
                            className="rounded-2xl border border-[#F3C7C3] bg-[#FFF7F6] p-4 text-sm text-[#B42318]"
                        >
                            No pudimos cargar las cuentas anteriores.{' '}
                            <button
                                type="button"
                                className="font-bold underline"
                                onClick={() => void history.refetch()}
                            >
                                Reintentar
                            </button>
                        </div>
                    ) : sessions.length === 0 ? (
                        <p
                            data-testid="table-history-empty"
                            className="rounded-2xl border border-dashed border-[#C9D7EA] bg-white px-4 py-6 text-center text-sm text-[#65738A]"
                        >
                            Esta mesa todavía no tiene cuentas cerradas.
                        </p>
                    ) : (
                        <ul className="space-y-2">
                            {sessions.map((session) => (
                                <PastSessionItem key={session.id} session={session} />
                            ))}
                        </ul>
                    )}

                    {history.hasNextPage && (
                        <button
                            type="button"
                            data-testid="table-history-more"
                            disabled={history.isFetchingNextPage}
                            onClick={() => void history.fetchNextPage()}
                            className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-[#C9D7EA] bg-white px-4 text-sm font-bold text-[#243556] transition hover:border-[#9EB3D8] disabled:opacity-60"
                        >
                            {history.isFetchingNextPage ? (
                                <>
                                    <RefreshCw className="size-4 animate-spin" /> Cargando…
                                </>
                            ) : (
                                'Cargar más cuentas'
                            )}
                        </button>
                    )}
                    {history.isFetchNextPageError && (
                        <p role="alert" className="text-sm text-[#B42318]">
                            No pudimos cargar más cuentas. Intenta de nuevo.
                        </p>
                    )}
                </div>
            )}
        </section>
    )
}

function PastSessionItem({ session }: { session: PastTableSession }) {
    const [expanded, setExpanded] = useState(false)
    const panelId = `past-session-${session.id}`
    const note = session.mergedIntoTableNumber
        ? `Se unió a la cuenta de la mesa ${session.mergedIntoTableNumber}`
        : session.movedFromTableNumber
          ? `Llegó de la mesa ${session.movedFromTableNumber}`
          : null

    return (
        <li
            data-testid="table-history-session"
            className="overflow-hidden rounded-2xl border border-[#DCE5F3] bg-white"
        >
            <button
                type="button"
                data-testid="table-history-session-toggle"
                aria-expanded={expanded}
                aria-controls={panelId}
                onClick={() => setExpanded((value) => !value)}
                className="flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-[#F8FAFD]"
            >
                <div className="min-w-0 flex-1">
                    <p className="font-bold text-[#10224A] first-letter:uppercase">
                        {formatDay(session.closedAt)}
                    </p>
                    <p className="mt-0.5 text-xs text-[#65738A]">
                        {formatBusinessTime(session.openedAt, TABLE_TIMEZONE)} –{' '}
                        {formatBusinessTime(session.closedAt, TABLE_TIMEZONE)}
                        {session.closedByName && <> · Cerró {session.closedByName}</>}
                    </p>
                    {note && (
                        <p
                            data-testid="table-history-note"
                            className="mt-1 text-xs font-semibold text-[#2451C5]"
                        >
                            {note}
                        </p>
                    )}
                </div>
                <div className="shrink-0 text-right">
                    <p
                        data-testid="table-history-total"
                        className="font-display text-lg font-bold tracking-[-.03em] text-[#10224A]"
                    >
                        {formatMoney(session.acceptedTotal, 'MXN')}
                    </p>
                    <p className="text-xs text-[#65738A]">
                        {plural(session.acceptedCount, 'pedido', 'pedidos')}
                        {session.discardedCount > 0 && (
                            <span className="text-[#8996A9]">
                                {' '}
                                · {session.discardedCount} sin cobrar
                            </span>
                        )}
                    </p>
                </div>
                <ChevronDown
                    aria-hidden="true"
                    className={`size-4 shrink-0 text-[#8996A9] transition-transform ${expanded ? 'rotate-180' : ''}`}
                />
            </button>
            {expanded && (
                <div id={panelId} className="border-t border-[#E8EEF6] bg-[#F8FAFD] p-3">
                    <PastSessionOrders session={session} />
                </div>
            )}
        </li>
    )
}

function PastSessionOrders({ session }: { session: PastTableSession }) {
    const orders = useOrders({ page: 1, limit: 100, tableSessionId: session.id })

    if (orders.isLoading)
        return (
            <div
                className="grid gap-3 md:grid-cols-2"
                aria-busy="true"
                aria-label="Cargando pedidos"
            >
                {Array.from({ length: 2 }, (_, index) => (
                    <div key={index} className="h-28 animate-pulse rounded-2xl bg-[#E4ECF6]" />
                ))}
            </div>
        )
    if (orders.isError)
        return (
            <p role="alert" className="text-sm text-[#B42318]">
                No pudimos cargar los pedidos de esta cuenta.{' '}
                <button
                    type="button"
                    className="font-bold underline"
                    onClick={() => void orders.refetch()}
                >
                    Reintentar
                </button>
            </p>
        )

    const list = orders.data?.orders ?? []
    if (list.length === 0)
        return (
            <p data-testid="table-history-no-orders" className="px-1 py-2 text-sm text-[#65738A]">
                {session.mergedIntoTableNumber
                    ? `Sus pedidos pasaron a la mesa ${session.mergedIntoTableNumber} al unir las cuentas.`
                    : 'Esta cuenta se cerró sin pedidos.'}
            </p>
        )

    // Primero lo que se cobró y después lo rechazado o cancelado.
    const charged = list.filter((order) => CHARGED.includes(order.status))
    const discarded = list.filter((order) => !CHARGED.includes(order.status))
    return (
        <div className="grid gap-3 md:grid-cols-2" data-testid="table-history-orders">
            {charged.map((order) => (
                <TableOrderRow key={order.id} order={order} />
            ))}
            {discarded.map((order) => (
                <TableOrderRow key={order.id} order={order} muted />
            ))}
        </div>
    )
}
