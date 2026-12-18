'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import {
    ArrowLeftRight,
    BellRing,
    Check,
    ChevronDown,
    Hourglass,
    LoaderCircle,
    X,
} from 'lucide-react'
import { useAuthStore } from '@/store/authStore'
import { useOrderEventsStore } from '@/store/orderEventsStore'
import { normalizeApiError } from '@/app/auth/lib/client/api-error'
import { getUserFriendlyError } from '@/src/lib/errors/user-friendly-error'
import { notify } from '@/src/lib/notifications/notify'
import { playOrderSound } from '../orders/services/orderSound'
import { TableOrderDecision } from '../orders/tables/TableOrderDecision'
import { formatMoney } from '../dashboard-data/formatters'
import { getTableAlerts, type TableAlerts } from './tablesApi'
import { callCopy, useMinutesAgo } from './TableAlerts'
import { useTableAlertActions } from './useTables'

/** Sin canal en vivo, las alertas se vuelven a leer cada 20 s. */
export const ALERTS_FALLBACK_REFRESH_MS = 20_000
/**
 * Con el canal en vivo conectado, cada llamada, solicitud por QR o cambio de mesa ya refresca
 * las alertas al instante; la lectura periódica queda solo como red de seguridad, al ritmo del
 * barrido de cierre del servidor (60 s).
 */
export const ALERTS_LIVE_REFRESH_MS = 60_000

export function tableAlertsRefreshMs(liveConnected: boolean) {
    return liveConnected ? ALERTS_LIVE_REFRESH_MS : ALERTS_FALLBACK_REFRESH_MS
}

/** Alertas de mesas compartidas por el aviso flotante y el contador del menú. */
export function useTableAlerts() {
    const businessId = useAuthStore((state) => state.user?.businessId)
    const liveConnected = useOrderEventsStore((state) => state.connectionStatus === 'connected')
    return useQuery({
        queryKey: ['table-alerts', businessId ?? 'none'],
        queryFn: getTableAlerts,
        enabled: Boolean(businessId),
        refetchInterval: tableAlertsRefreshMs(liveConnected),
        staleTime: 5_000,
    })
}

export function tableAlertsCount(alerts: TableAlerts | undefined) {
    if (!alerts) return 0
    return alerts.calls.length + alerts.pendingApprovals.length + alerts.moveRequests.length
}

/** Versión corta para el celular (el aviso comparte la fila con "Nueva orden"). */
function shortHeadline(alerts: TableAlerts) {
    const call = alerts.calls[0]
    if (call) return `Mesa ${call.tableNumber} ${call.type === 'BILL' ? '· cuenta' : 'llama'}`
    const approval = alerts.pendingApprovals[0]
    if (approval) return `Mesa ${approval.tableNumber} · por aceptar`
    const request = alerts.moveRequests[0]
    return request ? `Mesa ${request.fromTableNumber} → ${request.toTableNumber}` : ''
}

/** La alerta más urgente: llamadas primero, luego pedidos por aceptar y solicitudes. */
function headline(alerts: TableAlerts) {
    const call = alerts.calls[0]
    if (call)
        return `Mesa ${call.tableNumber} ${call.type === 'BILL' ? 'pide la cuenta' : 'está llamando al mesero'}`
    const approval = alerts.pendingApprovals[0]
    if (approval) return `Mesa ${approval.tableNumber} · pedido por aceptar`
    const request = alerts.moveRequests[0]
    return request
        ? `Mesa ${request.fromTableNumber} pide cambiarse a la ${request.toTableNumber}`
        : ''
}

/**
 * Aviso persistente en cualquier página del panel: mesas que llaman, pedidos por QR que esperan
 * y solicitudes de cambio, de lo más antiguo a lo más nuevo. Sobrevive a recargas (sale de la
 * base) y suena (si el sonido está activo) cuando llega una llamada nueva.
 */
export function TableAlertsDock() {
    const alerts = useTableAlerts()
    const soundEnabled = useOrderEventsStore((state) => state.soundEnabled)
    const { attend, decide } = useTableAlertActions()
    const ago = useMinutesAgo()
    const [open, setOpen] = useState(false)
    const knownCallIds = useRef<Set<string> | null>(null)

    // Suena solo por llamadas NUEVAS (no al cargar la página con llamadas que ya había).
    const callIds = alerts.data?.calls.map((call) => call.id).join(',')
    useEffect(() => {
        if (callIds === undefined) return
        const current = new Set(callIds ? callIds.split(',') : [])
        const known = knownCallIds.current
        knownCallIds.current = current
        if (!known) return
        const arrived = [...current].some((id) => !known.has(id))
        if (arrived && useOrderEventsStore.getState().soundEnabled) void playOrderSound()
    }, [callIds, soundEnabled])

    useEffect(() => {
        if (!open) return
        const close = (event: KeyboardEvent) => {
            if (event.key === 'Escape') setOpen(false)
        }
        window.addEventListener('keydown', close)
        return () => window.removeEventListener('keydown', close)
    }, [open])

    const data = alerts.data
    const total = tableAlertsCount(data)
    if (!data || total === 0) return null
    const urgent = data.calls.length > 0

    const fail = (error: unknown, title: string) =>
        notify.error({
            title,
            description: getUserFriendlyError(normalizeApiError(error)).description,
        })

    if (!open)
        return (
            <button
                type="button"
                data-testid="table-alerts-dock"
                data-urgent={urgent}
                onClick={() => setOpen(true)}
                aria-label={`Avisos de mesas: ${total}. ${headline(data)}`}
                className={`fixed bottom-[calc(var(--mobile-nav-h)+var(--kitchen-bar-h,0px)+1rem)] left-4 z-40 flex h-11 max-w-[calc(100vw-11.5rem)] items-center gap-2 rounded-full px-4 text-sm font-bold shadow-[0_8px_24px_rgb(18_35_74_/_0.18)] transition sm:bottom-[calc(var(--mobile-nav-h)+var(--kitchen-bar-h,0px)+1.5rem)] sm:left-6 sm:max-w-sm ${
                    urgent
                        ? 'bg-[#C2341F] text-white hover:bg-[#A82B18]'
                        : 'bg-[#FFF1E3] text-[#8A4205] ring-1 ring-[#F2B77E] hover:bg-[#FFE7D0]'
                }`}
            >
                {urgent ? (
                    <BellRing className="size-4 shrink-0 motion-safe:animate-[pulse_1.6s_ease-in-out_infinite]" />
                ) : (
                    <Hourglass className="size-4 shrink-0" />
                )}
                <span className="truncate sm:hidden">{shortHeadline(data)}</span>
                <span data-testid="table-alerts-headline" className="hidden truncate sm:inline">
                    {headline(data)}
                </span>
                {total > 1 && (
                    <span
                        className={`grid min-w-6 shrink-0 place-items-center rounded-full px-1.5 py-0.5 text-xs ${urgent ? 'bg-white text-[#C2341F]' : 'bg-[#8A4205] text-white'}`}
                    >
                        +{total - 1}
                    </span>
                )}
            </button>
        )

    return (
        <section
            data-testid="table-alerts-panel"
            aria-label="Avisos de mesas"
            className="fixed bottom-[calc(var(--mobile-nav-h)+var(--kitchen-bar-h,0px)+1rem)] left-3 right-3 z-40 flex max-h-[min(70svh,34rem)] flex-col overflow-hidden rounded-2xl border border-[#DCE5F3] bg-white shadow-[0_24px_60px_-20px_rgb(13_36_87_/_0.45)] sm:left-6 sm:right-auto sm:w-[26rem]"
        >
            <header className="flex items-center justify-between gap-3 border-b border-[#E8EEF6] px-4 py-3">
                <h2 className="text-sm font-bold text-[#12234A]">Avisos de mesas · {total}</h2>
                <button
                    data-tooltip="Minimiza los avisos de mesas"
                    type="button"
                    aria-label="Minimizar avisos"
                    onClick={() => setOpen(false)}
                    className="grid size-9 place-items-center rounded-lg text-[#65738A] hover:bg-[#F2F5FA]"
                >
                    <ChevronDown className="size-4" />
                </button>
            </header>
            <div className="min-h-0 flex-1 divide-y divide-[#EDF2F8] overflow-y-auto">
                {data.calls.map((call) => {
                    const { label, icon: Icon } = callCopy[call.type]
                    const busy = attend.isPending && attend.variables === call.id
                    return (
                        <div
                            key={call.id}
                            data-testid="table-alerts-call"
                            className="flex items-center gap-3 px-4 py-3"
                        >
                            <Icon className="size-4 shrink-0 text-[#C2341F]" />
                            <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-bold text-[#12234A]">
                                    Mesa {call.tableNumber} · {label}
                                </p>
                                <p className="text-xs text-[#8996A9]">{ago(call.createdAt)}</p>
                            </div>
                            <Link
                                href={`/dashboard/tables/${call.tableId}`}
                                prefetch={false}
                                onClick={() => setOpen(false)}
                                className="text-xs font-bold text-[#2451C5]"
                            >
                                Ver
                            </Link>
                            <button
                                type="button"
                                data-testid="table-alerts-attend"
                                disabled={busy}
                                onClick={() =>
                                    attend.mutate(call.id, {
                                        onError: (error) =>
                                            fail(error, 'No se pudo marcar como atendida'),
                                    })
                                }
                                className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-[#FFF0ED] px-2.5 text-xs font-bold text-[#9A2A1F] disabled:opacity-60"
                            >
                                {busy ? (
                                    <LoaderCircle className="size-3.5 animate-spin" />
                                ) : (
                                    <Check className="size-3.5" />
                                )}
                                Atendida
                            </button>
                        </div>
                    )
                })}
                {data.pendingApprovals.map((approval) => (
                    <div
                        key={approval.orderId}
                        data-testid="table-alerts-approval"
                        className="space-y-2 px-4 py-3"
                    >
                        <div className="flex items-center gap-3">
                            <Hourglass className="size-4 shrink-0 text-[#B4540A]" />
                            <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-bold text-[#12234A]">
                                    Mesa {approval.tableNumber} · Pedido #
                                    {String(approval.orderNumber).padStart(3, '0')}
                                </p>
                                <p className="text-xs text-[#8996A9]">
                                    {approval.itemCount}{' '}
                                    {approval.itemCount === 1 ? 'producto' : 'productos'} ·{' '}
                                    {formatMoney(approval.total, 'MXN')} · {ago(approval.createdAt)}
                                </p>
                            </div>
                            <Link
                                href={`/dashboard/tables/${approval.tableId}`}
                                prefetch={false}
                                onClick={() => setOpen(false)}
                                className="text-xs font-bold text-[#2451C5]"
                            >
                                Ver
                            </Link>
                        </div>
                        <TableOrderDecision
                            orderId={approval.orderId}
                            orderNumber={approval.orderNumber}
                            layout="wide"
                        />
                    </div>
                ))}
                {data.moveRequests.map((request) => {
                    const busy = decide.isPending && decide.variables?.requestId === request.id
                    const answer = (approve: boolean) =>
                        decide.mutate(
                            { requestId: request.id, approve },
                            {
                                onSuccess: (result) =>
                                    result.stale
                                        ? notify.error({
                                              title: 'La solicitud ya no aplica',
                                              description: 'El comensal ya no está en esa mesa.',
                                          })
                                        : notify.success({
                                              title: approve
                                                  ? 'Cambio de mesa aprobado'
                                                  : 'Cambio rechazado',
                                              description: approve
                                                  ? `El comensal ya está en la mesa ${request.toTableNumber}.`
                                                  : 'El comensal sigue en su mesa.',
                                          }),
                                onError: (error) =>
                                    fail(error, 'No se pudo responder la solicitud'),
                            },
                        )
                    return (
                        <div
                            key={request.id}
                            data-testid="table-alerts-move"
                            className="space-y-2 px-4 py-3"
                        >
                            <div className="flex items-center gap-3">
                                <ArrowLeftRight className="size-4 shrink-0 text-[#2451C5]" />
                                <div className="min-w-0 flex-1">
                                    <p className="truncate text-sm font-bold text-[#12234A]">
                                        Mesa {request.fromTableNumber} → Mesa{' '}
                                        {request.toTableNumber}
                                    </p>
                                    <p className="text-xs text-[#8996A9]">
                                        {request.partySize}{' '}
                                        {request.partySize === 1 ? 'persona' : 'personas'} ·{' '}
                                        {ago(request.createdAt)}
                                    </p>
                                </div>
                            </div>
                            <div className="flex gap-2">
                                <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => answer(false)}
                                    className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#D7E1EF] text-xs font-bold text-[#53647D] disabled:opacity-60"
                                >
                                    <X className="size-3.5" /> Rechazar
                                </button>
                                <button
                                    type="button"
                                    data-testid="table-alerts-move-approve"
                                    disabled={busy}
                                    onClick={() => answer(true)}
                                    className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#1E40AF] text-xs font-bold text-white disabled:opacity-60"
                                >
                                    <Check className="size-3.5" /> Aprobar cambio
                                </button>
                            </div>
                        </div>
                    )
                })}
            </div>
        </section>
    )
}
