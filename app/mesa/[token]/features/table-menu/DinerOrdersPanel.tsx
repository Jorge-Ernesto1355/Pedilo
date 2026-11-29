'use client'

import { useState } from 'react'
import { LoaderCircle, ReceiptText } from 'lucide-react'
import type { DinerOrder } from './tableDinerApi'
import { DINER_ACCEPTED, dinerStatusCopy } from './dinerOrderStatus'
import { money } from './money'

/**
 * Pedidos de este comensal con su estado en vivo. Solo cuenta lo que el mesero aceptó;
 * lo pendiente o rechazado no suma. Lo que sigue pendiente se puede cancelar.
 */
export function DinerOrdersPanel({
    orders,
    maxPending,
    cancellingId,
    cancelError,
    onCancel,
}: {
    orders: DinerOrder[]
    maxPending: number
    cancellingId: string | null
    cancelError: string | null
    onCancel: (orderId: string) => void
}) {
    const [confirmingId, setConfirmingId] = useState<string | null>(null)
    if (!orders.length) return null
    const acceptedTotal = orders
        .filter((order) => DINER_ACCEPTED.includes(order.status))
        .reduce((sum, order) => sum + order.total, 0)
    const waiting = orders.filter((order) => order.status === 'PENDING_APPROVAL').length

    return (
        <section
            data-testid="diner-orders"
            aria-labelledby="diner-orders-title"
            className="rounded-[20px] border border-[#DCE5F3] bg-white"
        >
            <header className="flex items-center justify-between gap-3 border-b border-[#EDF2F8] px-4 py-3 sm:px-5">
                <h2
                    id="diner-orders-title"
                    className="flex items-center gap-2 font-bold text-[#12234A]"
                >
                    <ReceiptText className="size-4 text-[#2451C5]" />
                    Tus pedidos
                </h2>
                <p className="text-sm text-[#53647D]">
                    Tu cuenta{' '}
                    <strong data-testid="diner-accepted-total" className="text-[#12234A]">
                        {money(acceptedTotal)}
                    </strong>
                </p>
            </header>
            {waiting > 0 && (
                <p
                    data-testid="diner-waiting-count"
                    className="border-b border-[#F6D3AE] bg-[#FFF8F0] px-4 py-2 text-xs font-semibold text-[#9A4A05] sm:px-5"
                >
                    {waiting} de {maxPending} {waiting === 1 ? 'pedido espera' : 'pedidos esperan'}{' '}
                    confirmación del mesero. Lo que aún no confirma no se suma a tu cuenta.
                </p>
            )}
            {cancelError && (
                <p
                    role="alert"
                    data-testid="diner-cancel-error"
                    className="border-b border-[#F3C7C3] bg-[#FFF7F6] px-4 py-2 text-xs text-[#B42318] sm:px-5"
                >
                    {cancelError}
                </p>
            )}
            <ul className="divide-y divide-[#EDF2F8]">
                {orders.map((order) => {
                    const status = dinerStatusCopy[order.status]
                    const counted = DINER_ACCEPTED.includes(order.status)
                    const cancellable = order.status === 'PENDING_APPROVAL'
                    const cancelling = cancellingId === order.id
                    return (
                        <li
                            key={order.id}
                            data-testid="diner-order"
                            data-order-status={order.status}
                            className="px-4 py-3 sm:px-5"
                        >
                            <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                    <span
                                        data-testid="diner-order-status"
                                        className={`inline-block rounded-md px-2 py-0.5 text-xs font-bold ${status.tone}`}
                                    >
                                        {status.label}
                                    </span>
                                    <p className="mt-1.5 text-sm text-[#243556]">
                                        {order.items
                                            .map((item) => `${item.quantity}× ${item.name}`)
                                            .join(', ')}
                                    </p>
                                    {order.status === 'REJECTED' && (
                                        <p
                                            data-testid="diner-order-reason"
                                            className="mt-1 text-xs text-[#B42318]"
                                        >
                                            {order.rejectedReason
                                                ? `Motivo: ${order.rejectedReason}`
                                                : 'El restaurante no pudo aceptar este pedido.'}
                                        </p>
                                    )}
                                    {order.status === 'CANCELLED' && order.cancelledByStaff && (
                                        <p
                                            data-testid="diner-order-reason"
                                            className="mt-1 text-xs text-[#53647D]"
                                        >
                                            {order.cancelledReason
                                                ? `El restaurante lo quitó de la cuenta. Motivo: ${order.cancelledReason}`
                                                : 'El restaurante lo quitó de la cuenta.'}
                                        </p>
                                    )}
                                </div>
                                <p
                                    className={`shrink-0 text-sm font-bold ${counted ? 'text-[#12234A]' : 'text-[#8996A9] line-through'}`}
                                >
                                    {money(order.total)}
                                </p>
                            </div>
                            {cancellable &&
                                (confirmingId === order.id ? (
                                    <div className="mt-2 flex items-center gap-2">
                                        <span className="text-xs text-[#53647D]">
                                            ¿Cancelar este pedido?
                                        </span>
                                        <button
                                            type="button"
                                            data-testid="diner-order-cancel-confirm"
                                            disabled={cancelling}
                                            onClick={() => onCancel(order.id)}
                                            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#B42318] px-3 text-xs font-bold text-white disabled:opacity-60"
                                        >
                                            {cancelling && (
                                                <LoaderCircle className="size-3.5 animate-spin" />
                                            )}
                                            Sí, cancelar
                                        </button>
                                        <button
                                            type="button"
                                            disabled={cancelling}
                                            onClick={() => setConfirmingId(null)}
                                            className="min-h-9 rounded-lg px-2 text-xs font-bold text-[#53647D]"
                                        >
                                            No
                                        </button>
                                    </div>
                                ) : (
                                    <button
                                        type="button"
                                        data-testid="diner-order-cancel"
                                        onClick={() => setConfirmingId(order.id)}
                                        className="mt-2 min-h-9 text-xs font-bold text-[#B42318] underline-offset-2 hover:underline"
                                    >
                                        Cancelar pedido
                                    </button>
                                ))}
                        </li>
                    )
                })}
            </ul>
        </section>
    )
}
