'use client'

import { memo } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { AlertTriangle, CircleCheck } from 'lucide-react'
import { Checkbox } from '@/app/components/ui/Checkbox'
import {
    CATEGORY_NAME_MAX_LENGTH,
    PRODUCT_DESCRIPTION_MAX_LENGTH,
    PRODUCT_NAME_MAX_LENGTH,
} from '../../description-limits'
import type { Menu } from '../category-management/menu.types'
import { CategoryDestinationSelect } from './CategoryDestinationSelect'
import {
    ingredientUsage,
    ownIngredientKeys,
    productPriceError,
    recipeCoverage,
    type DraftErrors,
    type EditableCategory,
    type EditableIngredient,
    type EditableProduct,
    type EditableRecipe,
} from './menuImportDraft'
import { IngredientsReview, type IngredientChange } from './IngredientsReview'
import { RecipesReview, type RecipeChange } from './RecipesReview'
import { ExtrasReview, type ExtraGroupChange } from './ExtrasReview'
import type { EditableExtraGroup } from './extraGroupsDraft'
import { CombosReview, type ComboChange } from './CombosReview'
import { savedComboKeys, type EditableCombo } from './combosDraft'
import type { IngredientUnit, ScannedMenuDraft } from './menuImport.types'

const UNIT_SHORT: Record<IngredientUnit, string> = { G: 'g', ML: 'ml', UNIT: 'pza' }

/** Ingredientes de un producto en la revisión: propios (con cantidad) y los de sus recetas. */
type ProductIngredients = {
    own: Array<{ key: string; name: string; unit: IngredientUnit }>
    fromRecipes: Array<{ recipe: string; names: string[] }>
}
const NO_INGREDIENTS: ProductIngredients = { own: [], fromRecipes: [] }

const SPRING = { type: 'spring', stiffness: 420, damping: 32 } as const
/** Escalonado de entrada: tope para que un menú largo no tarde en aparecer completo. */
const stagger = (index: number) => Math.min(index * 0.035, 0.45)

const fieldBase =
    'w-full rounded-lg border bg-white text-[#243556] outline-none transition placeholder:text-[#A0ACBD] focus:border-[#2451C5] focus:ring-4 focus:ring-[#2451C5]/10 disabled:cursor-not-allowed disabled:bg-transparent'
const fieldIdle = 'border-[#E3EAF4] hover:border-[#C9D7EA]'
const fieldError = 'border-[#E5484D] focus:border-[#B42318] focus:ring-[#B42318]/10'

type ProductChange = (
    categoryKey: string,
    productKey: string,
    patch: Partial<EditableProduct>,
) => void
type CategoryChange = (key: string, patch: Partial<EditableCategory>) => void

type MenuDraftReviewProps = {
    categories: EditableCategory[]
    existingCategories: Menu['categories']
    errors: DraftErrors
    warnings: ScannedMenuDraft['warnings']
    onCategoryChange: CategoryChange
    onProductChange: ProductChange
    ingredients?: EditableIngredient[]
    onIngredientChange?: IngredientChange
    recipes?: EditableRecipe[]
    onRecipeChange?: RecipeChange
    extraGroups?: EditableExtraGroup[]
    onExtraGroupChange?: ExtraGroupChange
    combos?: EditableCombo[]
    onComboChange?: ComboChange
}

/**
 * Revisión del borrador leído: una barra de avance dice cuántos productos ya están listos para
 * guardar, y cada categoría es una tarjeta con su destino (nueva o existente) y sus productos
 * editables. Todo entra escalonado la primera vez.
 */
export function MenuDraftReview({
    categories,
    existingCategories,
    errors,
    warnings,
    onCategoryChange,
    onProductChange,
    ingredients = [],
    onIngredientChange,
    recipes = [],
    onRecipeChange,
    extraGroups = [],
    onExtraGroupChange,
    combos = [],
    onComboChange,
}: MenuDraftReviewProps) {
    const reducedMotion = Boolean(useReducedMotion())
    const included = categories.flatMap((category) =>
        category.products.filter((product) => product.included),
    )
    const ready = included.filter((product) => productPriceError(product.price) === null).length
    const pending = included.length - ready
    const progress = included.length === 0 ? 0 : ready / included.length
    const allReady = included.length > 0 && pending === 0
    const destinationOptions = existingCategories.map((category) => ({
        id: category.id,
        name: category.name,
        productCount: category.products?.length ?? 0,
    }))
    const coverage = recipeCoverage(recipes, ingredients, categories)
    const ingredientsByKey = new Map(ingredients.map((ingredient) => [ingredient.key, ingredient]))
    const describeIngredients = (product: EditableProduct): ProductIngredients => {
        if (product.ingredientKeys.length === 0) return NO_INGREDIENTS
        const own = ownIngredientKeys(product, coverage, ingredients).flatMap((key) => {
            const ingredient = ingredientsByKey.get(key)
            return ingredient
                ? [{ key, name: ingredient.name.trim() || 'Ingrediente', unit: ingredient.unit }]
                : []
        })
        const byRecipe = new Map<string, string[]>()
        for (const [key, recipe] of coverage.get(product.key) ?? []) {
            const ingredient = ingredientsByKey.get(key)
            if (!ingredient || !product.ingredientKeys.includes(key)) continue
            byRecipe.set(recipe, [...(byRecipe.get(recipe) ?? []), ingredient.name.trim()])
        }
        return {
            own,
            fromRecipes: [...byRecipe].map(([recipe, names]) => ({ recipe, names })),
        }
    }
    const comboKeys = savedComboKeys(combos, categories)
    const firstProductIndexes = categories.map((_, index) =>
        categories.slice(0, index).reduce((total, category) => total + category.products.length, 0),
    )

    return (
        <div className="space-y-4">
            <motion.div
                initial={reducedMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={SPRING}
                className={`rounded-2xl border p-3.5 transition-colors duration-500 sm:p-4 ${allReady ? 'border-[#BFE3CD] bg-[#F3FAF6]' : 'border-[#DCE5F3] bg-[#FBFCFE]'}`}
            >
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <p className="text-sm text-[#4D5D78]">
                        <span className="font-display text-2xl tabular-nums tracking-[-.04em] text-[#10224A]">
                            {ready}
                        </span>
                        <span className="font-semibold text-[#8996A9]"> / {included.length}</span>{' '}
                        listos para guardar
                    </p>
                    <AnimatePresence mode="wait" initial={false}>
                        <motion.p
                            key={allReady ? 'ready' : `pending-${pending}`}
                            initial={reducedMotion ? false : { opacity: 0, y: 4 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -4 }}
                            transition={{ duration: 0.18 }}
                            className={`ml-auto inline-flex items-center gap-1.5 text-xs font-semibold ${allReady ? 'text-[#23814C]' : 'text-[#B54708]'}`}
                        >
                            {allReady ? (
                                <>
                                    <CircleCheck className="size-4" aria-hidden="true" />
                                    Todo listo
                                </>
                            ) : included.length === 0 ? (
                                'Marca al menos un producto'
                            ) : (
                                <>
                                    <AlertTriangle className="size-3.5" aria-hidden="true" />
                                    {pending === 1 ? 'Falta 1 precio' : `Faltan ${pending} precios`}
                                </>
                            )}
                        </motion.p>
                    </AnimatePresence>
                </div>
                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[#E8EEF6]">
                    <motion.div
                        className={`h-full origin-left rounded-full ${allReady ? 'bg-[#23814C]' : 'bg-[#2451C5]'}`}
                        initial={reducedMotion ? false : { scaleX: 0 }}
                        animate={{ scaleX: progress }}
                        transition={{ type: 'spring', stiffness: 160, damping: 26 }}
                    />
                </div>
                {warnings.includes('TRUNCATED') && (
                    <p className="mt-3 text-xs leading-5 text-[#7A4A06]">
                        El menú es muy largo: solo leímos los primeros 300 productos. Importa el
                        resto en otra tanda.
                    </p>
                )}
            </motion.div>

            {categories.map((category, categoryIndex) => (
                <CategoryCard
                    key={category.key}
                    category={category}
                    position={categoryIndex}
                    firstProductIndex={firstProductIndexes[categoryIndex] ?? 0}
                    destinationOptions={destinationOptions}
                    errors={errors}
                    reducedMotion={reducedMotion}
                    onCategoryChange={onCategoryChange}
                    onProductChange={onProductChange}
                    describeIngredients={describeIngredients}
                    comboKeys={comboKeys}
                />
            ))}

            {combos.length > 0 && onComboChange && (
                <CombosReview
                    combos={combos}
                    categories={categories}
                    errors={errors}
                    position={categories.length}
                    reducedMotion={reducedMotion}
                    onChange={onComboChange}
                />
            )}

            {ingredients.length > 0 && onIngredientChange && (
                <IngredientsReview
                    ingredients={ingredients}
                    usage={ingredientUsage(categories)}
                    errors={errors}
                    position={categories.length}
                    reducedMotion={reducedMotion}
                    onChange={onIngredientChange}
                />
            )}

            {recipes.length > 0 && onRecipeChange && (
                <RecipesReview
                    recipes={recipes}
                    ingredients={ingredients}
                    categories={categories}
                    errors={errors}
                    position={categories.length + 1}
                    reducedMotion={reducedMotion}
                    onChange={onRecipeChange}
                />
            )}

            {extraGroups.length > 0 && onExtraGroupChange && (
                <ExtrasReview
                    groups={extraGroups}
                    categories={categories}
                    errors={errors}
                    position={categories.length + 2}
                    reducedMotion={reducedMotion}
                    onChange={onExtraGroupChange}
                />
            )}
        </div>
    )
}

function CategoryCard({
    category,
    position,
    firstProductIndex,
    destinationOptions,
    errors,
    reducedMotion,
    onCategoryChange,
    onProductChange,
    describeIngredients,
    comboKeys,
}: {
    category: EditableCategory
    position: number
    firstProductIndex: number
    destinationOptions: Array<{ id: string; name: string; productCount: number }>
    errors: DraftErrors
    reducedMotion: boolean
    onCategoryChange: CategoryChange
    onProductChange: ProductChange
    describeIngredients: (product: EditableProduct) => ProductIngredients
    comboKeys: Set<string>
}) {
    const includedCount = category.products.filter((product) => product.included).length
    const allIncluded = includedCount === category.products.length
    const nameError = errors[category.key]
    const existing = destinationOptions.find((option) => option.id === category.existingCategoryId)
    const title = existing?.name ?? (category.name.trim() || 'Categoría sin nombre')

    return (
        <motion.section
            aria-label={`Categoría ${title}`}
            initial={reducedMotion ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...SPRING, delay: 0.08 + stagger(position * 2) }}
            className="rounded-2xl border border-[#DCE5F3] bg-white shadow-[0_14px_34px_-30px_rgba(16,34,74,.6)]"
        >
            <header className="space-y-3 rounded-t-2xl border-b border-[#E8EEF6] bg-[#FBFCFE] px-3.5 py-3.5 sm:px-4">
                <div className="flex items-center gap-2.5">
                    <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-[#10224A] text-xs font-bold tabular-nums text-white">
                        {position + 1}
                    </span>
                    <h3 className="min-w-0 flex-1 truncate font-display text-lg tracking-[-.03em] text-[#10224A]">
                        {title}
                    </h3>
                    <span className="shrink-0 text-xs font-semibold tabular-nums text-[#8996A9]">
                        {includedCount}/{category.products.length}
                    </span>
                </div>
                <div className="grid gap-2.5 sm:grid-cols-2">
                    <div>
                        <p className="mb-1 text-[11px] font-bold uppercase tracking-[.1em] text-[#8996A9]">
                            Guardar en
                        </p>
                        <CategoryDestinationSelect
                            label={`Dónde guardar ${title}`}
                            value={category.existingCategoryId}
                            options={destinationOptions}
                            scannedName={category.name}
                            invalid={Boolean(nameError && category.existingCategoryId)}
                            describedBy={
                                nameError && category.existingCategoryId
                                    ? `${category.key}-destination-error`
                                    : undefined
                            }
                            onChange={(existingCategoryId) =>
                                onCategoryChange(category.key, { existingCategoryId })
                            }
                        />
                        {nameError && category.existingCategoryId && (
                            <p
                                id={`${category.key}-destination-error`}
                                className="mt-1 text-xs text-[#B42318]"
                            >
                                {nameError}
                            </p>
                        )}
                    </div>
                    <AnimatePresence mode="wait" initial={false}>
                        {category.existingCategoryId ? (
                            <motion.p
                                key="existing"
                                initial={reducedMotion ? false : { opacity: 0, x: 8 }}
                                animate={{ opacity: 1, x: 0 }}
                                exit={{ opacity: 0, x: -8 }}
                                transition={{ duration: 0.18 }}
                                className="self-end rounded-xl bg-[#F3FAF6] px-3 py-2 text-xs leading-5 text-[#2D6A46]"
                            >
                                Se suman a «{existing?.name}». Los que ya existan con el mismo
                                nombre no se duplican.
                            </motion.p>
                        ) : (
                            <motion.label
                                key="new"
                                initial={reducedMotion ? false : { opacity: 0, x: 8 }}
                                animate={{ opacity: 1, x: 0 }}
                                exit={{ opacity: 0, x: -8 }}
                                transition={{ duration: 0.18 }}
                                className="block"
                            >
                                <span className="mb-1 block text-[11px] font-bold uppercase tracking-[.1em] text-[#8996A9]">
                                    Nombre de la categoría
                                </span>
                                <input
                                    value={category.name}
                                    maxLength={CATEGORY_NAME_MAX_LENGTH}
                                    onChange={(event) =>
                                        onCategoryChange(category.key, { name: event.target.value })
                                    }
                                    aria-invalid={Boolean(nameError)}
                                    className={`${fieldBase} px-3 py-2.5 text-sm font-semibold ${nameError ? fieldError : 'border-[#D7E1EF] hover:border-[#9EB3D8]'}`}
                                />
                                {nameError && (
                                    <span className="mt-1 block text-xs text-[#B42318]">
                                        {nameError}
                                    </span>
                                )}
                            </motion.label>
                        )}
                    </AnimatePresence>
                </div>
            </header>

            <ul>
                {category.products.map((product, index) => (
                    <ProductRow
                        key={product.key}
                        categoryKey={category.key}
                        product={product}
                        enterDelay={0.14 + stagger(position * 2 + firstProductIndex + index)}
                        reducedMotion={reducedMotion}
                        nameError={errors[`${product.key}:name`]}
                        priceError={errors[`${product.key}:price`]}
                        descriptionError={errors[`${product.key}:description`]}
                        ingredients={describeIngredients(product)}
                        isCombo={comboKeys.has(product.key)}
                        errors={errors}
                        onChange={onProductChange}
                    />
                ))}
            </ul>

            <footer className="flex justify-end rounded-b-2xl border-t border-[#EEF2F8] px-2 py-1.5">
                <button
                    type="button"
                    onClick={() =>
                        onCategoryChange(category.key, {
                            products: category.products.map((product) => ({
                                ...product,
                                included: !allIncluded,
                            })),
                        })
                    }
                    className="rounded-lg px-2.5 py-1.5 text-xs font-bold text-[#2451C5] transition hover:bg-[#EEF3FF]"
                >
                    {allIncluded ? 'Desmarcar todos' : 'Marcar todos'}
                </button>
            </footer>
        </motion.section>
    )
}

const ProductRow = memo(function ProductRow({
    categoryKey,
    product,
    enterDelay,
    reducedMotion,
    nameError,
    priceError,
    descriptionError,
    ingredients,
    isCombo,
    errors,
    onChange,
}: {
    categoryKey: string
    product: EditableProduct
    enterDelay: number
    reducedMotion: boolean
    nameError?: string
    priceError?: string
    descriptionError?: string
    ingredients: ProductIngredients
    isCombo: boolean
    errors: DraftErrors
    onChange: ProductChange
}) {
    const disabled = !product.included
    const missingPrice = product.included && !product.price.trim()
    // Sin palomita si el servidor marcó este precio, aunque aquí parezca válido.
    const priceOk = product.included && productPriceError(product.price) === null && !priceError
    const label = product.name.trim() || 'producto sin nombre'

    return (
        <motion.li
            initial={reducedMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...SPRING, delay: enterDelay }}
            className={`relative grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 border-b border-[#EEF2F8] px-3.5 py-3 transition-colors last:border-b-0 sm:grid-cols-[auto_minmax(0,1fr)_9rem] sm:px-4 ${disabled ? 'bg-[#FAFBFD]' : missingPrice ? 'bg-[#FFFBF3]' : ''}`}
        >
            {/* Marca lateral: ámbar si falta el precio, para encontrarlo de un vistazo. */}
            <AnimatePresence>
                {missingPrice && (
                    <motion.span
                        aria-hidden="true"
                        initial={{ scaleY: 0 }}
                        animate={{ scaleY: 1 }}
                        exit={{ scaleY: 0 }}
                        className="absolute inset-y-2 left-0 w-[3px] origin-center rounded-r-full bg-[#F0B35B]"
                    />
                )}
            </AnimatePresence>
            <label className="flex items-start pt-2">
                <span className="sr-only">Agregar {label}</span>
                <Checkbox
                    checked={product.included}
                    onChange={(event) =>
                        onChange(categoryKey, product.key, { included: event.target.checked })
                    }
                />
            </label>
            <div
                className={`min-w-0 space-y-1.5 transition-opacity duration-200 ${disabled ? 'opacity-50' : ''}`}
            >
                <input
                    value={product.name}
                    maxLength={PRODUCT_NAME_MAX_LENGTH}
                    disabled={disabled}
                    aria-label={`Nombre de ${label}`}
                    aria-invalid={Boolean(nameError)}
                    onChange={(event) =>
                        onChange(categoryKey, product.key, { name: event.target.value })
                    }
                    className={`${fieldBase} px-2.5 py-2 text-sm font-semibold ${nameError ? fieldError : fieldIdle} ${disabled ? 'line-through decoration-[#A0ACBD]' : ''}`}
                />
                {nameError && <p className="text-xs text-[#B42318]">{nameError}</p>}
                {isCombo && !disabled && (
                    <p className="text-xs text-[#4D5D78]">
                        <span className="mr-1.5 rounded-md bg-[#EAF0FF] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-[.08em] text-[#2451C5]">
                            Combo
                        </span>
                        Revisa qué incluye en «Combos», abajo.
                    </p>
                )}
                <input
                    value={product.description}
                    maxLength={PRODUCT_DESCRIPTION_MAX_LENGTH}
                    disabled={disabled}
                    placeholder="Agregar descripción (opcional)"
                    aria-label={`Descripción de ${label}`}
                    onChange={(event) =>
                        onChange(categoryKey, product.key, { description: event.target.value })
                    }
                    className={`${fieldBase} px-2.5 py-1.5 text-xs text-[#4D5D78] ${descriptionError ? fieldError : 'border-transparent bg-transparent hover:border-[#E3EAF4] focus:bg-white'}`}
                />
                {descriptionError && <p className="text-xs text-[#B42318]">{descriptionError}</p>}
                {product.included &&
                    (ingredients.own.length > 0 || ingredients.fromRecipes.length > 0) && (
                        <div className="space-y-1.5 rounded-lg bg-[#F8FAFD] px-2.5 py-2">
                            {ingredients.own.length > 0 && (
                                <>
                                    <p className="text-[11px] font-bold uppercase tracking-[.1em] text-[#8996A9]">
                                        Sus ingredientes · por porción
                                    </p>
                                    <ul className="space-y-1">
                                        {ingredients.own.map((ingredient) => {
                                            const error =
                                                errors[
                                                    `${product.key}:ingredient:${ingredient.key}`
                                                ]
                                            return (
                                                <li key={ingredient.key}>
                                                    <div className="flex items-center gap-2">
                                                        <span className="min-w-0 flex-1 truncate text-xs font-semibold text-[#4D5D78]">
                                                            {ingredient.name}
                                                        </span>
                                                        <div className="relative w-24 shrink-0">
                                                            <input
                                                                value={
                                                                    product.ingredientQuantities[
                                                                        ingredient.key
                                                                    ] ?? ''
                                                                }
                                                                inputMode="decimal"
                                                                placeholder="Cantidad"
                                                                aria-label={`Cantidad de ${ingredient.name} en ${label}`}
                                                                aria-invalid={Boolean(error)}
                                                                onChange={(event) =>
                                                                    onChange(
                                                                        categoryKey,
                                                                        product.key,
                                                                        {
                                                                            ingredientQuantities: {
                                                                                ...product.ingredientQuantities,
                                                                                [ingredient.key]:
                                                                                    event.target
                                                                                        .value,
                                                                            },
                                                                        },
                                                                    )
                                                                }
                                                                className={`${fieldBase} py-1 pl-2 pr-9 text-right text-xs font-bold tabular-nums placeholder:font-medium ${error ? fieldError : fieldIdle}`}
                                                            />
                                                            <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-[#8996A9]">
                                                                {UNIT_SHORT[ingredient.unit]}
                                                            </span>
                                                        </div>
                                                    </div>
                                                    {error && (
                                                        <p className="mt-0.5 text-right text-xs text-[#B42318]">
                                                            {error}
                                                        </p>
                                                    )}
                                                </li>
                                            )
                                        })}
                                    </ul>
                                </>
                            )}
                            {ingredients.fromRecipes.map((item) => (
                                <p
                                    key={item.recipe}
                                    className="text-[11px] leading-4 text-[#62718A]"
                                >
                                    De «{item.recipe}»: {item.names.join(', ')}
                                </p>
                            ))}
                        </div>
                    )}
            </div>
            <div
                className={`col-start-2 transition-opacity duration-200 sm:col-start-3 sm:row-start-1 ${disabled ? 'opacity-50' : ''}`}
            >
                <div className="relative">
                    <span
                        className={`pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sm font-semibold ${missingPrice ? 'text-[#B54708]' : 'text-[#8996A9]'}`}
                    >
                        $
                    </span>
                    <input
                        value={product.price}
                        inputMode="decimal"
                        disabled={disabled}
                        placeholder="Precio"
                        aria-label={`Precio de ${label}`}
                        aria-invalid={Boolean(priceError)}
                        onChange={(event) =>
                            onChange(categoryKey, product.key, { price: event.target.value })
                        }
                        className={`${fieldBase} py-2 pl-6 pr-8 text-right text-sm font-bold tabular-nums ${
                            priceError
                                ? fieldError
                                : missingPrice
                                  ? 'border-[#F0B35B] bg-[#FFF6E5] placeholder:text-[#C98A2E]'
                                  : fieldIdle
                        }`}
                    />
                    <AnimatePresence>
                        {priceOk && (
                            <motion.span
                                aria-hidden="true"
                                initial={reducedMotion ? false : { scale: 0, opacity: 0 }}
                                animate={{ scale: 1, opacity: 1 }}
                                exit={{ scale: 0, opacity: 0 }}
                                transition={{ type: 'spring', stiffness: 600, damping: 24 }}
                                className="pointer-events-none absolute right-2 top-1/2 grid size-4 -translate-y-1/2 place-items-center rounded-full bg-[#E5F4EC] text-[#23814C]"
                            >
                                <svg viewBox="0 0 12 12" className="size-2.5" fill="none">
                                    <path
                                        d="M2.5 6.2l2.2 2.2L9.5 3.6"
                                        stroke="currentColor"
                                        strokeWidth={1.8}
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                    />
                                </svg>
                            </motion.span>
                        )}
                    </AnimatePresence>
                </div>
                {priceError && <p className="mt-1 text-xs text-[#B42318]">{priceError}</p>}
                {!priceError && missingPrice && (
                    <p className="mt-1 text-right text-xs font-semibold text-[#B54708]">
                        No se leyó el precio
                    </p>
                )}
            </div>
        </motion.li>
    )
})
