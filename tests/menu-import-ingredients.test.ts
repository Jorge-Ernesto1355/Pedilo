import { describe, expect, it } from 'vitest'
import {
    ingredientUsage,
    ownIngredientKeys,
    parseQuantity,
    recipeCoverage,
    toEditableDraft,
    toEditableIngredients,
    toEditableRecipes,
    toImportPayload,
    validateIngredients,
    validateProductIngredients,
    validateRecipes,
    type EditableIngredient,
} from '@/app/(protected)/create-menu/features/menu-import/menuImportDraft'
import type { ScannedMenuDraft } from '@/app/(protected)/create-menu/features/menu-import/menuImport.types'

const draft: ScannedMenuDraft = {
    categories: [
        {
            name: 'Tacos',
            existingCategoryId: null,
            products: [
                { name: 'Pastor', description: null, price: 25, ingredients: ['Cebolla', 'Piña'] },
                { name: 'Gringa', description: null, price: 38, ingredients: ['Cebolla'] },
            ],
        },
    ],
    ingredients: [
        { name: 'Cebolla', unit: 'G', existingIngredientId: null },
        { name: 'Piña', unit: 'G', existingIngredientId: null },
    ],
    warnings: [],
}

describe('ingredients in the menu draft', () => {
    it('links each product to its ingredients and says who uses each one', () => {
        const categories = toEditableDraft(draft)
        expect(categories[0]?.products.map((product) => product.ingredientKeys)).toEqual([
            ['i0', 'i1'],
            ['i0'],
        ])
        expect(ingredientUsage(categories)).toEqual(
            new Map([
                ['i0', ['Pastor', 'Gringa']],
                ['i1', ['Pastor']],
            ]),
        )
    })

    it('works with drafts from a backend that does not detect ingredients', () => {
        const old: ScannedMenuDraft = {
            categories: [
                {
                    name: 'Tacos',
                    existingCategoryId: null,
                    products: [{ name: 'Pastor', description: null, price: 25 }],
                },
            ],
            warnings: [],
        }
        expect(toEditableIngredients(old)).toEqual([])
        expect(toEditableDraft(old)[0]?.products[0]?.ingredientKeys).toEqual([])
        expect(toImportPayload(toEditableDraft(old), [])).not.toHaveProperty('ingredients')
    })

    it('flags empty and repeated names, ignoring accents and case', () => {
        const ingredients: EditableIngredient[] = [
            { key: 'i0', included: true, name: 'Piña', unit: 'G', existingIngredientId: null },
            { key: 'i1', included: true, name: ' pina ', unit: 'G', existingIngredientId: null },
            { key: 'i2', included: true, name: '', unit: 'G', existingIngredientId: null },
            { key: 'i3', included: false, name: '', unit: 'G', existingIngredientId: null },
        ]
        expect(validateIngredients(ingredients)).toEqual({
            'ingredient:i1': 'Ya está en la lista como «Piña».',
            'ingredient:i2': 'Escribe el nombre del ingrediente.',
        })
    })

    it('sends only the checked ingredients', () => {
        const ingredients = toEditableIngredients(draft).map((ingredient) =>
            ingredient.key === 'i1' ? { ...ingredient, included: false } : ingredient,
        )
        expect(toImportPayload(toEditableDraft(draft), ingredients).ingredients).toEqual([
            { name: 'Cebolla', unit: 'G' },
        ])
    })
})

describe('suggested recipes in the menu draft', () => {
    const withRecipe: ScannedMenuDraft = {
        categories: [
            {
                name: 'Tacos',
                existingCategoryId: null,
                products: [
                    { name: 'Pastor', description: null, price: 25, ingredients: ['Cebolla'] },
                    { name: 'Suadero', description: null, price: 25, ingredients: ['Cebolla'] },
                    { name: 'Bistec', description: null, price: 25, ingredients: ['Cebolla'] },
                ],
            },
        ],
        ingredients: [{ name: 'Cebolla', unit: 'G', existingIngredientId: null }],
        recipes: [
            {
                name: 'Base de Tacos',
                existingTemplateId: null,
                ingredients: ['Cebolla'],
                products: [0, 1, 2].map((productIndex) => ({ categoryIndex: 0, productIndex })),
            },
        ],
        warnings: [],
    }

    function setup() {
        return {
            categories: toEditableDraft(withRecipe),
            ingredients: toEditableIngredients(withRecipe),
            recipes: toEditableRecipes(withRecipe),
        }
    }

    it('does not save a recipe without quantities and does not block saving', () => {
        const { categories, ingredients, recipes } = setup()
        expect(validateRecipes(recipes, ingredients, categories)).toEqual({})
        expect(toImportPayload(categories, ingredients, recipes)).not.toHaveProperty('recipes')
    })

    it('asks for the missing quantities once one is written', () => {
        const { categories, ingredients, recipes } = setup()
        const twoLines = [
            {
                ...recipes[0]!,
                lines: [
                    { ingredientKey: 'i0', included: true, quantity: '15' },
                    { ingredientKey: 'i1', included: true, quantity: '' },
                ],
            },
        ]
        const moreIngredients = [
            ...ingredients,
            {
                key: 'i1',
                included: true,
                name: 'Cilantro',
                unit: 'G' as const,
                existingIngredientId: null,
            },
        ]
        expect(validateRecipes(twoLines, moreIngredients, categories)).toEqual({
            'recipe:r0:i1': 'Escribe la cantidad.',
        })
        expect(parseQuantity('0,5')).toBe(0.5)
        expect(parseQuantity('0')).toBeNull()
    })

    it('sends quantities and product positions that skip unchecked products', () => {
        const { categories, ingredients, recipes } = setup()
        // Se desmarca Pastor: Suadero y Bistec pasan a ser las posiciones 0 y 1 del payload.
        const edited = categories.map((category) => ({
            ...category,
            products: category.products.map((product, index) =>
                index === 0 ? { ...product, included: false } : product,
            ),
        }))
        const filled = recipes.map((recipe) => ({
            ...recipe,
            lines: recipe.lines.map((line) => ({ ...line, quantity: '15' })),
        }))
        expect(toImportPayload(edited, ingredients, filled).recipes).toEqual([
            {
                name: 'Base de Tacos',
                existingTemplateId: null,
                lines: [{ ingredient: 'Cebolla', quantity: 15 }],
                products: [
                    { categoryIndex: 0, productIndex: 0 },
                    { categoryIndex: 0, productIndex: 1 },
                ],
            },
        ])
    })

    it('leaves out a line whose ingredient was unchecked', () => {
        const { categories, ingredients, recipes } = setup()
        const filled = recipes.map((recipe) => ({
            ...recipe,
            lines: recipe.lines.map((line) => ({ ...line, quantity: '15' })),
        }))
        const unchecked = ingredients.map((ingredient) => ({ ...ingredient, included: false }))
        expect(toImportPayload(categories, unchecked, filled)).not.toHaveProperty('recipes')
    })
})

describe('own ingredients of each product', () => {
    const draft: ScannedMenuDraft = {
        categories: [
            {
                name: 'Tacos',
                existingCategoryId: null,
                products: [
                    {
                        name: 'Pastor',
                        description: null,
                        price: 25,
                        ingredients: ['Cebolla', 'Piña'],
                    },
                    { name: 'Suadero', description: null, price: 25, ingredients: ['Cebolla'] },
                    { name: 'Bistec', description: null, price: 25, ingredients: ['Cebolla'] },
                    {
                        name: 'Gringa',
                        description: null,
                        price: 38,
                        ingredients: ['Tortilla de harina'],
                    },
                ],
            },
        ],
        ingredients: [
            { name: 'Cebolla', unit: 'G', existingIngredientId: null },
            { name: 'Piña', unit: 'G', existingIngredientId: null },
            { name: 'Tortilla de harina', unit: 'UNIT', existingIngredientId: null },
        ],
        recipes: [
            {
                name: 'Base de Tacos',
                existingTemplateId: null,
                ingredients: ['Cebolla'],
                products: [0, 1, 2].map((productIndex) => ({ categoryIndex: 0, productIndex })),
            },
        ],
        warnings: [],
    }

    it('leaves out what a saved recipe already brings, and counts it again if the recipe is not saved', () => {
        const categories = toEditableDraft(draft)
        const ingredients = toEditableIngredients(draft)
        const recipes = toEditableRecipes(draft)
        const pastor = categories[0]!.products[0]!
        // Sin cantidades la receta no se guarda: Cebolla vuelve a ser ingrediente propio.
        expect(
            ownIngredientKeys(
                pastor,
                recipeCoverage(recipes, ingredients, categories),
                ingredients,
            ),
        ).toEqual(['i0', 'i1'])

        const filled = recipes.map((recipe) => ({
            ...recipe,
            lines: recipe.lines.map((line) => ({ ...line, quantity: '15' })),
        }))
        expect(
            ownIngredientKeys(pastor, recipeCoverage(filled, ingredients, categories), ingredients),
        ).toEqual(['i1'])
    })

    it('links the own ingredients that have a quantity, like the tortilla of the gringa', () => {
        const categories = toEditableDraft(draft).map((category) => ({
            ...category,
            products: category.products.map((product) =>
                product.name === 'Gringa'
                    ? { ...product, ingredientQuantities: { i2: '1' } }
                    : product.name === 'Pastor'
                      ? { ...product, ingredientQuantities: { i1: '' } }
                      : product,
            ),
        }))
        const ingredients = toEditableIngredients(draft)
        const payload = toImportPayload(categories, ingredients, toEditableRecipes(draft))
        expect(payload.categories[0]!.products[3]).toEqual({
            name: 'Gringa',
            description: null,
            price: 38,
            ingredients: [{ ingredient: 'Tortilla de harina', quantity: 1 }],
        })
        // Sin cantidad, Piña no se liga a Pastor.
        expect(payload.categories[0]!.products[0]).not.toHaveProperty('ingredients')
    })

    it('flags a quantity that is not valid', () => {
        const categories = toEditableDraft(draft).map((category) => ({
            ...category,
            products: category.products.map((product) =>
                product.name === 'Gringa'
                    ? { ...product, ingredientQuantities: { i2: 'dos' } }
                    : product,
            ),
        }))
        expect(
            validateProductIngredients(
                categories,
                toEditableIngredients(draft),
                toEditableRecipes(draft),
            ),
        ).toEqual({ 'c0-p3:ingredient:i2': 'Usa una cantidad mayor que cero (hasta 3 decimales).' })
    })
})
