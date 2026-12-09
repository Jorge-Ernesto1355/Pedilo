'use client'

import {
    AlertCircle,
    Bike,
    CheckCircle2,
    Clock3,
    LoaderCircle,
    MapPin,
    MessageSquare,
    Phone,
    ShoppingBag,
    UtensilsCrossed,
    X,
} from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { ProgressiveImage } from '@/app/(protected)/create-menu/features/business-profile/ProgressiveImage'
import { useId, useRef } from 'react'
import type { Order } from '@/src/lib/api/order-types'
import { formatMoney } from '../../dashboard-data/formatters'
import { KitchenItem } from '../kitchen/KitchenTicket'
import { PIN_ONLY_ADDRESS_LABEL } from '../delivery/deliveryDispatch'
import { useIsSmallScreen } from '../useIsSmallScreen'
import {
    formatClock,
    formatWaiting,
    FULFILLMENT_LABEL,
    paymentSummary,
    requestGrandTotal,
    requestOrigin,
    TAKEN_MESSAGE,
    waitingMinutes,
} from './requestRules'
import { orderNumberLabel, type DecisionState } from './useOrderRequests'
import { useModalFocus } from './useModalFocus'

/**
 * Detalle de una solicitud: solo lo que guardó el pedido (nada inventado). Escritorio: panel
 * lateral. Celular: hoja desde abajo. Cerrar no cambia nada: la solicitud sigue esperando.
 */
export function RequestDetailPanel({
    order,
    state,
    now,
    timezone,
    currency,
    images,
    readOnly,
    keyboardActive,
    onAccept,
    onReject,
    onClose,
}: {
    order: Order
    state: DecisionState | undefined
    now: number
    timezone: string
    currency: string
    /** Foto de cada producto en el catálogo (si tiene). */
    images: Map<string, string>
    /** Sin conexión: se puede revisar, pero no responder. */
    readOnly: boolean
    /** false mientras el modal de rechazo está encima. */
    keyboardActive: boolean
    onAccept: () => void
    onReject: () => void
    onClose: () => void
}) {
    const reducedMotion = useReducedMotion()
    const small = useIsSmallScreen()
    const ref = useRef<HTMLElement>(null)
    const titleId = useId()
    useModalFocus(ref, onClose, keyboardActive)
    const busy = state?.phase === 'accepting' || state?.phase === 'rejecting'
    const taken = state?.phase === 'taken' ? state : null
    const failed = state?.phase === 'failed' ? state : null
    const minutes = waitingMinutes(order, now)
    const payment = paymentSummary(order)
    const discount = order.discountAmount ?? 0
    const loyaltyDiscount = order.loyaltyDiscountAmount ?? 0
    const deliveryFee = order.fulfillmentType === 'DELIVERY' ? (order.deliveryFee ?? 0) : 0
    const FulfillmentIcon =
        order.fulfillmentType === 'DELIVERY'
            ? Bike
            : order.fulfillmentType === 'PICKUP'
              ? ShoppingBag
              : UtensilsCrossed

    const enter = reducedMotion
        ? { initial: { opacity: 0 }, animate: { opacity: 1 } }
        : small
          ? { initial: { y: '100%' }, animate: { y: 0 } }
          : { initial: { x: '100%' }, animate: { x: 0 } }

    return (
        <div
            className="fixed inset-0 z-[70] flex items-end bg-[#10224A]/35 sm:items-stretch sm:justify-end"
            role="presentation"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget) onClose()
            }}
        >
            <motion.section
                ref={ref}
                tabIndex={-1}
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                data-cy="request-detail"
                {...enter}
                transition={{ type: 'spring', stiffness: 420, damping: 40, mass: 0.9 }}
                className="flex max-h-[92svh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-[0_-16px_48px_-24px_rgb(16_34_74_/_0.4)] outline-none sm:max-h-none sm:max-w-[460px] sm:rounded-none sm:border-l sm:border-[#DCE5F3] sm:shadow-[-24px_0_64px_-32px_rgb(16_34_74_/_0.35)]"
            >
                {/* Asa visual de la hoja en celular. */}
                <span
                    aria-hidden="true"
                    className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-[#DCE5F3] sm:hidden"
                />
                <header className="flex shrink-0 items-start justify-between gap-3 border-b border-[#EEF2F8] px-5 pb-4 pt-3 sm:px-6 sm:pt-6">
                    <div className="min-w-0">
                        <p className="text-xs font-bold uppercase tracking-[.15em] text-[#9A4A05]">
                            Solicitud · {requestOrigin(order)}
                        </p>
                        <h2
                            id={titleId}
                            className="mt-1 font-display text-[1.75rem] font-semibold leading-tight tracking-[-.04em] text-[#12234A]"
                        >
                            Pedido {orderNumberLabel(order)}
                        </h2>
                        <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[#65738A]">
                            <span>
                                Recibido a las{' '}
                                <strong className="font-semibold text-[#243556]">
                                    {formatClock(order.createdAt, timezone)}
                                </strong>
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                                <Clock3 className="size-3.5" aria-hidden="true" />
                                {minutes < 1
                                    ? 'Recién llegado'
                                    : `Esperando ${formatWaiting(minutes)}`}
                            </span>
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Cerrar detalle"
                        data-autofocus=""
                        data-cy="request-detail-close"
                        className="grid size-11 shrink-0 place-items-center rounded-xl text-[#8996A9] transition hover:bg-[#F5F8FC] hover:text-[#12234A]"
                    >
                        <X className="size-5" aria-hidden="true" />
                    </button>
                </header>

                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6">
                    <section aria-label="Cliente" className="grid gap-1">
                        <p className="text-lg font-bold text-[#12234A]">
                            {order.customerName?.trim() || 'Cliente sin nombre'}
                        </p>
                        {order.customerPhone ? (
                            <a
                                href={`tel:${order.customerPhone}`}
                                className="inline-flex w-fit items-center gap-2 text-[15px] font-semibold text-[#2451C5] hover:underline"
                            >
                                <Phone className="size-4" aria-hidden="true" />
                                {order.customerPhone}
                            </a>
                        ) : (
                            <p className="text-sm text-[#8996A9]">Sin teléfono</p>
                        )}
                    </section>

                    <section aria-label="Entrega" className="mt-4 rounded-2xl bg-[#F5F8FC] p-4">
                        <p className="flex items-center gap-2 text-[15px] font-bold text-[#12234A]">
                            <FulfillmentIcon className="size-4 text-[#2451C5]" aria-hidden="true" />
                            {order.table
                                ? `Mesa ${order.table.number} · ${FULFILLMENT_LABEL[order.fulfillmentType]}`
                                : FULFILLMENT_LABEL[order.fulfillmentType]}
                        </p>
                        {order.fulfillmentType === 'DELIVERY' && order.delivery && (
                            <div className="mt-2 flex gap-2 text-sm leading-6 text-[#243556]">
                                <MapPin
                                    className="mt-1 size-4 shrink-0 text-[#65738A]"
                                    aria-hidden="true"
                                />
                                <div className="min-w-0">
                                    <p className="break-words">
                                        {order.delivery.address ?? PIN_ONLY_ADDRESS_LABEL}
                                    </p>
                                    {order.delivery.neighborhood && (
                                        <p className="text-[#65738A]">
                                            {order.delivery.neighborhood}
                                        </p>
                                    )}
                                    {order.delivery.reference && (
                                        <p className="text-[#65738A]">
                                            Referencia: {order.delivery.reference}
                                        </p>
                                    )}
                                </div>
                            </div>
                        )}
                    </section>

                    <section aria-labelledby={`${titleId}-items`} className="mt-5">
                        <h3
                            id={`${titleId}-items`}
                            className="text-xs font-bold uppercase tracking-[.15em] text-[#65738A]"
                        >
                            Productos
                        </h3>
                        <ul className="mt-3 divide-y divide-[#EEF2F8]">
                            {order.items.map((item, index) => {
                                const image = images.get(item.productId)
                                return (
                                    <li
                                        key={item.id ?? `${item.productId}-${index}`}
                                        className="flex gap-3 py-3 first:pt-0"
                                    >
                                        {image && (
                                            <span className="size-12 shrink-0 overflow-hidden rounded-xl bg-[#F5F8FC]">
                                                <ProgressiveImage
                                                    width={48}
                                                    height={48}
                                                    src={image}
                                                    alt=""
                                                    sizes="48px"
                                                    className="h-full w-full object-cover"
                                                />
                                            </span>
                                        )}
                                        <ul className="min-w-0 flex-1">
                                            <KitchenItem item={item} compact />
                                        </ul>
                                        {typeof item.subtotal === 'number' && (
                                            <span className="shrink-0 text-sm font-semibold tabular-nums text-[#243556]">
                                                {formatMoney(item.subtotal, currency)}
                                            </span>
                                        )}
                                    </li>
                                )
                            })}
                        </ul>
                    </section>

                    {order.notes && (
                        <section aria-label="Notas del pedido" className="mt-4">
                            <p className="flex gap-2 rounded-2xl border border-[#F2B77E] bg-[#FFF8F0] p-3.5 text-sm font-semibold leading-6 text-[#7A3A04]">
                                <MessageSquare
                                    className="mt-1 size-4 shrink-0"
                                    aria-hidden="true"
                                />
                                <span className="min-w-0 break-words">{order.notes}</span>
                            </p>
                        </section>
                    )}

                    <section
                        aria-label="Totales y pago"
                        className="mt-5 border-t border-[#EEF2F8] pt-4"
                    >
                        <dl className="grid gap-1.5 text-sm text-[#243556]">
                            <Row label="Subtotal" value={formatMoney(order.subtotal, currency)} />
                            {discount > 0 && (
                                <Row
                                    label="Descuento"
                                    value={`−${formatMoney(discount, currency)}`}
                                />
                            )}
                            {loyaltyDiscount > 0 && (
                                <Row
                                    label={
                                        order.loyaltyReward
                                            ? `Premio de lealtad (${order.loyaltyReward.label})`
                                            : 'Premio de lealtad'
                                    }
                                    value={`−${formatMoney(loyaltyDiscount, currency)}`}
                                />
                            )}
                            {(order.packagingFee ?? 0) > 0 && (
                                <Row
                                    label="Desechables"
                                    value={formatMoney(order.packagingFee ?? 0, currency)}
                                />
                            )}
                            {deliveryFee > 0 && (
                                <Row label="Envío" value={formatMoney(deliveryFee, currency)} />
                            )}
                            <div className="mt-1 flex items-baseline justify-between gap-3 border-t border-dashed border-[#DCE5F3] pt-2">
                                <dt className="text-[15px] font-bold text-[#12234A]">Total</dt>
                                <dd className="font-display text-xl font-semibold tabular-nums text-[#12234A]">
                                    {formatMoney(requestGrandTotal(order), currency)}
                                </dd>
                            </div>
                        </dl>
                        <p className="mt-3 flex flex-wrap items-center gap-x-2 text-sm text-[#65738A]">
                            Pago:{' '}
                            <strong className="font-semibold text-[#243556]">
                                {payment.method}
                            </strong>
                            <span aria-hidden="true">·</span>
                            <span className={payment.paid ? 'font-semibold text-[#23814C]' : ''}>
                                {payment.status}
                            </span>
                        </p>
                    </section>
                </div>

                <footer className="shrink-0 border-t border-[#EEF2F8] bg-white px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 sm:px-6 sm:pb-6">
                    {taken ? (
                        <div role="status" data-cy="request-taken" className="grid gap-3">
                            <p className="flex items-start gap-2 rounded-xl bg-[#F1F4F8] px-3.5 py-3 text-sm font-semibold leading-5 text-[#243556]">
                                <CheckCircle2
                                    className="mt-0.5 size-4 shrink-0 text-[#65738A]"
                                    aria-hidden="true"
                                />
                                {TAKEN_MESSAGE[taken.outcome]}
                            </p>
                            <button
                                type="button"
                                onClick={onClose}
                                className="min-h-12 rounded-xl border border-[#DCE5F3] text-[15px] font-bold text-[#243556] transition hover:bg-[#F5F8FC]"
                            >
                                Cerrar
                            </button>
                        </div>
                    ) : (
                        <>
                            {failed && failed.action === 'accept' && (
                                <p
                                    role="alert"
                                    data-cy="request-accept-error"
                                    className="mb-3 flex items-start gap-2 rounded-xl bg-[#FEF3F2] px-3.5 py-3 text-sm font-semibold leading-5 text-[#B42318]"
                                >
                                    <AlertCircle
                                        className="mt-0.5 size-4 shrink-0"
                                        aria-hidden="true"
                                    />
                                    <span>No se pudo aceptar. {failed.message}</span>
                                </p>
                            )}
                            {readOnly && (
                                <p className="mb-3 text-sm font-semibold text-[#9A4A05]">
                                    Sin conexión: podrás responder en cuanto vuelva.
                                </p>
                            )}
                            <div className="grid grid-cols-[auto_1fr] gap-2">
                                <button
                                    type="button"
                                    onClick={onReject}
                                    disabled={busy || readOnly}
                                    data-cy="request-reject"
                                    className="min-h-14 rounded-xl border border-[#E7C3BF] px-5 text-[15px] font-bold text-[#B42318] transition hover:bg-[#FEF3F2] disabled:opacity-50"
                                >
                                    Rechazar
                                </button>
                                <button
                                    type="button"
                                    onClick={onAccept}
                                    disabled={busy || readOnly}
                                    data-cy="request-accept"
                                    className="inline-flex min-h-14 items-center justify-center gap-2 rounded-xl bg-[#1E40AF] px-5 text-base font-bold text-white transition hover:bg-[#183991] disabled:opacity-60 data-[busy=true]:cursor-wait data-[busy=true]:opacity-100"
                                    data-busy={state?.phase === 'accepting'}
                                >
                                    {state?.phase === 'accepting' ? (
                                        <>
                                            <LoaderCircle
                                                className="size-5 animate-spin"
                                                aria-hidden="true"
                                            />
                                            Aceptando…
                                        </>
                                    ) : failed?.action === 'accept' ? (
                                        'Reintentar aceptar'
                                    ) : (
                                        'Aceptar y enviar a cocina'
                                    )}
                                </button>
                            </div>
                        </>
                    )}
                </footer>
            </motion.section>
        </div>
    )
}

function Row({ label, value }: { label: string; value: string }) {
    return (
        <div className="flex items-baseline justify-between gap-3">
            <dt>{label}</dt>
            <dd className="tabular-nums">{value}</dd>
        </div>
    )
}
