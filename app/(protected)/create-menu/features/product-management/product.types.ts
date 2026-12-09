import type { OptionGroup } from '../option-management/option.types'

export type Product = {
    id: string
    type?: 'PRODUCT' | 'COMBO'
    categoryId: string
    name: string
    description: string | null
    price: number | string
    /** Desechable propio para llevar; null = el de su categoría. */
    packagingPrice?: number | null
    imageUrl: string | null
    imageBlurUrl?: string | null
    isAvailable: boolean
    active?: boolean
    sortOrder: number
    createdAt?: string
    updatedAt?: string
    categoryName?: string | null
    optionGroups?: OptionGroup[]
}

export function isComboProduct(product: Pick<Product, 'type'> | null | undefined): boolean {
    return product?.type?.toUpperCase() === 'COMBO'
}

export type ProductInput = {
    name: string
    description: string
    price: string
    /** Solo si el negocio cobra desechables: "" = el de su categoría. */
    packagingPrice?: string
    image?: File | null
    categoryId?: string
    active?: boolean
}

export type ProductUpdateInput = ProductInput & {
    sortOrder?: number
}
