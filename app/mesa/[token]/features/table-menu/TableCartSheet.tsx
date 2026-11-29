'use client'

import { useState } from 'react'
import { Minus, Pencil, Plus, Send } from 'lucide-react'
import { Modal } from '@/app/components/ui/Modal'
import type { CartLine } from '@/app/menu/[slug]/features/public-menu/types'
import { money } from './money'

export type PriceChange = { expectedSubtotal: number; currentSubtotal: number }

/**
 * Carrito de la mesa: solo productos y una nota. Nada de nombre, teléfono ni forma de pago;
 * el pedido le llega al mesero para que lo confirme.
 */
export function TableCartSheet({
    open,
    tableNumber,
    lines,
    total,
    submitting,
    error,
    priceChange,
    limitMessage,
    onClose,
    onChangeQuantity,
    onEditLine,
    onSubmit,
}: {
    open: boolean
    tableNumber: number
    lines: CartLine[]
    total: number
    submitting: boolean
    error: string | null
    priceChange: PriceChange | null
    /** El comensal llegó al máximo de pedidos esperando al mesero: no puede enviar más. */
    limitMessage: string | null
    onClose: () => void
    onChangeQuantity: (key: string, delta: number) => void
    onEditLine: (line: CartLine) => void
    onSubmit: (notes: string, acceptPriceChange: boolean) => void
}) {
    const [notes, setNotes] = useState('')

    return (
        <Modal
            open={open}
            onClose={onClose}
            closeDisabled={submitting}
            title={`Tu pedido · Mesa ${tableNumber}`}
            description="El mesero lo confirma antes de mandarlo a cocina."
            size="sm"
            testId="table-cart"
            footer={
                <div className="space-y-3">
                    <div className="flex items-baseline justify-between">
                        <span className="text-sm font-semibold text-[#53647D]">
                            Total del pedido
                        </span>
                        <strong
                            data-testid="table-cart-total"
                            className="font-display text-xl text-[#12234A]"
                        >
                            {money(priceChange?.currentSubtotal ?? total)}
                        </strong>
                    </div>
                    <button
                        type="button"
                        data-testid="table-cart-submit"
                        disabled={submitting || lines.length === 0 || Boolean(limitMessage)}
                        onClick={() => onSubmit(notes.trim(), Boolean(priceChange))}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#1E40AF] px-4 py-3 text-sm font-bold text-white transition hover:bg-[#183991] disabled:cursor-not-allowed disabled:opacity-60"
                    >
                        <Send className="size-4" />
                        {submitting
                            ? 'Enviando…'
                            : priceChange
                              ? 'Enviar con el precio actual'
                              : 'Enviar pedido al mesero'}
                    </button>
                </div>
            }
        >
            {lines.length === 0 ? (
                <p className="py-6 text-center text-sm text-[#65738A]">Tu pedido está vacío.</p>
            ) : (
                <ul className="divide-y divide-[#EDF2F8]">
                    {lines.map((line) => (
                        <li
                            key={line.key}
                            data-testid="table-cart-line"
                            className="flex items-start gap-3 py-3"
                        >
                            <div className="min-w-0 flex-1">
                                <p className="font-semibold text-[#12234A]">{line.product.name}</p>
                                {line.selections.length > 0 && (
                                    <p className="mt-0.5 text-xs text-[#65738A]">
                                        {line.selections
                                            .map((selection) =>
                                                selection.quantity > 1
                                                    ? `${selection.name} ×${selection.quantity}`
                                                    : selection.name,
                                            )
                                            .join(', ')}
                                    </p>
                                )}
                                <p className="mt-1 text-sm text-[#53647D]">
                                    {money(line.unitPrice * line.quantity)}
                                </p>
                                {line.selections.length > 0 && (
                                    <button
                                        type="button"
                                        onClick={() => onEditLine(line)}
                                        className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-[#2451C5]"
                                    >
                                        <Pencil className="size-3" /> Cambiar
                                    </button>
                                )}
                            </div>
                            <div className="flex items-center gap-1.5">
                                <button
                                    type="button"
                                    aria-label={`Quitar uno de ${line.product.name}`}
                                    disabled={submitting}
                                    onClick={() => onChangeQuantity(line.key, -1)}
                                    className="grid size-10 place-items-center rounded-xl border border-[#D7E1EF] text-[#243556]"
                                >
                                    <Minus className="size-4" />
                                </button>
                                <span className="w-6 text-center font-bold text-[#12234A]">
                                    {line.quantity}
                                </span>
                                <button
                                    type="button"
                                    aria-label={`Agregar otro de ${line.product.name}`}
                                    disabled={submitting}
                                    onClick={() => onChangeQuantity(line.key, 1)}
                                    className="grid size-10 place-items-center rounded-xl border border-[#D7E1EF] text-[#243556]"
                                >
                                    <Plus className="size-4" />
                                </button>
                            </div>
                        </li>
                    ))}
                </ul>
            )}
            {lines.length > 0 && (
                <label className="mt-3 block">
                    <span className="mb-1.5 block text-xs font-semibold text-[#65738A]">
                        Nota para la cocina (opcional)
                    </span>
                    <textarea
                        data-testid="table-cart-notes"
                        value={notes}
                        maxLength={200}
                        rows={2}
                        onChange={(event) => setNotes(event.target.value)}
                        placeholder="Ej. sin cebolla"
                        className="w-full resize-none rounded-xl border border-[#D7E1EF] px-3 py-2 text-sm text-[#243556] outline-none focus:border-[#2451C5] focus:ring-2 focus:ring-[#2451C5]/15"
                    />
                </label>
            )}
            {priceChange && (
                <p
                    role="alert"
                    className="mt-3 rounded-xl bg-[#FFF8EC] px-3 py-2 text-sm text-[#8A4B00]"
                >
                    Algunos precios cambiaron. El total ahora es{' '}
                    {money(priceChange.currentSubtotal)} (antes{' '}
                    {money(priceChange.expectedSubtotal)}).
                </p>
            )}
            {limitMessage && (
                <p
                    role="status"
                    data-testid="table-cart-limit"
                    className="mt-3 rounded-xl bg-[#FFF8EC] px-3 py-2 text-sm font-semibold text-[#8A4B00]"
                >
                    {limitMessage}
                </p>
            )}
            {error && (
                <p
                    role="alert"
                    data-testid="table-cart-error"
                    className="mt-3 rounded-xl bg-[#FFF4F2] px-3 py-2 text-sm text-[#B42318]"
                >
                    {error}
                </p>
            )}
        </Modal>
    )
}
