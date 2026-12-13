'use client'

import { useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, Clock3 } from 'lucide-react'
import { formatMoney } from '../dashboard-data/formatters'
import { useTableDaySummary } from './useTables'
import type { TableDayAccount } from './tablesApi'

const DAY_MS = 86_400_000

/** AAAA-MM-DD ± días, sin pasar por la zona horaria del navegador. */
function shiftDay(date: string, days: number) {
    return new Date(Date.parse(`${date}T12:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10)
}

function dayLabel(date: string) {
    return new Intl.DateTimeFormat('es-MX', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        timeZone: 'UTC',
    }).format(new Date(`${date}T12:00:00Z`))
}

function clock(value: string, timezone: string) {
    return new Intl.DateTimeFormat('es-MX', {
        hour: 'numeric',
        minute: '2-digit',
        timeZone: timezone,
    }).format(new Date(value))
}

/** El día calendario (AAAA-MM-DD) de un instante, en la zona del restaurante. */
function localDay(value: string, timezone: string) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(new Date(value))
}

function duration(from: string, to: string) {
    const minutes = Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 60_000))
    const hours = Math.floor(minutes / 60)
    const rest = minutes % 60
    if (hours === 0) return `${rest} min`
    return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

function plural(count: number, one: string, many: string) {
    return `${count} ${count === 1 ? one : many}`
}

function shortDayLabel(date: string) {
    return new Intl.DateTimeFormat('es-MX', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        timeZone: 'UTC',
    }).format(new Date(`${date}T12:00:00Z`))
}

/**
 * "Resumen del día" de una mesa: cuántas veces estuvo ocupada, cuánto se cobró y, de cada
 * cuenta, a qué hora abrió y a qué hora se cerró. Por defecto es hoy (00:00 a 23:59 de la
 * hora del restaurante); las flechas muestran días anteriores. Empieza plegado en una sola
 * fila discreta (veces y cobrado); el detalle se abre a petición.
 */
export function TableDaySummary({ tableId }: { tableId: string }) {
    const [date, setDate] = useState<string | undefined>(undefined)
    const [expanded, setExpanded] = useState(false)
    const query = useTableDaySummary(tableId, date)
    const summary = query.data
    const contentId = `table-day-content-${tableId}`

    return (
        <section
            aria-labelledby="table-day-title"
            data-testid="table-day-summary"
            className="border-t border-[#E3EAF4] pt-4"
        >
            <button
                type="button"
                data-testid="table-day-toggle"
                aria-expanded={expanded}
                aria-controls={contentId}
                onClick={() => setExpanded((current) => !current)}
                className="flex w-full items-center gap-3 rounded-xl px-1 py-2 text-left transition hover:bg-white/70"
            >
                <span
                    id="table-day-title"
                    className="shrink-0 text-xs font-bold uppercase tracking-[.12em] text-[#8996A9]"
                >
                    Resumen del día
                </span>
                <span
                    data-testid="table-day-compact"
                    className="min-w-0 flex-1 truncate text-sm text-[#65738A]"
                >
                    {summary ? (
                        <>
                            {summary.isToday ? 'Hoy' : shortDayLabel(summary.date)} ·{' '}
                            {plural(summary.accountsCount, 'vez', 'veces')} ·{' '}
                            <span className="font-semibold text-[#53647D]">
                                {formatMoney(summary.revenue, 'MXN')}
                            </span>{' '}
                            cobrado
                        </>
                    ) : query.isError ? (
                        'No disponible'
                    ) : (
                        '…'
                    )}
                </span>
                <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-[#2451C5]">
                    <span className="hidden sm:inline">{expanded ? 'Ocultar' : 'Ver detalle'}</span>
                    <ChevronDown
                        className={`size-4 transition-transform ${expanded ? 'rotate-180' : ''}`}
                        aria-hidden="true"
                    />
                </span>
            </button>

            {expanded && (
                <div id={contentId} className="pedilo-reveal mt-3 space-y-3">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                        <p className="text-sm text-[#65738A]">
                            De las 00:00 a las 23:59. Cada cuenta cuenta en el día en que abrió.
                        </p>
                        <div
                            className="flex items-center justify-between gap-1 rounded-xl border border-[#C9D7EA] bg-white p-1 sm:justify-start"
                            role="group"
                            aria-label="Cambiar de día"
                        >
                            <button
                                data-tooltip="Muestra el resumen del día anterior"
                                type="button"
                                data-testid="table-day-prev"
                                disabled={!summary}
                                onClick={() => summary && setDate(shiftDay(summary.date, -1))}
                                aria-label="Día anterior"
                                className="grid size-10 place-items-center rounded-lg text-[#243556] transition hover:bg-[#F3F6FB] disabled:opacity-40"
                            >
                                <ChevronLeft className="size-4" />
                            </button>
                            <p
                                data-testid="table-day-label"
                                aria-live="polite"
                                className="min-w-0 px-2 text-center text-sm font-bold text-[#10224A] sm:min-w-44"
                            >
                                {summary ? (
                                    <>
                                        {summary.isToday && (
                                            <span className="mr-1.5 rounded-md bg-[#EAF0FF] px-1.5 py-0.5 text-[11px] normal-case text-[#1E40AF]">
                                                Hoy
                                            </span>
                                        )}
                                        <span className="first-letter:uppercase">
                                            {dayLabel(summary.date)}
                                        </span>
                                    </>
                                ) : (
                                    '…'
                                )}
                            </p>
                            <button
                                data-tooltip="Muestra el resumen del día siguiente"
                                type="button"
                                data-testid="table-day-next"
                                disabled={!summary || summary.isToday}
                                onClick={() => summary && setDate(shiftDay(summary.date, 1))}
                                aria-label="Día siguiente"
                                className="grid size-10 place-items-center rounded-lg text-[#243556] transition hover:bg-[#F3F6FB] disabled:opacity-40"
                            >
                                <ChevronRight className="size-4" />
                            </button>
                        </div>
                    </div>

                    {query.isError && !summary ? (
                        <div
                            role="alert"
                            className="rounded-2xl border border-[#F3C7C3] bg-[#FFF7F6] p-4 text-sm text-[#B42318]"
                        >
                            No pudimos cargar el resumen del día.{' '}
                            <button
                                type="button"
                                className="font-bold underline"
                                onClick={() => void query.refetch()}
                            >
                                Reintentar
                            </button>
                        </div>
                    ) : !summary ? (
                        <div
                            className="h-40 animate-pulse rounded-2xl bg-[#E4ECF6]"
                            aria-busy="true"
                        />
                    ) : (
                        <>
                            <div
                                className={`grid rounded-2xl border border-[#DCE5F3] bg-white ${query.isFetching ? 'opacity-90' : ''} ${summary.openTotal > 0 || summary.accounts.some((account) => account.open) ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2'}`}
                            >
                                <Stat
                                    label="Veces ocupada"
                                    value={String(summary.accountsCount)}
                                    testId="table-day-count"
                                    className="border-r border-[#E8EEF6]"
                                />
                                <Stat
                                    label="Dinero cobrado"
                                    value={formatMoney(summary.revenue, 'MXN')}
                                    testId="table-day-revenue"
                                    strong
                                />
                                {summary.accounts.some((account) => account.open) && (
                                    <Stat
                                        label="En curso"
                                        hint="Cuenta abierta, sin cobrar"
                                        value={formatMoney(summary.openTotal, 'MXN')}
                                        testId="table-day-open-total"
                                        className="col-span-2 border-t border-[#E8EEF6] sm:col-span-1 sm:border-l sm:border-t-0"
                                    />
                                )}
                            </div>

                            {summary.accounts.length === 0 ? (
                                <p
                                    data-testid="table-day-empty"
                                    className="rounded-2xl border border-dashed border-[#C9D7EA] bg-white px-4 py-6 text-center text-sm text-[#65738A]"
                                >
                                    {summary.isToday
                                        ? 'Esta mesa todavía no se ha ocupado hoy.'
                                        : 'Esta mesa no se ocupó este día.'}
                                </p>
                            ) : (
                                <ul className="space-y-2" aria-label="Cuentas del día">
                                    {summary.accounts.map((account, index) => (
                                        <AccountRow
                                            key={account.id}
                                            account={account}
                                            number={index + 1}
                                            date={summary.date}
                                            timezone={summary.timezone}
                                        />
                                    ))}
                                </ul>
                            )}
                        </>
                    )}
                </div>
            )}
        </section>
    )
}

function Stat({
    label,
    hint,
    value,
    testId,
    strong,
    className = '',
}: {
    label: string
    hint?: string
    value: string
    testId: string
    strong?: boolean
    className?: string
}) {
    return (
        <div className={`min-w-0 px-4 py-4 sm:px-5 ${className}`}>
            <p className="text-xs font-semibold text-[#65738A]">{label}</p>
            <p
                data-testid={testId}
                className={`mt-1 truncate font-display font-bold tracking-[-.03em] text-[#10224A] ${strong ? 'text-2xl' : 'text-xl'}`}
            >
                {value}
            </p>
            {hint && <p className="mt-0.5 text-[11px] text-[#8996A9]">{hint}</p>}
        </div>
    )
}

function AccountRow({
    account,
    number,
    date,
    timezone,
}: {
    account: TableDayAccount
    number: number
    date: string
    timezone: string
}) {
    const opened = clock(account.openedAt, timezone)
    const closedNextDay = account.closedAt !== null && localDay(account.closedAt, timezone) !== date
    const note = account.mergedIntoTableNumber
        ? `Se unió a la cuenta de la mesa ${account.mergedIntoTableNumber}`
        : account.movedFromTableNumber
          ? `Llegó de la mesa ${account.movedFromTableNumber}`
          : null

    return (
        <li
            data-testid="table-day-account"
            data-account-open={account.open}
            className="flex items-start justify-between gap-3 rounded-2xl border border-[#DCE5F3] bg-white px-4 py-3"
        >
            <div className="min-w-0">
                <p className="text-xs font-semibold text-[#8996A9]">Cuenta {number}</p>
                <p
                    data-testid="table-day-account-range"
                    className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-bold text-[#10224A]"
                >
                    <Clock3 className="size-4 shrink-0 text-[#8996A9]" aria-hidden="true" />
                    <span>{opened}</span>
                    <span aria-hidden="true">→</span>
                    <span className="sr-only">hasta</span>
                    {account.closedAt ? (
                        <span>
                            {clock(account.closedAt, timezone)}
                            {closedNextDay && (
                                <span className="ml-1 text-xs font-semibold text-[#65738A]">
                                    (día siguiente)
                                </span>
                            )}
                        </span>
                    ) : (
                        <span
                            data-testid="table-day-account-open"
                            className="rounded-md bg-[#EAF0FF] px-1.5 py-0.5 text-xs text-[#1E40AF]"
                        >
                            Abierta
                        </span>
                    )}
                </p>
                <p className="mt-1 text-xs text-[#65738A]">
                    {account.closedAt
                        ? `${duration(account.openedAt, account.closedAt)} ocupada`
                        : 'Sigue ocupada'}
                    {account.closedByName && <> · Cerró {account.closedByName}</>}
                </p>
                {note && <p className="mt-1 text-xs font-semibold text-[#2451C5]">{note}</p>}
            </div>
            <div className="shrink-0 text-right">
                <p
                    data-testid="table-day-account-total"
                    className={`font-display text-lg font-bold tracking-[-.03em] ${account.open ? 'text-[#65738A]' : 'text-[#10224A]'}`}
                >
                    {formatMoney(account.acceptedTotal, 'MXN')}
                </p>
                <p className="text-xs text-[#65738A]">
                    {plural(account.acceptedCount, 'pedido', 'pedidos')}
                    {account.discardedCount > 0 && (
                        <span className="text-[#8996A9]">
                            {' '}
                            · {account.discardedCount} sin cobrar
                        </span>
                    )}
                </p>
            </div>
        </li>
    )
}
