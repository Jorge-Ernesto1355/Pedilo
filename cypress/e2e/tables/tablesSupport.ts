// Utilidades exclusivas de las pruebas de mesas (no es un spec).
//
// Usan cuentas y negocios propios para no alterar los datos de otras suites. `seedTables`
// crea la cuenta y el negocio si no existen y elimina sus mesas; es idempotente. Solo corre
// contra un backend local.

export const TABLES_PASSWORD = 'Strong-pass-123'

export type TablesAccount = { email: string; slug: string; name: string }

export const TABLES_OWNER: TablesAccount = {
    email: 'cypress-tables-seed@pedilo.test',
    slug: 'e2e-mesas-restaurante',
    name: 'E2E Restaurante Mesas',
}

/** Segundo restaurante, solo para comprobar el aislamiento entre negocios. */
export const TABLES_OTHER_OWNER: TablesAccount = {
    email: 'cypress-tables-other@pedilo.test',
    slug: 'e2e-mesas-otro-restaurante',
    name: 'E2E Otro Restaurante Mesas',
}

export type ApiTableSession = {
    id: string
    openedAt: string
    pendingApprovalCount: number
    inKitchenCount: number
    acceptedCount: number
    acceptedTotal: number
}

export type ApiTable = {
    id: string
    number: number
    capacity: number
    qrToken: string
    qrRotatedAt: string | null
    session?: ApiTableSession | null
}

/** Productos del catálogo de prueba de mesas (datos de prueba, no del producto real). */
export const TABLES_PRODUCTS = {
    tacos: { name: 'Tacos E2E Mesa', price: 50 },
    agua: { name: 'Agua E2E Mesa', price: 20 },
} as const

export type TablesCatalog = { tacosId: string; aguaId: string }

export function backendApi(path: string): Cypress.Chainable<string> {
    return cy
        .env(['backendUrl'])
        .then(({ backendUrl }) => `${String(backendUrl).replace(/\/$/, '')}/api/v1${path}`)
}

function unwrapBusiness(body: unknown): { id: string; slug?: string } | null {
    const value = body as { business?: unknown; data?: { business?: unknown } } | null
    const business = value?.business ?? value?.data?.business
    return business && typeof business === 'object'
        ? (business as { id: string; slug?: string })
        : null
}

/** Inicia sesión en el backend (crea la cuenta la primera vez). */
export function apiLogin(account: TablesAccount) {
    return backendApi('').then((api) => {
        expect(
            ['localhost', '127.0.0.1'],
            'las pruebas de mesas solo corren contra un backend local',
        ).to.include(new URL(api).hostname)
        const credentials = { email: account.email, password: TABLES_PASSWORD }
        cy.clearCookies()
        cy.request({
            method: 'POST',
            url: `${api}/auth/login`,
            body: credentials,
            failOnStatusCode: false,
        }).then((login) => {
            if (login.status === 200 || login.status === 201) return
            expect(login.status, `login de ${account.email}`).to.eq(401)
            cy.request('POST', `${api}/auth/register`, {
                name: account.name,
                ...credentials,
                acceptLegalDocuments: true,
                ageDeclaration: true,
            })
            cy.request('POST', `${api}/auth/login`, credentials)
        })
        return cy.wrap(api)
    })
}

function ensureBusiness(api: string, account: TablesAccount): Cypress.Chainable<string> {
    return cy.request({ url: `${api}/businesses/mine`, failOnStatusCode: false }).then((mine) => {
        const existing = mine.status === 200 ? unwrapBusiness(mine.body) : null
        if (existing) {
            expect(existing.slug, `negocio de ${account.email}`).to.eq(account.slug)
            return cy.wrap(existing.id)
        }
        return cy
            .request('POST', `${api}/businesses`, {
                name: account.name,
                slug: account.slug,
                description: 'Escenario persistente para pruebas E2E de mesas.',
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
                const business = unwrapBusiness(created.body)
                expect(business, 'negocio creado').to.not.equal(null)
                return cy.wrap(business!.id)
            })
    })
}

export function listTablesApi(api: string): Cypress.Chainable<ApiTable[]> {
    return cy
        .request<{ tables: ApiTable[] }>(`${api}/businesses/tables`)
        .then((response) => response.body.tables)
}

type Named = { id: string; name: string; categories?: Named[]; isAvailable?: boolean }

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

const TABLES_MENU = 'Menú E2E Mesas'
const TABLES_CATEGORY = 'Platillos E2E Mesas'

/** Menú, categoría y productos de prueba (idempotente). */
function ensureCatalog(api: string, businessId: string): Cypress.Chainable<TablesCatalog> {
    return cy
        .request(`${api}/businesses/mine/menus`)
        .then((response) => {
            const menu = list(response.body, 'menus').find((item) => item.name === TABLES_MENU)
            if (menu) return cy.wrap(menu)
            return cy
                .request('POST', `${api}/businesses/${businessId}/menus`, {
                    name: TABLES_MENU,
                    description: 'Menú del escenario E2E de mesas.',
                    isActive: true,
                    categories: [{ name: TABLES_CATEGORY, description: 'Categoría E2E.' }],
                })
                .then((created) => unwrap(created.body, 'menu') as Named)
        })
        .then((menu) => {
            const category = menu.categories?.find((item) => item.name === TABLES_CATEGORY)
            if (category) return cy.wrap(category)
            return cy
                .request('POST', `${api}/businesses/${businessId}/categories`, {
                    menuId: menu.id,
                    name: TABLES_CATEGORY,
                    description: 'Categoría E2E.',
                })
                .then((created) => unwrap(created.body, 'category') as Named)
        })
        .then((category) => {
            const ids: Partial<Record<keyof typeof TABLES_PRODUCTS, string>> = {}
            return cy
                .request(`${api}/businesses/categories/${category.id}/products`)
                .then((response) => {
                    const existing = list(response.body, 'products')
                    ;(Object.keys(TABLES_PRODUCTS) as (keyof typeof TABLES_PRODUCTS)[]).forEach(
                        (key) => {
                            const spec = TABLES_PRODUCTS[key]
                            const product = existing.find((item) => item.name === spec.name)
                            if (product) {
                                ids[key] = product.id
                                if (product.isAvailable === false)
                                    cy.request(
                                        'PATCH',
                                        `${api}/businesses/products/${product.id}/status`,
                                        {
                                            isAvailable: true,
                                        },
                                    )
                                return
                            }
                            cy.request('POST', `${api}/businesses/${businessId}/products`, {
                                categoryId: category.id,
                                name: spec.name,
                                description: 'Producto del escenario E2E de mesas.',
                                price: spec.price,
                                active: true,
                            }).then((created) => {
                                ids[key] = (unwrap(created.body, 'product') as Named).id
                            })
                        },
                    )
                })
                .then(() => ({ tacosId: ids.tacos!, aguaId: ids.agua! }))
        })
}

/**
 * Deja una mesa sin cuenta: rechaza lo pendiente, cancela lo que está en cocina y cierra la
 * cuenta (una mesa con cuenta abierta no se puede eliminar).
 */
function settleTable(api: string, businessId: string, table: ApiTable) {
    if (!table.session) return
    cy.request<{ orders: Array<{ id: string; status: string }> }>(
        `${api}/businesses/${businessId}/orders?limit=100&tableSessionId=${table.session.id}`,
    ).then((response) => {
        response.body.orders.forEach((order) => {
            if (order.status === 'PENDING_APPROVAL')
                cy.request('POST', `${api}/businesses/orders/${order.id}/reject`, {})
            if (order.status === 'PENDING' || order.status === 'PREPARING')
                cy.request('PATCH', `${api}/businesses/orders/${order.id}/status`, {
                    status: 'CANCELLED',
                })
        })
    })
    cy.request('POST', `${api}/businesses/tables/${table.id}/session/close`)
}

/**
 * Atiende llamadas y rechaza solicitudes de cambio pendientes. Hoy el backend conserva las
 * solicitudes de una mesa eliminada, y sin esto se acumulan en los avisos entre corridas.
 */
function clearPendingAlerts(api: string) {
    cy.request<{ calls: Array<{ id: string }>; moveRequests: Array<{ id: string }> }>(
        `${api}/businesses/tables/alerts`,
    ).then(({ body }) => {
        body.calls.forEach(({ id }) =>
            cy.request({
                method: 'POST',
                url: `${api}/businesses/tables/calls/${id}/attend`,
                failOnStatusCode: false,
            }),
        )
        body.moveRequests.forEach(({ id }) =>
            cy.request({
                method: 'POST',
                url: `${api}/businesses/tables/move-requests/${id}/reject`,
                failOnStatusCode: false,
            }),
        )
    })
}

export type TablesSeed = { api: string; businessId: string; slug: string; catalog: TablesCatalog }

/** Deja la cuenta con su negocio, su catálogo y sin mesas. Termina con esa sesión abierta. */
export function seedTables(account: TablesAccount = TABLES_OWNER): Cypress.Chainable<string> {
    return seedTablesFull(account).then((seed) => seed.api)
}

/** Días de la semana en el orden de Ajustes (lunes primero). */
export const WEEK_DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const

/** Abierto las 24 horas: dos turnos que se tocan (00:00–12:00 y 12:00–00:00). */
export function alwaysOpenWeek() {
    return Object.fromEntries(
        WEEK_DAYS.map((day) => [
            day,
            [
                { open: '00:00', close: '12:00' },
                { open: '12:00', close: '00:00' },
            ],
        ]),
    )
}

/** Deja el restaurante recibiendo pedidos siempre (sin cierre manual ni última orden). */
export function resetHoursAlwaysOpen(api: string) {
    cy.request('PUT', `${api}/businesses/ordering-hours`, {
        week: alwaysOpenWeek(),
        lastOrderMinutes: 0,
    })
    cy.request('POST', `${api}/businesses/ordering-hours/reopen`)
    // "El mesero debe activar la mesa" apagado (valor por defecto).
    cy.request('PUT', `${api}/businesses/tables/settings`, { activationRequired: false })
}

export function seedTablesFull(
    account: TablesAccount = TABLES_OWNER,
): Cypress.Chainable<TablesSeed> {
    return apiLogin(account).then((api) =>
        ensureBusiness(api, account).then((businessId) => {
            resetHoursAlwaysOpen(api)
            return ensureCatalog(api, businessId).then((catalog) =>
                listTablesApi(api).then((tables) => {
                    tables.forEach((table) => {
                        settleTable(api, businessId, table)
                        cy.request('DELETE', `${api}/businesses/tables/${table.id}`)
                    })
                    clearPendingAlerts(api)
                    return cy.wrap({ api, businessId, slug: account.slug, catalog })
                }),
            )
        }),
    )
}

// ── Comensal (sin registro) ──────────────────────────────────────────────────────

export function startDinerApi(api: string, qrToken: string, dinerToken?: string) {
    return cy
        .request<{ dinerToken: string; table: { number: number; capacity: number } }>(
            'POST',
            `${api}/public/tables/${qrToken}/diner-session`,
            dinerToken ? { dinerToken } : {},
        )
        .then((response) => response.body.dinerToken)
}

export function dinerOrderApi(
    api: string,
    qrToken: string,
    dinerToken: string,
    items: Array<{ productId: string; quantity: number }>,
    options: { failOnStatusCode?: boolean; idempotencyKey?: string } = {},
) {
    return cy.request<{
        order: { id: string; orderNumber: number; status: string }
        /** Solo en respuestas de error (con failOnStatusCode: false). */
        error?: { code: string; message: string }
    }>({
        method: 'POST',
        url: `${api}/public/tables/${qrToken}/orders`,
        headers: {
            'X-Diner-Session': dinerToken,
            ...(options.idempotencyKey ? { 'Idempotency-Key': options.idempotencyKey } : {}),
        },
        body: { items: items.map((item) => ({ ...item, optionIds: [] })) },
        failOnStatusCode: options.failOnStatusCode ?? true,
    })
}

export function getTableApi(api: string, tableId: string) {
    return cy
        .request<{ table: ApiTable }>(`${api}/businesses/tables/${tableId}`)
        .then((response) => response.body.table)
}

export function createTablesApi(api: string, from: number, to: number, capacity: number) {
    return cy
        .request<{ tables: ApiTable[] }>('POST', `${api}/businesses/tables/batch`, {
            from,
            to,
            capacity,
        })
        .then((response) => response.body.tables)
}

export function loginAsTablesOwner(account: TablesAccount = TABLES_OWNER) {
    cy.login({ email: account.email, password: TABLES_PASSWORD })
}

export function card(number: number) {
    return cy.get(`[data-testid="table-card"][data-table-number="${number}"]`)
}

export function dinerCallApi(
    api: string,
    qrToken: string,
    dinerToken: string,
    type: 'WAITER' | 'BILL',
    failOnStatusCode = true,
) {
    return cy.request<{
        call?: { type: string; createdAt: string }
        created?: boolean
        cooldownSeconds?: number
        error?: { code: string; message: string; details?: { retryAfterSeconds?: number } }
    }>({
        method: 'POST',
        url: `${api}/public/tables/${qrToken}/calls`,
        headers: { 'X-Diner-Session': dinerToken },
        body: { type },
        failOnStatusCode,
    })
}

export function dinerMoveApi(
    api: string,
    qrToken: string,
    dinerToken: string,
    tableNumber: number,
    partySize = 2,
    failOnStatusCode = true,
) {
    return cy.request<{
        status?: 'MOVED' | 'REQUESTED'
        table?: { number: number; capacity: number; qrToken: string }
        request?: { id: string; toTableNumber: number; status: string }
        error?: { code: string; message: string; details?: Record<string, unknown> }
    }>({
        method: 'POST',
        url: `${api}/public/tables/${qrToken}/move`,
        headers: { 'X-Diner-Session': dinerToken },
        body: { tableNumber, partySize },
        failOnStatusCode,
    })
}

export function tableByNumber(api: string, number: number) {
    return listTablesApi(api).then((tables) => tables.find((table) => table.number === number)!)
}
