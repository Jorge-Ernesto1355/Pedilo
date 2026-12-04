// Negocio desechable para las pruebas de humo contra un backend real (local o dev.pedilo.mx).
//
// Todo se arma por API para que la prueba se concentre en lo que verifica: una cuenta nueva
// con su negocio abierto siempre, WhatsApp, un producto, envío a domicilio y una mesa. Cada
// corrida usa un correo y un slug únicos, así que no choca con otras suites. Nunca corre
// contra producción.

import { newAccountEmail, uniqueSuffix } from './realBackendFlow'

export const SMOKE_PRODUCT = { name: 'Tacos Humo', price: 90 }
/** Mismo número de prueba que usan configureWhatsapp() y scripts/seed-e2e.mjs. */
const SMOKE_WHATSAPP = '6981119319'
/** Centro de Mazatlán: origen de los envíos del negocio de humo. */
export const SMOKE_ORIGIN = { latitude: 23.2494, longitude: -106.4111 }
/** Una sola tarifa: todo lo que esté a 5 km o menos paga $40 de envío. */
export const SMOKE_DELIVERY_FEE = 40
const FALLBACK_PASSWORD = 'Strong-pass-123'
const PRODUCTION_API_HOSTS = ['api.pedilo.mx']

export type SmokeBusiness = {
    api: string
    email: string
    password: string
    businessId: string
    slug: string
    businessName: string
    productId: string
    table: { id: string; number: number; qrToken: string }
}

function unwrap(body: unknown, key?: string): unknown {
    const value = body as Record<string, unknown> | null
    if (value && typeof value === 'object' && value.data !== undefined)
        return unwrap(value.data, key)
    if (key && value && typeof value === 'object' && value[key] !== undefined) return value[key]
    return body
}

type Named = { id: string; name: string; categories?: Named[] }

function backendApiRoot(): Cypress.Chainable<string> {
    return cy
        .env(['backendUrl'])
        .then(({ backendUrl }) => `${String(backendUrl).replace(/\/$/, '')}/api/v1`)
}

/**
 * Inicia sesión en la app como el dueño del negocio de humo. Igual que cy.login(), pero
 * con más margen: contra dev.pedilo.mx el login puede tardar más de 8 s.
 */
export function loginSmokeOwner(business: Pick<SmokeBusiness, 'email' | 'password'>) {
    cy.session(
        ['smoke-owner', business.email],
        () => {
            cy.visit('/auth/login')
            cy.get('[data-testid="login-email"]').type(business.email)
            cy.get('[data-testid="login-password"]').type(business.password, { log: false })
            cy.get('[data-testid="login-submit"]').click()
            cy.location('pathname', { timeout: 30_000 }).should('eq', '/dashboard')
        },
        {
            validate() {
                cy.visit('/dashboard')
                cy.location('pathname', { timeout: 30_000 }).should('eq', '/dashboard')
            },
        },
    )
}

/** Inicia sesión del dueño en el backend (la cookie queda para los cy.request siguientes). */
export function apiLoginOwner(business: Pick<SmokeBusiness, 'api' | 'email' | 'password'>) {
    return cy.request('POST', `${business.api}/auth/login`, {
        email: business.email,
        password: business.password,
    })
}

/** Crea la cuenta, el negocio y todo lo necesario para recibir pedidos de cualquier origen. */
export function createSmokeBusiness(prefix: string): Cypress.Chainable<SmokeBusiness> {
    return cy
        .env(['testRegisterEmail', 'testRegisterPassword'])
        .then(({ testRegisterEmail, testRegisterPassword }) =>
            backendApiRoot().then((api) => {
                expect(
                    PRODUCTION_API_HOSTS,
                    'las pruebas de humo crean negocios desechables: nunca contra producción',
                ).not.to.include(new URL(api).hostname)
                assertSameEnvironment(api)

                const suffix = uniqueSuffix()
                const email = newAccountEmail(prefix, suffix, testRegisterEmail)
                const password = testRegisterPassword || FALLBACK_PASSWORD
                // El slug tiene límite de 30 caracteres; el sufijo ya garantiza unicidad.
                const slug = `${prefix.slice(0, 8)}-${suffix}`
                const businessName = `Humo ${suffix.slice(-5)}`

                cy.clearCookies()
                cy.request('POST', `${api}/auth/register`, {
                    name: 'Cypress Humo',
                    email,
                    password,
                    acceptLegalDocuments: true,
                    ageDeclaration: true,
                })
                cy.request('POST', `${api}/auth/login`, { email, password })

                return cy
                    .request('POST', `${api}/businesses`, {
                        name: businessName,
                        slug,
                        description: 'Negocio desechable de las pruebas de humo.',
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
                        const business = unwrap(created.body, 'business') as { id: string }
                        expect(business?.id, 'negocio creado').to.be.a('string')
                        const businessId = business.id

                        openAllDay(api)
                        cy.request('PATCH', `${api}/businesses/settings`, {
                            whatsapp: SMOKE_WHATSAPP,
                        })
                        cy.request('PUT', `${api}/businesses/delivery-settings`, {
                            enabled: true,
                            maxDeliveryKm: 5,
                            feeConfig: {
                                type: 'DISTANCE_TIERS',
                                tiers: [{ upToKm: 5, fee: SMOKE_DELIVERY_FEE }],
                            },
                            origin: SMOKE_ORIGIN,
                        })

                        return createProduct(api, businessId).then((productId) =>
                            cy
                                .request('POST', `${api}/businesses/tables/batch`, {
                                    from: 1,
                                    to: 1,
                                    capacity: 4,
                                })
                                .then((response) => {
                                    const table = (
                                        response.body as {
                                            tables: SmokeBusiness['table'][]
                                        }
                                    ).tables[0]!
                                    return {
                                        api,
                                        email,
                                        password,
                                        businessId,
                                        slug,
                                        businessName,
                                        productId,
                                        table: {
                                            id: table.id,
                                            number: table.number,
                                            qrToken: table.qrToken,
                                        },
                                    }
                                }),
                        )
                    })
            }),
        )
}

/**
 * La cuenta se crea directo en el backend y luego se entra por la app: ambos tienen que ser
 * del mismo entorno. Pasa, por ejemplo, si `.env` trae BACKEND_URL=http://localhost:3001 y la
 * prueba corre contra dev.pedilo.mx: la app no encontraría la cuenta (401 al iniciar sesión).
 */
function assertSameEnvironment(api: string) {
    const appHost = new URL(Cypress.config('baseUrl') ?? 'http://localhost').hostname
    const apiHost = new URL(api).hostname
    const isLocal = (host: string) => host === 'localhost' || host === '127.0.0.1'
    const expectedApiHost = isLocal(appHost)
        ? apiHost
        : appHost === 'dev.pedilo.mx'
          ? 'api-dev.pedilo.mx'
          : null
    expect(
        isLocal(appHost) ? isLocal(apiHost) : apiHost === expectedApiHost,
        `la app (${appHost}) y el backend (${apiHost}) deben ser del mismo entorno. ` +
            'Para dev.pedilo.mx usa BACKEND_URL=https://api-dev.pedilo.mx.',
    ).to.equal(true)
}

/** Recibe pedidos las 24 horas y sin que el mesero tenga que activar la mesa. */
function openAllDay(api: string) {
    const shifts = [
        { open: '00:00', close: '12:00' },
        { open: '12:00', close: '00:00' },
    ]
    cy.request('PUT', `${api}/businesses/ordering-hours`, {
        week: Object.fromEntries(
            ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((day) => [day, shifts]),
        ),
        lastOrderMinutes: 0,
    })
    cy.request('PUT', `${api}/businesses/tables/settings`, { activationRequired: false })
}

function createProduct(api: string, businessId: string): Cypress.Chainable<string> {
    return cy
        .request('POST', `${api}/businesses/${businessId}/menus`, {
            name: 'Menú Humo',
            description: 'Menú de las pruebas de humo.',
            isActive: true,
            categories: [{ name: 'Platillos Humo', description: 'Categoría de humo.' }],
        })
        .then((created) => {
            const menu = unwrap(created.body, 'menu') as Named
            const category = menu.categories?.[0]
            if (category) return cy.wrap(category)
            return cy
                .request('POST', `${api}/businesses/${businessId}/categories`, {
                    menuId: menu.id,
                    name: 'Platillos Humo',
                    description: 'Categoría de humo.',
                })
                .then((response) => unwrap(response.body, 'category') as Named)
        })
        .then((category) =>
            cy
                .request('POST', `${api}/businesses/${businessId}/products`, {
                    categoryId: category.id,
                    name: SMOKE_PRODUCT.name,
                    description: 'Producto de las pruebas de humo.',
                    price: SMOKE_PRODUCT.price,
                    active: true,
                })
                .then((response) => (unwrap(response.body, 'product') as Named).id),
        )
}
