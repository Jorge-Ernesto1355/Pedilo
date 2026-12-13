import type { CustomizeRecipe } from './ProductCustomizeDialog'
import type { PublicProduct } from './publicCatalog.types'
import type { CartLine } from './types'

/**
 * Ingredientes del producto para el detalle del menú público y de mesa: los mismos que se pueden
 * quitar en la captura del restaurante ("Sin cebolla"), sin cantidades. Ya vienen en el catálogo,
 * así que no hay carga. Sin receta no se muestra la sección.
 */
export function publicRecipe(product: PublicProduct | null): CustomizeRecipe | undefined {
    const ingredients = product?.ingredients ?? []
    if (ingredients.length === 0) return undefined
    return {
        title: 'Ingredientes',
        ingredients: ingredients.map((ingredient) => ({ ...ingredient, quantityLabel: '' })),
        isLoading: false,
        isError: false,
    }
}

/** Para el pedido: los ingredientes quitados de un renglón, si hay. */
export function removedIngredientIds(line: CartLine) {
    const ids = (line.removedIngredients ?? []).map((removed) => removed.ingredientId)
    return ids.length > 0 ? { removedIngredientIds: ids } : {}
}
