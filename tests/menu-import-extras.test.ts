import { describe, expect, it } from 'vitest'
import { toEditableDraft } from '@/app/(protected)/create-menu/features/menu-import/menuImportDraft'
import {
    extraGroupsPayload,
    extraPriceError,
    toEditableExtraGroups,
    validateExtraGroups,
    type EditableExtraGroup,
} from '@/app/(protected)/create-menu/features/menu-import/extraGroupsDraft'
import { describeSaveFailure } from '@/app/(protected)/create-menu/features/menu-import/saveFailure'
import { ApiError } from '@/app/auth/lib/client/api-error'
import type { ScannedMenuDraft } from '@/app/(protected)/create-menu/features/menu-import/menuImport.types'

const draft: ScannedMenuDraft = {
    categories: [
        {
            name: 'Tacos',
            existingCategoryId: null,
            products: [
                { name: 'Pastor', description: null, price: 25 },
                { name: 'Gringa', description: null, price: 38 },
            ],
        },
        {
            name: 'Bebidas',
            existingCategoryId: null,
            products: [{ name: 'Horchata', description: null, price: 30 }],
        },
    ],
    extraGroups: [
        {
            name: 'Extras',
            existingGroupId: null,
            existingOptions: [],
            categories: [0],
            options: [
                { name: 'Queso', price: 15 },
                { name: 'Tocino', price: null },
            ],
        },
    ],
    warnings: [],
}

function withPrices(groups: EditableExtraGroup[]): EditableExtraGroup[] {
    return groups.map((group) => ({
        ...group,
        options: group.options.map((option) => ({ ...option, price: option.price || '20' })),
    }))
}

describe('extras in the menu draft', () => {
    it('starts every extra as optional, once per order, assigned to the categories read', () => {
        const [group] = toEditableExtraGroups(draft)
        expect(group).toMatchObject({
            key: 'x0',
            included: true,
            categoryKeys: ['c0'],
            options: [
                { name: 'Queso', price: '15', min: '0', max: '1', included: true },
                { name: 'Tocino', price: '', min: '0', max: '1', included: true },
            ],
        })
    })

    it('asks for missing prices, whole prices and valid limits', () => {
        const [group] = toEditableExtraGroups(draft)
        const errors = validateExtraGroups([
            {
                ...group!,
                options: [
                    { ...group!.options[0]!, price: '15.50', min: '3', max: '2' },
                    group!.options[1]!,
                ],
            },
        ])
        expect(errors).toEqual({
            'extra:x0:x0-o0:price': 'Usa un precio entero, sin centavos.',
            'extra:x0:x0-o0:limits': 'El máximo no puede ser menor que el mínimo.',
            'extra:x0:x0-o1:price': 'Escribe el precio (0 si es gratis).',
        })
        expect(extraPriceError('0')).toBeNull()
        expect(extraPriceError('$1,500')).toBeNull()
    })

    it('ignores unchecked groups and extras', () => {
        const [group] = toEditableExtraGroups(draft)
        expect(
            validateExtraGroups([
                {
                    ...group!,
                    options: [group!.options[0]!, { ...group!.options[1]!, included: false }],
                },
            ]),
        ).toEqual({})
        expect(validateExtraGroups([{ ...group!, included: false }])).toEqual({})
    })

    it('does not allow a repeated extra or going over the options of an existing group', () => {
        const [group] = toEditableExtraGroups(draft)
        expect(
            validateExtraGroups(
                withPrices([{ ...group!, existingGroupId: 'g1', existingOptions: ['queso'] }]),
            ),
        ).toEqual({ 'extra:x0:x0-o0:name': 'Este extra ya está en el grupo.' })
        expect(
            validateExtraGroups(
                withPrices([
                    {
                        ...group!,
                        existingGroupId: 'g1',
                        existingOptions: Array.from({ length: 9 }, (_, index) => `Opción ${index}`),
                    },
                ]),
            ),
        ).toEqual({ 'extra:x0:options': 'El grupo ya tiene 9 extras: caben 1 más.' })
    })

    it('sends the extras with their limits and the chosen products in payload positions', () => {
        const categories = toEditableDraft(draft)
        // Gringa desmarcada: la posición de los demás productos se recorre.
        categories[0]!.products[1]!.included = false
        const [group] = withPrices(toEditableExtraGroups(draft))
        const payload = extraGroupsPayload(
            [
                {
                    ...group!,
                    categoryKeys: ['c0', 'c1'],
                    options: [{ ...group!.options[0]!, max: '3' }, group!.options[1]!],
                },
            ],
            categories,
        )
        expect(payload).toEqual([
            {
                name: 'Extras',
                existingGroupId: null,
                options: [
                    { name: 'Queso', price: 15, minSelections: 0, maxSelections: 3 },
                    { name: 'Tocino', price: 20, minSelections: 0, maxSelections: 1 },
                ],
                products: [
                    { categoryIndex: 0, productIndex: 0 },
                    { categoryIndex: 1, productIndex: 0 },
                ],
            },
        ])
    })

    it('sends an existing group without new extras only when it is assigned', () => {
        const categories = toEditableDraft(draft)
        const [group] = toEditableExtraGroups(draft)
        const existing = { ...group!, existingGroupId: 'g1', options: [] }
        expect(extraGroupsPayload([{ ...existing, categoryKeys: [] }], categories)).toEqual([])
        expect(extraGroupsPayload([existing], categories)).toEqual([
            {
                name: 'Extras',
                existingGroupId: 'g1',
                options: [],
                products: [
                    { categoryIndex: 0, productIndex: 0 },
                    { categoryIndex: 0, productIndex: 1 },
                ],
            },
        ])
    })

    it('explains extras errors from the server', () => {
        const payload = {
            categories: [],
            extraGroups: [{ name: 'Salsas', existingGroupId: null, options: [], products: [] }],
        }
        const invalid = describeSaveFailure(
            new ApiError({
                status: 400,
                code: 'MENU_IMPORT_EXTRA_GROUP_INVALID',
                message: 'x',
                details: { extraGroupIndex: 0 },
            }),
            payload,
            [],
        )
        expect(invalid.lines[0]).toContain('Extras «Salsas»')
        const limit = describeSaveFailure(
            new ApiError({ status: 409, code: 'MENU_IMPORT_EXTRA_GROUPS_LIMIT', message: 'x' }),
            payload,
            [],
        )
        expect(limit.lines[0]).toContain('máximo de 10 grupos')
    })
})
