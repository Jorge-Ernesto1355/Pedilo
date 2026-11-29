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

// El mesero cancela (quita) un pedido de la cuenta de una mesa abierta: deja de sumar, queda
// en "No suman a la cuenta" con su motivo y el comensal lo ve. Con la cuenta cerrada, ya no.

type PlacedOrder = { id: string; orderNumber: number; dinerToken: string }

function placeAcceptedQrOrder(
    seed: TablesSeed,
    table: ApiTable,
    productId: string,
    quantity = 1,
): Cypress.Chainable<PlacedOrder> {
    return startDinerApi(seed.api, table.qrToken).then((dinerToken) =>
        dinerOrderApi(seed.api, table.qrToken, dinerToken, [{ productId, quantity }]).then(
            (response) => {
                const order = response.body.order
                cy.request('POST', `${seed.api}/businesses/orders/${order.id}/approve`)
                return cy.wrap({ id: order.id, orderNumber: order.orderNumber, dinerToken })
            },
        ),
    )
}

function setStatus(seed: TablesSeed, orderId: string, status: string) {
    cy.request('PATCH', `${seed.api}/businesses/orders/${orderId}/status`, { status })
}

function acceptedRow(orderNumber: number) {
    return cy
        .get('[data-testid="table-detail-accepted-orders"]')
        .contains('[data-testid="table-detail-order"]', `#${String(orderNumber).padStart(3, '0')}`)
}

describe('Mesas · cancelar un pedido de la cuenta', () => {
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

    it('el mesero quita un pedido ya listo: deja de sumar y queda con su motivo', () => {
        placeAcceptedQrOrder(seed, table, seed.catalog.tacosId, 2).then((tacos) => {
            placeAcceptedQrOrder(seed, table, seed.catalog.aguaId).then(() => {
                setStatus(seed, tacos.id, 'PREPARING')
                setStatus(seed, tacos.id, 'READY')
                // Un pedido por aceptar no se cancela: se rechaza.
                startDinerApi(seed.api, table.qrToken).then((diner) =>
                    dinerOrderApi(seed.api, table.qrToken, diner, [
                        { productId: seed.catalog.aguaId, quantity: 1 },
                    ]),
                )

                loginAsTablesOwner()
                cy.visit(`/dashboard/tables/${table.id}`)
                cy.get('[data-testid="table-detail-total"]').should('contain.text', '$120.00')
                cy.get('[data-testid="table-detail-pending-orders"]')
                    .find('[data-testid="table-order-cancel"]')
                    .should('not.exist')

                acceptedRow(tacos.orderNumber).find('[data-testid="table-order-cancel"]').click()
                cy.get('[data-testid="table-order-cancel-modal"]').within(() => {
                    cy.contains('ya está listo').should('be.visible')
                    cy.get('[data-testid="table-order-cancel-remaining"]').should(
                        'have.text',
                        '$20.00',
                    )
                    cy.get('[data-testid="table-order-cancel-reason"]').type(
                        'Se equivocaron de platillo',
                    )
                    cy.get('[data-testid="table-order-cancel-confirm"]').click()
                })
                cy.contains('Pedido cancelado').should('be.visible')
                cy.get('[data-testid="table-order-cancel-modal"]').should('not.exist')

                cy.get('[data-testid="table-detail-total"]').should('contain.text', '$20.00')
                cy.get('[data-testid="table-detail-accepted-orders"]')
                    .find('[data-testid="table-detail-order"]')
                    .should('have.length', 1)
                cy.get('[data-testid="table-detail-discarded-orders"]')
                    .find('[data-testid="table-detail-order"][data-order-status="CANCELLED"]')
                    .should('contain.text', 'Cancelado')
                    .find('[data-testid="table-detail-cancelled-reason"]')
                    .should('have.text', 'Motivo: Se equivocaron de platillo')
                getTableApi(seed.api, table.id).its('session.acceptedTotal').should('eq', 20)

                // El comensal que lo pidió ve que el restaurante lo quitó y por qué.
                cy.visit(`/mesa/${table.qrToken}`, {
                    onBeforeLoad(win) {
                        win.localStorage.setItem(`pedilo:mesa:${table.qrToken}`, tacos.dinerToken)
                    },
                })
                cy.get('[data-testid="diner-order"][data-order-status="CANCELLED"]', {
                    timeout: 15000,
                })
                    .find('[data-testid="diner-order-reason"]')
                    .should(
                        'have.text',
                        'El restaurante lo quitó de la cuenta. Motivo: Se equivocaron de platillo',
                    )
            })
        })
    })

    it('"Volver" no cancela; sin motivo también se puede cancelar', () => {
        placeAcceptedQrOrder(seed, table, seed.catalog.aguaId).then((agua) => {
            loginAsTablesOwner()
            cy.visit(`/dashboard/tables/${table.id}`)
            acceptedRow(agua.orderNumber).find('[data-testid="table-order-cancel"]').click()
            cy.get('[data-testid="table-order-cancel-modal"]').contains('button', 'Volver').click()
            cy.get('[data-testid="table-order-cancel-modal"]').should('not.exist')
            cy.get('[data-testid="table-detail-total"]').should('contain.text', '$20.00')

            acceptedRow(agua.orderNumber).find('[data-testid="table-order-cancel"]').click()
            cy.get('[data-testid="table-order-cancel-confirm"]').click()
            cy.get('[data-testid="table-detail-total"]').should('contain.text', '$0.00')
            cy.get('[data-testid="table-detail-discarded-orders"]')
                .find('[data-testid="table-detail-cancelled-reason"]')
                .should('not.exist')
            // Sin pedidos activos, la cuenta se puede cerrar.
            cy.get('[data-testid="table-close-open"]').click()
            cy.get('[data-testid="table-close-confirm"]').click()
            cy.get('[data-testid="table-detail-free"]').should('be.visible')
        })
    })

    it('si otra persona cerró la cuenta, avisa que ya no se puede cancelar', () => {
        placeAcceptedQrOrder(seed, table, seed.catalog.tacosId).then((tacos) => {
            setStatus(seed, tacos.id, 'PREPARING')
            setStatus(seed, tacos.id, 'READY')
            loginAsTablesOwner()
            cy.visit(`/dashboard/tables/${table.id}`)
            acceptedRow(tacos.orderNumber).find('[data-testid="table-order-cancel"]').click()
            // Mientras tanto, otra persona cobra y cierra la cuenta.
            cy.request('POST', `${seed.api}/businesses/tables/${table.id}/session/close`)
            cy.get('[data-testid="table-order-cancel-confirm"]').click()
            cy.get('[data-testid="table-order-cancel-error"]').should(
                'contain.text',
                'ya se cobró y se cerró',
            )
            cy.request<{ order: { status: string } }>(`${seed.api}/businesses/orders/${tacos.id}`)
                .its('body.order.status')
                .should('eq', 'READY')
        })
    })

    it('API: motivo solo al cancelar y nada después de cerrar la cuenta', () => {
        placeAcceptedQrOrder(seed, table, seed.catalog.tacosId).then((tacos) => {
            cy.request({
                method: 'PATCH',
                url: `${seed.api}/businesses/orders/${tacos.id}/status`,
                body: { status: 'PREPARING', reason: 'no aplica' },
                failOnStatusCode: false,
            })
                .its('status')
                .should('eq', 400)
            setStatus(seed, tacos.id, 'PREPARING')
            setStatus(seed, tacos.id, 'READY')
            cy.request('POST', `${seed.api}/businesses/tables/${table.id}/session/close`)
            cy.request({
                method: 'PATCH',
                url: `${seed.api}/businesses/orders/${tacos.id}/status`,
                body: { status: 'CANCELLED', reason: 'tarde' },
                failOnStatusCode: false,
            }).then((response) => {
                expect(response.status).to.eq(409)
                expect(response.body.error.code).to.eq('ORDER_TABLE_SESSION_CLOSED')
            })
        })
    })

    it('en el celular el diálogo se ve completo y se puede confirmar', () => {
        cy.viewport(375, 740)
        placeAcceptedQrOrder(seed, table, seed.catalog.tacosId).then((tacos) => {
            loginAsTablesOwner()
            cy.visit(`/dashboard/tables/${table.id}`)
            acceptedRow(tacos.orderNumber)
                .find('[data-testid="table-order-cancel"]')
                .scrollIntoView()
                .click()
            cy.get('[data-testid="table-order-cancel-confirm"]').should('be.visible')
            cy.document().then((doc) => {
                expect(doc.documentElement.scrollWidth, 'sin scroll horizontal').to.be.at.most(375)
            })
            cy.get('[data-testid="table-order-cancel-reason"]').type('Cliente se fue')
            cy.get('[data-testid="table-order-cancel-confirm"]').click()
            cy.get('[data-testid="table-detail-total"]').should('contain.text', '$0.00')
        })
    })
})
