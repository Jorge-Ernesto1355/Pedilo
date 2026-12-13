'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import {
    AlertTriangle,
    ChevronDown,
    CloudOff,
    LoaderCircle,
    PencilLine,
    RotateCw,
    Trash2,
} from 'lucide-react'
import { RedirectedUrls } from '@/src/lib/RedirectUrls'
import { LazyNewRestaurantOrderDrawer } from '../LazyNewRestaurantOrderDrawer'
import { isStuck } from './outboxPolicy'
import { useOrderOutboxStore, type OutboxEntry } from './orderOutboxStore'
import {
    pauseOutboxEntry,
    resumeOutboxEntry,
    useOrderOutboxRunner,
    useRetryOutboxEntry,
    useScopedOutboxEntries,
} from './useOrderOutbox'
import { useKitchenMoveRunner } from '../kitchen/useKitchenMoves'

/** Monta el motor de la bandeja y su aviso en toda el área protegida. */
export function OrderOutboxRuntime() {
    const { online } = useOrderOutboxRunner()
    // Los movimientos de cocina hechos sin internet se envían igual, desde cualquier página.
    useKitchenMoveRunner()
    const entries = useScopedOutboxEntries()
    const [fixing, setFixing] = useState<OutboxEntry | null>(null)
    const [submittedId, setSubmittedId] = useState<string | null>(null)
    // En el primer envío no se avisa nada: la tarjeta "Guardando orden…" ya lo dice.
    const visible = entries.filter((entry) => entry.attempts > 0 || entry.status === 'failed')
    // La que se corregía sí entró (otra pestaña o un envío que ya iba en camino): ya no hay
    // nada que corregir y reenviarla la duplicaría. El aviso "Orden enviada" ya salió.
    if (fixing && submittedId !== fixing.id && !entries.some((entry) => entry.id === fixing.id)) {
        setFixing(null)
    }

    function startFixing(entry: OutboxEntry) {
        pauseOutboxEntry(entry.id)
        setSubmittedId(null)
        setFixing(entry)
    }

    return (
        <>
            {visible.length > 0 && (
                <OrderOutboxDock entries={visible} online={online} onFix={startFixing} />
            )}
            {fixing && (
                <LazyNewRestaurantOrderDrawer
                    key={fixing.id}
                    open
                    table={fixing.draft.table}
                    initialDraft={fixing.draft}
                    recoveryTitle={
                        fixing.status === 'failed'
                            ? 'Esta orden no se pudo crear.'
                            : 'Esta orden no ha logrado enviarse.'
                    }
                    recoveryNotice={
                        fixing.status === 'failed'
                            ? fixing.lastError?.message
                            : 'Antes de reenviarla revisa en Pedidos que no se haya guardado ya; mientras la corriges no se reintenta.'
                    }
                    onSubmitted={() => {
                        setSubmittedId(fixing.id)
                        useOrderOutboxStore.getState().remove(fixing.id)
                    }}
                    onClose={() => {
                        // Se cerró sin enviar: la original vuelve a reintentarse sola.
                        resumeOutboxEntry(fixing.id)
                        setFixing(null)
                    }}
                />
            )}
        </>
    )
}

function useNow(active: boolean) {
    const [now, setNow] = useState(() => Date.now())
    useEffect(() => {
        if (!active) return
        const timer = window.setInterval(() => setNow(Date.now()), 1_000)
        return () => window.clearInterval(timer)
    }, [active])
    return now
}

function OrderOutboxDock({
    entries,
    online,
    onFix,
}: {
    entries: OutboxEntry[]
    online: boolean
    onFix: (entry: OutboxEntry) => void
}) {
    // El reloj corre mientras haya reintentos: así se nota cuando una ya lleva 2 minutos.
    const now = useNow(entries.some((entry) => entry.status === 'waiting'))
    const failed = entries.filter((entry) => entry.status === 'failed').length
    const stuck = entries.filter(
        (entry) => entry.status === 'waiting' && isStuck(entry, now),
    ).length
    // Si alguna necesita atención se abre sola; si solo se están reintentando, no estorba.
    const attention = failed + stuck
    const [expanded, setExpanded] = useState(attention > 0)
    const [seenAttention, setSeenAttention] = useState(attention)
    if (attention !== seenAttention) {
        setSeenAttention(attention)
        if (attention > seenAttention) setExpanded(true)
    }
    const count = entries.length
    const title = count === 1 ? '1 orden sin enviar' : `${count} órdenes sin enviar`
    const summary = !online
        ? 'Sin conexión: se enviarán solas al volver'
        : failed > 0
          ? failed === 1
              ? '1 necesita corrección'
              : `${failed} necesitan corrección`
          : stuck > 0
            ? stuck === 1
                ? '1 no logra enviarse'
                : `${stuck} no logran enviarse`
            : 'Reintentando automáticamente'

    return (
        <section
            aria-label="Órdenes sin enviar"
            data-cy="order-outbox"
            // Plegado ocupa lo mínimo para no tapar la barra de la página; abierto, lo necesario.
            className={`fixed left-1/2 top-3 z-50 max-w-[calc(100vw-1.5rem)] -translate-x-1/2 overflow-hidden rounded-2xl border border-[#F1C46A] bg-white shadow-[0_16px_40px_-18px_rgb(18_35_74_/_0.4)] ${expanded ? 'w-[30rem]' : 'w-max'}`}
        >
            <button
                type="button"
                onClick={() => setExpanded((value) => !value)}
                aria-expanded={expanded}
                aria-controls="order-outbox-list"
                className="flex w-full items-center gap-3 bg-[#FFF9E8] px-4 py-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#B77900]"
            >
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#FCE7B2] text-[#8A5A00]">
                    {online ? (
                        <AlertTriangle className="size-4" aria-hidden="true" />
                    ) : (
                        <CloudOff className="size-4" aria-hidden="true" />
                    )}
                </span>
                <span className="min-w-0 flex-1" role="status" aria-live="polite">
                    <span className="block text-sm font-bold text-[#5F3E00]">{title}</span>
                    <span className="block truncate text-xs text-[#8A5A00]">{summary}</span>
                </span>
                <ChevronDown
                    className={`size-4 shrink-0 text-[#8A5A00] transition-transform ${expanded ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                />
            </button>
            {expanded && (
                <ul
                    id="order-outbox-list"
                    className="max-h-[min(60svh,26rem)] divide-y divide-[#EEF2F7] overflow-y-auto"
                >
                    {entries.map((entry) => (
                        <OutboxRow
                            key={entry.id}
                            entry={entry}
                            online={online}
                            now={now}
                            onFix={() => onFix(entry)}
                        />
                    ))}
                </ul>
            )}
        </section>
    )
}

function entryHeading(entry: OutboxEntry) {
    const order = entry.optimisticOrder
    const who = order.customerName?.trim() || 'Sin nombre'
    return entry.draft.table ? `Mesa ${entry.draft.table.number} · ${who}` : who
}

function entryDetail(entry: OutboxEntry) {
    const units = entry.draft.lines.reduce((total, line) => total + line.quantity, 0)
    const total = entry.optimisticOrder.total.toLocaleString('es-MX', { minimumFractionDigits: 2 })
    return `${units} ${units === 1 ? 'producto' : 'productos'} · $${total}`
}

function OutboxRow({
    entry,
    online,
    now,
    onFix,
}: {
    entry: OutboxEntry
    online: boolean
    now: number
    onFix: () => void
}) {
    const retry = useRetryOutboxEntry()
    const [confirmingDiscard, setConfirmingDiscard] = useState(false)
    const discard = () => useOrderOutboxStore.getState().remove(entry.id)
    const seconds = Math.max(0, Math.ceil((entry.nextAttemptAt - now) / 1000))
    // Lleva 8 intentos o 2 minutos: sigue reintentando, pero ya se puede corregir.
    const stuck = entry.status === 'waiting' && isStuck(entry, now)
    const canFix = entry.status === 'failed' || stuck

    const status =
        entry.status === 'sending'
            ? { tone: 'text-[#2451C5]', text: 'Enviando…' }
            : entry.status === 'failed'
              ? {
                    tone: 'text-[#B42318]',
                    text: `No se pudo crear: ${entry.lastError?.message ?? 'el servidor la rechazó.'}`,
                }
              : entry.status === 'paused'
                ? { tone: 'text-[#2451C5]', text: 'En corrección: no se reintenta mientras tanto.' }
                : entry.status === 'auth'
                  ? {
                        tone: 'text-[#8A5A00]',
                        text: 'Tu sesión expiró. Inicia sesión y se enviará sola.',
                    }
                  : !online
                    ? { tone: 'text-[#8A5A00]', text: 'Sin conexión. Se enviará sola al volver.' }
                    : {
                          tone: stuck ? 'text-[#B42318]' : 'text-[#8A5A00]',
                          text: `${
                              stuck
                                  ? `No ha logrado enviarse tras ${entry.attempts} ${entry.attempts === 1 ? 'intento' : 'intentos'}`
                                  : 'No se pudo confirmar'
                          }. ${seconds > 0 ? `Reintento automático en ${seconds} s.` : 'Reintentando…'}`,
                      }

    return (
        <li className="px-4 py-3" data-cy="order-outbox-entry" data-status={entry.status}>
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-[#12234A]">
                        {entryHeading(entry)}
                    </p>
                    <p className="mt-0.5 text-xs text-[#65738A]">{entryDetail(entry)}</p>
                </div>
                {entry.status === 'sending' && (
                    <LoaderCircle
                        className="mt-0.5 size-4 shrink-0 animate-spin text-[#2451C5]"
                        aria-hidden="true"
                    />
                )}
            </div>
            <p className={`mt-1.5 text-xs font-semibold leading-5 ${status.tone}`}>{status.text}</p>
            {entry.status === 'failed' && (
                <p className="mt-0.5 text-xs leading-5 text-[#65738A]">
                    Todo lo capturado sigue aquí: corrígela y vuelve a enviarla.
                </p>
            )}
            {stuck && (
                <p className="mt-0.5 text-xs leading-5 text-[#65738A]">
                    Sigue intentando sola. Si no entra, corrígela; antes revisa en Pedidos que no se
                    haya guardado ya.
                </p>
            )}
            {confirmingDiscard ? (
                <div className="mt-2.5 rounded-lg border border-[#F3C2BD] bg-[#FFF8F7] p-2.5">
                    <p className="text-xs leading-5 text-[#8F1D14]">
                        {entry.status === 'failed'
                            ? '¿Descartar esta orden? Se perderá lo capturado.'
                            : '¿Descartar? Puede que el servidor ya la haya guardado: revisa Pedidos antes de capturarla otra vez.'}
                    </p>
                    <div className="mt-2 flex gap-2">
                        <button
                            type="button"
                            onClick={() => setConfirmingDiscard(false)}
                            className="min-h-9 flex-1 rounded-lg border border-[#D7E1EF] bg-white px-2 text-xs font-bold text-[#243556]"
                        >
                            Conservar
                        </button>
                        <button
                            type="button"
                            onClick={discard}
                            className="min-h-9 flex-1 rounded-lg bg-[#B42318] px-2 text-xs font-bold text-white"
                        >
                            Sí, descartar
                        </button>
                    </div>
                </div>
            ) : (
                <div className="mt-2.5 flex flex-wrap gap-2">
                    {canFix ? (
                        <button
                            type="button"
                            onClick={onFix}
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#2451C5] px-3 text-xs font-bold text-white hover:bg-[#1E40AF]"
                        >
                            <PencilLine className="size-3.5" aria-hidden="true" /> Corregir y enviar
                        </button>
                    ) : entry.status === 'auth' ? (
                        <Link
                            href={RedirectedUrls.login}
                            className="inline-flex min-h-9 items-center rounded-lg bg-[#2451C5] px-3 text-xs font-bold text-white hover:bg-[#1E40AF]"
                        >
                            Iniciar sesión
                        </Link>
                    ) : null}
                    {entry.status !== 'failed' && entry.status !== 'paused' && (
                        <button
                            type="button"
                            onClick={() => retry(entry.id)}
                            disabled={entry.status === 'sending'}
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#D7E1EF] bg-white px-3 text-xs font-bold text-[#243556] disabled:opacity-45"
                        >
                            <RotateCw className="size-3.5" aria-hidden="true" /> Reintentar ahora
                        </button>
                    )}
                    {entry.status !== 'sending' && entry.status !== 'paused' && (
                        <button
                            type="button"
                            onClick={() => setConfirmingDiscard(true)}
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-bold text-[#8996A9] hover:bg-[#F5F8FC] hover:text-[#B42318]"
                        >
                            <Trash2 className="size-3.5" aria-hidden="true" /> Descartar
                        </button>
                    )}
                </div>
            )}
        </li>
    )
}
