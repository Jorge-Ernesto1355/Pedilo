'use client'

import { Plus, SlidersHorizontal, Utensils } from 'lucide-react'
import { useState } from 'react'
import { ProgressiveImage } from '@/app/(protected)/create-menu/features/business-profile/ProgressiveImage'
import type { PublicProduct } from './publicCatalog.types'
import { hasAvailableOptions } from './optionGroupValidation'

export function ProductCard({
    product,
    onSelect,
    onAdd,
    readOnly = false,
    detailsOnCardClick = false,
}: {
    product: PublicProduct
    onSelect: () => void
    onAdd: () => void
    /** Solo consulta (p. ej. restaurante cerrado): sin abrir opciones ni agregar. */
    readOnly?: boolean
    /**
     * Captura del restaurante: tocar la tarjeta abre la personalización (receta, extras,
     * cantidad) y el botón agrega directo si el producto no tiene opciones que elegir.
     */
    detailsOnCardClick?: boolean
}) {
    const hasOptions = hasAvailableOptions(product)
    const TitleWrapper = readOnly ? 'div' : 'button'
    const [feedbackKey, setFeedbackKey] = useState(0)

    function handleAdd() {
        onAdd()
        setFeedbackKey((current) => current + 1)
    }

    return (
        <article
            data-cy="public-product-card"
            data-product-id={product.id}
            // Captura del restaurante: toda la tarjeta abre la personalización; el nombre sigue
            // siendo el control de teclado y su clic sube hasta aquí.
            onClick={detailsOnCardClick && !readOnly ? onSelect : undefined}
            className={`flex w-full gap-4 border-b border-[#E8EEF6] py-5 text-left last:border-b-0 last:pb-0 first:pt-0 sm:gap-5 ${detailsOnCardClick && !readOnly ? 'cursor-pointer [&:hover_h3]:text-[#2451C5]' : ''}`}
        >
            <div
                data-product-image={product.id}
                className="relative grid size-24 shrink-0 place-items-center overflow-hidden rounded-xl bg-[#EEF3FF] text-[#2451C5] sm:size-28"
            >
                {product.imageUrl ? (
                    <ProgressiveImage
                        width={112}
                        height={112}
                        src={product.imageUrl}
                        alt=""
                        sizes="112px"
                        className="h-full w-full object-cover"
                    />
                ) : (
                    <Utensils className="size-6" />
                )}
            </div>
            <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-4">
                    <TitleWrapper
                        {...(readOnly
                            ? {}
                            : {
                                  type: 'button' as const,
                                  onClick: detailsOnCardClick ? undefined : onSelect,
                              })}
                        className="min-w-0 max-w-full whitespace-normal text-left [overflow-wrap:anywhere]"
                    >
                        <h3 className="font-display text-base tracking-[-.025em] text-[#12234A]">
                            {product.name}
                        </h3>
                        {product.type === 'COMBO' && (
                            <span className="mt-1 inline-block text-xs font-semibold text-[#65738A]">
                                Combo
                            </span>
                        )}
                        {product.includedProducts && product.includedProducts.length > 0 && (
                            <p className="mt-1 text-xs leading-5 text-[#65738A]">
                                Incluye:{' '}
                                {product.includedProducts
                                    .map(
                                        (item) =>
                                            `${item.quantity && item.quantity > 1 ? `${item.quantity}× ` : ''}${item.product.name}`,
                                    )
                                    .join(', ')}
                            </p>
                        )}
                        {hasOptions && (
                            <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-[#2451C5]">
                                <SlidersHorizontal className="size-3" aria-hidden="true" />
                                Personalizable
                            </span>
                        )}
                        {product.description && (
                            <p className="mt-1 max-w-full whitespace-normal text-sm leading-5 text-[#65738A] [overflow-wrap:anywhere]">
                                {product.description}
                            </p>
                        )}
                    </TitleWrapper>
                    <div className="shrink-0 text-right">
                        <p
                            className={`text-lg font-bold ${product.discount ? 'text-[#16803D]' : 'text-[#1E40AF]'}`}
                        >
                            $
                            {(
                                product.priceFinal ??
                                product.price_final ??
                                product.price
                            ).toLocaleString('es-MX', { minimumFractionDigits: 2 })}
                        </p>
                        {product.discount && (
                            <>
                                <p className="text-xs text-[#8996A9] line-through">
                                    $
                                    {(
                                        product.priceOriginal ??
                                        product.price_original ??
                                        product.price
                                    ).toLocaleString('es-MX', { minimumFractionDigits: 2 })}
                                </p>
                                <span className="text-[10px] font-bold text-[#16803D]">
                                    {product.discount.label}
                                </span>
                            </>
                        )}
                    </div>
                </div>
                {!readOnly && (
                    <button
                        type="button"
                        onClick={(event) => {
                            // Sin esto el clic también llegaría a la tarjeta y abriría el modal.
                            event.stopPropagation()
                            if (hasOptions) onSelect()
                            else handleAdd()
                        }}
                        aria-label={`${hasOptions ? 'Seleccionar opciones para' : 'Agregar al carrito:'} ${product.name}`}
                        className="mt-3 inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-[#EEF3FF] px-3 py-2 text-xs font-bold text-[#2451C5] transition-[background-color,box-shadow,transform] duration-200 hover:bg-[#E2EBFF] active:scale-[.98] sm:min-h-8 sm:px-2.5 sm:py-1.5"
                    >
                        {hasOptions ? (
                            <SlidersHorizontal className="size-3.5" />
                        ) : (
                            <span
                                key={feedbackKey}
                                className={feedbackKey > 0 ? 'pedilo-cart-add-feedback' : undefined}
                            >
                                <Plus className="size-3.5" />
                            </span>
                        )}
                        {hasOptions ? 'Seleccionar opciones' : 'Agregar al carrito'}
                    </button>
                )}
            </div>
        </article>
    )
}
