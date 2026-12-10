'use client'

import { useState } from 'react'
import { Check, CheckCircle2, MessageCircle, MessageSquareText, Star } from 'lucide-react'
import { DashboardCardError } from '../../components/DashboardCardError'
import { customerWhatsAppUrl } from '../orders/delivery/deliveryDispatch'
import { isFailing } from '@/src/lib/retry/queryFailure'
import { FEEDBACK_ISSUE_LABEL } from '@/app/menu/[slug]/features/public-menu/orderFeedback'
import type { FeedbackEntry, FeedbackPeriod, FeedbackSummary } from './customerFeedbackApi'
import { useFeedbackList, useFeedbackSummary, useResolveFeedback } from './useCustomerFeedback'

const PERIOD_LABEL: Record<FeedbackPeriod, string> = {
    today: 'hoy',
    '7d': 'en los últimos 7 días',
    '30d': 'en los últimos 30 días',
    thisMonth: 'este mes',
}

/** Cuántas opiniones por atender se ven antes de "Ver todas". */
const VISIBLE_PENDING = 3

/**
 * Opiniones privadas de los clientes del menú: lo que Google Maps no dice. Cada una viene con
 * su pedido y el teléfono del cliente, así que una mala experiencia se arregla por WhatsApp
 * antes de que termine en una reseña pública.
 */
export function CustomerFeedbackCard({
    period,
    enabled = true,
}: {
    period: FeedbackPeriod
    enabled?: boolean
}) {
    const summary = useFeedbackSummary(period, enabled)
    const pending = useFeedbackList('attention', period, enabled)
    const failed = isFailing(summary) || isFailing(pending)

    return (
        <section
            className="min-w-0 rounded-2xl border border-[#DCE5F3] bg-white p-4 shadow-[0_8px_22px_rgb(20_48_105_/_0.055)] sm:p-5"
            aria-labelledby="customer-feedback-title"
            aria-busy={summary.isFetching || pending.isFetching}
        >
            <header className="flex min-w-0 items-center gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#FFF7E6] text-[#9A6A00]">
                    <MessageSquareText className="size-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                    <p className="text-[10px] font-semibold uppercase tracking-[.14em] text-[#9A6A00]">
                        Opiniones privadas
                    </p>
                    <h2
                        id="customer-feedback-title"
                        className="mt-0.5 truncate font-display text-base tracking-[-.03em] text-[#12234A] sm:text-lg"
                    >
                        Lo que dicen tus clientes
                    </h2>
                </div>
            </header>

            {failed ? (
                <div className="mt-4">
                    <DashboardCardError
                        scene="customers"
                        title="No pudimos cargar las opiniones"
                        description="Las demás métricas siguen funcionando."
                        onRetry={() => Promise.all([summary.refetch(), pending.refetch()])}
                    />
                </div>
            ) : !summary.data || !pending.data ? (
                <LoadingState />
            ) : summary.data.count === 0 && pending.data.length === 0 ? (
                <EmptyState period={period} />
            ) : (
                <div className="mt-4 space-y-5">
                    <ScoreRow summary={summary.data} period={period} />
                    {summary.data.issues.length > 0 && <TopIssues summary={summary.data} />}
                    <PendingList entries={pending.data} total={summary.data.needs_attention} />
                </div>
            )}
        </section>
    )
}

function LoadingState() {
    return (
        <div className="mt-4 space-y-4" aria-label="Cargando opiniones">
            <div className="h-20 animate-pulse rounded-xl bg-[#F3F6FA]" />
            <div className="h-28 animate-pulse rounded-xl bg-[#F3F6FA]" />
        </div>
    )
}

function EmptyState({ period }: { period: FeedbackPeriod }) {
    return (
        <div className="mt-4 rounded-xl border border-dashed border-[#DCE5F3] bg-[#FBFCFE] p-5">
            <p className="text-sm font-semibold text-[#243556]">
                Sin opiniones {PERIOD_LABEL[period]}
            </p>
            <p className="mt-1.5 text-sm leading-6 text-[#65738A]">
                Cuando un pedido del menú esté listo, tu cliente puede calificarlo desde su
                celular. Aquí verás quién quedó inconforme y por qué, con su pedido y su
                WhatsApp, antes de que lo publique en Google.
            </p>
        </div>
    )
}

function Stars({ rating, size = 'size-3.5' }: { rating: number; size?: string }) {
    return (
        <span
            className="inline-flex items-center gap-0.5"
            role="img"
            aria-label={`${rating} de 5 estrellas`}
        >
            {[1, 2, 3, 4, 5].map((value) => (
                <Star
                    key={value}
                    className={`${size} ${value <= rating ? 'fill-[#E9B949] text-[#E9B949]' : 'fill-[#E6EBF3] text-[#E6EBF3]'}`}
                    aria-hidden="true"
                />
            ))}
        </span>
    )
}

function ScoreRow({ summary, period }: { summary: FeedbackSummary; period: FeedbackPeriod }) {
    const max = Math.max(...summary.distribution, 1)
    const delta =
        summary.average !== null && summary.previous.average !== null
            ? Math.round((summary.average - summary.previous.average) * 10) / 10
            : null

    return (
        <div className="grid gap-4 sm:grid-cols-[auto_1fr] sm:items-center sm:gap-6">
            <div>
                <div className="flex items-baseline gap-2">
                    <span className="font-display text-4xl tracking-[-.06em] text-[#12234A]">
                        {summary.average !== null ? formatAverage(summary.average) : '—'}
                    </span>
                    <span className="text-xs text-[#8996A9]">/ 5</span>
                </div>
                <p className="mt-1 text-xs text-[#65738A]">
                    {summary.count === 1 ? '1 opinión' : `${summary.count} opiniones`}{' '}
                    {PERIOD_LABEL[period]}
                </p>
                {delta !== null && delta !== 0 && (
                    <p
                        className={`mt-0.5 text-[11px] font-semibold ${delta > 0 ? 'text-[#23814C]' : 'text-[#B54747]'}`}
                    >
                        {delta > 0 ? '+' : ''}
                        {formatAverage(delta)} vs. periodo anterior
                    </p>
                )}
            </div>
            <ul className="space-y-1" aria-label="Opiniones por estrellas">
                {[5, 4, 3, 2, 1].map((stars) => {
                    const count = summary.distribution[stars - 1] ?? 0
                    return (
                        <li key={stars} className="flex items-center gap-2 text-[11px]">
                            <span className="w-3 text-right font-semibold text-[#53627A]">
                                {stars}
                            </span>
                            <Star
                                className="size-3 fill-[#E9B949] text-[#E9B949]"
                                aria-hidden="true"
                            />
                            <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-[#EEF2F8]">
                                <span
                                    className={`block h-full rounded-full ${stars <= 3 ? 'bg-[#D9A35A]' : 'bg-[#E9B949]'}`}
                                    style={{ width: `${(count / max) * 100}%` }}
                                />
                            </span>
                            <span className="w-5 text-right tabular-nums text-[#65738A]">
                                {count}
                                <span className="sr-only">
                                    {' '}
                                    {count === 1 ? 'opinión' : 'opiniones'} de {stars}{' '}
                                    {stars === 1 ? 'estrella' : 'estrellas'}
                                </span>
                            </span>
                        </li>
                    )
                })}
            </ul>
        </div>
    )
}

function TopIssues({ summary }: { summary: FeedbackSummary }) {
    const top = summary.issues.slice(0, 3)
    return (
        <div>
            <h3 className="text-xs font-semibold text-[#243556]">Lo que más mencionan</h3>
            <ul className="mt-2 flex flex-wrap gap-2">
                {top.map(({ issue, count }) => (
                    <li
                        key={issue}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#F0DDBE] bg-[#FFFAF2] px-2.5 py-1.5 text-xs font-semibold text-[#7A4E0B]"
                    >
                        {FEEDBACK_ISSUE_LABEL[issue]}
                        <span className="tabular-nums text-[#A07A3D]">{count}</span>
                    </li>
                ))}
            </ul>
        </div>
    )
}

function PendingList({ entries, total }: { entries: FeedbackEntry[]; total: number }) {
    const [expanded, setExpanded] = useState(false)
    if (entries.length === 0) {
        return (
            <p className="flex items-center gap-2 rounded-xl bg-[#F1FAF4] px-3.5 py-3 text-sm font-semibold text-[#23814C]">
                <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                Nadie quedó inconforme sin respuesta.
            </p>
        )
    }
    const visible = expanded ? entries : entries.slice(0, VISIBLE_PENDING)
    return (
        <div>
            <h3 className="text-xs font-semibold text-[#243556]">
                Por atender <span className="tabular-nums text-[#B54747]">({total})</span>
            </h3>
            <p className="mt-0.5 text-[11px] text-[#7A879A]">
                Calificaciones de 1 a 3 estrellas. Escríbeles antes de que lo publiquen.
            </p>
            <ul className="mt-3 space-y-2.5">
                {visible.map((entry) => (
                    <PendingItem key={entry.id} entry={entry} />
                ))}
            </ul>
            {entries.length > VISIBLE_PENDING && (
                <button
                    type="button"
                    onClick={() => setExpanded((value) => !value)}
                    aria-expanded={expanded}
                    className="mt-2 min-h-9 text-xs font-bold text-[#2451C5] hover:underline"
                >
                    {expanded ? 'Ver menos' : `Ver todas (${entries.length})`}
                </button>
            )}
        </div>
    )
}

function PendingItem({ entry }: { entry: FeedbackEntry }) {
    const resolve = useResolveFeedback()
    const name = entry.customer.name?.trim() || 'Cliente'
    const orderLabel = `#${String(entry.order.order_number).padStart(3, '0')}`
    const whatsapp = customerWhatsAppUrl(
        entry.customer.phone,
        `Hola ${name}, te escribimos del restaurante por tu pedido ${orderLabel}. Vimos tu opinión y lamentamos que no haya salido como esperabas. ¿Nos cuentas qué pasó para arreglarlo?`,
    )
    const items = entry.order.items.map((item) => `${item.quantity}× ${item.name}`).join(', ')

    return (
        <li className="rounded-xl border border-[#E7ECF4] bg-[#FBFCFE] p-3">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <Stars rating={entry.rating} />
                <span className="text-sm font-bold text-[#12234A]">{name}</span>
                <span className="text-xs text-[#7A879A]">
                    Pedido {orderLabel} · {formatRelative(entry.created_at)}
                </span>
            </div>
            {entry.issues.length > 0 && (
                <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Qué falló">
                    {entry.issues.map((issue) => (
                        <li
                            key={issue}
                            className="rounded-md bg-[#FFF1F0] px-2 py-0.5 text-[11px] font-semibold text-[#B42318]"
                        >
                            {FEEDBACK_ISSUE_LABEL[issue]}
                        </li>
                    ))}
                </ul>
            )}
            {entry.comment && (
                <p className="mt-2 border-l-2 border-[#DCE5F3] pl-2.5 text-sm leading-6 text-[#243556]">
                    {entry.comment}
                </p>
            )}
            {items && <p className="mt-1.5 truncate text-[11px] text-[#7A879A]">{items}</p>}
            <div className="mt-3 flex flex-wrap gap-2">
                {whatsapp && (
                    <a
                        href={whatsapp}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#B8DDC6] bg-[#F3FBF5] px-3 text-xs font-bold text-[#16803D] transition hover:bg-[#EAF8EE]"
                    >
                        <MessageCircle className="size-3.5" aria-hidden="true" />
                        Escribir por WhatsApp
                    </a>
                )}
                <button
                    type="button"
                    onClick={() => resolve.mutate(entry)}
                    disabled={resolve.isPending}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#DCE5F3] bg-white px-3 text-xs font-bold text-[#243556] transition hover:bg-[#F5F8FC] disabled:opacity-60"
                >
                    <Check className="size-3.5" aria-hidden="true" />
                    Ya lo atendí
                </button>
            </div>
        </li>
    )
}

function formatAverage(value: number) {
    return new Intl.NumberFormat('es-MX', {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
    }).format(value)
}

const relative = new Intl.RelativeTimeFormat('es-MX', { numeric: 'auto' })

export function formatRelative(iso: string, now = Date.now()) {
    const minutes = Math.round((new Date(iso).getTime() - now) / 60_000)
    if (Math.abs(minutes) < 60) return relative.format(minutes, 'minute')
    const hours = Math.round(minutes / 60)
    if (Math.abs(hours) < 24) return relative.format(hours, 'hour')
    return relative.format(Math.round(hours / 24), 'day')
}
