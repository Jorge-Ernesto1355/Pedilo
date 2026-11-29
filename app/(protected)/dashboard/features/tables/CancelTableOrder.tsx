'use client'

import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { LoaderCircle, X } from 'lucide-react'
import { Modal } from '@/app/components/ui/Modal'
import { useAuthStore } from '@/store/authStore'
import { cancelTableOrder } from '@/src/lib/api/orderApi'
import type { Order } from '@/src/lib/api/order-types'
import { friendlyNotificationError, notify } from '@/src/lib/notifications/notify'
import { formatMoney } from '../dashboard-data/formatters'

const REASON_MAX = 200

function orderLabel(orderNumber: number) {
    return `#${String(orderNumber).padStart(3, '0')}`
}

/**
 * "Cancelar pedido" de la cuenta de una mesa abierta. No se borra: pasa a "No suman a la
 * cuenta" con quién, cuándo y el motivo (si el pedido vino del QR, el comensal lo ve).
 * Sirve para pedidos aceptados, en preparación o ya listos; los que esperan respuesta se
 * rechazan con "Rechazar".
 */
export function CancelTableOrder({ order, accountTotal }: { order: Order; accountTotal: number }) {
    const [open, setOpen] = useState(false)
    const [reason, setReason] = useState('')
    const client = useQueryClient()
    const businessId = useAuthStore((state) => state.user?.businessId)
    const refresh = () => {
        void client.invalidateQueries({ queryKey: ['orders', businessId] })
        void client.invalidateQueries({ queryKey: ['order'] })
        void client.invalidateQueries({ queryKey: ['tables'] })
        void client.invalidateQueries({ queryKey: ['table'] })
    }
    const cancel = useMutation({
        mutationFn: () => cancelTableOrder(order.id, reason.trim() || null),
        onSuccess: (update) => {
            setOpen(false)
            notify.success({
                title: 'Pedido cancelado',
                description: `El pedido ${orderLabel(update.orderNumber)} ya no suma a la cuenta.`,
            })
            refresh()
        },
        onError: () => refresh(),
    })

    const remaining = Math.max(0, Math.round((accountTotal - order.total) * 100) / 100)
    const close = () => {
        if (cancel.isPending) return
        setOpen(false)
    }

    return (
        <>
            <div className="mt-3 flex justify-end border-t border-[#E8EEF6] pt-3">
                <button
                    type="button"
                    data-testid="table-order-cancel"
                    onClick={() => {
                        cancel.reset()
                        setReason('')
                        setOpen(true)
                    }}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3 text-xs font-bold text-[#B42318] transition hover:bg-[#FFF3F1]"
                >
                    <X className="size-3.5" />
                    Cancelar pedido
                </button>
            </div>
            <Modal
                open={open}
                onClose={close}
                closeDisabled={cancel.isPending}
                title={`¿Cancelar el pedido ${orderLabel(order.orderNumber)}?`}
                description="Se quita de la cuenta de la mesa. No se borra: queda en “No suman a la cuenta” con la hora y el motivo."
                testId="table-order-cancel-modal"
                footer={
                    <div className="flex w-full gap-2">
                        <button
                            type="button"
                            onClick={close}
                            disabled={cancel.isPending}
                            className="inline-flex items-center justify-center rounded-xl border border-[#C9D7EA] px-4 py-2.5 text-sm font-bold text-[#243556] transition hover:bg-[#F3F6FB] disabled:opacity-50"
                        >
                            Volver
                        </button>
                        <button
                            type="submit"
                            form={`cancel-order-${order.id}`}
                            data-testid="table-order-cancel-confirm"
                            disabled={cancel.isPending}
                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#B42318] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#9A1D14] disabled:cursor-wait disabled:opacity-60"
                        >
                            {cancel.isPending && <LoaderCircle className="size-4 animate-spin" />}
                            Cancelar pedido
                        </button>
                    </div>
                }
            >
                <form
                    id={`cancel-order-${order.id}`}
                    className="space-y-4"
                    onSubmit={(event) => {
                        event.preventDefault()
                        if (!cancel.isPending) cancel.mutate()
                    }}
                >
                    <dl className="divide-y divide-[#E8EEF6] rounded-xl bg-[#F6F8FC] text-sm">
                        <div className="flex items-baseline justify-between gap-3 px-4 py-2.5">
                            <dt className="text-[#53647D]">
                                Pedido {orderLabel(order.orderNumber)}
                            </dt>
                            <dd className="font-bold text-[#B42318]">
                                −{formatMoney(order.total, 'MXN')}
                            </dd>
                        </div>
                        <div className="flex items-baseline justify-between gap-3 px-4 py-2.5">
                            <dt className="font-semibold text-[#243556]">La cuenta queda en</dt>
                            <dd
                                data-testid="table-order-cancel-remaining"
                                className="font-display text-xl font-bold text-[#10224A]"
                            >
                                {formatMoney(remaining, 'MXN')}
                            </dd>
                        </div>
                    </dl>

                    {order.status === 'READY' ? (
                        <p className="text-sm text-[#7A3E06]">
                            Este pedido ya está <strong>listo</strong>. Cancélalo solo si no se
                            sirvió o lo devolvieron.
                        </p>
                    ) : order.status === 'PREPARING' ? (
                        <p className="text-sm text-[#7A3E06]">
                            Cocina ya lo está preparando: avísales para que lo detengan.
                        </p>
                    ) : null}

                    <div>
                        <label
                            htmlFor={`cancel-reason-${order.id}`}
                            className="block text-xs font-semibold text-[#53647D]"
                        >
                            Motivo (opcional)
                        </label>
                        <input
                            id={`cancel-reason-${order.id}`}
                            data-testid="table-order-cancel-reason"
                            value={reason}
                            maxLength={REASON_MAX}
                            disabled={cancel.isPending}
                            onChange={(event) => setReason(event.target.value)}
                            placeholder="Ej. Se capturó por error"
                            className="mt-1 h-11 w-full rounded-xl border border-[#D7E1EF] bg-white px-3 text-sm text-[#243556] outline-none focus:border-[#B42318] focus:ring-2 focus:ring-[#B42318]/15"
                        />
                        {order.dinerSessionId && (
                            <p className="mt-1 text-xs text-[#8996A9]">
                                El comensal lo verá en su pantalla.
                            </p>
                        )}
                    </div>

                    {cancel.error && (
                        <p
                            role="alert"
                            data-testid="table-order-cancel-error"
                            className="rounded-xl bg-[#FFF4F2] px-3 py-2 text-sm text-[#B42318]"
                        >
                            {friendlyNotificationError(
                                cancel.error,
                                'No se pudo cancelar el pedido. Actualiza e inténtalo de nuevo.',
                            )}
                        </p>
                    )}
                </form>
            </Modal>
        </>
    )
}
