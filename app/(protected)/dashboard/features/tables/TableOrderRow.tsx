import type { ReactNode } from 'react'
import type { Order, OrderStatus } from '@/src/lib/api/order-types'
import { groupOrderOptions, removedIngredientsLabel } from '../orders/orderDisplay'
import { formatBusinessTime, formatMoney } from '../dashboard-data/formatters'

export const TABLE_TIMEZONE = 'America/Mazatlan'

const statusLabel: Partial<Record<OrderStatus, { label: string; tone: string }>> = {
    PENDING: { label: 'Aceptado', tone: 'bg-[#FFF7D6] text-[#9A6700]' },
    PREPARING: { label: 'En preparación', tone: 'bg-[#EEF3FF] text-[#2451C5]' },
    READY: { label: 'Listo', tone: 'bg-[#EEF8F2] text-[#23794A]' },
    CANCELLED: { label: 'Cancelado', tone: 'bg-[#FFF3F1] text-[#B42318]' },
    REJECTED: { label: 'Rechazado', tone: 'bg-[#F1F4F8] text-[#53647D]' },
}

/** Un pedido de la cuenta de una mesa (detalle de la mesa y "Cuentas anteriores"). */
export function TableOrderRow({
    order,
    muted,
    children,
}: {
    order: Order
    muted?: boolean
    children?: ReactNode
}) {
    const status = statusLabel[order.status]
    const waiting = order.status === 'PENDING_APPROVAL'
    return (
        <article
            data-testid="table-detail-order"
            data-order-status={order.status}
            className={`rounded-2xl border p-4 ${waiting ? 'border-[#F2B77E] bg-[#FFFBF6]' : 'border-[#DCE5F3] bg-white'} ${muted ? 'opacity-75' : ''}`}
        >
            <div className="flex items-start justify-between gap-3">
                <div>
                    <p className="font-display text-lg font-bold tracking-[-.03em] text-[#10224A]">
                        #{String(order.orderNumber).padStart(3, '0')}
                    </p>
                    <p className="text-xs text-[#8996A9]">
                        {formatBusinessTime(order.createdAt, TABLE_TIMEZONE)} ·{' '}
                        {order.source === 'RESTAURANT'
                            ? 'Capturado por el restaurante'
                            : 'Desde el QR'}
                    </p>
                </div>
                <div className="text-right">
                    <p
                        className={`font-display text-lg font-bold ${muted ? 'text-[#8996A9] line-through' : 'text-[#10224A]'}`}
                    >
                        {formatMoney(order.total, 'MXN')}
                    </p>
                    {status && (
                        <span
                            className={`mt-1 inline-block rounded-md px-2 py-0.5 text-[11px] font-bold ${status.tone}`}
                        >
                            {status.label}
                        </span>
                    )}
                </div>
            </div>
            <ul className="mt-3 space-y-1.5 text-sm text-[#243556]">
                {order.items.map((item, index) => (
                    <li key={item.id ?? `${item.productId}-${index}`}>
                        <span className="mr-1 text-xs text-[#8996A9]">{item.quantity}×</span>
                        <span className="font-semibold">{item.productName ?? item.name}</span>
                        {removedIngredientsLabel(item.removedIngredients) && (
                            <span className="block pl-5 text-xs font-semibold text-[#B42318]">
                                {removedIngredientsLabel(item.removedIngredients)}
                            </span>
                        )}
                        {groupOrderOptions(item.options).map((group) => (
                            <span key={group.name} className="block pl-5 text-xs text-[#65738A]">
                                {group.name}:{' '}
                                {group.options.map((option) => option.name).join(', ')}
                            </span>
                        ))}
                    </li>
                ))}
            </ul>
            {order.notes?.trim() && (
                <p className="mt-2 rounded-lg bg-[#FFF8E8] px-2.5 py-1.5 text-xs text-[#7A5200]">
                    Nota: {order.notes}
                </p>
            )}
            {order.status === 'REJECTED' && (
                <p
                    data-testid="table-detail-rejected-reason"
                    className="mt-2 text-xs text-[#53647D]"
                >
                    {order.rejectedReason
                        ? `Motivo: ${order.rejectedReason}`
                        : 'Rechazado sin motivo.'}
                </p>
            )}
            {order.status === 'CANCELLED' && order.cancelledReason && (
                <p
                    data-testid="table-detail-cancelled-reason"
                    className="mt-2 text-xs text-[#53647D]"
                >
                    Motivo: {order.cancelledReason}
                </p>
            )}
            {children}
        </article>
    )
}
