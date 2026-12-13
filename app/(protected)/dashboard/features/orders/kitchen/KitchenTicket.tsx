'use client'

import type { ReactNode } from 'react'
import {
    CloudOff,
    Armchair,
    Bike,
    CircleAlert,
    Clock3,
    LoaderCircle,
    MessageSquare,
    Package,
    ShoppingBag,
    StickyNote,
    TriangleAlert,
    Utensils,
} from 'lucide-react'
import type { Order } from '@/src/lib/api/order-types'
import { formatMoney } from '../../dashboard-data/formatters'
import { groupOrderOptions, orderNumberLabel } from '../orderDisplay'
import { packagingCount } from '@/src/lib/orders/packaging'
import { withoutLabel } from '@/app/menu/[slug]/features/public-menu/removedIngredients'
import {
    clockStart,
    elapsedMinutes,
    formatElapsed,
    preparingSince,
    urgencyFor,
    type KitchenColumn,
    type Urgency,
} from './kitchenRules'

// Ticket de cocina: número y reloj arriba, contexto mínimo, productos con sus cambios siempre
// visibles y una sola acción grande. Sin precios ni datos administrativos, salvo el total del
// pedido en Listos (para cobrarlo al entregar).

// Cada tipo con su color: se distingue desde lejos sin leer (mesa, para llevar, domicilio).
const fulfillment: Record<
    Order['fulfillmentType'],
    { label: string; icon: typeof Utensils; tag: string }
> = {
    DINE_IN: { label: 'Comer aquí', icon: Utensils, tag: 'bg-[#EEF1F6] text-[#243556]' },
    PICKUP: { label: 'Para llevar', icon: ShoppingBag, tag: 'bg-[#FFE9CC] text-[#8A4300]' },
    DELIVERY: { label: 'A domicilio', icon: Bike, tag: 'bg-[#DDF3E6] text-[#14532D]' },
}
const TABLE_TAG = 'bg-[#1E40AF] text-white'

const urgencyStyle: Record<
    Urgency,
    { stripe: string; chip: string; label: string | null; icon: typeof Clock3 }
> = {
    normal: {
        stripe: 'before:bg-transparent',
        chip: 'bg-[#F1F5F8] text-[#243556]',
        label: null,
        icon: Clock3,
    },
    warning: {
        stripe: 'before:bg-[#E8A100]',
        chip: 'bg-[#FFF4D1] text-[#7A5300]',
        label: 'Por vencer',
        icon: TriangleAlert,
    },
    critical: {
        stripe: 'before:bg-[#D92D20]',
        chip: 'bg-[#FEE4E2] text-[#A11A10]',
        label: 'Retrasado',
        icon: CircleAlert,
    },
}

const clockCaption: Record<KitchenColumn, string> = {
    incoming: 'Recibido hace',
    preparing: 'Recibido hace',
    ready: 'Listo hace',
}

/** Grupos que no son extras elegidos: lo que trae un combo o el premio de lealtad. */
const INFO_GROUPS = new Set(['Productos incluidos', 'Premio'])

function customerLabel(order: Order) {
    // El nombre solo sirve para llamar al cliente que recoge o recibe; en mesa basta la mesa.
    if (order.fulfillmentType === 'DINE_IN') return null
    const name = order.customerName?.trim()
    if (!name) return null
    return name
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => `${part[0]?.toUpperCase() ?? ''}${part.slice(1).toLowerCase()}`)
        .join(' ')
}

export function KitchenTicket({
    order,
    column,
    currency = 'MXN',
    now,
    targetMinutes,
    isNew,
    highlighted = false,
    isUpdating,
    errorMessage,
    action,
    disabled = false,
    onOpen,
    footer,
}: {
    order: Order
    column: KitchenColumn
    /** Solo en Listos se ve el total del pedido, para cobrarlo al entregar. */
    currency?: string
    now: number
    targetMinutes: number
    isNew: boolean
    /** Recién movido con Enter: confirma a la vista qué tarjeta se movió. */
    highlighted?: boolean
    isUpdating: boolean
    errorMessage?: string
    /** Acción principal de la columna (null: el pedido sale por otro flujo, p. ej. repartidor). */
    action: { label: string; className: string; onClick: () => void } | null
    /** Sin conexión: el botón espera (los cambios no se podrían guardar). */
    disabled?: boolean
    onOpen: () => void
    /** Panel extra (entrega a domicilio). */
    footer?: ReactNode
}) {
    const minutes = elapsedMinutes(clockStart(order, column), now)
    const urgency = urgencyFor(minutes, targetMinutes)
    const style = urgencyStyle[urgency]
    const UrgencyIcon = style.icon
    const mode = fulfillment[order.fulfillmentType]
    const ModeIcon = order.table ? Armchair : mode.icon
    const customer = customerLabel(order)
    const saving = order.creationState === 'pending'
    const uncertain = order.creationState === 'uncertain'
    // Tomado o movido sin internet: todavía no llega al servidor.
    const unsent =
        order.syncPending === true || (uncertain && order.provisionalNumber !== undefined)
    const number = orderNumberLabel(order)
    const preparingFrom = column === 'preparing' ? preparingSince(order) : null
    const note = order.notes?.trim()
    // Para llevar / domicilio: cuántos desechables sacar (aunque el cobro se haya quitado).
    const toPack = order.table ? 0 : packagingCount(order.items)

    return (
        <article
            data-cy="kitchen-ticket"
            data-order-id={order.id}
            data-urgency={urgency}
            aria-label={`Pedido ${number}${style.label ? `, ${style.label.toLowerCase()}` : ''}`}
            className={`relative overflow-hidden rounded-2xl border bg-white before:absolute before:inset-y-0 before:left-0 before:w-1.5 ${style.stripe} ${highlighted ? 'border-[#12234A] ring-2 ring-[#12234A]/25' : isNew ? 'border-[#7D9EF4] ring-2 ring-[#DCE6FF] motion-safe:animate-[order-arrival_500ms_ease-out]' : 'border-[#DCE5F3]'}`}
        >
            <div className="flex items-start justify-between gap-3 py-3 pl-5 pr-3">
                <div className="min-w-0">
                    <button
                        type="button"
                        onClick={onOpen}
                        disabled={saving || uncertain}
                        aria-label={`Ver detalle del pedido ${number}`}
                        className="rounded-md font-display text-[26px] font-bold leading-none tracking-[-.04em] text-[#12234A] outline-none hover:text-[#2451C5] focus-visible:ring-2 focus-visible:ring-[#1D5BFF] disabled:hover:text-[#12234A]"
                    >
                        {number}
                    </button>
                    {saving && (action || unsent) ? (
                        // Con internet y todavía guardándose: se puede empezar ya; el cambio de
                        // etapa queda en el dispositivo y se envía en cuanto el servidor la confirme.
                        <span
                            role="status"
                            data-cy="kitchen-ticket-saving"
                            className="ml-2 inline-flex animate-[saving-reveal_160ms_ease-out_600ms_both] items-center gap-1 align-middle text-[11px] font-bold uppercase tracking-[.08em] text-[#65738A]"
                        >
                            <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                            Guardando
                        </span>
                    ) : unsent ? (
                        <span
                            data-cy="kitchen-ticket-unsent"
                            title="Guardado en este dispositivo: se envía solo cuando vuelva el internet"
                            className="ml-2 inline-flex items-center gap-1 align-middle text-[11px] font-bold uppercase tracking-[.08em] text-[#9A6500]"
                        >
                            <CloudOff className="size-3.5" aria-hidden="true" />
                            Sin enviar
                        </span>
                    ) : (
                        isNew && (
                            <span className="ml-2 align-middle text-[11px] font-bold uppercase tracking-[.08em] text-[#2451C5]">
                                Nuevo
                            </span>
                        )
                    )}
                    <p
                        data-cy="kitchen-ticket-mode"
                        className="mt-2 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1"
                    >
                        <span
                            data-cy="kitchen-ticket-mode-tag"
                            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 text-base font-bold leading-6 ${order.table ? TABLE_TAG : mode.tag}`}
                        >
                            <ModeIcon className="size-5 shrink-0" aria-hidden="true" />
                            {order.table ? `Mesa ${order.table.number}` : mode.label}
                        </span>
                        {customer && (
                            <span className="min-w-0 truncate text-sm font-semibold text-[#53647D]">
                                <span className="sr-only"> · </span>
                                {customer}
                            </span>
                        )}
                    </p>
                </div>
                <div className="shrink-0 text-right">
                    <p
                        data-cy="kitchen-ticket-timer"
                        className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-base font-bold tabular-nums ${style.chip}`}
                        title={`${clockCaption[column]} ${formatElapsed(minutes)}`}
                    >
                        <UrgencyIcon className="size-4" aria-hidden="true" />
                        <span>
                            <span className="sr-only">{clockCaption[column]} </span>
                            {formatElapsed(minutes)}
                        </span>
                    </p>
                    {style.label && (
                        <p
                            className={`mt-1 text-xs font-bold uppercase tracking-[.06em] ${urgency === 'critical' ? 'text-[#A11A10]' : 'text-[#7A5300]'}`}
                        >
                            {style.label}
                        </p>
                    )}
                    {preparingFrom !== null && (
                        <p className="mt-1 text-xs font-medium text-[#65738A]">
                            {elapsedMinutes(preparingFrom, now) < 1
                                ? 'Empezó ahora'
                                : `Preparando ${formatElapsed(elapsedMinutes(preparingFrom, now))}`}
                        </p>
                    )}
                </div>
            </div>

            <ul
                className={`space-y-2.5 border-t border-[#EEF2F7] py-3 pl-5 pr-3 ${column === 'ready' ? 'text-sm' : ''}`}
            >
                {order.items.map((item, index) => (
                    <KitchenItem
                        key={item.id ?? `${item.productId}-${index}`}
                        item={item}
                        compact={column === 'ready'}
                    />
                ))}
            </ul>

            {toPack > 0 && (
                <p
                    data-cy="kitchen-ticket-packaging"
                    className="mx-3 mb-3 ml-5 flex items-center gap-2 rounded-lg bg-[#FFF1DC] px-3 py-2 text-sm font-bold leading-5 text-[#8A4300]"
                >
                    <Package className="size-4 shrink-0" aria-hidden="true" />
                    Empacar {toPack} {toPack === 1 ? 'desechable' : 'desechables'}
                </p>
            )}

            {note && column !== 'ready' && (
                <p className="mx-3 mb-3 ml-5 flex items-start gap-2 rounded-lg bg-[#FFF6DF] px-3 py-2 text-sm font-semibold leading-5 text-[#6E4B00]">
                    <StickyNote className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                    <span className="min-w-0 break-words">{note}</span>
                </p>
            )}

            {/* La copia guardada en el dispositivo no lleva montos: ahí no se muestra un $0. */}
            {column === 'ready' && !order.deviceCopy && (
                <p
                    data-cy="kitchen-ticket-total"
                    className="mx-3 mb-3 ml-5 flex items-baseline justify-between gap-3 rounded-lg bg-[#F3F6FB] px-3 py-2"
                >
                    <span className="text-sm font-semibold text-[#53647D]">Total del pedido</span>
                    <span className="font-display text-xl font-bold tabular-nums tracking-[-.02em] text-[#12234A]">
                        {formatMoney(order.total, currency)}
                    </span>
                </p>
            )}

            {footer}

            <div className="border-t border-[#EEF2F7] py-3 pl-5 pr-3">
                {saving && !action ? (
                    <p
                        role="status"
                        className="flex min-h-12 animate-[saving-reveal_160ms_ease-out_600ms_both] items-center justify-center gap-2 text-sm font-semibold text-[#65738A]"
                    >
                        <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                        Guardando orden…
                    </p>
                ) : uncertain && order.provisionalNumber === undefined ? (
                    <p
                        role="status"
                        className="flex min-h-12 items-center justify-center text-center text-sm font-semibold text-[#9A6500]"
                    >
                        {disabled
                            ? 'Sin conexión · se envía sola al volver'
                            : 'Sin confirmar · se reintenta sola'}
                    </p>
                ) : action ? (
                    <button
                        type="button"
                        data-cy="kitchen-ticket-action"
                        disabled={isUpdating || disabled}
                        title={disabled ? 'Sin conexión: se activa al volver' : undefined}
                        onClick={action.onClick}
                        className={`flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 text-base font-bold transition focus:outline-none focus-visible:ring-4 disabled:opacity-60 ${isUpdating ? 'disabled:cursor-wait' : 'disabled:cursor-not-allowed'} ${action.className}`}
                    >
                        {isUpdating && (
                            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                        )}
                        {action.label}
                    </button>
                ) : null}
                {errorMessage && (
                    <p role="alert" className="mt-2 text-sm font-semibold text-[#B42318]">
                        {errorMessage}
                    </p>
                )}
            </div>
        </article>
    )
}

/** Un renglón del pedido como lo lee cocina (también lo usa el detalle de solicitudes). */
export function KitchenItem({ item, compact }: { item: Order['items'][number]; compact: boolean }) {
    const groups = groupOrderOptions(item.options)
    const extras = groups.filter((group) => !INFO_GROUPS.has(group.name))
    const info = groups.filter((group) => INFO_GROUPS.has(group.name))
    const removed = item.removedIngredients ?? []
    return (
        <li>
            <p
                className={`flex gap-2 font-bold leading-snug text-[#12234A] ${compact ? 'text-[15px]' : 'text-[17px]'}`}
            >
                <span className="shrink-0 tabular-nums">{item.quantity}×</span>
                <span className="min-w-0 break-words">
                    {item.productName ?? item.name ?? item.productId}
                </span>
            </p>
            {item.notes && (
                <p className="mt-1 pl-7">
                    <span
                        data-cy="kitchen-item-note"
                        className="inline-flex max-w-full items-start gap-1.5 rounded-md border border-[#F2B77E] bg-[#FFF1E3] px-2 py-0.5 text-sm font-extrabold uppercase tracking-[.02em] text-[#9A4A05]"
                    >
                        <MessageSquare className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                        <span className="sr-only">Comentario: </span>
                        <span className="min-w-0 break-words">{item.notes}</span>
                    </span>
                </p>
            )}
            {(removed.length > 0 || extras.length > 0) && (
                <ul className="mt-1 space-y-0.5 pl-7">
                    {removed.map((ingredient) => (
                        <li
                            key={ingredient.ingredientId}
                            data-cy="kitchen-removed"
                            className="text-sm font-extrabold uppercase tracking-[.02em] text-[#B42318]"
                        >
                            {withoutLabel(ingredient.name)}
                        </li>
                    ))}
                    {extras.flatMap((group) =>
                        group.options.map((option) => (
                            <li
                                key={`${group.name}-${option.name}-${option.price ?? ''}`}
                                data-cy="kitchen-extra"
                                className="text-sm font-bold uppercase tracking-[.02em] text-[#1E40AF]"
                            >
                                <span aria-hidden="true">+ </span>
                                {option.name}
                                {option.quantity > 1 && ` ×${option.quantity}`}
                                {!/^(extras?|opciones)$/i.test(group.name) && (
                                    <span className="ml-1.5 text-xs font-semibold normal-case tracking-normal text-[#65738A]">
                                        {group.name}
                                    </span>
                                )}
                            </li>
                        )),
                    )}
                </ul>
            )}
            {info.map((group) =>
                group.name === 'Premio' ? (
                    <p key={group.name} className="mt-1 pl-7 text-sm font-semibold text-[#53647D]">
                        Premio de lealtad
                    </p>
                ) : (
                    <p key={group.name} className="mt-1 pl-7 text-sm text-[#53647D]">
                        <span className="font-semibold">Incluye:</span>{' '}
                        {group.options
                            .map(
                                (option) =>
                                    `${option.name}${option.quantity > 1 ? ` ×${option.quantity}` : ''}`,
                            )
                            .join(', ')}
                    </p>
                ),
            )}
        </li>
    )
}
