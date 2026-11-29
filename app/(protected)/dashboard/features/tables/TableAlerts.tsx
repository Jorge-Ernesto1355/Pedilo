'use client'

import { useEffect, useState } from 'react'
import { ArrowLeftRight, BellRing, Check, LoaderCircle, ReceiptText, X } from 'lucide-react'
import { normalizeApiError } from '@/app/auth/lib/client/api-error'
import { getUserFriendlyError } from '@/src/lib/errors/user-friendly-error'
import { notify } from '@/src/lib/notifications/notify'
import type { DiningTable, MoveRequest, TableCall } from './tablesApi'
import { useTableAlertActions } from './useTables'

/** "hace 3 min" (se actualiza solo). */
export function useMinutesAgo() {
    const [now, setNow] = useState(() => Date.now())
    useEffect(() => {
        const timer = window.setInterval(() => setNow(Date.now()), 30_000)
        return () => window.clearInterval(timer)
    }, [])
    return (iso: string) => {
        const minutes = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000))
        return minutes === 0 ? 'hace un momento' : `hace ${minutes} min`
    }
}

export const callCopy: Record<TableCall['type'], { label: string; icon: typeof BellRing }> = {
    WAITER: { label: 'Llama al mesero', icon: BellRing },
    BILL: { label: 'Pide la cuenta', icon: ReceiptText },
}

function moveText(request: MoveRequest, tableId: string) {
    const people = `${request.partySize} ${request.partySize === 1 ? 'persona' : 'personas'}`
    return request.toTableId === tableId
        ? `Un comensal de la mesa ${request.fromTableNumber} quiere pasarse aquí · ${people}`
        : `Un comensal quiere cambiarse a la mesa ${request.toTableNumber} · ${people}`
}

/** Llamadas y solicitudes de cambio pendientes de una mesa, con sus acciones. */
export function TableAlerts({ table }: { table: DiningTable }) {
    const { attend, decide } = useTableAlertActions()
    const ago = useMinutesAgo()
    if (!table.calls.length && !table.moveRequests.length) return null

    const fail = (error: unknown, title: string) =>
        notify.error({
            title,
            description: getUserFriendlyError(normalizeApiError(error)).description,
        })

    return (
        <section data-testid="table-alerts" aria-label="Avisos de la mesa" className="space-y-2">
            {table.calls.map((call) => {
                const { label, icon: Icon } = callCopy[call.type]
                const busy = attend.isPending && attend.variables === call.id
                return (
                    <div
                        key={call.id}
                        data-testid="table-call"
                        data-call-type={call.type}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#F3C2BD] bg-[#FFF6F4] px-4 py-3"
                    >
                        <p className="flex items-center gap-2 text-sm font-bold text-[#9A2A1F]">
                            <Icon className="size-4" />
                            {label}
                            <span className="font-semibold text-[#B4574C]">
                                · {ago(call.createdAt)}
                            </span>
                        </p>
                        <button
                            type="button"
                            data-testid="table-call-attend"
                            disabled={busy}
                            onClick={() =>
                                attend.mutate(call.id, {
                                    onError: (error) =>
                                        fail(error, 'No se pudo marcar como atendida'),
                                })
                            }
                            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-white px-3 text-xs font-bold text-[#9A2A1F] ring-1 ring-[#F3C2BD] transition hover:bg-[#FFF0ED] disabled:opacity-60"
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
            {table.moveRequests.map((request) => {
                const busy = decide.isPending && decide.variables?.requestId === request.id
                const overCapacity = request.partySize > request.toTableCapacity
                const answer = (approve: boolean) =>
                    decide.mutate(
                        { requestId: request.id, approve },
                        {
                            onSuccess: (result) => {
                                if (result.stale)
                                    notify.error({
                                        title: 'La solicitud ya no aplica',
                                        description:
                                            'El comensal ya no está en esa mesa; la solicitud se canceló.',
                                    })
                                else
                                    notify.success({
                                        title: approve
                                            ? 'Cambio de mesa aprobado'
                                            : 'Cambio rechazado',
                                        description: approve
                                            ? `El comensal ya está en la mesa ${request.toTableNumber}.`
                                            : 'El comensal sigue en su mesa.',
                                    })
                            },
                            onError: (error) => fail(error, 'No se pudo responder la solicitud'),
                        },
                    )
                return (
                    <div
                        key={request.id}
                        data-testid="table-move-request"
                        className="rounded-2xl border border-[#C8D8FF] bg-[#F7F9FF] px-4 py-3"
                    >
                        <p className="flex items-start gap-2 text-sm font-bold text-[#1E3A8A]">
                            <ArrowLeftRight className="mt-0.5 size-4 shrink-0" />
                            <span>
                                {moveText(request, table.id)}
                                <span className="font-semibold text-[#5A6FA8]">
                                    {' '}
                                    · {ago(request.createdAt)}
                                </span>
                            </span>
                        </p>
                        {overCapacity && (
                            <p
                                data-testid="table-move-capacity-warning"
                                className="mt-1 pl-6 text-xs font-semibold text-[#9A4A05]"
                            >
                                La mesa {request.toTableNumber} es para {request.toTableCapacity}{' '}
                                personas. Si apruebas, el cambio se hace de todos modos.
                            </p>
                        )}
                        <div className="mt-2 flex gap-2 pl-6">
                            <button
                                type="button"
                                data-testid="table-move-reject"
                                disabled={busy}
                                onClick={() => answer(false)}
                                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[#D7E1EF] bg-white px-3 text-xs font-bold text-[#53647D] disabled:opacity-60"
                            >
                                <X className="size-3.5" /> Rechazar
                            </button>
                            <button
                                type="button"
                                data-testid="table-move-approve"
                                disabled={busy}
                                onClick={() => answer(true)}
                                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#1E40AF] px-3 text-xs font-bold text-white disabled:opacity-60"
                            >
                                {busy ? (
                                    <LoaderCircle className="size-3.5 animate-spin" />
                                ) : (
                                    <Check className="size-3.5" />
                                )}
                                Aprobar cambio
                            </button>
                        </div>
                    </div>
                )
            })}
        </section>
    )
}
