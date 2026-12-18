import { describe, expect, it } from 'vitest'
import {
    toEditableDraft,
    toImportPayload,
} from '@/app/(protected)/create-menu/features/menu-import/menuImportDraft'
import {
    combosPayload,
    toEditableCombos,
    validateCombos,
    type EditableCombo,
} from '@/app/(protected)/create-menu/features/menu-import/combosDraft'
import { describeSaveFailure } from '@/app/(protected)/create-menu/features/menu-import/saveFailure'
import { ApiError } from '@/app/auth/lib/client/api-error'
import type { ScannedMenuDraft } from '@/app/(protected)/create-menu/features/menu-import/menuImport.types'

const draft: ScannedMenuDraft = {
    categories: [
        {
            name: 'Hamburguesas',
            existingCategoryId: null,
            products: [
                { name: 'Clásica', description: null, price: 90 },
                { name: 'Papas', description: null, price: 40 },
            ],
        },
        {
            name: 'Combos',
            existingCategoryId: null,
            products: [
                { name: 'Combo 1', description: 'Clásica + papas + refresco', price: 140 },
                { name: 'Combo 2', description: null, price: 200 },
            ],
        },
    ],
    combos: [
        {
            product: { categoryIndex: 1, productIndex: 0 },
            items: [
                { name: 'Clásica', quantity: 1, product: { categoryIndex: 0, productIndex: 0 } },
                { name: 'papas', quantity: 2, product: { categoryIndex: 0, productIndex: 1 } },
                { name: 'Refresco', quantity: 1, product: null },
            ],
        },
        {
            product: { categoryIndex: 1, productIndex: 1 },
            items: [
                { name: 'Clásica', quantity: 2, product: { categoryIndex: 0, productIndex: 0 } },
            ],
        },
    ],
    warnings: [],
}

const withoutRefresco = (combos: EditableCombo[]) =>
    combos.map((combo) => ({
        ...combo,
        items: combo.items.filter((item) => item.productKey !== null),
    }))

describe('combos in the menu import review', () => {
    it('starts with every combo marked and its read items linked', () => {
        const combos = toEditableCombos(draft)
        expect(combos[0]).toMatchObject({
            included: true,
            productKey: 'c1-p0',
            items: [
                { readName: 'Clásica', productKey: 'c0-p0', quantity: '1' },
                { readName: 'papas', productKey: 'c0-p1', quantity: '2' },
                { readName: 'Refresco', productKey: null, quantity: '1' },
            ],
        })
    })

    it('asks to choose or remove items that are not on the menu', () => {
        const categories = toEditableDraft(draft)
        const combos = toEditableCombos(draft)
        const errors = validateCombos(combos, categories)
        expect(errors['combo:k0:k0-i2:product']).toBe('Elige el producto o quítalo.')
        expect(validateCombos(withoutRefresco(combos), categories)).toEqual({})
    })

    it('rejects a combo inside another combo, repeated products and bad quantities', () => {
        const categories = toEditableDraft(draft)
        const [first, second] = withoutRefresco(toEditableCombos(draft))
        const errors = validateCombos(
            [
                {
                    ...first!,
                    items: [
                        { key: 'a', readName: null, productKey: 'c1-p1', quantity: '1' },
                        { key: 'b', readName: null, productKey: 'c0-p0', quantity: '1' },
                        { key: 'c', readName: null, productKey: 'c0-p0', quantity: '11' },
                    ],
                },
                second!,
            ],
            categories,
        )
        expect(errors['combo:k0:a:product']).toBe('Un combo no puede incluir otro combo.')
        expect(errors['combo:k0:c:product']).toBe('Ya está en el combo: sube su cantidad.')
        expect(errors['combo:k0:c:quantity']).toBe('Usa una cantidad de 1 a 10.')
    })

    it('sends combos with payload positions and skips unmarked ones', () => {
        const categories = toEditableDraft(draft)
        // Se desmarca "Papas": las posiciones del payload se recorren.
        categories[0]!.products[1]!.included = false
        const combos = withoutRefresco(toEditableCombos(draft))
        combos[0]!.items = combos[0]!.items.filter((item) => item.productKey !== 'c0-p1')
        combos[1]!.included = false

        expect(validateCombos(combos, categories)).toEqual({})
        expect(combosPayload(combos, categories)).toEqual([
            {
                product: { categoryIndex: 1, productIndex: 0 },
                items: [{ product: { categoryIndex: 0, productIndex: 0 }, quantity: 1 }],
            },
        ])
    })

    it('flags an item whose product was unmarked', () => {
        const categories = toEditableDraft(draft)
        categories[0]!.products[1]!.included = false
        const errors = validateCombos(withoutRefresco(toEditableCombos(draft)), categories)
        expect(errors['combo:k0:k0-i1:product']).toBe(
            'Ese producto está desmarcado: márcalo o elige otro.',
        )
    })

    it('names the combo the server could not save', () => {
        const categories = toEditableDraft(draft)
        const payload = {
            ...toImportPayload(categories),
            combos: combosPayload(withoutRefresco(toEditableCombos(draft)), categories),
        }
        const failure = describeSaveFailure(
            new ApiError({
                status: 400,
                code: 'MENU_IMPORT_COMBO_INVALID',
                message: 'x',
                details: { comboIndex: 1 },
            }),
            payload,
            [],
        )
        expect(failure.lines[0]).toMatch(/^Combo «Combo 2»: no se pudo armar/)
    })

    describe('options the customer chooses', () => {
        const withChoices: ScannedMenuDraft = {
            ...draft,
            categories: [
                {
                    ...draft.categories[0]!,
                    products: [
                        ...draft.categories[0]!.products,
                        { name: 'Papas gajo', description: null, price: 45 },
                    ],
                },
                draft.categories[1]!,
            ],
            combos: [
                {
                    product: { categoryIndex: 1, productIndex: 0 },
                    items: [
                        {
                            name: 'Clásica',
                            quantity: 1,
                            product: { categoryIndex: 0, productIndex: 0 },
                        },
                    ],
                    optionGroups: [
                        {
                            name: 'Papas',
                            options: [
                                { name: 'papas', product: { categoryIndex: 0, productIndex: 1 } },
                                { name: 'gajo', product: { categoryIndex: 0, productIndex: 2 } },
                            ],
                        },
                    ],
                },
            ],
        }

        it('loads the read option groups and sends them with payload positions', () => {
            const categories = toEditableDraft(withChoices)
            const combos = toEditableCombos(withChoices)
            expect(combos[0]!.groups).toMatchObject([
                {
                    name: 'Papas',
                    options: [
                        { readName: 'papas', productKey: 'c0-p1' },
                        { readName: 'gajo', productKey: 'c0-p2' },
                    ],
                },
            ])
            expect(validateCombos(combos, categories)).toEqual({})
            expect(combosPayload(combos, categories)[0]).toEqual({
                product: { categoryIndex: 1, productIndex: 0 },
                items: [{ product: { categoryIndex: 0, productIndex: 0 }, quantity: 1 }],
                optionGroups: [
                    {
                        name: 'Papas',
                        products: [
                            { categoryIndex: 0, productIndex: 1 },
                            { categoryIndex: 0, productIndex: 2 },
                        ],
                    },
                ],
            })
        })

        it('applies the same rules as the combo editor in the panel', () => {
            const categories = toEditableDraft(withChoices)
            const [combo] = toEditableCombos(withChoices)
            const option = (key: string, productKey: string | null) => ({
                key,
                readName: null,
                productKey,
            })
            const errors = validateCombos(
                [
                    {
                        ...combo!,
                        groups: [
                            // Sin nombre y con una sola opción.
                            { key: 'g1', name: ' ', options: [option('a', 'c0-p1')] },
                            // La Clásica ya viene incluida; las papas ya son opción.
                            {
                                key: 'g2',
                                name: 'x'.repeat(31),
                                options: [option('b', 'c0-p0'), option('c', 'c0-p1')],
                            },
                            ...Array.from({ length: 4 }, (_, index) => ({
                                key: `extra${index}`,
                                name: 'Salsa',
                                options: [option(`x${index}`, null), option(`y${index}`, null)],
                            })),
                        ],
                    },
                ],
                categories,
            )
            expect(errors['combo:k0:g1:name']).toBe(
                'Escribe el nombre del grupo, por ejemplo: Papas.',
            )
            expect(errors['combo:k0:g1:options']).toBe(
                'Agrega al menos dos opciones para que el cliente pueda elegir.',
            )
            expect(errors['combo:k0:g2:name']).toBe('Usa 30 caracteres o menos.')
            expect(errors['combo:k0:g2:b:product']).toBe(
                'Ya viene incluido en el combo: no puede ser opción.',
            )
            expect(errors['combo:k0:g2:c:product']).toBe('Ya es opción en este combo.')
            expect(errors['combo:k0:groups']).toBe(
                'Un combo puede tener hasta 5 grupos de opciones.',
            )
        })

        it('needs at least one product that always comes in the combo', () => {
            const categories = toEditableDraft(withChoices)
            const [combo] = toEditableCombos(withChoices)
            const errors = validateCombos([{ ...combo!, items: [] }], categories)
            expect(errors['combo:k0:items']).toBe(
                'Agrega al menos un producto que siempre venga incluido.',
            )
        })
    })
})
