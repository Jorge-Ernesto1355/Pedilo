import { describe, expect, it } from 'vitest'
import { ApiError } from '@/app/auth/lib/client/api-error'
import {
    describeSaveFailure,
    payloadKeys,
} from '@/app/(protected)/create-menu/features/menu-import/saveFailure'
import type { EditableCategory } from '@/app/(protected)/create-menu/features/menu-import/menuImportDraft'

const categories: EditableCategory[] = [
    {
        key: 'c0',
        existingCategoryId: 'tacos-id',
        name: 'Tacos',
        products: [
            {
                key: 'c0-p0',
                included: true,
                name: 'Pastor',
                description: '',
                price: '25',
                ingredientKeys: [],
                ingredientQuantities: {},
            },
        ],
    },
    // Sin productos marcados: no va en el payload y no debe correr las posiciones.
    {
        key: 'c1',
        existingCategoryId: null,
        name: 'Tortas',
        products: [
            {
                key: 'c1-p0',
                included: false,
                name: 'Cubana',
                description: '',
                price: '90',
                ingredientKeys: [],
                ingredientQuantities: {},
            },
        ],
    },
    {
        key: 'c2',
        existingCategoryId: null,
        name: 'Bebidas',
        products: [
            {
                key: 'c2-p0',
                included: false,
                name: 'Agua',
                description: '',
                price: '20',
                ingredientKeys: [],
                ingredientQuantities: {},
            },
            {
                key: 'c2-p1',
                included: true,
                name: 'Horchata',
                description: '',
                price: '25',
                ingredientKeys: [],
                ingredientQuantities: {},
            },
        ],
    },
]

const payload = {
    categories: [
        {
            existingCategoryId: 'tacos-id',
            name: 'Tacos',
            products: [{ name: 'Pastor', description: null, price: 25 }],
        },
        {
            existingCategoryId: null,
            name: 'Bebidas',
            products: [{ name: 'Horchata', description: null, price: 25 }],
        },
    ],
}

function apiError(code: string, issues: unknown[]) {
    return new ApiError({ message: 'x', status: 400, code, details: { issues } })
}

describe('describeSaveFailure', () => {
    it('maps payload positions back to the reviewed products, skipping unchecked ones', () => {
        const failure = describeSaveFailure(
            apiError('MENU_IMPORT_INVALID_ITEMS', [
                { categoryIndex: 1, productIndex: 0, field: 'name', reason: 'too_long' },
            ]),
            payload,
            payloadKeys(categories),
        )
        expect(failure.lines).toEqual(['«Horchata» en Bebidas: el nombre es demasiado largo.'])
        expect(failure.fieldErrors).toEqual({ 'c2-p1:name': 'Usa 80 caracteres o menos.' })
    })

    it('names the category that no longer exists', () => {
        const failure = describeSaveFailure(
            apiError('MENU_IMPORT_CATEGORY_NOT_FOUND', [
                { categoryIndex: 0, productIndex: null, field: 'category', reason: 'not_found' },
            ]),
            payload,
            payloadKeys(categories),
        )
        expect(failure.lines).toEqual([
            'Categoría «Tacos»: ya no existe en este menú. Elige otra o crea una nueva.',
        ])
        expect(Object.keys(failure.fieldErrors)).toEqual(['c0'])
    })

    it('falls back to a general message when the server gives no location', () => {
        const failure = describeSaveFailure(
            new ApiError({ message: 'Database unavailable', status: 503 }),
            payload,
            payloadKeys(categories),
        )
        expect(failure.lines).toEqual([])
        expect(failure.fieldErrors).toEqual({})
        expect(failure.message).not.toContain('Database')
    })

    it('names the recipe that could not be created', () => {
        const failure = describeSaveFailure(
            new ApiError({
                message: 'x',
                status: 400,
                code: 'MENU_IMPORT_RECIPE_INVALID',
                details: { recipeIndex: 0 },
            }),
            {
                ...payload,
                recipes: [
                    {
                        name: 'Base de Tacos',
                        existingTemplateId: null,
                        lines: [{ ingredient: 'Cebolla', quantity: 15 }],
                        products: [{ categoryIndex: 0, productIndex: 0 }],
                    },
                ],
            },
            payloadKeys(categories),
        )
        expect(failure.lines).toEqual([
            'Receta «Base de Tacos»: no se pudo armar. Revisa sus ingredientes y cantidades, o desmárcala.',
        ])
    })
})
