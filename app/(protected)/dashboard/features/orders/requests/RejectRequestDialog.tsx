'use client'

import { AlertCircle, LoaderCircle, X } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { useId, useRef, useState } from 'react'
import type { Order } from '@/src/lib/api/order-types'
import {
    composeRejectReason,
    REJECT_MESSAGE_MAX,
    REJECT_REASONS,
    type RejectReasonId,
} from './requestRules'
import { orderNumberLabel } from './useOrderRequests'
import { useModalFocus } from './useModalFocus'

/**
 * Rechazar una solicitud: motivo obligatorio (lo verá el cliente) y mensaje opcional, que es
 * obligatorio con "Otro motivo". El pedido no se borra: queda en el historial como rechazado.
 */
export function RejectRequestDialog({
    order,
    busy,
    error,
    onConfirm,
    onCancel,
}: {
    order: Order
    busy: boolean
    /** Falla de red o del servidor del último intento (se puede volver a confirmar). */
    error: string | null
    onConfirm: (reason: string) => void
    onCancel: () => void
}) {
    const reducedMotion = useReducedMotion()
    const ref = useRef<HTMLElement>(null)
    const titleId = useId()
    const messageId = useId()
    const [reasonId, setReasonId] = useState<RejectReasonId | null>(null)
    const [message, setMessage] = useState('')
    const [showMissing, setShowMissing] = useState(false)
    const reason = composeRejectReason(reasonId, message)
    const needsMessage = reasonId === 'other' && !message.trim()
    useModalFocus(ref, () => {
        if (!busy) onCancel()
    })

    const confirm = () => {
        if (busy) return
        if (!reason) {
            setShowMissing(true)
            return
        }
        onConfirm(reason)
    }

    return (
        <div
            className="fixed inset-0 z-[80] grid items-end bg-[#10224A]/40 sm:place-items-center sm:p-6"
            role="presentation"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget && !busy) onCancel()
            }}
        >
            <motion.section
                ref={ref}
                tabIndex={-1}
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                data-cy="request-reject-dialog"
                initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, ease: 'easeOut' }}
                className="max-h-[92svh] w-full overflow-y-auto rounded-t-3xl border border-[#DCE5F3] bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-[0_-12px_48px_-20px_rgb(16_34_74_/_0.35)] outline-none sm:max-w-md sm:rounded-3xl sm:p-6 sm:shadow-[0_24px_80px_-30px_rgb(16_34_74_/_0.45)]"
            >
                <div className="flex items-start justify-between gap-3">
                    <div>
                        <p className="text-xs font-bold uppercase tracking-[.15em] text-[#B42318]">
                            Rechazar solicitud
                        </p>
                        <h2
                            id={titleId}
                            className="mt-1 font-display text-2xl font-semibold tracking-[-.04em] text-[#12234A]"
                        >
                            Pedido {orderNumberLabel(order)}
                        </h2>
                    </div>
                    <button
                        type="button"
                        onClick={onCancel}
                        disabled={busy}
                        aria-label="Cerrar sin rechazar"
                        className="grid size-11 shrink-0 place-items-center rounded-xl text-[#8996A9] transition hover:bg-[#F5F8FC] hover:text-[#12234A] disabled:opacity-40"
                    >
                        <X className="size-5" aria-hidden="true" />
                    </button>
                </div>
                <p className="mt-2 text-sm leading-6 text-[#65738A]">
                    El cliente verá el motivo en la pantalla de su pedido. El pedido no se borra:
                    queda en el historial.
                </p>

                <fieldset className="mt-5">
                    <legend className="text-sm font-bold text-[#243556]">Motivo</legend>
                    <div className="mt-2 grid gap-1.5" role="radiogroup">
                        {REJECT_REASONS.map((option, index) => {
                            const checked = reasonId === option.id
                            return (
                                <label
                                    key={option.id}
                                    className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-3.5 text-[15px] font-semibold transition ${
                                        checked
                                            ? 'border-[#B42318] bg-[#FEF3F2] text-[#12234A]'
                                            : 'border-[#DCE5F3] text-[#243556] hover:border-[#C5D2E6]'
                                    }`}
                                >
                                    <input
                                        type="radio"
                                        name="reject-reason"
                                        value={option.id}
                                        checked={checked}
                                        disabled={busy}
                                        data-autofocus={index === 0 ? '' : undefined}
                                        data-cy={`request-reject-reason-${option.id}`}
                                        onChange={() => {
                                            setReasonId(option.id)
                                            setShowMissing(false)
                                        }}
                                        className="size-4 accent-[#B42318]"
                                    />
                                    {option.label}
                                </label>
                            )
                        })}
                    </div>
                </fieldset>

                <div className="mt-4">
                    <label htmlFor={messageId} className="text-sm font-bold text-[#243556]">
                        Mensaje para el cliente{' '}
                        <span className="font-semibold text-[#8996A9]">
                            {reasonId === 'other' ? '(obligatorio)' : '(opcional)'}
                        </span>
                    </label>
                    <textarea
                        id={messageId}
                        data-cy="request-reject-message"
                        value={message}
                        disabled={busy}
                        maxLength={REJECT_MESSAGE_MAX}
                        rows={3}
                        aria-invalid={showMissing && needsMessage}
                        onChange={(event) => setMessage(event.target.value)}
                        placeholder={
                            reasonId === 'other'
                                ? 'Cuéntale al cliente por qué no podemos aceptarlo'
                                : 'Ej. Se acabó el pozole por hoy'
                        }
                        className="mt-2 w-full resize-none rounded-xl border border-[#D7E1EF] px-3.5 py-3 text-[15px] leading-6 text-[#12234A] outline-none transition placeholder:text-[#8996A9] focus:border-[#2451C5] focus:ring-4 focus:ring-[#2451C5]/10 aria-[invalid=true]:border-[#B42318]"
                    />
                    <p className="mt-1 flex justify-between gap-3 text-xs text-[#8996A9]">
                        <span>Breve y amable: es lo que leerá el cliente.</span>
                        <span className="tabular-nums">
                            {message.length}/{REJECT_MESSAGE_MAX}
                        </span>
                    </p>
                </div>

                {showMissing && !reason && (
                    <p role="alert" className="mt-2 text-sm font-semibold text-[#B42318]">
                        {!reasonId
                            ? 'Elige un motivo para rechazar.'
                            : 'Escribe el mensaje para el cliente.'}
                    </p>
                )}
                {error && (
                    <p
                        role="alert"
                        data-cy="request-reject-error"
                        className="mt-3 flex items-start gap-2 rounded-xl bg-[#FEF3F2] px-3.5 py-3 text-sm font-semibold leading-5 text-[#B42318]"
                    >
                        <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                        <span>No se pudo rechazar. {error}</span>
                    </p>
                )}

                <div className="mt-5 grid grid-cols-2 gap-2">
                    <button
                        type="button"
                        onClick={onCancel}
                        disabled={busy}
                        className="min-h-12 rounded-xl border border-[#DCE5F3] px-4 text-[15px] font-bold text-[#243556] transition hover:bg-[#F5F8FC] disabled:opacity-50"
                    >
                        Cancelar
                    </button>
                    <button
                        type="button"
                        onClick={confirm}
                        disabled={busy}
                        aria-disabled={!reason}
                        data-cy="request-reject-confirm"
                        className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 text-[15px] font-bold text-white transition ${
                            reason ? 'bg-[#B42318] hover:bg-[#912018]' : 'bg-[#B42318]/45'
                        } disabled:cursor-wait`}
                    >
                        {busy && (
                            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                        )}
                        {busy ? 'Rechazando…' : error ? 'Reintentar' : 'Confirmar rechazo'}
                    </button>
                </div>
            </motion.section>
        </div>
    )
}
