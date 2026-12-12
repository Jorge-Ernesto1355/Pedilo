'use client'

import { Plus, SlidersHorizontal, Utensils } from 'lucide-react'
import { ProgressiveImage } from '@/app/(protected)/create-menu/features/business-profile/ProgressiveImage'
import type { PublicProduct } from '@/app/menu/[slug]/features/public-menu/publicCatalog.types'
import { hasAvailableOptions } from '@/app/menu/[slug]/features/public-menu/optionGroupValidation'
import {
    ROLL_OUT_DOWN,
    ROLL_OUT_UP,
    ROLL_TRANSITION,
    useAddedBurst,
} from '@/app/menu/[slug]/features/public-menu/AddToCartButton'

const ROLL = `absolute inset-0 grid place-items-center ${ROLL_TRANSITION}`

const money = (value: number) => value.toLocaleString('es-MX', { minimumFractionDigits: 2 })

/** Tarjeta de producto para la cuadrícula de 2 columnas del drawer en pantallas chicas. */
export function CompactProductCard({
    product,
    onSelect,
    onAdd,
    detailsOnCardClick = false,
}: {
    product: PublicProduct
    onSelect: () => void
    onAdd: () => void
    /**
     * Captura del restaurante: tocar la tarjeta abre la personalización (receta, extras,
     * cantidad) y el botón agrega directo si el producto no tiene opciones que elegir.
     */
    detailsOnCardClick?: boolean
}) {
    const hasOptions = hasAvailableOptions(product)
    const [burst, trigger] = useAddedBurst()
    const added = burst !== null
    const price = product.priceFinal ?? product.price_final ?? product.price
    const originalPrice = product.priceOriginal ?? product.price_original ?? product.price

    return (
        <article
            data-cy="public-product-card"
            data-product-id={product.id}
            // Toda la tarjeta abre la personalización; el nombre sigue siendo el control de
            // teclado y su clic sube hasta aquí (una sola apertura).
            onClick={detailsOnCardClick ? onSelect : undefined}
            className={`flex min-w-0 gap-2 rounded-2xl border border-[#E3EAF6] bg-white p-2 shadow-[0_1px_3px_rgb(18_35_74_/_0.06)] ${detailsOnCardClick ? 'cursor-pointer transition-colors hover:border-[#B9CDFD]' : ''}`}
        >
            <div
                data-product-image={product.id}
                className="grid size-14 shrink-0 place-items-center self-center overflow-hidden rounded-xl bg-[#EEF3FF] text-[#2451C5]"
            >
                {product.imageUrl ? (
                    <ProgressiveImage
                        width={56}
                        height={56}
                        src={product.imageUrl}
                        alt=""
                        sizes="56px"
                        className="h-full w-full object-cover"
                        fallback={<Utensils className="size-5" />}
                    />
                ) : (
                    <Utensils className="size-5" />
                )}
            </div>
            <div className="flex min-w-0 flex-1 flex-col justify-between gap-1">
                <button
                    type="button"
                    onClick={detailsOnCardClick ? undefined : onSelect}
                    className="min-w-0 text-left [overflow-wrap:anywhere]"
                >
                    <h3 className="line-clamp-2 text-[13px] font-semibold leading-4 text-[#12234A]">
                        {product.name}
                    </h3>
                </button>
                <div className="flex items-center justify-between gap-1">
                    <div className="min-w-0">
                        <p
                            className={`truncate text-sm font-bold leading-4 ${product.discount ? 'text-[#16803D]' : 'text-[#1E40AF]'}`}
                        >
                            ${money(price)}
                        </p>
                        {product.discount && (
                            <p className="text-[10px] leading-3 text-[#8996A9] line-through">
                                ${money(originalPrice)}
                            </p>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={(event) => {
                            // Sin esto el clic también llegaría a la tarjeta y abriría el modal.
                            event.stopPropagation()
                            if (hasOptions) {
                                onSelect()
                                return
                            }
                            onAdd()
                            trigger()
                        }}
                        aria-label={`${hasOptions ? 'Seleccionar opciones para' : 'Agregar al carrito:'} ${product.name}`}
                        // Pantallas chicas: botón de 40px con área táctil de 48px. Desde sm vuelve a
                        // 28px; el ::after mantiene ahí el área táctil en 44px.
                        // Al agregar se llena de azul y el «+» rueda hacia arriba para dejar ver +1, +2…
                        className={`relative grid size-10 shrink-0 place-items-center rounded-full transition-[background-color,color,transform] duration-200 after:absolute after:-inset-1 after:content-[''] active:scale-95 sm:size-7 sm:after:-inset-2 ${added ? 'bg-[#1E40AF] text-white' : 'bg-[#EEF3FF] text-[#2451C5] hover:bg-[#E2EBFF] active:bg-[#E2EBFF]'}`}
                    >
                        {hasOptions ? (
                            <SlidersHorizontal className="size-[18px] sm:size-3.5" />
                        ) : (
                            <span
                                className="relative block size-full overflow-hidden rounded-full"
                                aria-hidden="true"
                            >
                                <span className={`${ROLL} ${added ? ROLL_OUT_UP : ''}`}>
                                    <Plus className="size-5 sm:size-4" strokeWidth={2.5} />
                                </span>
                                <span className={`${ROLL} ${added ? '' : ROLL_OUT_DOWN}`}>
                                    {burst && (
                                        <span
                                            key={burst.count}
                                            className="pedilo-add-count text-[13px] font-extrabold tabular-nums sm:text-[11px]"
                                        >
                                            +{burst.count}
                                        </span>
                                    )}
                                </span>
                            </span>
                        )}
                    </button>
                </div>
            </div>
        </article>
    )
}
