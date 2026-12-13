import { describe, expect, it } from 'vitest'
import {
    hasAvailableOptions,
    hasRequiredOptionGroups,
    canAddProductToCart,
} from '@/app/menu/[slug]/features/public-menu/optionGroupValidation'
import type { PublicProduct } from '@/app/menu/[slug]/features/public-menu/publicCatalog.types'

// El servidor puede mandar un producto sin la llave `optionGroups`.
const withoutGroups = { id: 'p1', name: 'Taco', price: 10 } as unknown as PublicProduct

describe('product without optionGroups', () => {
    it('is treated as having no options', () => {
        expect(hasAvailableOptions(withoutGroups)).toBe(false)
        expect(hasRequiredOptionGroups(withoutGroups)).toBe(false)
    })

    it('is a valid selection', () => {
        expect(canAddProductToCart(withoutGroups, {})).toBe(true)
    })
})
