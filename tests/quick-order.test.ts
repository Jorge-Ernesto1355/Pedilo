import { describe, expect, it } from 'vitest'
import type {
    PublicMenu,
    PublicOptionGroup,
    PublicProduct,
} from '@/app/menu/[slug]/features/public-menu/publicCatalog.types'
import {
    canQuickAdd,
    catalogEntries,
    repeatOrderLines,
    searchCatalog,
} from '@/app/(protected)/dashboard/features/orders/quickOrder'
import type { OrderItem } from '@/src/lib/api/order-types'

function product(id: string, name: string, overrides: Partial<PublicProduct> = {}): PublicProduct {
    return {
        id,
        businessId: 'b1',
        categoryId: 'c1',
        name,
        description: null,
        price: 100,
        imageUrl: null,
        sortOrder: 0,
        isAvailable: true,
        optionGroups: [],
        ...overrides,
    }
}

const extras: PublicOptionGroup = {
    id: 'g-extras',
    productId: 'p-burger',
    name: 'Extras',
    isRequired: false,
    minSelections: 0,
    maxSelections: 3,
    sortOrder: 0,
    isActive: true,
    options: [
        { id: 'o-cheese', optionGroupId: 'g-extras', name: 'Queso', price: 15, sortOrder: 0, isAvailable: true },
        { id: 'o-bacon', optionGroupId: 'g-extras', name: 'Tocino', price: 20, sortOrder: 1, isAvailable: false },
    ],
}

const burger = product('p-burger', 'Hamburguesa clásica', { optionGroups: [extras] })
const coffee = product('p-coffee', 'Café americano', { categoryId: 'c2', price: 35 })
const soldOut = product('p-flan', 'Flan', { isAvailable: false })
const combo = product('p-combo', 'Combo familiar', {
    type: 'COMBO',
    comboOptionGroups: [
        {
            id: 'cg',
            comboProductId: 'p-combo',
            name: 'Bebida',
            minSelections: 1,
            maxSelections: 1,
            sortOrder: 0,
            products: [
                {
                    id: 'ch',
                    productId: 'p-coffee',
                    sortOrder: 0,
                    product: { id: 'p-coffee', name: 'Café', description: null, price: 0, imageUrl: null, categoryId: 'c2', isAvailable: true },
                },
            ],
        },
    ],
})

const menus: PublicMenu[] = [
    {
        id: 'm1',
        businessId: 'b1',
        name: 'Comidas',
        description: null,
        isActive: true,
        categories: [
            { id: 'c1', businessId: 'b1', menuId: 'm1', name: 'Platillos', description: null, sortOrder: 0, isActive: true, products: [burger, soldOut, combo] },
            { id: 'c2', businessId: 'b1', menuId: 'm1', name: 'Bebidas calientes', description: null, sortOrder: 1, isActive: true, products: [coffee] },
        ],
    },
    {
        id: 'm2',
        businessId: 'b1',
        name: 'Oculto',
        description: null,
        isActive: false,
        categories: [
            { id: 'c3', businessId: 'b1', menuId: 'm2', name: 'X', description: null, sortOrder: 0, isActive: true, products: [product('p-hidden', 'Hamburguesa secreta')] },
        ],
    },
]

describe('quick add', () => {
    it('adds products without options directly and opens the modal for the rest', () => {
        expect(canQuickAdd(coffee)).toBe(true)
        expect(canQuickAdd(burger)).toBe(false)
        expect(canQuickAdd(combo)).toBe(false)
    })
})

describe('searchCatalog', () => {
    const entries = catalogEntries(menus)

    it('only lists available products from active menus', () => {
        expect(entries.map((entry) => entry.product.id)).toEqual(['p-burger', 'p-combo', 'p-coffee'])
    })

    it('ignores accents and case and matches every word', () => {
        expect(searchCatalog(entries, 'CAFE').map((entry) => entry.product.id)).toEqual(['p-coffee'])
        expect(searchCatalog(entries, 'ham clas').map((entry) => entry.product.id)).toEqual(['p-burger'])
        expect(searchCatalog(entries, 'ham pizza')).toEqual([])
    })

    it('finds products by category and ranks name prefixes first', () => {
        expect(searchCatalog(entries, 'bebidas').map((entry) => entry.product.id)).toEqual(['p-coffee'])
        const ranked = searchCatalog(
            catalogEntries([
                {
                    ...menus[0],
                    categories: [
                        {
                            ...menus[0].categories[0],
                            products: [product('a', 'Agua de horchata'), product('b', 'Horchata grande')],
                        },
                    ],
                },
            ]),
            'horchata',
        )
        expect(ranked.map((entry) => entry.product.id)).toEqual(['b', 'a'])
    })

    it('returns nothing for an empty search', () => {
        expect(searchCatalog(entries, '   ')).toEqual([])
    })
})

describe('repeatOrderLines', () => {
    function item(overrides: Partial<OrderItem>): OrderItem {
        return { productId: 'p-coffee', productName: 'Café americano', quantity: 1, options: [], ...overrides }
    }

    it('rebuilds lines with current prices, options and removed ingredients', () => {
        const result = repeatOrderLines(
            {
                items: [
                    item({ quantity: 2 }),
                    item({
                        productId: 'p-burger',
                        productName: 'Hamburguesa clásica',
                        options: [
                            { id: 'row-1', optionId: 'o-cheese', name: 'Queso', groupName: 'Extras', price: 10 },
                            { id: 'row-2', optionId: 'o-cheese', name: 'Queso', groupName: 'Extras', price: 10 },
                        ],
                        removedIngredients: [{ ingredientId: 'i-onion', name: 'Cebolla' }],
                    }),
                ],
            },
            menus,
        )
        expect(result.skipped).toEqual([])
        expect(result.lines).toEqual([
            { product: coffee, selections: [], quantity: 2 },
            {
                product: burger,
                // Precio de hoy (15), no el que se cobró entonces (10).
                selections: [{ id: 'o-cheese', name: 'Extras: Queso', price: 15, quantity: 2, kind: 'product-option' }],
                quantity: 1,
                removedIngredients: [{ ingredientId: 'i-onion', name: 'Cebolla' }],
            },
        ])
    })

    it('matches options of older orders by group and name', () => {
        const result = repeatOrderLines(
            { items: [item({ productId: 'p-burger', options: [{ id: 'row', name: 'Queso', groupName: 'Extras', price: 15 }] })] },
            menus,
        )
        expect(result.lines[0]?.selections.map((selection) => selection.id)).toEqual(['o-cheese'])
    })

    it('skips what cannot be repeated as it was', () => {
        const result = repeatOrderLines(
            {
                items: [
                    item({ productId: 'p-flan', productName: 'Flan' }),
                    item({ productId: 'p-deleted', productName: 'Torta' }),
                    item({ productId: 'p-combo', productName: 'Combo familiar' }),
                    item({
                        productId: 'p-burger',
                        productName: 'Hamburguesa clásica',
                        options: [{ id: 'row', optionId: 'o-bacon', name: 'Tocino', groupName: 'Extras', price: 20 }],
                    }),
                    item({}),
                ],
            },
            menus,
        )
        expect(result.skipped).toEqual(['Flan', 'Torta', 'Combo familiar', 'Hamburguesa clásica'])
        expect(result.lines.map((line) => line.product.id)).toEqual(['p-coffee'])
    })
})
