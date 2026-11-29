import {
    TABLES_OWNER,
    TABLES_PRODUCTS,
    createTablesApi,
    dinerOrderApi,
    loginAsTablesOwner,
    seedTables,
    seedTablesFull,
    startDinerApi,
    type ApiTable,
    type TablesSeed,
} from './tablesSupport'

// "Cuentas anteriores" en el detalle de la mesa: solo se carga al abrirla, cada cuenta carga
// sus pedidos al tocarla y "Cargar más" trae las siguientes.

function openAndCloseEmpty(api: string, tableId: string) {
    cy.request('POST', `${api}/businesses/tables/${tableId}/session`)
    cy.request('POST', `${api}/businesses/tables/${tableId}/session/close`)
}

describe('Mesas · cuentas anteriores', () => {
    let seed: TablesSeed
    let table: ApiTable

    beforeEach(() => {
        seedTablesFull(TABLES_OWNER).then((result) => {
            seed = result
            createTablesApi(result.api, 1, 1, 4).then((created) => {
                table = created[0]!
            })
        })
    })

    after(() => {
        seedTables(TABLES_OWNER)
    })

    it('no pide nada hasta abrir la sección; sin cuentas cerradas lo dice', () => {
        cy.intercept('GET', '**/businesses/tables/*/sessions*').as('history')
        loginAsTablesOwner()
        cy.visit(`/dashboard/tables/${table.id}`)
        cy.get('[data-testid="table-history-toggle"]', { timeout: 20000 })
            .should('have.attr', 'aria-expanded', 'false')
            .and('have.text', 'Ver cuentas anteriores')
        cy.get('@history.all').should('have.length', 0)

        cy.get('[data-testid="table-history-toggle"]').click()
        cy.wait('@history')
        cy.get('[data-testid="table-history-empty"]').should(
            'have.text',
            'Esta mesa todavía no tiene cuentas cerradas.',
        )
        cy.get('[data-testid="table-history-toggle"]').should(
            'have.text',
            'Ocultar cuentas anteriores',
        )
    })

    it('muestra la cuenta cobrada con su total y, al tocarla, sus pedidos', () => {
        // Una cuenta: tacos x2 aceptados y listos ($100) y un agua rechazada.
        startDinerApi(seed.api, table.qrToken).then((diner) => {
            dinerOrderApi(seed.api, table.qrToken, diner, [
                { productId: seed.catalog.tacosId, quantity: 2 },
            ]).then(({ body: tacos }) => {
                dinerOrderApi(seed.api, table.qrToken, diner, [
                    { productId: seed.catalog.aguaId, quantity: 1 },
                ]).then(({ body: agua }) => {
                    cy.request('POST', `${seed.api}/businesses/orders/${tacos.order.id}/approve`)
                    cy.request('POST', `${seed.api}/businesses/orders/${agua.order.id}/reject`, {
                        reason: 'Se acabó',
                    })
                    for (const status of ['PREPARING', 'READY'])
                        cy.request(
                            'PATCH',
                            `${seed.api}/businesses/orders/${tacos.order.id}/status`,
                            {
                                status,
                            },
                        )
                    cy.request('POST', `${seed.api}/businesses/tables/${table.id}/session/close`)
                })
            })
        })

        loginAsTablesOwner()
        cy.visit(`/dashboard/tables/${table.id}`)
        cy.get('[data-testid="table-detail-free"]', { timeout: 20000 }).should('be.visible')
        cy.get('[data-testid="table-history-toggle"]').click()
        cy.get('[data-testid="table-history-session"]', { timeout: 15000 })
            .should('have.length', 1)
            .first()
            .within(() => {
                cy.get('[data-testid="table-history-total"]').should('have.text', '$100.00')
                cy.contains('1 pedido · 1 sin cobrar')
                cy.contains(/Cerró /)
                cy.get('[data-testid="table-history-session-toggle"]')
                    .should('have.attr', 'aria-expanded', 'false')
                    .click()
                    .should('have.attr', 'aria-expanded', 'true')
                cy.get('[data-testid="table-detail-order"]', { timeout: 15000 }).should(
                    'have.length',
                    2,
                )
                // Primero lo cobrado y después lo rechazado, con su motivo.
                cy.get('[data-testid="table-detail-order"]')
                    .first()
                    .should('have.attr', 'data-order-status', 'READY')
                    .and('contain.text', TABLES_PRODUCTS.tacos.name)
                cy.get('[data-testid="table-detail-order"]')
                    .last()
                    .should('have.attr', 'data-order-status', 'REJECTED')
                    .find('[data-testid="table-detail-rejected-reason"]')
                    .should('have.text', 'Motivo: Se acabó')
            })
    })

    it('carga 10 cuentas y "Cargar más" trae las siguientes; una cuenta vacía lo dice', () => {
        for (let index = 0; index < 11; index += 1) openAndCloseEmpty(seed.api, table.id)

        loginAsTablesOwner()
        cy.visit(`/dashboard/tables/${table.id}`)
        cy.get('[data-testid="table-history-toggle"]', { timeout: 20000 }).click()
        cy.get('[data-testid="table-history-session"]', { timeout: 15000 }).should(
            'have.length',
            10,
        )
        cy.get('[data-testid="table-history-more"]')
            .should('have.text', 'Cargar más cuentas')
            .click()
        cy.get('[data-testid="table-history-session"]').should('have.length', 11)
        cy.get('[data-testid="table-history-more"]').should('not.exist')

        cy.get('[data-testid="table-history-session-toggle"]').first().click()
        cy.get('[data-testid="table-history-no-orders"]', { timeout: 15000 }).should(
            'have.text',
            'Esta cuenta se cerró sin pedidos.',
        )
    })

    it('al cerrar la cuenta abierta, aparece arriba en cuentas anteriores', () => {
        loginAsTablesOwner()
        cy.visit(`/dashboard/tables/${table.id}`)
        cy.get('[data-testid="table-history-toggle"]', { timeout: 20000 }).click()
        cy.get('[data-testid="table-history-empty"]', { timeout: 15000 }).should('be.visible')

        cy.get('[data-testid="table-open-session"]').click()
        cy.get('[data-testid="table-close-open"]', { timeout: 15000 }).click()
        cy.get('[data-testid="table-close-confirm"]').click()
        cy.get('[data-testid="table-detail-free"]', { timeout: 15000 }).should('be.visible')
        cy.get('[data-testid="table-history-session"]', { timeout: 15000 })
            .should('have.length', 1)
            .find('[data-testid="table-history-total"]')
            .should('have.text', '$0.00')
    })
})
