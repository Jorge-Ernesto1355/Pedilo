/**
 * «Nueva orden» pide su catálogo en una sola petición (GET /businesses/mine/order-catalog), que el
 * backend sirve desde la caché del menú público con los descuentos ya calculados. Este helper
 * arma esa respuesta a partir de los menús y descuentos que ya usan las pruebas.
 */

type FixtureProduct = {
    id: string
    name: string
    price: number
    categoryId?: string
    businessId?: string
    description?: string | null
    imageUrl?: string | null
    isAvailable?: boolean
    sortOrder?: number
    optionGroups?: unknown[]
    type?: string
    [key: string]: unknown
}

type FixtureCategory = {
    id: string
    name: string
    menuId?: string
    businessId?: string
    description?: string | null
    sortOrder?: number
    isActive?: boolean
    products: FixtureProduct[]
}

export type FixtureMenu = {
    id: string
    name: string
    businessId?: string
    description?: string | null
    isActive?: boolean
    categories: FixtureCategory[]
}

/** Descuento como lo guarda el panel de Descuentos. */
export type FixtureDiscount = {
    id: string
    name: string
    type: 'PERCENT' | 'FIXED' | string
    value: number
    scope: 'MENU' | 'PRODUCTS' | 'CATEGORIES' | string
    status: string
    startsAt?: string
    endsAt: string
    createdAt?: string
    product_ids?: string[]
    category_ids?: string[]
    menu_ids?: string[]
    [key: string]: unknown
}

const DEFAULT_BUSINESS_ID = 'business-order-catalog-e2e'

/** Lo que haría el servidor: el descuento vigente más reciente que aplica al producto. */
function discountFor(product: FixtureProduct, categoryId: string, menuId: string, discounts: FixtureDiscount[]) {
    const now = Date.now()
    return (
        discounts
            .filter((discount) => {
                if (discount.status !== 'ACTIVE') return false
                if (discount.startsAt && new Date(discount.startsAt).getTime() > now) return false
                if (new Date(discount.endsAt).getTime() <= now) return false
                if (discount.scope === 'PRODUCTS') return discount.product_ids?.includes(product.id) ?? false
                if (discount.scope === 'CATEGORIES') return discount.category_ids?.includes(categoryId) ?? false
                return discount.menu_ids?.includes(menuId) ?? false
            })
            .sort((a, b) => new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime())[0] ?? null
    )
}

function finalPrice(price: number, discount: FixtureDiscount | null) {
    if (!discount) return price
    if (discount.type === 'PERCENT') return Math.round(price * (100 - discount.value)) / 100
    return Math.max(0, Math.round((price - discount.value) * 100) / 100)
}

export function orderCatalogBody(menus: FixtureMenu[], discounts: FixtureDiscount[] = [], businessId?: string) {
    const ownerId = businessId ?? menus[0]?.businessId ?? DEFAULT_BUSINESS_ID
    const catalogMenus = menus.map((menu) => ({
        id: menu.id,
        businessId: menu.businessId ?? ownerId,
        name: menu.name,
        description: menu.description ?? null,
        isActive: menu.isActive ?? true,
        categories: menu.categories.map((category) => ({
            id: category.id,
            businessId: category.businessId ?? ownerId,
            menuId: category.menuId ?? menu.id,
            name: category.name,
            description: category.description ?? null,
            sortOrder: category.sortOrder ?? 0,
            isActive: category.isActive ?? true,
            products: category.products.map((product) => ({
                ...product,
                businessId: product.businessId ?? ownerId,
                categoryId: product.categoryId ?? category.id,
                description: product.description ?? null,
                imageUrl: product.imageUrl ?? null,
                isAvailable: product.isAvailable ?? true,
                sortOrder: product.sortOrder ?? 0,
                optionGroups: product.optionGroups ?? [],
                priceOriginal: product.price,
                priceFinal: product.price,
                price_original: product.price,
                price_final: product.price,
                discount: null,
            })),
        })),
    }))

    const prices = menus.flatMap((menu) =>
        menu.categories.flatMap((category) =>
            category.products.map((product) => {
                const discount = discountFor(product, product.categoryId ?? category.id, menu.id, discounts)
                const final = finalPrice(product.price, discount)
                return {
                    productId: product.id,
                    priceOriginal: product.price,
                    priceFinal: final,
                    price_original: product.price,
                    price_final: final,
                    discount: discount
                        ? {
                              id: discount.id,
                              name: discount.name,
                              type: discount.type,
                              value: discount.value,
                              label: discount.type === 'PERCENT' ? `-${discount.value}%` : `-$${discount.value.toFixed(2)}`,
                              endsAt: discount.endsAt,
                          }
                        : null,
                }
            }),
        ),
    )

    return {
        catalog: {
            business: {
                id: ownerId,
                name: 'Restaurante E2E',
                slug: 'restaurante-e2e',
                description: null,
                logoUrl: null,
                logoBlurUrl: null,
                coverUrl: null,
                coverBlurUrl: null,
                whatsappNumber: null,
                paymentCardAvailable: false,
                ubication: null,
                ubicationMaps: null,
                businessSchedule: null,
            },
            menus: catalogMenus,
        },
        discounts: prices,
    }
}

/**
 * Simula el catálogo de «Nueva orden». `menus` y `discounts` pueden ser funciones para cambiar la
 * respuesta entre peticiones (p. ej. un descuento que se elimina antes de confirmar).
 */
export function stubOrderCatalog(
    menus: FixtureMenu[] | (() => FixtureMenu[]),
    options: {
        discounts?: FixtureDiscount[] | (() => FixtureDiscount[])
        alias?: string
        delay?: number
        statusCode?: number
    } = {},
) {
    const { discounts = [], alias = 'orderCatalog', delay, statusCode = 200 } = options
    cy.intercept('GET', '**/businesses/mine/order-catalog', (request) => {
        const body =
            statusCode >= 400
                ? { error: { code: 'INTERNAL_ERROR', message: 'Unexpected error' } }
                : orderCatalogBody(
                      typeof menus === 'function' ? menus() : menus,
                      typeof discounts === 'function' ? discounts() : discounts,
                  )
        request.reply({ statusCode, body, ...(delay ? { delay } : {}) })
    }).as(alias)
    // «Lo más pedido» (atajo de la captura): sin ranking la fila no aparece y el catálogo
    // queda como siempre. Una spec puede volver a interceptarlo para probar la fila.
    cy.intercept('GET', '**/products/analytics/most-requested*', { statusCode: 200, body: [] })
}
