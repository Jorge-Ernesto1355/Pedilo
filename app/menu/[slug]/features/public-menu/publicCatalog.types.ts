export type PublicScheduleDay = { key?: string; label?: string; enabled?: boolean }
export type PublicCoordinates = { latitude: number; longitude: number }
export type PublicOption = {
    id: string
    optionGroupId: string
    name: string
    price: number
    minSelections?: number
    maxSelections?: number
    sortOrder: number
    isAvailable: boolean
}
export type PublicOptionGroup = {
    id: string
    productId: string
    name: string
    isRequired: boolean
    minSelections: number
    maxSelections: number
    minSelect?: number
    maxSelect?: number
    sortOrder: number
    isActive: boolean
    options: PublicOption[]
}
export type PublicComboChoice = {
    id: string
    productId: string
    quantity?: number
    sortOrder: number
    product: { id: string; name: string; description: string | null; price: number; imageUrl: string | null; categoryId: string; isAvailable: boolean }
}
export type PublicComboOptionGroup = {
    id: string
    comboProductId: string
    name: string
    minSelections: number
    maxSelections: number
    sortOrder: number
    products: PublicComboChoice[]
}
export type PublicProduct = {
    id: string
    businessId: string
    categoryId: string
    name: string
    description: string | null
    price: number
    /** Desechable por pieza si el pedido es para llevar o a domicilio (0 = no cobra). */
    packagingPrice?: number
    priceOriginal?: number
    priceFinal?: number
    price_original?: number
    price_final?: number
    discount?: { id: string; name: string; type: 'PERCENT' | 'FIXED'; value: number; label: string; endsAt: string } | null
    imageUrl: string | null
    sortOrder: number
    isAvailable: boolean
    optionGroups: PublicOptionGroup[]
    /** Ingredientes que el cliente puede quitar ("Sin cebolla"); solo nombres. */
    ingredients?: { ingredientId: string; name: string }[]
    type?: 'PRODUCT' | 'COMBO'
    includedProducts?: PublicComboChoice[]
    comboOptionGroups?: PublicComboOptionGroup[]
}
export type PublicCategory = {
    id: string
    businessId: string
    menuId: string
    name: string
    description: string | null
    sortOrder: number
    isActive: boolean
    products: PublicProduct[]
}
export type PublicMenu = {
    id: string
    businessId: string
    name: string
    description: string | null
    isActive: boolean
    categories: PublicCategory[]
}
export type PublicBusiness = {
    id: string
    name: string
    slug: string
    description: string | null
    logoUrl: string | null
    logoBlurUrl: string | null
    coverUrl: string | null
    coverBlurUrl: string | null
    ubication: string | null
    ubicationMaps: PublicCoordinates | null
    businessSchedule: {
        days: PublicScheduleDay[]
        openTime: string
        closeTime: string
        isClosed: boolean
    } | null
    whatsappNumber?: string | null
    paymentCardAvailable?: boolean
    payment_card_available?: boolean
    /** Envío a domicilio. `enabled` solo si el restaurante lo tiene completo y activo. */
    delivery?: { enabled: boolean; maxDeliveryKm: number | null }
    /** Cobra desechables en pedidos para llevar y a domicilio. */
    packagingEnabled?: boolean
}
export type PublicCatalog = { business: PublicBusiness; menus: PublicMenu[] }
export type PublicDiscountPrice = {
    productId: string
    priceOriginal: number
    priceFinal: number
    price_original: number
    price_final: number
    discount: NonNullable<PublicProduct['discount']> | null
}
