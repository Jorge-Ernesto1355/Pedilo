import {
    TABLES_OWNER,
    TABLES_PRODUCTS,
    card,
    createTablesApi,
    dinerMoveApi,
    dinerOrderApi,
    getTableApi,
    loginAsTablesOwner,
    seedTables,
    seedTablesFull,
    startDinerApi,
    type ApiTable,
    type TablesSeed,
} from './tablesSupport'

// Anti-abuso en el uso diario: "Mesa libre: verificar" cuando el QR abre la cuenta, el ajuste
// opcional "El mesero debe activar la mesa" y la cuenta regresiva ante un 429.

function setActivation(api: string, activationRequired: boolean) {
    cy.request('PUT', `${api}/businesses/tables/settings`, { activationRequired })
}

describe('Mesas · verificar y activar mesas', () => {
    let seed: TablesSeed
    let tables: ApiTable[]

    beforeEach(() => {
        seedTablesFull(TABLES_OWNER).then((result) => {
            seed = result
            createTablesApi(result.api, 1, 2, 4).then((created) => {
                tables = created
            })
        })
    })

    after(() => {
        seedTables(TABLES_OWNER)
    })

    it('un pedido del QR en una mesa libre la marca "Mesa libre: verificar" hasta que el mesero confirma', () => {
        const table = tables[0]!
        startDinerApi(seed.api, table.qrToken).then((diner) =>
            dinerOrderApi(seed.api, table.qrToken, diner, [
                { productId: seed.catalog.tacosId, quantity: 1 },
            ]),
        )
        loginAsTablesOwner()
        cy.visit('/dashboard/tables')
        card(table.number)
            .find('[data-testid="table-verify-badge"]', { timeout: 20000 })
            .should('have.text', 'Mesa libre: verificar')
        card(table.number).find('[data-testid="table-open-detail"]').click()
        cy.get('[data-testid="table-detail-verify"]', { timeout: 20000 }).should(
            'contain.text',
            'Un pedido del QR abrió esta cuenta',
        )
        cy.get('[data-testid="table-verify"]').click()
        cy.get('[data-testid="table-detail-verify"]').should('not.exist')
        getTableApi(seed.api, table.id).its('session.needsVerification').should('eq', false)
    })

    it('con "El mesero debe activar la mesa", el QR no abre la cuenta hasta que el mesero la abre', () => {
        const table = tables[0]!
        loginAsTablesOwner()
        cy.visit('/dashboard/tables')
        cy.get('[data-testid="table-activation-toggle"]', { timeout: 20000 })
            .should('have.attr', 'aria-checked', 'false')
            .click()
            .should('have.attr', 'aria-checked', 'true')
        cy.request(`${seed.api}/businesses/tables/settings`)
            .its('body.settings.activationRequired')
            .should('eq', true)

        startDinerApi(seed.api, table.qrToken).then((diner) => {
            dinerOrderApi(
                seed.api,
                table.qrToken,
                diner,
                [{ productId: seed.catalog.tacosId, quantity: 1 }],
                { failOnStatusCode: false },
            ).then((response) => {
                expect(response.status).to.eq(409)
                expect(response.body.error?.code).to.eq('TABLE_NOT_ACTIVE')
            })
            // Cambiarse a una mesa libre también necesita al mesero (queda como solicitud).
            dinerMoveApi(seed.api, table.qrToken, diner, tables[1]!.number)
                .its('body.status')
                .should('eq', 'REQUESTED')
        })

        // La página del comensal: menú de solo lectura, pero puede llamar al mesero.
        cy.visit(`/mesa/${table.qrToken}`)
        cy.get('[data-testid="diner-inactive"]', { timeout: 20000 }).should(
            'contain.text',
            'Tu mesa aún no está activa',
        )
        cy.get(`[aria-label="Agregar al carrito: ${TABLES_PRODUCTS.tacos.name}"]`).should(
            'not.exist',
        )
        cy.get('[data-testid="diner-call-waiter"]').should('be.enabled')

        // El mesero abre la cuenta: la página se entera sola y ya deja pedir.
        cy.then(() => cy.request('POST', `${seed.api}/businesses/tables/${table.id}/session`))
        cy.get('[data-testid="diner-inactive"]', { timeout: 15000 }).should('not.exist')
        cy.get(`[aria-label="Agregar al carrito: ${TABLES_PRODUCTS.tacos.name}"]`)
            .first()
            .should('be.visible')
        cy.then(() => setActivation(seed.api, false))
    })

    it('ante un 429 el envío muestra la cuenta regresiva y se reactiva solo', () => {
        const table = tables[0]!
        cy.intercept('POST', `**/public/tables/${table.qrToken}/orders`, {
            statusCode: 429,
            headers: { 'Retry-After': '30' },
            body: {
                error: {
                    code: 'RATE_LIMITED',
                    message: 'Demasiados intentos. Espera un momento y vuelve a intentarlo.',
                    details: { retryAfterSeconds: 30 },
                },
            },
        }).as('order')
        cy.visit(`/mesa/${table.qrToken}`)
        cy.get(`[aria-label="Agregar al carrito: ${TABLES_PRODUCTS.tacos.name}"]`, {
            timeout: 20000,
        })
            .first()
            .click()
        cy.get('[data-testid="table-cart-open"]').click()
        cy.clock()
        cy.get('[data-testid="table-cart-submit"]').click()
        cy.wait('@order')
        cy.get('[data-testid="table-cart-limit"]').should(
            'have.text',
            'Demasiados intentos. Podrás enviar de nuevo en 30 s.',
        )
        cy.get('[data-testid="table-cart-submit"]').should('be.disabled')
        cy.tick(10_000)
        cy.get('[data-testid="table-cart-limit"]').should('contain.text', 'en 20 s.')
        cy.tick(20_000)
        cy.get('[data-testid="table-cart-limit"]').should('not.exist')
        cy.get('[data-testid="table-cart-submit"]').should('be.enabled')
        // El carrito sigue intacto.
        cy.get('[data-testid="table-cart-line"]').should('have.length', 1)
    })
})
