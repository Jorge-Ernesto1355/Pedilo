import {
    CATEGORY_NAME_MAX_LENGTH,
    PRODUCT_DESCRIPTION_MAX_LENGTH,
    PRODUCT_NAME_MAX_LENGTH,
    PRODUCT_PRICE_MAX,
} from '../../description-limits'
import type {
    IngredientUnit,
    MenuImportPayload,
    ProductRef,
    ScannedMenuDraft,
} from './menuImport.types'

/** Mismo largo que el nombre de un ingrediente en Inventario. */
export const INGREDIENT_NAME_MAX_LENGTH = 80
/** Mismo largo que el nombre de una receta base en Inventario. */
export const RECIPE_NAME_MAX_LENGTH = 60
const QUANTITY_MAX = 1_000_000_000

/**
 * Borrador editable en la pantalla de revisión. Los precios se guardan como texto (lo que el
 * dueño escribe) y se validan igual que en el formulario de producto.
 */
export type EditableProduct = {
    key: string
    included: boolean
    name: string
    description: string
    price: string
    /** Claves de `EditableIngredient` que usa este producto. */
    ingredientKeys: string[]
    /** Cantidad por porción de sus ingredientes propios (clave del ingrediente → texto). */
    ingredientQuantities: Record<string, string>
}

export type EditableIngredient = {
    key: string
    included: boolean
    name: string
    unit: IngredientUnit
    /** Ya está en el inventario: se muestra pero no se crea ni se edita. */
    existingIngredientId: string | null
}

export type EditableCategory = {
    key: string
    /** `null` = crear una categoría nueva con `name`; un id = agregar a esa categoría del menú. */
    existingCategoryId: string | null
    name: string
    products: EditableProduct[]
}

/** Receta base sugerida. Las cantidades son texto (lo que escribe el dueño). */
export type EditableRecipe = {
    key: string
    included: boolean
    name: string
    existingTemplateId: string | null
    lines: Array<{ ingredientKey: string; included: boolean; quantity: string }>
    products: Array<{ productKey: string; included: boolean }>
}

export type DraftErrors = Record<string, string>

const PRICE_PATTERN = /^\d+(\.\d{1,2})?$/

export function toEditableIngredients(draft: ScannedMenuDraft): EditableIngredient[] {
    return (draft.ingredients ?? []).map((ingredient, index) => ({
        key: `i${index}`,
        included: true,
        name: ingredient.name,
        unit: ingredient.unit,
        existingIngredientId: ingredient.existingIngredientId,
    }))
}

export function toEditableRecipes(draft: ScannedMenuDraft): EditableRecipe[] {
    const ingredientKeys = new Map(
        (draft.ingredients ?? []).map((ingredient, index) => [ingredient.name, `i${index}`]),
    )
    return (draft.recipes ?? []).flatMap((recipe, index) => {
        const lines = recipe.ingredients.flatMap((name) => {
            const ingredientKey = ingredientKeys.get(name)
            return ingredientKey ? [{ ingredientKey, included: true, quantity: '' }] : []
        })
        const products = recipe.products
            .filter((ref) => draft.categories[ref.categoryIndex]?.products[ref.productIndex])
            .map((ref) => ({ productKey: productKey(ref), included: true }))
        if (products.length === 0 || (lines.length === 0 && !recipe.existingTemplateId)) return []
        return [
            {
                key: `r${index}`,
                included: true,
                name: recipe.name,
                existingTemplateId: recipe.existingTemplateId,
                lines,
                products,
            },
        ]
    })
}

function productKey(ref: ProductRef) {
    return `c${ref.categoryIndex}-p${ref.productIndex}`
}

export function toEditableDraft(draft: ScannedMenuDraft): EditableCategory[] {
    const ingredientKeys = new Map(
        (draft.ingredients ?? []).map((ingredient, index) => [ingredient.name, `i${index}`]),
    )
    return draft.categories.map((category, categoryIndex) => ({
        key: `c${categoryIndex}`,
        existingCategoryId: category.existingCategoryId,
        name: category.name,
        products: category.products.map((product, productIndex) => ({
            key: `c${categoryIndex}-p${productIndex}`,
            included: true,
            name: product.name,
            description: product.description ?? '',
            price: product.price === null ? '' : formatPrice(product.price),
            ingredientKeys: (product.ingredients ?? []).flatMap((name) => {
                const key = ingredientKeys.get(name)
                return key ? [key] : []
            }),
            ingredientQuantities: {},
        })),
    }))
}

function formatPrice(price: number): string {
    return Number.isInteger(price) ? String(price) : price.toFixed(2)
}

/** Acepta "45", "45.5", "$1,250.00" o "45,50" y lo deja como "45", "45.5", "1250.00", "45.50". */
export function normalizePriceInput(value: string): string {
    const trimmed = value.replace(/[\s$]/g, '')
    // Una coma seguida de 1-2 dígitos al final es separador decimal; si no, es de miles.
    const decimalComma = /,\d{1,2}$/.test(trimmed) && !trimmed.includes('.')
    return decimalComma ? trimmed.replace(',', '.') : trimmed.replace(/,/g, '')
}

export function productPriceError(price: string): string | null {
    const normalized = normalizePriceInput(price)
    if (!normalized) return 'Escribe el precio.'
    if (!PRICE_PATTERN.test(normalized) || Number(normalized) <= 0)
        return 'Usa un precio mayor que cero con máximo 2 decimales.'
    if (Number(normalized) > PRODUCT_PRICE_MAX) return 'El precio es demasiado alto.'
    return null
}

export function validateDraft(categories: EditableCategory[]): DraftErrors {
    const errors: DraftErrors = {}
    for (const category of categories) {
        const products = category.products.filter((product) => product.included)
        if (products.length === 0) continue
        if (!category.existingCategoryId) {
            const name = category.name.trim()
            if (!name) errors[category.key] = 'Escribe el nombre de la categoría.'
            else if (name.length > CATEGORY_NAME_MAX_LENGTH)
                errors[category.key] = `Usa ${CATEGORY_NAME_MAX_LENGTH} caracteres o menos.`
        }
        for (const product of products) {
            const name = product.name.trim()
            if (!name) errors[`${product.key}:name`] = 'Escribe el nombre.'
            else if (name.length > PRODUCT_NAME_MAX_LENGTH)
                errors[`${product.key}:name`] = `Usa ${PRODUCT_NAME_MAX_LENGTH} caracteres o menos.`
            if (product.description.trim().length > PRODUCT_DESCRIPTION_MAX_LENGTH)
                errors[`${product.key}:description`] =
                    `Usa ${PRODUCT_DESCRIPTION_MAX_LENGTH} caracteres o menos.`
            const priceError = productPriceError(product.price)
            if (priceError) errors[`${product.key}:price`] = priceError
        }
    }
    return errors
}

/** Errores de los ingredientes nuevos marcados (los del inventario no se editan). */
export function validateIngredients(ingredients: EditableIngredient[]): DraftErrors {
    const errors: DraftErrors = {}
    const seen = new Map<string, string>()
    for (const ingredient of ingredients) {
        if (!ingredient.included || ingredient.existingIngredientId) continue
        const name = ingredient.name.trim()
        const errorKey = `ingredient:${ingredient.key}`
        if (!name) errors[errorKey] = 'Escribe el nombre del ingrediente.'
        else if (name.length > INGREDIENT_NAME_MAX_LENGTH)
            errors[errorKey] = `Usa ${INGREDIENT_NAME_MAX_LENGTH} caracteres o menos.`
        else {
            const comparable = name
                .normalize('NFD')
                .replace(/[\u0300-\u036f]/g, '')
                .toLocaleLowerCase('es')
            const first = seen.get(comparable)
            if (first) errors[errorKey] = `Ya está en la lista como «${first}».`
            else seen.set(comparable, name)
        }
    }
    return errors
}

/** Qué productos marcados usan cada ingrediente, en el orden del menú. */
export function ingredientUsage(categories: EditableCategory[]): Map<string, string[]> {
    const usage = new Map<string, string[]>()
    for (const category of categories) {
        for (const product of category.products) {
            if (!product.included) continue
            const name = product.name.trim() || 'Producto sin nombre'
            for (const key of product.ingredientKeys) {
                const names = usage.get(key) ?? []
                if (!names.includes(name)) names.push(name)
                usage.set(key, names)
            }
        }
    }
    return usage
}

/** "15", "0.5" o "0,5" → número; `null` si no es una cantidad válida. */
export function parseQuantity(value: string): number | null {
    const normalized = value.trim().replace(',', '.')
    if (!/^\d+(\.\d{1,3})?$/.test(normalized)) return null
    const quantity = Number(normalized)
    return quantity > 0 && quantity <= QUANTITY_MAX ? quantity : null
}

/**
 * Qué pasa con una receta al guardar. Una nueva sin ninguna cantidad escrita no se guarda (no se
 * inventan cantidades); con alguna escrita, las demás se vuelven obligatorias.
 */
export function recipePlan(
    recipe: EditableRecipe,
    ingredients: EditableIngredient[],
    categories: EditableCategory[],
) {
    const includedProducts = new Set(
        categories.flatMap((category) =>
            category.products.filter((product) => product.included).map((product) => product.key),
        ),
    )
    const chosenIngredients = new Set(
        ingredients.filter((ingredient) => ingredient.included).map((ingredient) => ingredient.key),
    )
    const lines = recipe.lines.filter(
        (line) => line.included && chosenIngredients.has(line.ingredientKey),
    )
    const products = recipe.products.filter(
        (product) => product.included && includedProducts.has(product.productKey),
    )
    const hasQuantities = lines.some((line) => line.quantity.trim() !== '')
    const saves =
        recipe.included &&
        products.length > 0 &&
        (recipe.existingTemplateId !== null || (lines.length > 0 && hasQuantities))
    return { saves, lines, products, hasQuantities }
}

export function validateRecipes(
    recipes: EditableRecipe[],
    ingredients: EditableIngredient[],
    categories: EditableCategory[],
): DraftErrors {
    const errors: DraftErrors = {}
    for (const recipe of recipes) {
        if (!recipe.included || recipe.existingTemplateId) continue
        const plan = recipePlan(recipe, ingredients, categories)
        if (!plan.hasQuantities) continue
        const name = recipe.name.trim()
        if (!name) errors[`recipe:${recipe.key}:name`] = 'Escribe el nombre de la receta.'
        else if (name.length > RECIPE_NAME_MAX_LENGTH)
            errors[`recipe:${recipe.key}:name`] =
                `Usa ${RECIPE_NAME_MAX_LENGTH} caracteres o menos.`
        for (const line of plan.lines) {
            const errorKey = `recipe:${recipe.key}:${line.ingredientKey}`
            if (!line.quantity.trim()) errors[errorKey] = 'Escribe la cantidad.'
            else if (parseQuantity(line.quantity) === null)
                errors[errorKey] = 'Usa una cantidad mayor que cero (hasta 3 decimales).'
        }
        if (plan.products.length === 0)
            errors[`recipe:${recipe.key}:products`] = 'Elige al menos un producto.'
    }
    return errors
}

/** Producto → ingrediente → receta base que ya lo trae (solo recetas que se van a guardar). */
export type RecipeCoverage = Map<string, Map<string, string>>

export function recipeCoverage(
    recipes: EditableRecipe[],
    ingredients: EditableIngredient[],
    categories: EditableCategory[],
): RecipeCoverage {
    const coverage: RecipeCoverage = new Map()
    for (const recipe of recipes) {
        const plan = recipePlan(recipe, ingredients, categories)
        if (!plan.saves) continue
        // Una receta existente no dice sus ingredientes aquí: se toman los sugeridos.
        const lines = recipe.existingTemplateId ? recipe.lines : plan.lines
        for (const product of plan.products) {
            const covered = coverage.get(product.productKey) ?? new Map<string, string>()
            for (const line of lines)
                if (!covered.has(line.ingredientKey))
                    covered.set(line.ingredientKey, recipe.name.trim())
            coverage.set(product.productKey, covered)
        }
    }
    return coverage
}

/**
 * Ingredientes propios de un producto: los que usa, que se van a crear y que no le llegan por una
 * receta base. Cada uno se liga al producto solo si tiene cantidad.
 */
export function ownIngredientKeys(
    product: EditableProduct,
    coverage: RecipeCoverage,
    ingredients: EditableIngredient[],
): string[] {
    const chosen = new Set(
        ingredients.filter((ingredient) => ingredient.included).map((ingredient) => ingredient.key),
    )
    const covered = coverage.get(product.key)
    return product.ingredientKeys.filter((key) => chosen.has(key) && !covered?.has(key))
}

export function validateProductIngredients(
    categories: EditableCategory[],
    ingredients: EditableIngredient[],
    recipes: EditableRecipe[],
): DraftErrors {
    const errors: DraftErrors = {}
    const coverage = recipeCoverage(recipes, ingredients, categories)
    for (const category of categories)
        for (const product of category.products) {
            if (!product.included) continue
            for (const key of ownIngredientKeys(product, coverage, ingredients)) {
                const quantity = product.ingredientQuantities[key]?.trim() ?? ''
                if (quantity && parseQuantity(quantity) === null)
                    errors[`${product.key}:ingredient:${key}`] =
                        'Usa una cantidad mayor que cero (hasta 3 decimales).'
            }
        }
    return errors
}

export function draftSummary(categories: EditableCategory[]) {
    let products = 0
    let missingPrices = 0
    let categoriesWithProducts = 0
    for (const category of categories) {
        const included = category.products.filter((product) => product.included)
        if (included.length > 0) categoriesWithProducts += 1
        products += included.length
        missingPrices += included.filter((product) => !product.price.trim()).length
    }
    return { products, missingPrices, categories: categoriesWithProducts }
}

export function toImportPayload(
    categories: EditableCategory[],
    ingredients: EditableIngredient[] = [],
    recipes: EditableRecipe[] = [],
): MenuImportPayload {
    const recipesPayload = recipePayload(categories, ingredients, recipes)
    const coverage = recipeCoverage(recipes, ingredients, categories)
    const ingredientNames = new Map(
        ingredients.map((ingredient) => [ingredient.key, ingredient.name.trim()]),
    )
    const ownLines = (product: EditableProduct) =>
        ownIngredientKeys(product, coverage, ingredients).flatMap((key) => {
            const quantity = parseQuantity(product.ingredientQuantities[key] ?? '')
            return quantity === null
                ? []
                : [{ ingredient: ingredientNames.get(key) ?? '', quantity }]
        })
    // También van los que ya están en el inventario: el servidor no los duplica y así su
    // respuesta dice qué se creó y qué ya existía.
    const chosen = ingredients
        .filter((ingredient) => ingredient.included)
        .map((ingredient) => ({ name: ingredient.name.trim(), unit: ingredient.unit }))
    return {
        ...(chosen.length > 0 ? { ingredients: chosen } : {}),
        ...(recipesPayload.length > 0 ? { recipes: recipesPayload } : {}),
        categories: categories
            .map((category) => ({
                existingCategoryId: category.existingCategoryId,
                name: category.name.trim(),
                products: category.products
                    .filter((product) => product.included)
                    .map((product) => {
                        const lines = ownLines(product)
                        return {
                            name: product.name.trim(),
                            description: product.description.trim() || null,
                            price: Number(normalizePriceInput(product.price)),
                            ...(lines.length > 0 ? { ingredients: lines } : {}),
                        }
                    }),
            }))
            .filter((category) => category.products.length > 0),
    }
}

/** Posición en el payload (que omite lo desmarcado) de cada producto marcado, por su clave. */
export function payloadPositions(categories: EditableCategory[]): Map<string, ProductRef> {
    const positions = new Map<string, ProductRef>()
    categories
        .map((category) => category.products.filter((product) => product.included))
        .filter((products) => products.length > 0)
        .forEach((products, categoryIndex) =>
            products.forEach((product, productIndex) =>
                positions.set(product.key, { categoryIndex, productIndex }),
            ),
        )
    return positions
}

/** Las recetas que se guardan, con productos en posiciones del payload (que omite lo desmarcado). */
function recipePayload(
    categories: EditableCategory[],
    ingredients: EditableIngredient[],
    recipes: EditableRecipe[],
): NonNullable<MenuImportPayload['recipes']> {
    const positions = payloadPositions(categories)
    const names = new Map(ingredients.map((ingredient) => [ingredient.key, ingredient.name.trim()]))
    return recipes.flatMap((recipe) => {
        const plan = recipePlan(recipe, ingredients, categories)
        if (!plan.saves) return []
        return [
            {
                name: recipe.name.trim(),
                existingTemplateId: recipe.existingTemplateId,
                lines: recipe.existingTemplateId
                    ? []
                    : plan.lines.map((line) => ({
                          ingredient: names.get(line.ingredientKey) ?? '',
                          quantity: parseQuantity(line.quantity) ?? 0,
                      })),
                products: plan.products.flatMap((product) => {
                    const position = positions.get(product.productKey)
                    return position ? [position] : []
                }),
            },
        ]
    })
}
