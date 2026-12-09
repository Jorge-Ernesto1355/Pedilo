'use client'

import { motion } from 'motion/react'
import { Checkbox } from '@/app/components/ui/Checkbox'
import {
    RECIPE_NAME_MAX_LENGTH,
    parseQuantity,
    recipePlan,
    type DraftErrors,
    type EditableCategory,
    type EditableIngredient,
    type EditableRecipe,
} from './menuImportDraft'
import type { IngredientUnit } from './menuImport.types'

const SPRING = { type: 'spring', stiffness: 420, damping: 32 } as const
const UNIT_SHORT: Record<IngredientUnit, string> = { G: 'g', ML: 'ml', UNIT: 'pza' }

export type RecipeChange = (key: string, patch: Partial<EditableRecipe>) => void

type RecipesReviewProps = {
    recipes: EditableRecipe[]
    ingredients: EditableIngredient[]
    categories: EditableCategory[]
    errors: DraftErrors
    position: number
    reducedMotion: boolean
    onChange: RecipeChange
}

/**
 * Recetas base que salen de ingredientes repetidos en varios platillos. El menú no dice
 * cantidades: el dueño escribe cuánto lleva cada porción. Sin cantidades, la receta no se guarda.
 */
export function RecipesReview({
    recipes,
    ingredients,
    categories,
    errors,
    position,
    reducedMotion,
    onChange,
}: RecipesReviewProps) {
    const ingredientsByKey = new Map(ingredients.map((ingredient) => [ingredient.key, ingredient]))
    const products = new Map(
        categories.flatMap((category) =>
            category.products.map((product) => [product.key, product] as const),
        ),
    )

    return (
        <motion.section
            aria-label="Recetas sugeridas"
            initial={reducedMotion ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...SPRING, delay: 0.08 + Math.min(position * 0.07, 0.45) }}
            className="rounded-2xl border border-[#DCE5F3] bg-white shadow-[0_14px_34px_-30px_rgba(16,34,74,.6)]"
        >
            <header className="rounded-t-2xl border-b border-[#E8EEF6] bg-[#FBFCFE] px-3.5 py-3.5 sm:px-4">
                <h3 className="font-display text-lg tracking-[-.03em] text-[#10224A]">
                    Recetas sugeridas
                </h3>
                <p className="mt-1.5 text-xs leading-5 text-[#62718A]">
                    Estos ingredientes se repiten en varios platillos. Escribe cuánto lleva cada
                    porción: en cada pedido se descuenta de Inventario y el cliente puede pedirlo
                    sin alguno. Si no escribes cantidades, la receta no se guarda.
                </p>
            </header>

            <ul>
                {recipes.map((recipe) => {
                    const plan = recipePlan(recipe, ingredients, categories)
                    const missing =
                        recipe.existingTemplateId !== null
                            ? 0
                            : plan.lines.filter((line) => parseQuantity(line.quantity) === null)
                                  .length
                    const existing = recipe.existingTemplateId !== null
                    const label = recipe.name.trim() || 'receta sin nombre'
                    const nameError = errors[`recipe:${recipe.key}:name`]
                    const productsError = errors[`recipe:${recipe.key}:products`]
                    return (
                        <li
                            key={recipe.key}
                            className={`border-b border-[#EEF2F8] px-3.5 py-3.5 last:border-b-0 sm:px-4 ${recipe.included ? '' : 'bg-[#FAFBFD]'}`}
                        >
                            <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3">
                                <label className="flex items-start pt-2">
                                    <span className="sr-only">Usar {label}</span>
                                    <Checkbox
                                        checked={recipe.included}
                                        onChange={(event) =>
                                            onChange(recipe.key, { included: event.target.checked })
                                        }
                                    />
                                </label>
                                <div
                                    className={`min-w-0 space-y-3 transition-opacity duration-200 ${recipe.included ? '' : 'opacity-50'}`}
                                >
                                    {existing ? (
                                        <div className="pt-1.5">
                                            <p className="text-sm font-bold text-[#10224A]">
                                                {recipe.name}
                                                <span className="ml-2 rounded-md bg-[#EEF2F8] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-[.08em] text-[#65738A]">
                                                    Ya la tienes
                                                </span>
                                            </p>
                                            <p className="mt-1 text-xs leading-5 text-[#62718A]">
                                                Tiene los mismos ingredientes. Solo se asigna a
                                                estos productos; sus cantidades no cambian.
                                            </p>
                                        </div>
                                    ) : (
                                        <div>
                                            <input
                                                value={recipe.name}
                                                maxLength={RECIPE_NAME_MAX_LENGTH}
                                                disabled={!recipe.included}
                                                aria-label={`Nombre de la receta ${label}`}
                                                aria-invalid={Boolean(nameError)}
                                                onChange={(event) =>
                                                    onChange(recipe.key, {
                                                        name: event.target.value,
                                                    })
                                                }
                                                className={`w-full rounded-lg border bg-white px-2.5 py-2 text-sm font-bold text-[#10224A] outline-none transition focus:border-[#2451C5] focus:ring-4 focus:ring-[#2451C5]/10 disabled:cursor-not-allowed disabled:bg-transparent ${nameError ? 'border-[#E5484D]' : 'border-[#E3EAF4] hover:border-[#C9D7EA]'}`}
                                            />
                                            {nameError && (
                                                <p className="mt-1 text-xs text-[#B42318]">
                                                    {nameError}
                                                </p>
                                            )}
                                        </div>
                                    )}

                                    {!existing && (
                                        <div>
                                            <p className="mb-1.5 text-[11px] font-bold uppercase tracking-[.1em] text-[#8996A9]">
                                                Por porción
                                            </p>
                                            <ul className="space-y-1.5">
                                                {recipe.lines.map((line, index) => {
                                                    const ingredient = ingredientsByKey.get(
                                                        line.ingredientKey,
                                                    )
                                                    if (!ingredient) return null
                                                    const name =
                                                        ingredient.name.trim() || 'Ingrediente'
                                                    const notCreated = !ingredient.included
                                                    const active =
                                                        recipe.included &&
                                                        line.included &&
                                                        !notCreated
                                                    const error =
                                                        errors[
                                                            `recipe:${recipe.key}:${line.ingredientKey}`
                                                        ]
                                                    const setLine = (patch: Partial<typeof line>) =>
                                                        onChange(recipe.key, {
                                                            lines: recipe.lines.map(
                                                                (item, itemIndex) =>
                                                                    itemIndex === index
                                                                        ? { ...item, ...patch }
                                                                        : item,
                                                            ),
                                                        })
                                                    return (
                                                        <li key={line.ingredientKey}>
                                                            <div className="flex items-center gap-2.5">
                                                                <label className="flex min-w-0 flex-1 items-center gap-2">
                                                                    <Checkbox
                                                                        checked={
                                                                            line.included &&
                                                                            !notCreated
                                                                        }
                                                                        disabled={
                                                                            !recipe.included ||
                                                                            notCreated
                                                                        }
                                                                        onChange={(event) =>
                                                                            setLine({
                                                                                included:
                                                                                    event.target
                                                                                        .checked,
                                                                            })
                                                                        }
                                                                    />
                                                                    <span
                                                                        className={`min-w-0 truncate text-sm ${active ? 'font-semibold text-[#243556]' : 'text-[#A0ACBD] line-through'}`}
                                                                    >
                                                                        {name}
                                                                    </span>
                                                                </label>
                                                                <div className="relative w-28 shrink-0">
                                                                    <input
                                                                        value={line.quantity}
                                                                        inputMode="decimal"
                                                                        placeholder="Cantidad"
                                                                        disabled={!active}
                                                                        aria-label={`Cantidad de ${name} en ${label}`}
                                                                        aria-invalid={Boolean(
                                                                            error,
                                                                        )}
                                                                        onChange={(event) =>
                                                                            setLine({
                                                                                quantity:
                                                                                    event.target
                                                                                        .value,
                                                                            })
                                                                        }
                                                                        className={`w-full rounded-lg border bg-white py-1.5 pl-2.5 pr-10 text-right text-sm font-bold tabular-nums text-[#10224A] outline-none transition placeholder:font-medium placeholder:text-[#A0ACBD] focus:border-[#2451C5] focus:ring-4 focus:ring-[#2451C5]/10 disabled:cursor-not-allowed disabled:bg-transparent ${error ? 'border-[#E5484D]' : 'border-[#E3EAF4] hover:border-[#C9D7EA]'}`}
                                                                    />
                                                                    <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#8996A9]">
                                                                        {
                                                                            UNIT_SHORT[
                                                                                ingredient.unit
                                                                            ]
                                                                        }
                                                                    </span>
                                                                </div>
                                                            </div>
                                                            {notCreated && (
                                                                <p className="mt-0.5 pl-7 text-[11px] text-[#A0ACBD]">
                                                                    Desmarcado en Ingredientes: no
                                                                    entra en la receta.
                                                                </p>
                                                            )}
                                                            {error && (
                                                                <p className="mt-0.5 text-right text-xs text-[#B42318]">
                                                                    {error}
                                                                </p>
                                                            )}
                                                        </li>
                                                    )
                                                })}
                                            </ul>
                                        </div>
                                    )}

                                    <div>
                                        <p className="mb-1.5 text-[11px] font-bold uppercase tracking-[.1em] text-[#8996A9]">
                                            La usarían
                                        </p>
                                        <div className="flex flex-wrap gap-1.5">
                                            {recipe.products.map((item, index) => {
                                                const product = products.get(item.productKey)
                                                if (!product) return null
                                                const available = product.included
                                                const on = item.included && available
                                                return (
                                                    <button
                                                        key={item.productKey}
                                                        type="button"
                                                        aria-pressed={on}
                                                        disabled={!recipe.included || !available}
                                                        title={
                                                            available
                                                                ? undefined
                                                                : 'Este producto no se va a agregar'
                                                        }
                                                        onClick={() =>
                                                            onChange(recipe.key, {
                                                                products: recipe.products.map(
                                                                    (entry, entryIndex) =>
                                                                        entryIndex === index
                                                                            ? {
                                                                                  ...entry,
                                                                                  included:
                                                                                      !entry.included,
                                                                              }
                                                                            : entry,
                                                                ),
                                                            })
                                                        }
                                                        className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition disabled:cursor-not-allowed ${on ? 'border-[#C9D7EA] bg-[#EEF3FF] text-[#2451C5]' : 'border-[#E3EAF4] bg-white text-[#A0ACBD] line-through'}`}
                                                    >
                                                        {product.name.trim() ||
                                                            'Producto sin nombre'}
                                                    </button>
                                                )
                                            })}
                                        </div>
                                        {productsError && (
                                            <p className="mt-1 text-xs text-[#B42318]">
                                                {productsError}
                                            </p>
                                        )}
                                    </div>

                                    {recipe.included && (
                                        <p
                                            className={`text-xs font-semibold ${plan.saves ? (missing > 0 ? 'text-[#B54708]' : 'text-[#23814C]') : 'text-[#8996A9]'}`}
                                        >
                                            {plan.saves && missing > 0
                                                ? missing === 1
                                                    ? 'Falta 1 cantidad para guardarla.'
                                                    : `Faltan ${missing} cantidades para guardarla.`
                                                : plan.saves
                                                  ? `Se asigna a ${plan.products.length} ${plan.products.length === 1 ? 'producto' : 'productos'} al guardar.`
                                                  : existing
                                                    ? 'Elige al menos un producto para asignarla.'
                                                    : 'Sin cantidades: esta receta no se guarda.'}
                                        </p>
                                    )}
                                </div>
                            </div>
                        </li>
                    )
                })}
            </ul>
        </motion.section>
    )
}
