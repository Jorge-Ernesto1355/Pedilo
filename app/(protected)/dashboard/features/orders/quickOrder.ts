import type { PublicMenu, PublicProduct } from '@/app/menu/[slug]/features/public-menu/publicCatalog.types'
import { hasAvailableOptions } from '@/app/menu/[slug]/features/public-menu/optionGroupValidation'
import type { CartRemovedIngredient, CartSelection } from '@/app/menu/[slug]/features/public-menu/types'
import type { Order } from '@/src/lib/api/order-types'

/** Sin opciones que elegir: «Agregar» lo pone directo en el carrito, sin abrir el modal. */
export function canQuickAdd(product: PublicProduct) {
    return !hasAvailableOptions(product)
}

/** Minúsculas y sin acentos: «cafe» encuentra «Café». */
export function normalizeSearchText(value: string) {
    return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
}

export type CatalogEntry = {
    product: PublicProduct
    categoryName: string
    menuName: string
}

/** Productos disponibles de los menús y categorías activos, en el orden del catálogo. */
export function catalogEntries(menus: PublicMenu[]): CatalogEntry[] {
    return menus
        .filter((menu) => menu.isActive)
        .flatMap((menu) =>
            menu.categories
                .filter((category) => category.isActive)
                .sort((a, b) => a.sortOrder - b.sortOrder)
                .flatMap((category) =>
                    category.products
                        .filter((product) => product.isAvailable)
                        .map((product) => ({
                            product,
                            categoryName: category.name,
                            menuName: menu.name,
                        })),
                ),
        )
}

/**
 * Busca por nombre (y categoría) con todas las palabras escritas. Primero lo que empieza igual
 * que la búsqueda, luego lo que tiene una palabra que empieza así y al final el resto.
 */
export function searchCatalog(entries: CatalogEntry[], query: string, limit = 30): CatalogEntry[] {
    const normalizedQuery = normalizeSearchText(query)
    if (!normalizedQuery) return []
    const words = normalizedQuery.split(/\s+/)
    const seen = new Set<string>()
    return entries
        .map((entry, index) => {
            const name = normalizeSearchText(entry.product.name)
            const haystack = `${name} ${normalizeSearchText(entry.categoryName)}`
            if (!words.every((word) => haystack.includes(word))) return null
            const rank = name.startsWith(normalizedQuery)
                ? 0
                : name.split(/\s+/).some((part) => part.startsWith(words[0]))
                  ? 1
                  : 2
            return { entry, rank, index }
        })
        .filter((match): match is { entry: CatalogEntry; rank: number; index: number } =>
            Boolean(match),
        )
        .sort((a, b) => a.rank - b.rank || a.index - b.index)
        .filter(({ entry }) => {
            // Un producto en dos menús aparece una sola vez.
            if (seen.has(entry.product.id)) return false
            seen.add(entry.product.id)
            return true
        })
        .slice(0, limit)
        .map(({ entry }) => entry)
}

export type RepeatedLine = {
    product: PublicProduct
    selections: CartSelection[]
    quantity: number
    removedIngredients?: CartRemovedIngredient[]
}

/** Renglones que el servidor agrega solos (lo que incluye un combo): no se eligen. */
const INCLUDED_COMBO_GROUP = 'Productos incluidos'

/**
 * Convierte un pedido anterior en renglones del carrito con el catálogo de hoy: precios y
 * descuentos actuales. Lo que ya no se puede repetir tal cual (producto agotado o eliminado,
 * una opción que ya no existe, un combo con elecciones) queda en `skipped` para avisarlo.
 */
export function repeatOrderLines(
    order: Pick<Order, 'items'>,
    menus: PublicMenu[],
): { lines: RepeatedLine[]; skipped: string[] } {
    const products = new Map(catalogEntries(menus).map(({ product }) => [product.id, product]))
    const lines: RepeatedLine[] = []
    const skipped: string[] = []

    for (const item of order.items) {
        const name = item.productName ?? item.name ?? 'Producto'
        const product = products.get(item.productId)
        if (!product) {
            skipped.push(name)
            continue
        }
        // Las elecciones de un combo no se guardan con su id: hay que volver a elegirlas.
        if (product.comboOptionGroups?.some((group) => group.products.length > 0)) {
            skipped.push(name)
            continue
        }

        const groups = (product.optionGroups ?? []).filter((group) => group.isActive !== false)
        const counts = new Map<string, number>()
        let missingOption = false
        for (const option of item.options ?? []) {
            if (option.groupName === INCLUDED_COMBO_GROUP) continue
            // Pedidos nuevos traen el id de la opción; los anteriores se buscan por grupo y nombre.
            const match = groups
                .flatMap((group) => group.options.map((candidate) => ({ group, candidate })))
                .find(({ group, candidate }) =>
                    option.optionId
                        ? candidate.id === option.optionId
                        : candidate.name === option.name &&
                          (!option.groupName || group.name === option.groupName),
                )
            if (!match || !match.candidate.isAvailable) {
                missingOption = true
                break
            }
            counts.set(match.candidate.id, (counts.get(match.candidate.id) ?? 0) + 1)
        }
        const missingRequired = groups.some(
            (group) =>
                (group.isRequired || group.minSelections > 0) &&
                group.options.every((option) => !counts.has(option.id)),
        )
        if (missingOption || missingRequired) {
            skipped.push(name)
            continue
        }

        const selections: CartSelection[] = groups.flatMap((group) =>
            group.options
                .filter((option) => counts.has(option.id))
                .map((option) => ({
                    id: option.id,
                    name: `${group.name}: ${option.name}`,
                    price: option.price,
                    quantity: counts.get(option.id) ?? 1,
                    kind: 'product-option' as const,
                })),
        )
        lines.push({
            product,
            selections,
            quantity: item.quantity,
            ...(item.removedIngredients?.length
                ? { removedIngredients: item.removedIngredients }
                : {}),
        })
    }
    return { lines, skipped }
}
