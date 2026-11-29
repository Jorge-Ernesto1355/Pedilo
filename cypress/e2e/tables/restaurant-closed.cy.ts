import {
    TABLES_OWNER,
    TABLES_PRODUCTS,
    WEEK_DAYS,
    createTablesApi,
    dinerCallApi,
    dinerOrderApi,
    seedTables,
    seedTablesFull,
    startDinerApi,
    type ApiTable,
    type TablesSeed,
} from './tablesSupport'

// Restaurante cerrado: un solo guardia en el servidor para todas las escrituras públicas de mesa
// (pedir, llamar, cambiarse), estado cerrado en la página del comensal sin perder el carrito,
// "última orden" (se puede pedir la cuenta pero no pedir) y rechazo automático de pendientes.

const MZT = 'America/Mazatlan'

type DinerStatusBody = {
    ordering: { acceptingOrders: boolean; open: boolean; reason: string; message: string | null }
    orders: Array<{ id: string; status: string; rejectedReason: string | null }>
}

/** Minutos del día en la zona del restaurante (la que usa el servidor). */
function restaurantMinutes(date = new Date()) {
    const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: MZT,
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
    }).formatToParts(date)
    const get = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0)
    return get('hour') * 60 + get('minute')
}

const hhmm = (minutes: number) => {
    const value = ((minutes % 1440) + 1440) % 1440
    return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`
}

function closeNow(api: string) {
    cy.request('POST', `${api}/businesses/ordering-hours/close-now`)
}

function dinerStatus(seed: TablesSeed, table: ApiTable, diner: string) {
    return cy
        .request<DinerStatusBody>({
            url: `${seed.api}/public/tables/${table.qrToken}/orders`,
            headers: { 'X-Diner-Session': diner },
        })
        .its('body')
}

describe('Mesas · restaurante cerrado', () => {
    let seed: TablesSeed
    let table: ApiTable

    beforeEach(() => {
        seedTablesFull(TABLES_OWNER).then((result) => {
            seed = result
            createTablesApi(result.api, 1, 2, 4).then((tables) => {
                table = tables[0]!
            })
        })
    })

    after(() => {
        seedTables(TABLES_OWNER)
    })

    it('cerrado: el servidor rechaza pedir y llamar con RESTAURANT_CLOSED; abrir la página sí funciona', () => {
        closeNow(seed.api)
        startDinerApi(seed.api, table.qrToken).then((diner) => {
            dinerOrderApi(
                seed.api,
                table.qrToken,
                diner,
                [{ productId: seed.catalog.tacosId, quantity: 1 }],
                { failOnStatusCode: false },
            ).then((response) => {
                expect(response.status).to.eq(409)
                expect(response.body.error?.code).to.eq('RESTAURANT_CLOSED')
                expect(response.body.error?.message).to.match(/^Cerrado\./)
                expect(response.headers['cache-control']).to.eq('no-store')
            })
            dinerCallApi(seed.api, table.qrToken, diner, 'WAITER', false).then((response) => {
                expect(response.status).to.eq(409)
                expect(response.body.error?.code).to.eq('RESTAURANT_CLOSED')
            })
            dinerStatus(seed, table, diner).its('ordering').should('deep.include', {
                acceptingOrders: false,
                open: false,
                reason: 'MANUAL_CLOSED',
            })
            cy.request(`${seed.api}/public/tables/${table.qrToken}`)
                .its('body.ordering.acceptingOrders')
                .should('eq', false)

            // Al reabrir, el mismo comensal pide sin problema.
            cy.request('POST', `${seed.api}/businesses/ordering-hours/reopen`)
            dinerOrderApi(seed.api, table.qrToken, diner, [
                { productId: seed.catalog.tacosId, quantity: 1 },
            ])
                .its('body.order.status')
                .should('eq', 'PENDING_APPROVAL')
        })
    })

    it('pasada la última orden: ya no se puede pedir, pero sí pedir la cuenta', () => {
        // Turno que empezó hace 1 h y cierra en 30 min, con la última orden 60 min antes.
        const now = restaurantMinutes()
        const shift = [{ open: hhmm(now - 60), close: hhmm(now + 30) }]
        cy.request('PUT', `${seed.api}/businesses/ordering-hours`, {
            week: Object.fromEntries(WEEK_DAYS.map((day) => [day, shift])),
            lastOrderMinutes: 60,
        })
        startDinerApi(seed.api, table.qrToken).then((diner) => {
            dinerOrderApi(
                seed.api,
                table.qrToken,
                diner,
                [{ productId: seed.catalog.tacosId, quantity: 1 }],
                { failOnStatusCode: false },
            ).then((response) => {
                expect(response.status).to.eq(409)
                expect(response.body.error?.code).to.eq('RESTAURANT_CLOSED')
                expect(response.body.error?.message).to.match(/^Ya no estamos recibiendo pedidos/)
            })
            dinerCallApi(seed.api, table.qrToken, diner, 'BILL').its('status').should('eq', 201)
        })
    })

    it('al cerrar, los pedidos que nadie aceptó pasan a "Rechazado: Restaurante cerrado"', () => {
        startDinerApi(seed.api, table.qrToken).then((diner) => {
            dinerOrderApi(seed.api, table.qrToken, diner, [
                { productId: seed.catalog.tacosId, quantity: 1 },
            ]).then((created) => {
                closeNow(seed.api)
                // La consulta de alertas del panel también revisa el cierre (sin esperar el barrido).
                cy.request(`${seed.api}/businesses/tables/alerts`)
                    .its('body.pendingApprovals')
                    .should('have.length', 0)
                dinerStatus(seed, table, diner).then((body) => {
                    const order = body.orders.find((item) => item.id === created.body.order.id)
                    expect(order).to.deep.include({
                        status: 'REJECTED',
                        rejectedReason: 'Restaurante cerrado',
                    })
                })
                // El comensal aún puede ver su estado y cancelar no aplica (ya no está pendiente).
            })
        })
    })

    it('la página del comensal muestra "cerrado", el menú en solo lectura y sin avisos al mesero', () => {
        closeNow(seed.api)
        cy.visit(`/mesa/${table.qrToken}`)
        cy.get('[data-testid="diner-closed"]', { timeout: 20000 })
            .should('contain.text', 'Por ahora estamos cerrados')
            .and('contain.text', 'Puedes ver el menú')
        cy.get('[data-testid="diner-closed-message"]')
            .invoke('text')
            .should('match', /^Cerrado\./)
        cy.contains(TABLES_PRODUCTS.tacos.name).should('be.visible')
        cy.get(`[aria-label="Agregar al carrito: ${TABLES_PRODUCTS.tacos.name}"]`).should(
            'not.exist',
        )
        cy.get('[data-testid="diner-call-waiter"]').should('not.exist')
        cy.get('[data-testid="diner-move-open"]').should('not.exist')
    })

    it('si cierra mientras elige, el envío falla con el aviso y el carrito se conserva', () => {
        cy.visit(`/mesa/${table.qrToken}`)
        cy.get(`[aria-label="Agregar al carrito: ${TABLES_PRODUCTS.tacos.name}"]`, {
            timeout: 20000,
        })
            .first()
            .click()
        cy.get('[data-testid="table-cart-open"]').should('contain.text', '1 producto').click()
        cy.then(() => closeNow(seed.api))
        cy.get('[data-testid="table-cart-submit"]').click()
        cy.get('[data-testid="table-cart-limit"]')
            .invoke('text')
            .should('match', /^Cerrado\./)
        cy.get('[data-testid="table-cart-submit"]').should('be.disabled')
        cy.get('[data-testid="table-cart-line"]').should('have.length', 1)
        cy.get('[data-testid="diner-closed"]').should('exist')

        // Al reabrir (la página se entera sola en la siguiente consulta) puede enviarlo.
        cy.then(() => cy.request('POST', `${seed.api}/businesses/ordering-hours/reopen`))
        cy.get('[data-testid="table-cart-submit"]', { timeout: 15000 }).should('be.enabled').click()
        cy.get('[data-testid="diner-notice"]').should('contain.text', 'le llegó al mesero')
    })
})
