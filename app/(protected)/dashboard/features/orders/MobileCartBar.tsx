'use client'

import { QuantityStepper } from '@/app/components/ui/QuantityStepper'
import { useEffect, useId, useRef, useState } from 'react'
import { ArrowRight, ChevronUp, ShoppingCart, Trash2 } from 'lucide-react'
import type { useOrderCart } from '@/app/menu/[slug]/features/public-menu/useOrderCart'
import type { CartLine } from '@/app/menu/[slug]/features/public-menu/types'
import { removedIngredientsLabel } from '@/app/menu/[slug]/features/public-menu/removedIngredients'
import { CartLineActions } from './CartLineActions'

const money = (value: number) => value.toLocaleString('es-MX', { minimumFractionDigits: 2 })

/**
 * Barra inferior del drawer de nueva orden en pantallas chicas: resumen del carrito y
 * "Continuar". Al tocar el resumen se abre un popover con los productos en filas
 * compactas (no ocupa el flujo: sale hacia arriba, sobre el catálogo). Tocar un producto (o
 * "Editar") lo abre para cambiar extras, ingredientes y cantidad; "Comentario" agrega una nota
 * para cocina; el bote lo quita de una vez.
 */
export function MobileCartBar({
    cart,
    onContinue,
    onEditLine,
}: {
    cart: ReturnType<typeof useOrderCart>
    onContinue: () => void
    onEditLine: (line: CartLine) => void
}) {
    const [open, setOpen] = useState(false)
    const containerRef = useRef<HTMLDivElement>(null)
    const popoverId = useId()
    const isEmpty = cart.lines.length === 0
    const expanded = open && !isEmpty

    useEffect(() => {
        if (!expanded) return
        function handlePointerDown(event: PointerEvent) {
            if (!containerRef.current?.contains(event.target as Node)) setOpen(false)
        }
        function handleKeyDown(event: KeyboardEvent) {
            if (event.key !== 'Escape') return
            // El drawer no debe interpretar este Escape como "cerrar todo".
            event.stopPropagation()
            setOpen(false)
        }
        document.addEventListener('pointerdown', handlePointerDown)
        document.addEventListener('keydown', handleKeyDown)
        return () => {
            document.removeEventListener('pointerdown', handlePointerDown)
            document.removeEventListener('keydown', handleKeyDown)
        }
    }, [expanded])

    return (
        <div
            ref={containerRef}
            data-cy="mobile-cart-bar"
            className="relative shrink-0 border-t border-[#DCE5F3] bg-white p-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]"
        >
            {expanded && (
                <div
                    id={popoverId}
                    role="group"
                    aria-label="Productos de la orden"
                    data-cy="mobile-cart-popover"
                    className="absolute inset-x-2.5 bottom-[calc(100%+0.5rem)] z-10 overflow-hidden rounded-2xl border border-[#DCE5F3] bg-white shadow-[0_12px_32px_-12px_rgb(18_35_74_/_0.35)]"
                >
                    <ul className="max-h-[40svh] divide-y divide-[#EEF2F8] overflow-y-auto px-3">
                        {cart.lines.map((line) => (
                            <li key={line.key} className="py-2">
                                <div className="flex items-center gap-2">
                                    <button
                                        type="button"
                                        data-cy="mobile-cart-edit-line"
                                        onClick={() => {
                                            setOpen(false)
                                            onEditLine(line)
                                        }}
                                        aria-label={`Editar ${line.product.name}`}
                                        className="-my-1 min-w-0 flex-1 rounded-lg py-1 text-left transition active:bg-[#F4F7FF]"
                                    >
                                        <span className="block truncate text-[13px] font-semibold text-[#243556]">
                                            {line.product.name}
                                        </span>
                                        {line.selections.length > 0 && (
                                            <span className="block truncate text-[11px] text-[#65738A]">
                                                {line.selections
                                                    .map((selection) => selection.name)
                                                    .join(', ')}
                                            </span>
                                        )}
                                        {line.removedIngredients?.length ? (
                                            <span className="block truncate text-[11px] font-semibold text-[#B42318]">
                                                {removedIngredientsLabel(line.removedIngredients)}
                                            </span>
                                        ) : null}
                                        <span className="mt-0.5 block text-[13px] font-bold tabular-nums text-[#12234A]">
                                            ${money(line.unitPrice * line.quantity)}
                                        </span>
                                    </button>
                                    <QuantityStepper
                                        size="compact"
                                        value={line.quantity}
                                        onDecrement={() => cart.changeQuantity(line.key, -1)}
                                        onIncrement={() => cart.changeQuantity(line.key, 1)}
                                        decrementLabel={`Quitar una unidad de ${line.product.name}`}
                                        incrementLabel={`Agregar una unidad de ${line.product.name}`}
                                    />
                                    <button
                                        type="button"
                                        data-cy="mobile-cart-remove-line"
                                        onClick={() => cart.remove(line.key)}
                                        aria-label={`Eliminar ${line.product.name} de la orden`}
                                        // El ::after lleva el área táctil a 40px sin agrandar el ícono.
                                        className="relative grid size-8 shrink-0 place-items-center rounded-lg text-[#8996A9] transition after:absolute after:-inset-1 after:content-[''] hover:bg-[#FFF0EF] hover:text-[#B42318] active:bg-[#FFF0EF] active:text-[#B42318]"
                                    >
                                        <Trash2 className="size-4" aria-hidden="true" />
                                    </button>
                                </div>
                                <CartLineActions
                                    line={line}
                                    onEdit={() => {
                                        setOpen(false)
                                        onEditLine(line)
                                    }}
                                    onNoteChange={(note) =>
                                        cart.edit(line.key, line.selections, { note })
                                    }
                                />
                            </li>
                        ))}
                    </ul>
                    <div className="flex items-center justify-between border-t border-[#DCE5F3] bg-[#F8FAFE] px-3 py-2.5">
                        <span className="text-xs text-[#65738A]">Total estimado</span>
                        <strong className="font-display text-base text-[#12234A]">
                            ${money(cart.total)}
                        </strong>
                    </div>
                </div>
            )}
            <div className="flex items-center gap-2">
                <button
                    type="button"
                    disabled={isEmpty}
                    aria-expanded={expanded}
                    aria-controls={expanded ? popoverId : undefined}
                    onClick={() => setOpen((current) => !current)}
                    className="flex min-h-12 min-w-0 flex-1 items-center gap-2.5 rounded-xl px-2 text-left disabled:cursor-default"
                >
                    <span data-cart-target className="relative shrink-0 text-[#12234A]">
                        <ShoppingCart className="size-6" aria-hidden="true" />
                        {!isEmpty && (
                            <span className="absolute -right-2 -top-2 grid min-h-4 min-w-4 place-items-center rounded-full bg-[#2451C5] px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white">
                                {cart.totalItems > 99 ? '99+' : cart.totalItems}
                            </span>
                        )}
                    </span>
                    <span className="truncate text-sm font-bold text-[#12234A]">
                        {cart.totalItems} {cart.totalItems === 1 ? 'producto' : 'productos'}
                    </span>
                    {!isEmpty && (
                        <ChevronUp
                            className={`size-4 shrink-0 text-[#65738A] transition-transform ${expanded ? 'rotate-180' : ''}`}
                            aria-hidden="true"
                        />
                    )}
                </button>
                <span className="h-8 w-px shrink-0 bg-[#E3EAF6]" aria-hidden="true" />
                <button
                    type="button"
                    disabled={isEmpty}
                    onClick={onContinue}
                    className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[#2451C5] px-4 text-sm font-bold text-white transition hover:bg-[#1E40AF] disabled:cursor-not-allowed disabled:opacity-45"
                >
                    Continuar
                    <ArrowRight className="size-4" aria-hidden="true" />
                </button>
            </div>
        </div>
    )
}
