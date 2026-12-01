import { assertSeedAllowed } from '../../support/seedGuard'

// Escenario persistente de "Personalizar producto" (receta + extras) contra el backend real.
// Cuenta y negocio propios: no toca los datos de otras suites.
const CUSTOMIZE_EMAIL = 'cypress-customize-seed@pedilo.test'
export const CUSTOMIZE_PASSWORD = 'Strong-pass-123'
const CUSTOMIZE_SLUG = 'e2e-personalizacion'
const CUSTOMIZE_MENU = 'E2E Personalización'
const CUSTOMIZE_CATEGORY = 'E2E Tacos'
export const CUSTOMIZE_PRODUCT = { name: 'E2E Taco de asada', price: 30 }
export const CUSTOMIZE_EXTRA = { group: 'Extras E2E', name: 'Queso', price: 10 }
export const CUSTOMIZE_RECIPE = [
    { name: 'E2E Carne asada', quantity: 120 },
    { name: 'E2E Cebolla', quantity: 20 },
    { name: 'E2E Cilantro', quantity: 10 },
] as const

export type CustomizeSeed = {
    api: string
    businessId: string
    productId: string
    extraId: string
    /** Id de cada ingrediente de la receta, por nombre. */
    ingredients: Record<string, string>
}

type Named = { id: string; name: string; [key: string]: unknown }

export function backendApi(path: string): Cypress.Chainable<string> {
    return cy
        .env(['backendUrl'])
        .then(({ backendUrl }) => `${String(backendUrl).replace(/\/$/, '')}/api/v1${path}`)
}

function unwrap(body: unknown, key?: string): unknown {
    const value = body as Record<string, unknown> | null
    if (value && typeof value === 'object' && value.data !== undefined)
        return unwrap(value.data, key)
    if (key && value && typeof value === 'object' && value[key] !== undefined) return value[key]
    return body
}

function list(body: unknown, key: string): Named[] {
    const value = unwrap(body)
    if (Array.isArray(value)) return value as Named[]
    const nested = unwrap(value, key)
    return Array.isArray(nested) ? (nested as Named[]) : []
}

function ensureAccount(api: string) {
    const credentials = { email: CUSTOMIZE_EMAIL, password: CUSTOMIZE_PASSWORD }
    cy.request({
        method: 'POST',
        url: `${api}/auth/login`,
        body: credentials,
        failOnStatusCode: false,
    }).then((login) => {
        if (login.status === 200 || login.status === 201) return
        expect(login.status, 'login de la cuenta E2E de personalización').to.eq(401)
        cy.request('POST', `${api}/auth/register`, {
            name: 'E2E Personalización',
            ...credentials,
            acceptLegalDocuments: true,
            ageDeclaration: true,
        })
        cy.request('POST', `${api}/auth/login`, credentials)
    })
}

function ensureBusiness(api: string): Cypress.Chainable<string> {
    return cy.request({ url: `${api}/businesses/mine`, failOnStatusCode: false }).then((mine) => {
        const existing =
            mine.status === 200 ? (unwrap(mine.body, 'business') as Named | null) : null
        if (existing?.id) {
            expect(existing.slug, 'negocio de la cuenta E2E de personalización').to.eq(
                CUSTOMIZE_SLUG,
            )
            return cy.wrap(existing.id)
        }
        return cy
            .request('POST', `${api}/businesses`, {
                name: 'E2E Taquería Personalización',
                slug: CUSTOMIZE_SLUG,
                description: 'Escenario persistente para personalizar productos en E2E.',
                ubication: 'Centro, Mazatlán',
                businessSchedule: {
                    days: [
                        'monday',
                        'tuesday',
                        'wednesday',
                        'thursday',
                        'friday',
                        'saturday',
                        'sunday',
                    ].map((key) => ({ key, label: key.slice(0, 3), enabled: true })),
                    openTime: '00:00',
                    closeTime: '23:59',
                },
            })
            .then((created) => {
                const business = unwrap(created.body, 'business') as Named | null
                expect(business, 'negocio creado').to.not.equal(null)
                return cy.wrap(business!.id)
            })
    })
}

function ensureProduct(api: string, businessId: string): Cypress.Chainable<string> {
    return cy
        .request(`${api}/businesses/mine/menus`)
        .then((response) => {
            const menu = list(response.body, 'menus').find((item) => item.name === CUSTOMIZE_MENU)
            if (menu) return cy.wrap(menu)
            return cy
                .request('POST', `${api}/businesses/${businessId}/menus`, {
                    name: CUSTOMIZE_MENU,
                    description: 'Menú del escenario E2E de personalización.',
                    isActive: true,
                    categories: [{ name: CUSTOMIZE_CATEGORY, description: 'Categoría E2E.' }],
                })
                .then((created) => unwrap(created.body, 'menu') as Named)
        })
        .then((menu) => {
            const categories = (menu.categories ?? []) as Named[]
            const category = categories.find((item) => item.name === CUSTOMIZE_CATEGORY)
            if (category) return cy.wrap(category)
            return cy
                .request('POST', `${api}/businesses/${businessId}/categories`, {
                    menuId: menu.id,
                    name: CUSTOMIZE_CATEGORY,
                    description: 'Categoría E2E.',
                })
                .then((created) => unwrap(created.body, 'category') as Named)
        })
        .then((category) =>
            cy.request(`${api}/businesses/categories/${category.id}/products`).then((response) => {
                const product = list(response.body, 'products').find(
                    (item) => item.name === CUSTOMIZE_PRODUCT.name,
                )
                if (product) return cy.wrap(product.id)
                return cy
                    .request('POST', `${api}/businesses/${businessId}/products`, {
                        categoryId: category.id,
                        name: CUSTOMIZE_PRODUCT.name,
                        description: 'Producto con receta para personalizar en E2E.',
                        price: CUSTOMIZE_PRODUCT.price,
                        active: true,
                    })
                    .then((created) => (unwrap(created.body, 'product') as Named).id)
            }),
        )
}

function ensureExtra(api: string, productId: string): Cypress.Chainable<string> {
    return cy.request(`${api}/businesses/products/${productId}/option-groups`).then((response) => {
        const groups = list(response.body, 'optionGroups')
        const group = groups.find((item) => item.name === CUSTOMIZE_EXTRA.group)
        const existing = (group?.options as Named[] | undefined)?.find(
            (option) => option.name === CUSTOMIZE_EXTRA.name,
        )
        if (existing) return cy.wrap(existing.id)
        return cy
            .request('POST', `${api}/businesses/products/${productId}/option-groups`, {
                name: CUSTOMIZE_EXTRA.group,
                isRequired: false,
                isActive: true,
                options: [
                    {
                        name: CUSTOMIZE_EXTRA.name,
                        price: CUSTOMIZE_EXTRA.price,
                        minSelections: 0,
                        maxSelections: 3,
                        isAvailable: true,
                    },
                ],
            })
            .then((created) => {
                const options = (unwrap(created.body, 'optionGroup') as Named).options as Named[]
                return options.find((option) => option.name === CUSTOMIZE_EXTRA.name)!.id
            })
    })
}

function ensureIngredients(api: string, businessId: string) {
    const base = `${api}/businesses/${businessId}/inventory`
    return cy.request(`${base}/ingredients`).then((response) => {
        const existing = list(response.body, 'ingredients')
        const ids: Record<string, string> = {}
        for (const line of CUSTOMIZE_RECIPE) {
            const found = existing.find((item) => item.name === line.name)
            if (found) ids[line.name] = found.id
            else
                cy.request('POST', `${base}/ingredients`, {
                    name: line.name,
                    unit: 'G',
                    initialStock: 100_000,
                    parLevel: 100_000,
                }).then((created) => {
                    ids[line.name] = (unwrap(created.body, 'ingredient') as Named).id
                })
        }
        return cy.wrap(ids)
    })
}

/** Cuenta, negocio, producto con extra y receta (la receta se restablece en cada corrida). */
export function seedCustomization(): Cypress.Chainable<CustomizeSeed> {
    return backendApi('').then((api) => {
        assertSeedAllowed(api, 'personalización de productos')
        ensureAccount(api)
        return ensureBusiness(api).then((businessId) =>
            ensureProduct(api, businessId).then((productId) =>
                ensureExtra(api, productId).then((extraId) =>
                    ensureIngredients(api, businessId).then((ingredients) =>
                        cy
                            .request(
                                'PUT',
                                `${api}/businesses/${businessId}/inventory/recipes/products/${productId}`,
                                {
                                    lines: CUSTOMIZE_RECIPE.map((line) => ({
                                        ingredientId: ingredients[line.name],
                                        quantity: line.quantity,
                                    })),
                                },
                            )
                            .then((): CustomizeSeed => ({
                                api,
                                businessId,
                                productId,
                                extraId,
                                ingredients,
                            })),
                    ),
                ),
            ),
        )
    })
}

export function loginAsCustomizeOwner() {
    cy.login({ email: CUSTOMIZE_EMAIL, password: CUSTOMIZE_PASSWORD })
}

export function ingredientStock(seed: CustomizeSeed): Cypress.Chainable<Record<string, number>> {
    return cy
        .request(`${seed.api}/businesses/${seed.businessId}/inventory/ingredients`)
        .then((response) =>
            Object.fromEntries(
                list(response.body, 'ingredients')
                    .filter((item) => CUSTOMIZE_RECIPE.some((line) => line.name === item.name))
                    .map((item) => [item.name, Number(item.stock)]),
            ),
        )
}

const LONG_CATEGORY = 'E2E Lista larga'
export const LONG_PRODUCTS = Array.from(
    { length: 14 },
    (_, index) => `E2E Platillo ${String(index + 1).padStart(2, '0')}`,
)

/**
 * Catálogo largo para probar la precarga: una categoría con muchos platillos, de modo que
 * varios queden fuera de la pantalla al abrir "Nueva orden".
 */
export function ensureLongCatalog(seed: CustomizeSeed) {
    const { api, businessId } = seed
    return cy
        .request(`${api}/businesses/mine/menus`)
        .then((response) => {
            const menu = list(response.body, 'menus').find((item) => item.name === CUSTOMIZE_MENU)!
            const categories = (menu.categories ?? []) as Named[]
            const category = categories.find((item) => item.name === LONG_CATEGORY)
            if (category) return cy.wrap(category)
            return cy
                .request('POST', `${api}/businesses/${businessId}/categories`, {
                    menuId: menu.id,
                    name: LONG_CATEGORY,
                    description: 'Muchos productos para probar la precarga.',
                })
                .then((created) => unwrap(created.body, 'category') as Named)
        })
        .then((category) =>
            cy.request(`${api}/businesses/categories/${category.id}/products`).then((response) => {
                const existing = new Set(list(response.body, 'products').map((item) => item.name))
                for (const name of LONG_PRODUCTS)
                    if (!existing.has(name))
                        cy.request('POST', `${api}/businesses/${businessId}/products`, {
                            categoryId: category.id,
                            name,
                            description: 'Platillo de prueba.',
                            price: 50,
                            active: true,
                        })
            }),
        )
}
