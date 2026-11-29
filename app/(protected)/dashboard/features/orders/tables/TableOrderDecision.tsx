'use client'

import { useState } from 'react'
import { Check, LoaderCircle, X } from 'lucide-react'
import { useTableOrderDecision } from './useTableOrderDecision'

const REASON_MAX = 200

/**
 * Botones rápidos para un pedido por QR que espera al mesero. "Rechazar" abre un motivo
 * opcional (lo verá el comensal en su pantalla).
 */
export function TableOrderDecision({
    orderId,
    orderNumber,
    layout = 'card',
}: {
    orderId: string
    orderNumber: number
    layout?: 'card' | 'wide'
}) {
    const { approve, reject } = useTableOrderDecision()
    const [rejecting, setRejecting] = useState(false)
    const [reason, setReason] = useState('')
    const busy = approve.isPending || reject.isPending

    if (rejecting) {
        return (
            <form
                data-cy="table-order-reject-form"
                className="w-full space-y-2"
                onSubmit={(event) => {
                    event.preventDefault()
                    reject.mutate({ orderId, reason: reason.trim() || null })
                }}
            >
                <label
                    className="block text-xs font-semibold text-[#53647D]"
                    htmlFor={`reject-${orderId}`}
                >
                    Motivo para el comensal (opcional)
                </label>
                <input
                    id={`reject-${orderId}`}
                    data-cy="table-order-reject-reason"
                    value={reason}
                    maxLength={REASON_MAX}
                    autoFocus
                    onChange={(event) => setReason(event.target.value)}
                    placeholder="Ej. Se terminó ese platillo"
                    className="h-10 w-full rounded-xl border border-[#D7E1EF] bg-white px-3 text-sm text-[#243556] outline-none focus:border-[#B42318] focus:ring-2 focus:ring-[#B42318]/15"
                />
                <div className="flex gap-2">
                    <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                            setRejecting(false)
                            setReason('')
                        }}
                        className="min-h-10 rounded-xl px-3 text-xs font-bold text-[#53647D] hover:bg-white"
                    >
                        Volver
                    </button>
                    <button
                        type="submit"
                        data-cy="table-order-reject-confirm"
                        disabled={busy}
                        className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#B42318] px-3 text-xs font-bold text-white transition hover:bg-[#9A1D14] disabled:cursor-wait disabled:opacity-60"
                    >
                        {reject.isPending && <LoaderCircle className="size-3.5 animate-spin" />}
                        Rechazar pedido #{orderNumber}
                    </button>
                </div>
            </form>
        )
    }

    return (
        <div className={`flex items-center gap-2 ${layout === 'wide' ? 'w-full' : ''}`}>
            <button
                type="button"
                data-cy="table-order-reject"
                disabled={busy}
                onClick={() => setRejecting(true)}
                className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-[#F3C2BD] bg-white px-3 text-xs font-bold text-[#B42318] transition hover:bg-[#FFF3F1] disabled:opacity-50 ${layout === 'wide' ? 'flex-1' : ''}`}
            >
                <X className="size-3.5" />
                Rechazar
            </button>
            <button
                type="button"
                data-cy="table-order-approve"
                disabled={busy}
                onClick={() => approve.mutate(orderId)}
                className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl bg-[#23814C] px-3.5 text-xs font-bold text-white transition hover:bg-[#1D6B3F] disabled:cursor-wait disabled:opacity-60 ${layout === 'wide' ? 'flex-1' : ''}`}
            >
                {approve.isPending ? (
                    <LoaderCircle className="size-3.5 animate-spin" />
                ) : (
                    <Check className="size-3.5" />
                )}
                Aceptar
            </button>
        </div>
    )
}
