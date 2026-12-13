import type { Menu } from '../category-management/menu.types'
import type { MenuImportPayload, MenuImportResult, ScannedMenuDraft } from './menuImport.types'

/**
 * Menú de ejemplo del escáner (una taquería de dos páginas). Lo usan la demostración del home y
 * la vista previa de desarrollo: nada de esto viene de un negocio real ni se guarda.
 */

export const DEMO_MENU: Menu = {
    id: 'demo-menu',
    name: 'Menú principal',
    description: null,
    isActive: true,
    categories: [
        {
            id: 'demo-tacos',
            menuId: 'demo-menu',
            name: 'Tacos',
            description: null,
            isActive: true,
            sortOrder: 0,
            products: [],
        },
    ],
}

/** Lo que devolvería el backend para un menú de taquería de dos páginas. */
export const DEMO_DRAFT: ScannedMenuDraft = {
    categories: [
        {
            name: 'Tacos',
            existingCategoryId: 'demo-tacos',
            products: [
                {
                    name: 'Pastor',
                    description: 'Con piña, cebolla y cilantro',
                    price: 25,
                    ingredients: ['Piña', 'Cebolla', 'Cilantro'],
                },
                {
                    name: 'Suadero',
                    description: 'Con cebolla y cilantro',
                    price: 25,
                    ingredients: ['Cebolla', 'Cilantro'],
                },
                {
                    name: 'Campechano',
                    description: 'Suadero y longaniza con cebolla y cilantro',
                    price: 28,
                    ingredients: ['Suadero', 'Longaniza', 'Cebolla', 'Cilantro'],
                },
                {
                    name: 'Gringa de pastor',
                    description: 'Gratinada con queso, en tortilla de harina',
                    price: null,
                    // "Gratinada con" y "en" no son ingredientes: solo queso y tortilla.
                    ingredients: ['Queso', 'Tortilla de harina'],
                },
            ],
        },
        {
            name: 'Bebidas',
            existingCategoryId: null,
            products: [
                { name: 'Agua de jamaica (Chica)', description: null, price: 25 },
                { name: 'Agua de jamaica (Grande)', description: null, price: 35 },
                { name: 'Horchata (Chica)', description: null, price: 25 },
                { name: 'Refresco', description: 'De vidrio', price: 30 },
            ],
        },
        {
            name: 'Postres',
            existingCategoryId: null,
            products: [
                { name: 'Flan napolitano', description: null, price: 45 },
                {
                    name: 'Arroz con leche',
                    description: 'Con canela',
                    price: 40,
                    ingredients: ['Canela'],
                },
            ],
        },
    ],
    ingredients: [
        { name: 'Piña', unit: 'G', existingIngredientId: null },
        // Ya está en el inventario del negocio de ejemplo: no se crea otra vez.
        { name: 'Cebolla', unit: 'G', existingIngredientId: 'demo-cebolla' },
        { name: 'Cilantro', unit: 'G', existingIngredientId: null },
        { name: 'Suadero', unit: 'G', existingIngredientId: null },
        { name: 'Longaniza', unit: 'G', existingIngredientId: null },
        { name: 'Queso', unit: 'G', existingIngredientId: null },
        { name: 'Tortilla de harina', unit: 'UNIT', existingIngredientId: null },
        { name: 'Canela', unit: 'G', existingIngredientId: null },
    ],
    // Cebolla y cilantro están en 3 de 4 tacos: el backend sugiere una receta base.
    recipes: [
        {
            name: 'Base de Tacos',
            existingTemplateId: null,
            ingredients: ['Cebolla', 'Cilantro'],
            products: [0, 1, 2].map((productIndex) => ({ categoryIndex: 0, productIndex })),
        },
    ],
    warnings: ['MISSING_PRICES'],
}

/**
 * Extras de la taquería de ejemplo. Solo los usa la vista previa de desarrollo: la demostración
 * del home no los muestra.
 */
export const DEMO_EXTRA_GROUPS: NonNullable<ScannedMenuDraft['extraGroups']> = [
    {
        name: 'Extras',
        existingGroupId: null,
        existingOptions: [],
        categories: [0],
        options: [
            { name: 'Queso', price: 15 },
            { name: 'Aguacate', price: 20 },
            { name: 'Tocino', price: null },
        ],
    },
    {
        name: 'Salsas',
        existingGroupId: 'demo-salsas',
        existingOptions: ['Salsa verde'],
        categories: [0],
        options: [
            { name: 'Habanero', price: 0 },
            { name: 'Chipotle', price: 5 },
        ],
    },
]

/** Ingredientes que el negocio de ejemplo ya tiene en Inventario. */
const DEMO_INVENTORY = new Set(['cebolla'])

/** El borrador de ejemplo ya revisado: el precio que faltaba quedó escrito. */
export const DEMO_PAYLOAD: MenuImportPayload = {
    categories: DEMO_DRAFT.categories.map((category) => ({
        existingCategoryId: category.existingCategoryId,
        name: category.name,
        products: category.products.map((product) => ({
            name: product.name,
            description: product.description,
            price: product.price ?? 38,
        })),
    })),
}

/** Lo que respondería el backend al guardar (el menú de ejemplo no tiene productos repetidos). */
export function demoImportResult(payload: MenuImportPayload): MenuImportResult {
    const categories = payload.categories.map((category) => ({
        categoryId: category.existingCategoryId ?? `demo-${category.name}`,
        name: category.name,
        status: category.existingCategoryId ? ('existing' as const) : ('created' as const),
        createdProducts: category.products.map((product) => product.name),
        skippedProducts: [],
    }))
    return {
        createdCategories: categories.filter((category) => category.status === 'created').length,
        reusedCategories: categories.filter((category) => category.status === 'existing').length,
        createdProducts: categories.reduce(
            (sum, category) => sum + category.createdProducts.length,
            0,
        ),
        skippedProducts: 0,
        categories,
        ingredients: {
            created: (payload.ingredients ?? [])
                .filter((item) => !DEMO_INVENTORY.has(item.name.toLowerCase()))
                .map((item) => item.name),
            existing: (payload.ingredients ?? [])
                .filter((item) => DEMO_INVENTORY.has(item.name.toLowerCase()))
                .map((item) => item.name),
        },
        productRecipes: payload.categories.flatMap((category) =>
            category.products
                .filter((product) => (product.ingredients ?? []).length > 0)
                .map((product) => ({
                    product: product.name,
                    ingredients: (product.ingredients ?? []).map((line) => line.ingredient),
                })),
        ),
        extraGroups: (payload.extraGroups ?? []).map((group) => ({
            name: group.name,
            status: group.existingGroupId ? ('existing' as const) : ('created' as const),
            options: group.options.map((option) => option.name),
            products: group.products.map(
                (ref) =>
                    payload.categories[ref.categoryIndex]?.products[ref.productIndex]?.name ?? '',
            ),
        })),
        recipes: (payload.recipes ?? []).map((recipe) => ({
            name: recipe.name,
            status: recipe.existingTemplateId ? ('existing' as const) : ('created' as const),
            products: recipe.products.map(
                (ref) =>
                    payload.categories[ref.categoryIndex]?.products[ref.productIndex]?.name ?? '',
            ),
        })),
    }
}
