import {
    TABLES_OWNER,
    createTablesApi,
    dinerCallApi,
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

// Alertas de mesas en tiempo real, visibles desde cualquier página del panel: llamadas,
// pedidos por QR por aceptar y solicitudes de cambio. Persisten al recargar y se atienden
// desde el aviso. Backend local real.

describe('Mesas · alertas en el panel', () => {
    let seed: TablesSeed
    let tables: ApiTable[]

    beforeEach(() => {
        seedTablesFull(TABLES_OWNER).then((result) => {
            seed = result
            createTablesApi(result.api, 1, 3, 4).then((created) => {
                tables = created
            })
        })
    })

    after(() => {
        seedTables(TABLES_OWNER)
    })

    it('se ven en cualquier página, persisten al recargar y se atienden desde el aviso', () => {
        const [t1, t2] = tables
        startDinerApi(seed.api, t1!.qrToken).then((diner) =>
            dinerCallApi(seed.api, t1!.qrToken, diner, 'WAITER'),
        )
        startDinerApi(seed.api, t2!.qrToken).then((diner) =>
            dinerOrderApi(seed.api, t2!.qrToken, diner, [
                { productId: seed.catalog.tacosId, quantity: 1 },
            ]),
        )
        loginAsTablesOwner()
        cy.visit('/dashboard/customers')
        cy.get('[data-testid="table-alerts-dock"]')
            .should('have.attr', 'data-urgent', 'true')
            .and('contain.text', '+1')
            .find('[data-testid="table-alerts-headline"]')
            .should('have.text', 'Mesa 1 está llamando al mesero')
        cy.get('[data-testid="nav-table-alerts"]').should('contain.text', '2')

        cy.reload()
        cy.get('[data-testid="table-alerts-dock"]').should('be.visible').click()
        cy.get('[data-testid="table-alerts-panel"]').within(() => {
            cy.get('[data-testid="table-alerts-call"]').should('contain.text', 'Mesa 1')
            cy.get('[data-testid="table-alerts-approval"]').should('contain.text', 'Mesa 2')
            cy.get('[data-testid="table-alerts-attend"]').click()
            cy.get('[data-testid="table-alerts-call"]').should('not.exist')
            cy.get('[data-cy="table-order-approve"]').click()
        })
        cy.get('[data-testid="table-alerts-panel"]').should('not.exist')
        cy.get('[data-testid="table-alerts-dock"]').should('not.exist')
        cy.get('[data-testid="nav-table-alerts"]').should('not.exist')
        getTableApi(seed.api, t2!.id).its('session.acceptedCount').should('eq', 1)
    })

    it('llegan en vivo, sin recargar, y la más antigua va primero', () => {
        const [t1, t2] = tables
        loginAsTablesOwner()
        cy.visit('/dashboard/products')
        cy.get('[data-testid="table-alerts-dock"]').should('not.exist')
        // Espera a que la conexión en vivo esté abierta.
        cy.get('[aria-label="Conexión en tiempo real: En tiempo real"]', { timeout: 15000 }).should(
            'exist',
        )

        startDinerApi(seed.api, t2!.qrToken).then((diner) =>
            dinerCallApi(seed.api, t2!.qrToken, diner, 'BILL'),
        )
        cy.get('[data-testid="table-alerts-headline"]', { timeout: 8000 }).should(
            'have.text',
            'Mesa 2 pide la cuenta',
        )
        startDinerApi(seed.api, t1!.qrToken).then((diner) =>
            dinerCallApi(seed.api, t1!.qrToken, diner, 'WAITER'),
        )
        cy.get('[data-testid="table-alerts-dock"]', { timeout: 8000 }).should('contain.text', '+1')
        // La llamada más antigua sigue al frente.
        cy.get('[data-testid="table-alerts-headline"]').should('have.text', 'Mesa 2 pide la cuenta')
    })

    it('las solicitudes de cambio de mesa se aprueban desde el aviso', () => {
        const [t1, t2] = tables
        startDinerApi(seed.api, t2!.qrToken).then((host) =>
            dinerOrderApi(seed.api, t2!.qrToken, host, [
                { productId: seed.catalog.aguaId, quantity: 1 },
            ]).then(({ body }) =>
                cy.request('POST', `${seed.api}/businesses/orders/${body.order.id}/approve`),
            ),
        )
        startDinerApi(seed.api, t1!.qrToken).then((diner) =>
            dinerMoveApi(seed.api, t1!.qrToken, diner, t2!.number),
        )
        loginAsTablesOwner()
        cy.visit('/dashboard')
        cy.get('[data-testid="table-alerts-headline"]').should(
            'have.text',
            'Mesa 1 pide cambiarse a la 2',
        )
        cy.get('[data-testid="table-alerts-dock"]').click()
        cy.get('[data-testid="table-alerts-move-approve"]').click()
        cy.contains('Cambio de mesa aprobado').should('be.visible')
        cy.get('[data-testid="table-alerts-dock"]').should('not.exist')
    })
})
