import { describe, expect, it } from 'vitest'
import { menuFormSchema } from '@/app/(protected)/create-menu/features/category-management/AddCategoryModal'
import { productSchema } from '@/app/(protected)/create-menu/features/product-management/product.schema'
import {
    CATEGORY_DESCRIPTION_MAX_LENGTH,
    MENU_DESCRIPTION_MAX_LENGTH,
    PRODUCT_DESCRIPTION_MAX_LENGTH,
} from '@/app/(protected)/create-menu/description-limits'

const tooLong = (max: number) => 'x'.repeat(max + 1)

describe('description limits', () => {
    it('uses the same 80-character name limit as product forms', () => {
        const base = {
            description: '',
            price: '129',
            image: null,
        }

        expect(productSchema.safeParse({ ...base, name: 'x'.repeat(80) }).success).toBe(true)
        expect(productSchema.safeParse({ ...base, name: 'x'.repeat(81) }).success).toBe(false)
    })

    it('rejects menu descriptions over the menu limit', () => {
        const result = menuFormSchema.safeParse({
            name: 'Menú principal',
            description: tooLong(MENU_DESCRIPTION_MAX_LENGTH),
            category: '',
            categoryDescription: '',
        })

        expect(result.success).toBe(false)
    })

    it('rejects category descriptions over the category limit', () => {
        const result = menuFormSchema.safeParse({
            name: 'Menú principal',
            description: '',
            category: 'Entradas',
            categoryDescription: tooLong(CATEGORY_DESCRIPTION_MAX_LENGTH),
        })

        expect(result.success).toBe(false)
    })

    it('rejects product descriptions over the product limit', () => {
        const result = productSchema.safeParse({
            name: 'Hamburguesa clásica',
            description: tooLong(PRODUCT_DESCRIPTION_MAX_LENGTH),
            price: '129',
            image: null,
        })

        expect(result.success).toBe(false)
    })

    it('allows descriptions exactly at each limit', () => {
        expect(
            menuFormSchema.safeParse({
                name: 'Menú principal',
                description: 'x'.repeat(MENU_DESCRIPTION_MAX_LENGTH),
                category: 'Entradas',
                categoryDescription: 'x'.repeat(CATEGORY_DESCRIPTION_MAX_LENGTH),
            }).success,
        ).toBe(true)
        expect(
            productSchema.safeParse({
                name: 'Hamburguesa clásica',
                description: 'x'.repeat(PRODUCT_DESCRIPTION_MAX_LENGTH),
                price: '129',
                image: null,
            }).success,
        ).toBe(true)
    })
})
