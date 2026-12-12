'use client'

import { Plus, SlidersHorizontal, Utensils } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { ProgressiveImage } from '@/app/(protected)/create-menu/features/business-profile/ProgressiveImage'
import { AddToCartButton } from './AddToCartButton'
import type { PublicProduct } from './publicCatalog.types'
import { canAddProductToCart, hasAvailableOptions } from './optionGroupValidation'

/** Cuánto se queda el botón en «Agregado» antes de volver a «Agregar al carrito». */
const ADDED_FEEDBACK_MS = 1_400

type ProductCardProps = {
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
    /**
     * `card`: tarjeta vertical con la imagen arriba, para el menú del cliente (en cuadrícula).
     * `row`: fila compacta con la imagen a un lado, para la captura rápida del personal.
     * Por defecto, `row` en la captura (`detailsOnCardClick`) y `card` en los demás. La captura
     * también puede usar `card`: entonces lleva botones aparte para opciones y para agregar.
     */
    layout?: 'card' | 'row'
}

export function ProductCard({ layout, ...props }: ProductCardProps) {
    const resolved = layout ?? (props.detailsOnCardClick ? 'row' : 'card')
    return resolved === 'row' ? <ProductRow {...props} /> : <ProductShowcaseCard {...props} />
}

function formatMoney(value: number) {
    return value.toLocaleString('es-MX', { minimumFractionDigits: 2 })
}

function finalPrice(product: PublicProduct) {
    return product.priceFinal ?? product.price_final ?? product.price
}

function originalPrice(product: PublicProduct) {
    return product.priceOriginal ?? product.price_original ?? product.price
}

function includedSummary(product: PublicProduct) {
    if (!product.includedProducts?.length) return null
    return product.includedProducts
        .map(
            (item) =>
                `${item.quantity && item.quantity > 1 ? `${item.quantity}× ` : ''}${item.product.name}`,
        )
        .join(', ')
}

/**
 * Dice si el producto no se puede agregar tal cual: tiene opciones obligatorias o es un combo
 * con algo que elegir. Los extras opcionales no cuentan: se agrega sin ellos.
 */
function needsChoiceBeforeAdding(product: PublicProduct) {
    const comboChoice =
        product.comboOptionGroups?.some((group) =>
            group.products.some((choice) => choice.product.isAvailable),
        ) ?? false
    return comboChoice || !canAddProductToCart(product)
}

/**
 * Agregar confirma en el mismo botón («Agregado») durante un momento. Si antes hay que elegir
 * (`opensFor`), el botón abre la personalización y la confirmación llega al agregar desde ahí.
 * La captura del personal abre la personalización con cualquier opción; el menú del cliente,
 * solo cuando hay algo obligatorio que elegir.
 */
function useAddToCart(
    product: PublicProduct,
    onSelect: () => void,
    onAdd: () => void,
    opensFor: 'any-option' | 'required-choice' = 'any-option',
) {
    const hasOptions = hasAvailableOptions(product)
    const needsChoice =
        opensFor === 'any-option' ? hasOptions : hasOptions && needsChoiceBeforeAdding(product)
    const [addedAt, setAddedAt] = useState(0)
    useEffect(() => {
        if (!addedAt) return
        const timer = window.setTimeout(() => setAddedAt(0), ADDED_FEEDBACK_MS)
        return () => window.clearTimeout(timer)
    }, [addedAt])
    const add = useCallback(() => {
        if (needsChoice) {
            onSelect()
            return
        }
        onAdd()
        setAddedAt(Date.now())
    }, [needsChoice, onAdd, onSelect])
    return { hasOptions, needsChoice, add, added: addedAt > 0, feedbackKey: addedAt }
}

/**
 * Tarjeta vertical del menú del cliente: imagen, nombre y precio, descripción y un botón.
 * Tocar cualquier parte de la tarjeta abre el detalle (ingredientes, extras, cantidad); el botón
 * agrega directo, salvo que haya algo obligatorio que elegir.
 */
function ProductShowcaseCard({
    product,
    onSelect,
    onAdd,
    readOnly = false,
    detailsOnCardClick = false,
}: ProductCardProps) {
    const { hasOptions, needsChoice, add } = useAddToCart(
        product,
        onSelect,
        onAdd,
        'required-choice',
    )
    const [expanded, setExpanded] = useState(false)
    const nameRef = useRef<HTMLHeadingElement>(null)
    const descriptionRef = useRef<HTMLParagraphElement>(null)
    const truncated = useTruncated([nameRef, descriptionRef], expanded)
    const included = includedSummary(product)
    const descriptionId = `product-${product.id}-description`
    const Opener = readOnly ? 'div' : 'button'
    const openerProps = readOnly
        ? {}
        : {
              // Sin onClick: su clic (o Enter con el teclado) sube a la tarjeta, que abre el detalle.
              type: 'button' as const,
              'aria-label': `Ver detalle de ${product.name}`,
          }

    return (
        <article
            data-cy="public-product-card"
            data-product-id={product.id}
            onClick={readOnly ? undefined : onSelect}
            className={`flex min-w-0 flex-col rounded-2xl ${readOnly ? '' : 'cursor-pointer [&:hover_h3]:text-[#2451C5]'} border border-[#E3EAF4] bg-white p-2.5 shadow-[0_1px_2px_rgba(16,34,74,.04),0_10px_28px_-22px_rgba(16,34,74,.45)]`}
        >
            <Opener
                {...openerProps}
                data-product-image={product.id}
                className="relative block aspect-[4/3] w-full overflow-hidden rounded-xl bg-[#EEF3FF] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#2451C5]/25"
            >
                {product.imageUrl ? (
                    <ProgressiveImage
                        width={640}
                        height={480}
                        src={product.imageUrl}
                        alt=""
                        sizes="(min-width: 1024px) 320px, (min-width: 640px) 50vw, 100vw"
                        className="absolute inset-0 h-full w-full object-cover"
                        fallback={<ImagePlaceholder />}
                    />
                ) : (
                    <ImagePlaceholder />
                )}
                {product.discount && (
                    <span className="absolute left-2 top-2 rounded-lg bg-[#16803D] px-2 py-1 text-[11px] font-bold text-white">
                        {product.discount.label}
                    </span>
                )}
            </Opener>

            <div className="flex min-w-0 flex-1 flex-col px-1.5 pb-1 pt-3">
                {/* Nombre y precio en la misma fila: el nombre se recorta, el precio nunca. Una palabra
                    larga que no cabe junto al precio se parte por sílaba con guion (hyphens-auto),
                    no a media letra. */}
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3">
                    <h3
                        ref={nameRef}
                        title={product.name}
                        className={`font-display text-[17px] leading-6 tracking-[-.02em] text-[#12234A] hyphens-auto [overflow-wrap:anywhere] ${expanded ? '' : 'line-clamp-2'}`}
                    >
                        {product.name}
                    </h3>
                    <div className="text-right leading-6">
                        <p
                            className={`whitespace-nowrap text-[17px] font-bold tabular-nums ${product.discount ? 'text-[#16803D]' : 'text-[#1E40AF]'}`}
                        >
                            ${formatMoney(finalPrice(product))}
                        </p>
                        {product.discount && (
                            <p className="whitespace-nowrap text-xs tabular-nums leading-4 text-[#8996A9] line-through">
                                ${formatMoney(originalPrice(product))}
                            </p>
                        )}
                    </div>
                </div>

                {(hasOptions || product.type === 'COMBO') && (
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {product.type === 'COMBO' && (
                            <span className="rounded-md bg-[#F2F5FA] px-1.5 py-0.5 text-[11px] font-bold text-[#4D5D78]">
                                Combo
                            </span>
                        )}
                        {hasOptions && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-[#EEF3FF] px-1.5 py-0.5 text-[11px] font-bold text-[#2451C5]">
                                {/* En la captura del personal («Nueva orden») va sin icono. */}
                                {!detailsOnCardClick && (
                                    <SlidersHorizontal className="size-3" aria-hidden="true" />
                                )}
                                Personalizable
                            </span>
                        )}
                    </div>
                )}

                {product.description && (
                    <p
                        ref={descriptionRef}
                        id={descriptionId}
                        className={`mt-1.5 text-sm leading-5 text-[#65738A] [overflow-wrap:anywhere] ${expanded ? '' : 'line-clamp-3'}`}
                    >
                        {product.description}
                    </p>
                )}
                {included && (
                    <p
                        className={`mt-1 text-xs leading-5 text-[#65738A] [overflow-wrap:anywhere] ${expanded ? '' : 'line-clamp-2'}`}
                    >
                        <span className="font-semibold text-[#4D5D78]">Incluye:</span> {included}
                    </p>
                )}
                {(truncated || expanded) && (
                    <button
                        type="button"
                        aria-expanded={expanded}
                        aria-controls={product.description ? descriptionId : undefined}
                        onClick={(event) => {
                            // «Ver más» solo expande el texto; no abre el detalle.
                            event.stopPropagation()
                            setExpanded((current) => !current)
                        }}
                        className="mt-1 self-start rounded text-xs font-bold text-[#2451C5] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2451C5]/30"
                    >
                        {expanded ? 'Ver menos' : 'Ver más'}
                    </button>
                )}

                {!readOnly && detailsOnCardClick && (
                    <CaptureCardActions product={product} onSelect={onSelect} onAdd={onAdd} />
                )}
                {!readOnly && !detailsOnCardClick && (
                    // mt-auto: en una fila de la cuadrícula los botones quedan alineados abajo.
                    <div className="mt-auto pt-3">
                        <AddToCartButton
                            productName={product.name}
                            label={needsChoice ? 'Seleccionar opciones' : 'Agregar al carrito'}
                            opensOptions={needsChoice}
                            onPress={add}
                        />
                    </div>
                )}
            </div>
        </article>
    )
}

/**
 * Botones de la tarjeta en la captura del personal. Sin opciones, solo «Agregar al carrito». Con
 * opciones que se pueden omitir, dos botones: «Opciones» abre la personalización y «Agregar» lo
 * pone tal cual, sin pasar por el modal. Si hay algo obligatorio que elegir, solo «Opciones».
 * `onAdd` agrega como toque rápido: dos toques seguidos suman a la misma línea del carrito.
 */
function CaptureCardActions({
    product,
    onSelect,
    onAdd,
}: Pick<ProductCardProps, 'product' | 'onSelect' | 'onAdd'>) {
    const hasOptions = hasAvailableOptions(product)
    const canAddDirectly = !hasOptions || !needsChoiceBeforeAdding(product)
    const twoButtons = hasOptions && canAddDirectly

    return (
        // mt-auto: en una fila de la cuadrícula los botones quedan alineados abajo.
        <div className={`mt-auto pt-3 ${twoButtons ? 'grid grid-cols-2 gap-2' : ''}`}>
            {hasOptions && (
                <button
                    type="button"
                    onClick={(event) => {
                        // Sin esto el clic también llegaría a la tarjeta y abriría el detalle dos veces.
                        event.stopPropagation()
                        onSelect()
                    }}
                    aria-label={`Seleccionar opciones para ${product.name}`}
                    className={`flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-bold transition-[background-color,transform] duration-200 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#2451C5]/25 active:scale-[.98] ${twoButtons ? 'border border-[#C9D7F2] bg-white text-[#2451C5] hover:bg-[#F4F7FF]' : 'bg-[#1E40AF] text-white hover:bg-[#183991]'}`}
                >
                    {twoButtons ? 'Opciones' : 'Seleccionar opciones'}
                </button>
            )}
            {canAddDirectly && (
                // Sin animación ni icono: el producto aparece en «Tu orden» y nada más.
                <button
                    type="button"
                    onClick={(event) => {
                        // Sin esto el clic también llegaría a la tarjeta y abriría el detalle.
                        event.stopPropagation()
                        onAdd()
                    }}
                    aria-label={`Agregar al carrito: ${product.name}`}
                    // Tampoco el encogimiento global de PressFeedback.
                    data-press="off"
                    className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-[#1E40AF] px-3 text-sm font-bold text-white transition-colors duration-200 hover:bg-[#183991] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#2451C5]/25"
                >
                    {twoButtons ? 'Agregar' : 'Agregar al carrito'}
                </button>
            )}
        </div>
    )
}

/**
 * Dice si alguno de los textos recortados con line-clamp no cabe. Se vuelve a medir cuando
 * cambia el ancho de la tarjeta; expandido no se mide (todo está visible).
 */
function useTruncated(refs: Array<RefObject<HTMLElement | null>>, expanded: boolean): boolean {
    const [truncated, setTruncated] = useState(false)
    useLayoutEffect(() => {
        if (expanded) return
        const elements = refs.map((ref) => ref.current).filter((el): el is HTMLElement => !!el)
        const measure = () =>
            setTruncated(elements.some((el) => el.scrollHeight - el.clientHeight > 1))
        measure()
        if (typeof ResizeObserver === 'undefined') return
        const observer = new ResizeObserver(measure)
        elements.forEach((el) => observer.observe(el))
        return () => observer.disconnect()
        // Las refs son estables; solo importa volver a medir al cerrar «Ver más».
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [expanded])
    return truncated
}

/** Producto sin foto (o con una que ya no carga): mismo tamaño, fondo azul suave y cubiertos. */
function ImagePlaceholder() {
    return (
        <span
            aria-hidden="true"
            className="absolute inset-0 grid place-items-center bg-[linear-gradient(160deg,#F4F7FF_0%,#E6EDFB_100%)] text-[#2451C5]"
        >
            <span className="grid size-14 place-items-center rounded-2xl bg-white/80 shadow-[0_8px_20px_-14px_rgba(16,34,74,.5)]">
                <Utensils className="size-6" />
            </span>
        </span>
    )
}

/** Fila compacta para la captura del personal: imagen a un lado, todo en pocas líneas. */
function ProductRow({
    product,
    onSelect,
    onAdd,
    readOnly = false,
    detailsOnCardClick = false,
}: ProductCardProps) {
    const { hasOptions, add, feedbackKey } = useAddToCart(product, onSelect, onAdd)
    const TitleWrapper = readOnly ? 'div' : 'button'
    const included = includedSummary(product)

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
                        fallback={<Utensils className="size-6" />}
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
                        {included && (
                            <p className="mt-1 text-xs leading-5 text-[#65738A]">
                                Incluye: {included}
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
                            ${formatMoney(finalPrice(product))}
                        </p>
                        {product.discount && (
                            <>
                                <p className="text-xs text-[#8996A9] line-through">
                                    ${formatMoney(originalPrice(product))}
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
                            add()
                        }}
                        aria-label={`${hasOptions ? 'Seleccionar opciones para' : 'Agregar al carrito:'} ${product.name}`}
                        className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#EEF3FF] px-4 py-2.5 text-sm font-bold text-[#2451C5] transition-[background-color,box-shadow,transform] duration-200 hover:bg-[#E2EBFF] active:scale-[.98] active:bg-[#E2EBFF] sm:inline-flex sm:min-h-8 sm:w-auto sm:justify-start sm:gap-1.5 sm:rounded-lg sm:px-2.5 sm:py-1.5 sm:text-xs"
                    >
                        {hasOptions ? (
                            <SlidersHorizontal className="size-4 sm:size-3.5" />
                        ) : (
                            <span
                                key={feedbackKey}
                                className={feedbackKey > 0 ? 'pedilo-cart-add-feedback' : undefined}
                            >
                                <Plus className="size-4 sm:size-3.5" />
                            </span>
                        )}
                        {hasOptions ? 'Seleccionar opciones' : 'Agregar al carrito'}
                    </button>
                )}
            </div>
        </article>
    )
}
