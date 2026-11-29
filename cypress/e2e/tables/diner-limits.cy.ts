import {
    TABLES_OWNER,
    TABLES_PRODUCTS,
    createTablesApi,
    dinerOrderApi,
    seedTables,
    seedTablesFull,
    startDinerApi,
    type ApiTable,
    type TablesSeed,
} from './tablesSupport'

// Máximo de pedidos esperando al mesero por comensal (3), tope por mesa para que abrir sesiones
// nuevas no lo esquive, cancelación del comensal y límite de sesiones por mesa. Backend real.

const LIMIT_MESSAGE = 'Tienes 3 pedidos esperando confirmación; espera a que el mesero los acepte.'

function cancelApi(seed: TablesSeed, table: ApiTable, diner: string, orderId: string) {
    return cy.request({
        method: 'POST',
        url: `${seed.api}/public/tables/${table.qrToken}/orders/${orderId}/cancel`,
        headers: { 'X-Diner-Session': diner },
        failOnStatusCode: false,
    })
}

describe('Mesas · límite de pedidos pendientes (API)', () => {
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

    it('el cuarto pedido pendiente se rechaza y aceptar, rechazar o cancelar libera un lugar', () => {
        startDinerApi(seed.api, table.qrToken).then((diner) => {
            const order = (options: { failOnStatusCode?: boolean } = {}) =>
                dinerOrderApi(
                    seed.api,
                    table.qrToken,
                    diner,
                    [{ productId: seed.catalog.tacosId, quantity: 1 }],
                    options,
                )
            const ids: string[] = []
            order().then((response) => ids.push(response.body.order.id))
            order().then((response) => ids.push(response.body.order.id))
            order().then((response) => ids.push(response.body.order.id))
            const expectBlocked = () =>
                order({ failOnStatusCode: false }).then((response) => {
                    expect(response.status).to.eq(409)
                    expect(response.body.error).to.include({
                        code: 'DINER_PENDING_LIMIT',
                        message: LIMIT_MESSAGE,
                    })
                })
            expectBlocked()

            cy.then(() => cy.request('POST', `${seed.api}/businesses/orders/${ids[0]}/approve`))
            order().its('status').should('eq', 201)
            expectBlocked()

            cy.then(() => cy.request('POST', `${seed.api}/businesses/orders/${ids[1]}/reject`, {}))
            order().its('status').should('eq', 201)
            expectBlocked()

            cy.then(() => cancelApi(seed, table, diner, ids[2]!).its('status').should('eq', 204))
            order().its('status').should('eq', 201)
            expectBlocked()
        })
    })

    it('el comensal solo cancela sus pedidos y solo mientras siguen pendientes', () => {
        startDinerApi(seed.api, table.qrToken).then((mine) =>
            startDinerApi(seed.api, table.qrToken).then((other) =>
                dinerOrderApi(seed.api, table.qrToken, mine, [
                    { productId: seed.catalog.tacosId, quantity: 1 },
                ]).then(({ body }) => {
                    cancelApi(seed, table, other, body.order.id).its('status').should('eq', 404)
                    cy.request('POST', `${seed.api}/businesses/orders/${body.order.id}/approve`)
                    cancelApi(seed, table, mine, body.order.id).then((response) => {
                        expect(response.status).to.eq(409)
                        expect(response.body.error.code).to.eq('ORDER_NOT_CANCELLABLE')
                    })
                }),
            ),
        )
    })

    it('abrir sesiones nuevas no esquiva el límite: la mesa también tiene tope', () => {
        // 4 "comensales nuevos" × 3 pedidos = 12 intentos; la mesa acepta hasta 10 pendientes.
        const statuses: number[] = []
        Cypress._.times(4, () => {
            startDinerApi(seed.api, table.qrToken).then((diner) => {
                Cypress._.times(3, () => {
                    dinerOrderApi(
                        seed.api,
                        table.qrToken,
                        diner,
                        [{ productId: seed.catalog.aguaId, quantity: 1 }],
                        { failOnStatusCode: false },
                    ).then((response) => {
                        statuses.push(response.status)
                        if (response.status === 409)
                            expect(response.body.error?.code).to.eq('TABLE_PENDING_LIMIT')
                    })
                })
            })
        })
        cy.then(() => {
            expect(statuses.filter((status) => status === 201)).to.have.length(10)
            expect(statuses.filter((status) => status === 409)).to.have.length(2)
        })
    })

    it('demasiadas sesiones nuevas en una mesa responden 429 con Retry-After', () => {
        // La mesa 2 no se usa en ninguna otra prueba: su contador empieza en cero.
        cy.request(`${seed.api}/businesses/tables`)
            .its('body.tables')
            .then((tables: ApiTable[]) => {
                const fresh = tables.find((item) => item.number === 2)!
                const statuses: number[] = []
                Cypress._.times(41, () =>
                    cy
                        .request({
                            method: 'POST',
                            url: `${seed.api}/public/tables/${fresh.qrToken}/diner-session`,
                            body: {},
                            failOnStatusCode: false,
                        })
                        .then((response) => {
                            statuses.push(response.status)
                            if (response.status === 429) {
                                expect(response.headers['retry-after']).to.not.equal(undefined)
                                expect(response.body.error.code).to.eq('RATE_LIMITED')
                                expect(JSON.stringify(response.body)).not.to.contain(fresh.qrToken)
                            }
                        }),
                )
                cy.then(() => {
                    expect(statuses.filter((status) => status === 200)).to.have.length(40)
                    expect(statuses[40]).to.eq(429)
                })
            })
    })
})

describe('Mesas · límite de pedidos pendientes (página del comensal)', () => {
    let seed: TablesSeed
    let table: ApiTable

    beforeEach(() => {
        seedTablesFull(TABLES_OWNER).then((result) => {
            seed = result
            createTablesApi(result.api, 1, 1, 4).then((tables) => {
                table = tables[0]!
            })
        })
        cy.clearAllLocalStorage()
    })

    after(() => {
        seedTables(TABLES_OWNER)
    })

    function sendFromPage(times: number) {
        Cypress._.times(times, () => {
            cy.get(`[aria-label="Agregar al carrito: ${TABLES_PRODUCTS.tacos.name}"]`)
                .first()
                .click()
            cy.get('[data-testid="table-cart-open"]').click()
            cy.get('[data-testid="table-cart-submit"]').should('not.be.disabled').click()
            cy.get('[data-testid="table-cart"]').should('not.exist')
        })
    }

    it('al llegar a 3 pendientes no deja enviar y cancelar uno libera el lugar', () => {
        cy.visit(`/mesa/${table.qrToken}`)
        sendFromPage(3)
        cy.get('[data-testid="diner-order"][data-order-status="PENDING_APPROVAL"]').should(
            'have.length',
            3,
        )
        cy.get('[data-testid="diner-waiting-count"]').should('contain.text', '3 de 3')

        cy.get(`[aria-label="Agregar al carrito: ${TABLES_PRODUCTS.agua.name}"]`).first().click()
        cy.get('[data-testid="table-cart-open"]').click()
        cy.get('[data-testid="table-cart-limit"]').should('have.text', LIMIT_MESSAGE)
        cy.get('[data-testid="table-cart-submit"]').should('be.disabled')
        cy.get('[data-testid="table-cart"] button[aria-label="Cerrar"]').click()

        // El carrito se conserva mientras espera.
        cy.get('[data-testid="table-cart-open"]').should('contain.text', '1 producto')
        cy.get('[data-testid="diner-order-cancel"]').first().click()
        cy.get('[data-testid="diner-order-cancel-confirm"]').click()
        cy.get('[data-testid="diner-order"][data-order-status="CANCELLED"]').should(
            'have.length',
            1,
        )
        cy.get('[data-testid="table-cart-open"]').click()
        cy.get('[data-testid="table-cart-limit"]').should('not.exist')
        cy.get('[data-testid="table-cart-submit"]').should('not.be.disabled').click()
        cy.get('[data-testid="diner-order"][data-order-status="PENDING_APPROVAL"]').should(
            'have.length',
            3,
        )
    })

    it('si el límite se llenó desde otra pestaña, el servidor lo frena y la página lo explica', () => {
        cy.visit(`/mesa/${table.qrToken}`)
        cy.get('[data-testid="diner-table-badge"]').should('be.visible')
        cy.window().then((win) => {
            const diner = win.localStorage.getItem(`pedilo:mesa:${table.qrToken}`)!
            expect(diner).to.match(/^[A-Za-z0-9_-]{43}$/)
            // Solo la página no se entera: los pedidos los manda "otra pestaña" por API.
            cy.intercept('GET', '**/public/tables/*/orders', {
                statusCode: 200,
                body: { orders: [] },
            })
            Cypress._.times(3, () =>
                dinerOrderApi(seed.api, table.qrToken, diner, [
                    { productId: seed.catalog.tacosId, quantity: 1 },
                ]),
            )
        })
        cy.get(`[aria-label="Agregar al carrito: ${TABLES_PRODUCTS.agua.name}"]`).first().click()
        cy.get('[data-testid="table-cart-open"]').click()
        cy.get('[data-testid="table-cart-submit"]').should('not.be.disabled').click()
        cy.get('[data-testid="table-cart-error"]').should('have.text', LIMIT_MESSAGE)
        // El carrito no se pierde.
        cy.get('[data-testid="table-cart-line"]').should('have.length', 1)
    })
})
