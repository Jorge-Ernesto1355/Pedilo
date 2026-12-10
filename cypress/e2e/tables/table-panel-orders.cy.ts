import {
    TABLES_OWNER,
    TABLES_PRODUCTS,
    createTablesApi,
    dinerOrderApi,
    getTableApi,
    loginAsTablesOwner,
    seedTables,
    seedTablesFull,
    startDinerApi,
    type ApiTable,
    type TablesSeed,
} from './tablesSupport'

// Panel del restaurante con pedidos por QR de mesa: aviso "Por aceptar" en la comanda,
// aceptar/rechazar, estado de cada mesa, detalle de la cuenta, pedido del mesero y cierre.

function placeQrOrder(seed: TablesSeed, table: ApiTable, productId: string, quantity = 1) {
    return startDinerApi(seed.api, table.qrToken).then((diner) =>
        dinerOrderApi(seed.api, table.qrToken, diner, [{ productId, quantity }]).then(
            (response) => response.body.order,
        ),
    )
}

function orderCard(orderNumber: number) {
    return cy.contains('article', `#${String(orderNumber).padStart(3, '0')}`)
}

function pendingRow(productName: string) {
    return cy
        .get('[data-testid="table-detail-pending-orders"]')
        .contains('[data-testid="table-detail-order"]', productName)
}

describe('Mesas · pedidos en el panel', () => {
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

    it('la comanda avisa "Por aceptar", muestra la mesa y deja aceptar', () => {
        placeQrOrder(seed, table, seed.catalog.tacosId, 2).then((order) => {
            loginAsTablesOwner()
            cy.visit('/dashboard/orders?vista=historial')
            // El filtro solo aparece cuando hay pedidos por aceptar.
            cy.get('main header').contains('button', 'Por aceptar').should('be.visible').click()
            orderCard(order.orderNumber).within(() => {
                cy.get('[data-cy="order-table"]').should('contain.text', 'Mesa 1')
                cy.get('[data-cy="order-awaiting-approval"]').should('be.visible')
                // No se cancela: se rechaza.
                cy.get(`[aria-label="Cancelar pedido #${order.orderNumber}"]`).should('not.exist')
                cy.get('[data-cy="table-order-approve"]').click()
            })
            cy.contains('Pedido aceptado').should('be.visible')
            getTableApi(seed.api, table.id)
                .its('session.acceptedTotal')
                .should('eq', TABLES_PRODUCTS.tacos.price * 2)
        })
    })

    it('rechazar desde la comanda pide un motivo opcional', () => {
        placeQrOrder(seed, table, seed.catalog.aguaId).then((order) => {
            loginAsTablesOwner()
            cy.visit('/dashboard/orders?vista=historial')
            orderCard(order.orderNumber).within(() => {
                cy.get('[data-cy="table-order-reject"]').click()
                cy.get('[data-cy="table-order-reject-reason"]').type('Se terminó el agua')
                cy.get('[data-cy="table-order-reject-confirm"]').click()
            })
            orderCard(order.orderNumber)
                .find('[data-cy="order-rejected-reason"]', { timeout: 10000 })
                .should('contain.text', 'Motivo: Se terminó el agua')
            getTableApi(seed.api, table.id).its('session.acceptedTotal').should('eq', 0)
        })
    })

    it('la cuadrícula marca la mesa ocupada con sus pedidos por aceptar y su cuenta', () => {
        placeQrOrder(seed, table, seed.catalog.tacosId)
        loginAsTablesOwner()
        cy.visit('/dashboard/tables')
        cy.get('[data-testid="table-card"][data-table-number="1"]').within(() => {
            cy.get('[data-testid="table-status"]').should('have.text', 'Ocupada')
            cy.get('[data-testid="table-pending-count"]').should('contain.text', '1 por aceptar')
            cy.get('[data-testid="table-session-total"]').should('contain.text', '$0.00')
        })
        cy.get('[data-testid="table-card"][data-table-number="2"]')
            .find('[data-testid="table-status"]')
            .should('have.text', 'Libre')
    })

    it('el detalle de la mesa acepta, suma solo lo aceptado y cierra la cuenta al resolver todo', () => {
        placeQrOrder(seed, table, seed.catalog.tacosId).then((tacos) => {
            placeQrOrder(seed, table, seed.catalog.aguaId).then(() => {
                loginAsTablesOwner()
                cy.visit(`/dashboard/tables/${table.id}`)
                cy.get('[data-testid="table-detail-title"]').should('have.text', 'Mesa 1')
                cy.get('[data-testid="table-detail-pending"]').should('have.text', '2')
                cy.get('[data-testid="table-detail-total"]').should('contain.text', '$0.00')

                pendingRow(TABLES_PRODUCTS.tacos.name)
                    .find('[data-cy="table-order-approve"]')
                    .click()
                cy.get('[data-testid="table-detail-pending"]').should('have.text', '1')
                cy.get('[data-testid="table-detail-total"]').should('contain.text', '$50.00')
                pendingRow(TABLES_PRODUCTS.agua.name).find('[data-cy="table-order-reject"]').click()
                cy.get('[data-cy="table-order-reject-confirm"]').click()
                cy.get('[data-testid="table-detail-pending-orders"]').should('not.exist')
                cy.get('[data-testid="table-detail-discarded-orders"]').should(
                    'contain.text',
                    'Rechazado sin motivo',
                )
                // Lo rechazado no suma.
                cy.get('[data-testid="table-detail-total"]').should('contain.text', '$50.00')

                // Con un pedido en cocina la cuenta no se cierra.
                cy.get('[data-testid="table-close-open"]').click()
                cy.get('[data-testid="table-close-confirm"]').click()
                cy.get('[data-testid="table-close-error"]').should(
                    'contain.text',
                    'Hay pedidos en cocina',
                )
                cy.get('[data-testid="table-close-modal"] button[aria-label="Cerrar"]').click()

                cy.request('PATCH', `${seed.api}/businesses/orders/${tacos.id}/status`, {
                    status: 'PREPARING',
                })
                cy.request('PATCH', `${seed.api}/businesses/orders/${tacos.id}/status`, {
                    status: 'READY',
                })
                cy.get('[data-testid="table-detail-kitchen"]', { timeout: 10000 }).should(
                    'have.text',
                    '0',
                )
                cy.get('[data-testid="table-close-open"]').click()
                cy.get('[data-testid="table-close-modal"]').should('contain.text', '$50.00')
                cy.get('[data-testid="table-close-confirm"]').click()
                cy.get('[data-testid="table-detail-free"]').should('be.visible')
            })
        })
    })

    it('el mesero agrega un pedido a la mesa y entra aceptado a la cuenta', () => {
        loginAsTablesOwner()
        cy.intercept('POST', '**/orders/restaurant').as('createTableOrder')
        cy.visit(`/dashboard/tables/${table.id}`)
        cy.get('[data-testid="table-detail-free"]').should('be.visible')
        cy.get('[data-testid="table-add-order"]').click()
        cy.get('[role="dialog"][aria-labelledby="new-restaurant-order-title"]')
            .should('contain.text', 'Nueva orden · Mesa 1')
            .within(() => {
                cy.contains(TABLES_PRODUCTS.tacos.name).should('be.visible')
                cy.get(`[aria-label="Agregar al carrito: ${TABLES_PRODUCTS.tacos.name}"]`)
                    .first()
                    .click()
                cy.contains('1 producto').should('be.visible')
                cy.contains('button', 'Continuar').click()
            })
        cy.contains('button', 'Crear orden').click()
        cy.get('[data-testid="table-detail-total"]', { timeout: 10000 }).should(
            'contain.text',
            '$50.00',
        )
        cy.get('[data-testid="table-detail-accepted-orders"]')
            .find('[data-testid="table-detail-order"]')
            .should('have.length', 1)
            .and('contain.text', 'Capturado por el restaurante')
        // El panel muestra la orden al instante (bandeja de envío); la API se consulta cuando
        // el servidor ya la creó.
        cy.wait('@createTableOrder').its('response.statusCode').should('be.oneOf', [200, 201])
        getTableApi(seed.api, table.id).its('session.pendingApprovalCount').should('eq', 0)
    })
})
