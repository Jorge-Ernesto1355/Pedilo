'use client'

import { Checkbox } from '@/app/components/ui/Checkbox'
import { QtyNumber } from '@/app/components/ui/QtyNumber'
import { AlertCircle, Info, Minus, Plus, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { PublicProduct } from './publicCatalog.types'
import {
    getOptionMaxSelect,
    getOptionMinSelect,
    validateOptionGroups,
    type OptionQuantities,
} from './optionGroupValidation'
import { withoutLabel } from './removedIngredients'
import type { CartRemovedIngredient, CartSelection } from './types'

/** Ingrediente de la receta del producto, ya con su cantidad lista para mostrar ("120 g"). */
export type CustomizeRecipeIngredient = {
    ingredientId: string
    name: string
    quantityLabel: string
}

/** Receta del producto mientras se carga (la trae quien abre el diálogo). */
export type CustomizeRecipe = {
    ingredients: CustomizeRecipeIngredient[] | undefined
    isLoading: boolean
    isError: boolean
    onRetry?: () => void
}

export type CustomizeAddDetails = {
    quantity: number
    removedIngredients: CartRemovedIngredient[]
}

const money = (value: number) => value.toLocaleString('es-MX', { minimumFractionDigits: 2 })

export function ProductCustomizeDialog({
    product,
    onClose,
    onAdd,
    initialSelections = [],
    editing = false,
    recipe,
    withQuantity = false,
}: {
    product: PublicProduct | null
    onClose: () => void
    /** `details` solo llega en la captura del restaurante (`recipe` o `withQuantity`). */
    onAdd: (selections: CartSelection[], details?: CustomizeAddDetails) => void
    initialSelections?: CartSelection[]
    editing?: boolean
    /**
     * Captura del restaurante: muestra la receta para quitar ingredientes ("Sin cebolla").
     * Solo cambia este renglón del pedido, nunca la receta ni el inventario.
     */
    recipe?: CustomizeRecipe
    /** Captura del restaurante: elegir cantidad y ver el desglose del precio antes de agregar. */
    withQuantity?: boolean
}) {
    const groups = useMemo(
        () => product?.optionGroups.slice().sort((a, b) => a.sortOrder - b.sortOrder) ?? [],
        [product],
    )
    const [selected, setSelected] = useState<OptionQuantities>(() =>
        selectionsToQuantities(initialSelections, product?.optionGroups ?? []),
    )
    const [comboSelected, setComboSelected] = useState<Record<string, string>>(() =>
        Object.fromEntries(
            initialSelections
                .filter(
                    (selection) =>
                        selection.kind === 'combo-choice' &&
                        selection.groupId &&
                        selection.productId,
                )
                .map((selection) => [selection.groupId!, selection.productId!]),
        ),
    )
    const [removedIds, setRemovedIds] = useState<Set<string>>(() => new Set())
    const [quantity, setQuantity] = useState(1)
    useEffect(() => {
        if (!withQuantity) return
        function onKeyDown(event: KeyboardEvent) {
            if (event.key === 'Escape') onClose()
        }
        window.addEventListener('keydown', onKeyDown)
        return () => window.removeEventListener('keydown', onKeyDown)
    }, [withQuantity, onClose])
    if (!product) return null
    const recipeIngredients = recipe?.ingredients ?? []
    const showRecipe =
        recipe !== undefined && (recipe.isLoading || recipe.isError || recipeIngredients.length > 0)
    const removedIngredients: CartRemovedIngredient[] = recipeIngredients
        .filter((ingredient) => removedIds.has(ingredient.ingredientId))
        .map((ingredient) => ({ ingredientId: ingredient.ingredientId, name: ingredient.name }))
    function toggleIngredient(ingredientId: string, included: boolean) {
        setRemovedIds((current) => {
            const next = new Set(current)
            if (included) next.delete(ingredientId)
            else next.add(ingredientId)
            return next
        })
    }
    const comboGroups =
        product.comboOptionGroups?.slice().sort((a, b) => a.sortOrder - b.sortOrder) ?? []
    const validation = validateOptionGroups(groups, selected)
    const comboValid = comboGroups.every((group) =>
        group.products.some(
            (choice) => choice.product.isAvailable && choice.productId === comboSelected[group.id],
        ),
    )
    const selectedOptions = groups.flatMap((group) =>
        group.options
            .filter((option) => (selected[group.id]?.[option.id] ?? 0) > 0)
            .map((option) => ({
                id: option.id,
                name: `${group.name}: ${option.name}`,
                price: option.price,
                quantity: selected[group.id]?.[option.id] ?? 0,
            })),
    )
    const comboSelections: CartSelection[] = comboGroups.flatMap((group) => {
        const choice = group.products.find((item) => item.productId === comboSelected[group.id])
        return choice
            ? [
                  {
                      id: choice.id,
                      name: `${group.name}: ${choice.product.name}`,
                      price: 0,
                      quantity: 1,
                      kind: 'combo-choice',
                      groupId: group.id,
                      productId: choice.productId,
                  },
              ]
            : []
    })
    const basePrice = product.priceFinal ?? product.price_final ?? product.price
    const extrasTotal = selectedOptions.reduce(
        (sum, option) => sum + option.price * option.quantity,
        0,
    )
    const total = basePrice + extrasTotal
    // Captura del restaurante: sin receta, extras ni combo no hay nada que elegir; en vez de un
    // cuerpo vacío se dice por qué y el modal queda en nombre, precio, cantidad y agregar.
    const nothingToCustomize =
        withQuantity &&
        !showRecipe &&
        groups.length === 0 &&
        comboGroups.length === 0 &&
        !(product.includedProducts && product.includedProducts.length > 0)
    const canAdd = validation.valid && comboValid
    function submit() {
        const selections: CartSelection[] = [
            ...selectedOptions.map((option) => ({
                ...option,
                kind: 'product-option' as const,
            })),
            ...comboSelections,
        ]
        // El menú público sigue recibiendo solo las selecciones, como antes.
        if (withQuantity || recipe !== undefined)
            onAdd(selections, { quantity: withQuantity ? quantity : 1, removedIngredients })
        else onAdd(selections)
        onClose()
    }
    function changeQuantity(groupId: string, optionId: string, delta: number) {
        setSelected((current) => {
            const group = groups.find((item) => item.id === groupId)
            if (!group) return current
            const currentQuantity = current[groupId]?.[optionId] ?? 0
            const max = getOptionMaxSelect(group.options.find((item) => item.id === optionId)!)
            const nextQuantity = Math.max(0, Math.min(currentQuantity + delta, max))
            const min = getOptionMinSelect(group.options.find((item) => item.id === optionId)!)
            if (delta < 0 && nextQuantity < min) return current
            if (delta > 0 && currentQuantity >= max) return current
            return {
                ...current,
                [groupId]: { ...(current[groupId] ?? {}), [optionId]: nextQuantity },
            }
        })
    }
    return (
        <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-[#10224A]/25 p-0 pb-[var(--mobile-nav-h)] sm:items-center sm:p-5 sm:pb-[calc(var(--mobile-nav-h)+1.25rem)]"
            role="presentation"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget) onClose()
            }}
        >
            <section
                role="dialog"
                aria-modal="true"
                aria-labelledby="customize-title"
                data-testid="product-customize-dialog"
                className={`max-h-[calc(92vh-var(--mobile-nav-h))] w-full rounded-t-[24px] border border-[#DCE5F3] bg-white shadow-[0_24px_80px_-32px_rgba(19,49,117,.45)] sm:max-w-lg sm:rounded-[24px] ${withQuantity ? 'flex flex-col overflow-hidden' : 'overflow-y-auto'}`}
            >
                <div
                    className={`flex min-w-0 items-start justify-between gap-4 border-b border-[#E8EEF6] px-5 py-4 ${withQuantity ? 'shrink-0' : ''}`}
                >
                    <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold uppercase tracking-[.15em] text-[#2451C5]">
                            {editing ? 'Edita tu pedido' : 'Personaliza tu pedido'}
                        </p>
                        <h2
                            id="customize-title"
                            className="mt-1 max-w-full break-words font-display text-xl text-[#12234A] [overflow-wrap:anywhere]"
                        >
                            {product.name}
                        </h2>
                        {withQuantity && (
                            <p className="mt-1 text-base font-bold text-[#1E40AF]">
                                ${money(basePrice)}
                            </p>
                        )}
                        {product.description && (
                            <p className="mt-1 max-w-full break-words text-sm text-[#65738A] [overflow-wrap:anywhere]">
                                {product.description}
                            </p>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Cerrar personalización"
                        className="grid size-9 place-items-center rounded-lg text-[#8996A9] hover:bg-[#F5F8FC]"
                    >
                        <X className="size-4" />
                    </button>
                </div>
                {nothingToCustomize ? (
                    <p
                        data-testid="customize-nothing"
                        className="flex items-start gap-2 px-5 py-4 text-sm leading-5 text-[#65738A]"
                    >
                        <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                        Este producto no tiene ingredientes ni extras para personalizar.
                    </p>
                ) : (
                    <div
                        className={`space-y-6 px-5 py-5 ${withQuantity ? 'min-h-0 flex-1 overflow-y-auto' : ''}`}
                    >
                        {!withQuantity && (
                            <p className="text-sm text-[#65738A]">
                                Precio base:{' '}
                                <strong className="text-[#12234A]">
                                    $
                                    {basePrice.toLocaleString('es-MX', {
                                        minimumFractionDigits: 2,
                                    })}
                                </strong>
                            </p>
                        )}
                        {showRecipe && recipe && (
                            <RecipeSection
                                recipe={recipe}
                                ingredients={recipeIngredients}
                                removedIds={removedIds}
                                onToggle={toggleIngredient}
                            />
                        )}
                        {showRecipe && groups.length > 0 && (
                            <div className="border-t border-[#E8EEF6] pt-5">
                                {/* Si el único grupo ya se llama "Extras", su propio título basta. */}
                                {!(
                                    groups.length === 1 && /^extras?$/i.test(groups[0].name.trim())
                                ) && <h3 className="text-sm font-bold text-[#243556]">Extras</h3>}
                            </div>
                        )}
                        {product.includedProducts && product.includedProducts.length > 0 && (
                            <section
                                aria-label="Productos incluidos"
                                className="rounded-xl bg-[#F6F8FC] px-4 py-3"
                            >
                                <h3 className="text-sm font-bold text-[#243556]">Incluye</h3>
                                <p className="mt-1 max-w-full break-words text-sm leading-5 text-[#65738A] [overflow-wrap:anywhere]">
                                    {product.includedProducts
                                        .map(
                                            (item) =>
                                                `${item.quantity && item.quantity > 1 ? `${item.quantity}× ` : ''}${item.product.name}`,
                                        )
                                        .join(', ')}
                                </p>
                            </section>
                        )}
                        {comboGroups.map((group) => (
                            <fieldset key={group.id}>
                                <legend className="text-sm font-bold text-[#243556]">
                                    {group.name}
                                    <span className="ml-2 text-xs font-normal text-[#8996A9]">
                                        Elige una opción
                                    </span>
                                </legend>
                                <div className="mt-3 space-y-2">
                                    {group.products
                                        .filter((choice) => choice.product.isAvailable)
                                        .map((choice) => (
                                            <label
                                                key={choice.id}
                                                className={`flex min-w-0 cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-3 ${comboSelected[group.id] === choice.productId ? 'border-[#2451C5] bg-[#F4F7FF]' : 'border-[#E8EEF6]'}`}
                                            >
                                                <input
                                                    type="radio"
                                                    name={`combo-${group.id}`}
                                                    value={choice.productId}
                                                    checked={
                                                        comboSelected[group.id] === choice.productId
                                                    }
                                                    onChange={() =>
                                                        setComboSelected((current) => ({
                                                            ...current,
                                                            [group.id]: choice.productId,
                                                        }))
                                                    }
                                                    className="size-4 accent-[#2451C5]"
                                                />
                                                <span className="min-w-0 max-w-full break-words text-sm font-semibold text-[#243556] [overflow-wrap:anywhere]">
                                                    {choice.product.name}
                                                </span>
                                            </label>
                                        ))}
                                </div>
                                {!comboSelected[group.id] && (
                                    <p className="mt-2 text-xs text-[#65738A]">
                                        Selecciona una opción para continuar.
                                    </p>
                                )}
                            </fieldset>
                        ))}
                        {groups.map((group) => {
                            const groupError = validation.errors.find(
                                (error) => error.groupId === group.id,
                            )
                            return (
                                <fieldset key={group.id}>
                                    <legend className="text-sm font-bold text-[#243556]">
                                        {group.name}{' '}
                                        {group.isRequired && (
                                            <span className="text-[#B42318]">*</span>
                                        )}
                                        <span className="ml-2 text-xs font-normal text-[#8996A9]">
                                            {group.isRequired
                                                ? 'Selecciona al menos una opción'
                                                : 'Opciones individuales'}
                                        </span>
                                    </legend>
                                    <div className="mt-3 space-y-2">
                                        {group.options
                                            .slice()
                                            .sort((a, b) => a.sortOrder - b.sortOrder)
                                            .map((option) => {
                                                const quantity =
                                                    selected[group.id]?.[option.id] ?? 0
                                                const optionMax = getOptionMaxSelect(option)
                                                const optionMin = getOptionMinSelect(option)
                                                return (
                                                    <div
                                                        key={option.id}
                                                        className={`flex items-center gap-3 rounded-xl border px-3.5 py-3 ${quantity > 0 ? 'border-[#2451C5] bg-[#F4F7FF]' : 'border-[#E8EEF6]'}`}
                                                    >
                                                        <span className="min-w-0 flex-1 text-sm font-semibold text-[#243556]">
                                                            {option.name}
                                                            {option.price > 0 && (
                                                                <span className="ml-1 text-xs font-bold text-[#2451C5]">
                                                                    +$
                                                                    {option.price.toLocaleString(
                                                                        'es-MX',
                                                                    )}
                                                                </span>
                                                            )}
                                                            <span className="ml-2 text-[11px] font-normal text-[#8996A9]">
                                                                {optionMin}–{optionMax}
                                                            </span>
                                                        </span>
                                                        <div className="flex min-h-11 items-center gap-1 rounded-lg border border-[#DCE5F3] px-1 sm:min-h-8 sm:gap-2">
                                                            <button
                                                                type="button"
                                                                disabled={quantity <= optionMin}
                                                                onClick={() =>
                                                                    changeQuantity(
                                                                        group.id,
                                                                        option.id,
                                                                        -1,
                                                                    )
                                                                }
                                                                aria-label={`Quitar ${option.name}`}
                                                                className="pedilo-squish grid size-10 place-items-center rounded text-[#65738A] hover:bg-[#F5F8FC] disabled:opacity-30 sm:size-6"
                                                            >
                                                                <Minus className="size-3.5" />
                                                            </button>
                                                            <QtyNumber
                                                                className="w-4 text-center text-xs font-bold text-[#12234A]"
                                                                value={quantity}
                                                            />
                                                            <button
                                                                type="button"
                                                                disabled={
                                                                    !option.isAvailable ||
                                                                    quantity >= optionMax
                                                                }
                                                                onClick={() =>
                                                                    changeQuantity(
                                                                        group.id,
                                                                        option.id,
                                                                        1,
                                                                    )
                                                                }
                                                                aria-label={`Agregar ${option.name}`}
                                                                className="pedilo-squish grid size-10 place-items-center rounded text-[#2451C5] hover:bg-[#EAF0FF] disabled:opacity-30 sm:size-6"
                                                            >
                                                                <Plus className="size-3.5" />
                                                            </button>
                                                        </div>
                                                    </div>
                                                )
                                            })}
                                    </div>
                                    {groupError && (
                                        <p className="mt-2 text-xs font-medium text-[#B42318]">
                                            {groupError.message}
                                        </p>
                                    )}
                                </fieldset>
                            )
                        })}
                    </div>
                )}
                {withQuantity ? (
                    <div className="shrink-0 space-y-3 border-t border-[#E8EEF6] px-5 py-4">
                        <div
                            className="flex items-center justify-between gap-3 text-xs text-[#65738A]"
                            data-testid="customize-price-breakdown"
                        >
                            <span>
                                Base ${money(basePrice)}
                                {extrasTotal > 0 && (
                                    <>
                                        {' '}
                                        · Extras{' '}
                                        <span className="font-bold text-[#2451C5]">
                                            +${money(extrasTotal)}
                                        </span>
                                    </>
                                )}
                            </span>
                            <span className="tabular-nums">
                                {quantity} × ${money(total)}
                            </span>
                        </div>
                        <div className="flex items-center gap-2 sm:gap-3">
                            <div className="flex min-h-12 shrink-0 items-center gap-0.5 rounded-xl border border-[#DCE5F3] px-1">
                                <button
                                    type="button"
                                    disabled={quantity <= 1}
                                    onClick={() =>
                                        setQuantity((current) => Math.max(1, current - 1))
                                    }
                                    aria-label="Quitar una unidad"
                                    className="pedilo-squish grid size-9 place-items-center rounded-lg text-[#65738A] hover:bg-[#F5F8FC] disabled:opacity-30 sm:size-10"
                                >
                                    <Minus className="size-4" />
                                </button>
                                <QtyNumber
                                    className="w-6 text-center text-sm font-bold text-[#12234A]"
                                    value={quantity}
                                    data-testid="customize-quantity"
                                />
                                <button
                                    type="button"
                                    disabled={quantity >= 100}
                                    onClick={() =>
                                        setQuantity((current) => Math.min(100, current + 1))
                                    }
                                    aria-label="Agregar una unidad"
                                    className="pedilo-squish grid size-9 place-items-center rounded-lg text-[#2451C5] hover:bg-[#EAF0FF] disabled:opacity-30 sm:size-10"
                                >
                                    <Plus className="size-4" />
                                </button>
                            </div>
                            <button
                                type="button"
                                // Enter agrega en cuanto se abre: producto → Enter es la ruta más corta.
                                autoFocus
                                disabled={!canAdd}
                                onClick={submit}
                                className="flex min-h-12 min-w-0 flex-1 items-center justify-between gap-2 rounded-xl bg-[#1E40AF] px-3.5 text-sm sm:gap-3 sm:px-4 font-bold text-white transition hover:bg-[#2451C5] disabled:cursor-not-allowed disabled:opacity-45"
                            >
                                <span className="truncate">
                                    {editing ? (
                                        'Guardar cambios'
                                    ) : (
                                        <>
                                            Agregar
                                            {/* En pantallas muy angostas queda "Agregar". */}
                                            <span className="hidden min-[380px]:inline">
                                                {' '}
                                                al pedido
                                            </span>
                                        </>
                                    )}
                                </span>
                                <span
                                    className="shrink-0 font-display text-base tabular-nums"
                                    data-testid="customize-total"
                                >
                                    ${money(total * quantity)}
                                </span>
                            </button>
                        </div>
                    </div>
                ) : (
                    <div className="flex items-center justify-between gap-4 border-t border-[#E8EEF6] px-5 py-4">
                        <p className="font-display text-xl text-[#12234A]">
                            ${total.toLocaleString('es-MX', { minimumFractionDigits: 2 })}
                        </p>
                        <button
                            type="button"
                            disabled={!canAdd}
                            onClick={submit}
                            className="min-h-11 rounded-xl bg-[#1E40AF] px-4 py-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-45"
                        >
                            {editing ? 'Guardar cambios' : 'Agregar al pedido'}
                        </button>
                    </div>
                )}
            </section>
        </div>
    )
}

function RecipeSection({
    recipe,
    ingredients,
    removedIds,
    onToggle,
}: {
    recipe: CustomizeRecipe
    ingredients: CustomizeRecipeIngredient[]
    removedIds: Set<string>
    onToggle: (ingredientId: string, included: boolean) => void
}) {
    return (
        <section aria-labelledby="customize-recipe-title" data-testid="customize-recipe">
            <div className="flex items-baseline justify-between gap-3">
                <h3 id="customize-recipe-title" className="text-sm font-bold text-[#243556]">
                    Receta
                </h3>
                {ingredients.length > 0 && (
                    <p className="text-right text-xs text-[#8996A9]">Desmarca lo que no lleva</p>
                )}
            </div>
            {recipe.isLoading ? (
                <div
                    className="mt-3 divide-y divide-[#E8EEF6] rounded-xl border border-[#E8EEF6]"
                    role="status"
                    aria-label="Cargando receta"
                >
                    {[0, 1, 2].map((item) => (
                        <div key={item} className="flex items-center gap-3 px-3.5 py-3">
                            <span className="size-5 shrink-0 animate-pulse rounded-[7px] bg-[#E8EEF8]" />
                            <span className="h-3.5 w-2/5 animate-pulse rounded bg-[#E8EEF8]" />
                            <span className="ml-auto h-3 w-10 animate-pulse rounded bg-[#F0F3F8]" />
                        </div>
                    ))}
                </div>
            ) : recipe.isError ? (
                <div
                    role="alert"
                    className="mt-3 flex items-center gap-3 rounded-xl border border-[#F3C2BD] bg-[#FFF8F7] px-3.5 py-3 text-sm text-[#B42318]"
                >
                    <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
                    <span className="min-w-0 flex-1">No pudimos cargar la receta.</span>
                    {recipe.onRetry && (
                        <button
                            type="button"
                            onClick={recipe.onRetry}
                            className="shrink-0 text-xs font-bold underline underline-offset-2"
                        >
                            Reintentar
                        </button>
                    )}
                </div>
            ) : (
                <ul className="mt-3 divide-y divide-[#E8EEF6] rounded-xl border border-[#E8EEF6]">
                    {ingredients.map((ingredient) => {
                        const included = !removedIds.has(ingredient.ingredientId)
                        return (
                            <li key={ingredient.ingredientId}>
                                <label
                                    className={`flex min-h-12 cursor-pointer items-center gap-3 px-3.5 py-2.5 transition-colors ${included ? '' : 'bg-[#FFF8F7]'}`}
                                >
                                    <Checkbox
                                        checked={included}
                                        onChange={(event) =>
                                            onToggle(ingredient.ingredientId, event.target.checked)
                                        }
                                        aria-label={`Incluir ${ingredient.name}`}
                                    />
                                    <span
                                        className={`min-w-0 flex-1 break-words text-sm font-semibold [overflow-wrap:anywhere] ${included ? 'text-[#243556]' : 'text-[#8996A9] line-through decoration-[#B42318]/50'}`}
                                    >
                                        {ingredient.name}
                                    </span>
                                    {included ? (
                                        <span className="shrink-0 text-xs tabular-nums text-[#8996A9]">
                                            {ingredient.quantityLabel}
                                        </span>
                                    ) : (
                                        <span className="shrink-0 text-xs font-bold text-[#B42318]">
                                            {withoutLabel(ingredient.name)}
                                        </span>
                                    )}
                                </label>
                            </li>
                        )
                    })}
                </ul>
            )}
        </section>
    )
}

function selectionsToQuantities(
    selections: CartSelection[],
    groups: PublicProduct['optionGroups'],
): OptionQuantities {
    const result: OptionQuantities = {}
    for (const selection of selections) {
        const group = groups.find((item) =>
            item.options.some((option) => option.id === selection.id),
        )
        if (!group) continue
        result[group.id] = {
            ...(result[group.id] ?? {}),
            [selection.id]: selection.quantity,
        }
    }
    return result
}
