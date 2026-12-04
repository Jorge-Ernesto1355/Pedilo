import {
    TABLES_OTHER_OWNER,
    TABLES_OWNER,
    TABLES_PRODUCTS,
    apiLogin,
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

// Cambio de mesa del comensal: a una mesa libre (inmediato) o a una ocupada (lo aprueba el
// mesero). Sin cuentas duplicadas ni pedidos huérfanos; la comanda muestra la mesa nueva.

function pendingRequestApi(api: string, tableId: string) {
    return getTableApi(api, tableId).then(
        (table) => (table as unknown as { moveRequests: Array<{ id: string }> }).moveRequests[0]!,
    )
}

describe('Mesas · cambio de mesa (API)', () => {
    let seed: TablesSeed
    let tables: ApiTable[]

    beforeEach(() => {
        seedTablesFull(TABLES_OWNER).then((result) => {
            seed = result
            // Mesas 1–3 de 4 personas y mesa 4 de 2.
            createTablesApi(result.api, 1, 3, 4).then((created) => {
                tables = created
                createTablesApi(result.api, 4, 4, 2).then((small) => tables.push(small[0]!))
            })
        })
    })

    after(() => {
        seedTables(TABLES_OWNER)
    })

    it('a una mesa libre se cambia con sus pedidos y la mesa origen queda libre', () => {
        const [from, to] = tables
        startDinerApi(seed.api, from!.qrToken).then((diner) => {
            dinerOrderApi(seed.api, from!.qrToken, diner, [
                { productId: seed.catalog.tacosId, quantity: 1 },
            ]).then(({ body }) =>
                cy.request('POST', `${seed.api}/businesses/orders/${body.order.id}/approve`),
            )
            dinerMoveApi(seed.api, from!.qrToken, diner, to!.number, 3).then((response) => {
                expect(response.status).to.eq(200)
                expect(response.body).to.deep.include({
                    status: 'MOVED',
                    table: { number: to!.number, capacity: 4, qrToken: to!.qrToken },
                })
            })
            getTableApi(seed.api, from!.id).its('session').should('eq', null)
            getTableApi(seed.api, to!.id).its('session.acceptedTotal').should('eq', 50)
            // Con el QR de la mesa que dejó ya no puede pedir.
            dinerOrderApi(
                seed.api,
                from!.qrToken,
                diner,
                [{ productId: seed.catalog.tacosId, quantity: 1 }],
                { failOnStatusCode: false },
            ).then((response) => {
                expect(response.status).to.eq(409)
                expect(response.body.error?.code).to.eq('DINER_MOVED')
            })
        })
    })

    it('no puede pasarse a una mesa sin lugar para su grupo', () => {
        startDinerApi(seed.api, tables[0]!.qrToken).then((diner) => {
            dinerMoveApi(seed.api, tables[0]!.qrToken, diner, 4, 3, false).then((response) => {
                expect(response.status).to.eq(409)
                expect(response.body.error?.code).to.eq('TABLE_CAPACITY_EXCEEDED')
            })
            cy.request({
                url: `${seed.api}/public/tables/${tables[0]!.qrToken}/move-options?partySize=3`,
                headers: { 'X-Diner-Session': diner },
            })
                .its('body.tables')
                .then((options: Array<{ number: number }>) => {
                    expect(options.map((option) => option.number)).to.deep.eq([2, 3])
                })
        })
    })

    it('a una mesa ocupada queda una solicitud; el mesero la aprueba y no quedan cuentas dobles', () => {
        const [from, to] = tables
        startDinerApi(seed.api, to!.qrToken).then((host) =>
            dinerOrderApi(seed.api, to!.qrToken, host, [
                { productId: seed.catalog.aguaId, quantity: 1 },
            ]),
        )
        startDinerApi(seed.api, from!.qrToken).then((diner) => {
            dinerOrderApi(seed.api, from!.qrToken, diner, [
                { productId: seed.catalog.tacosId, quantity: 1 },
            ])
            dinerMoveApi(seed.api, from!.qrToken, diner, to!.number).then((response) => {
                expect(response.status).to.eq(202)
                expect(response.body.status).to.eq('REQUESTED')
            })
            // Otro restaurante no puede responderla.
            pendingRequestApi(seed.api, to!.id).then((request) => {
                seedTables(TABLES_OTHER_OWNER).then((otherApi) =>
                    cy
                        .request({
                            method: 'POST',
                            url: `${otherApi}/businesses/tables/move-requests/${request.id}/approve`,
                            failOnStatusCode: false,
                        })
                        .its('status')
                        .should('eq', 404),
                )
            })
            apiLogin(TABLES_OWNER).then((ownerApi) =>
                pendingRequestApi(ownerApi, to!.id).then((request) =>
                    cy
                        .request(
                            'POST',
                            `${ownerApi}/businesses/tables/move-requests/${request.id}/approve`,
                        )
                        .its('body.request.status')
                        .should('eq', 'APPROVED'),
                ),
            )
            getTableApi(seed.api, from!.id).its('session').should('eq', null)
            getTableApi(seed.api, to!.id).its('session.pendingApprovalCount').should('eq', 2)
        })
    })
})

describe('Mesas · cambio de mesa (pantallas)', () => {
    let seed: TablesSeed
    let tables: ApiTable[]

    beforeEach(() => {
        seedTablesFull(TABLES_OWNER).then((result) => {
            seed = result
            createTablesApi(result.api, 1, 3, 4).then((created) => {
                tables = created
            })
        })
        cy.clearAllLocalStorage()
    })

    after(() => {
        seedTables(TABLES_OWNER)
    })

    function orderFromPage() {
        cy.get(`[aria-label="Agregar al carrito: ${TABLES_PRODUCTS.tacos.name}"]`).first().click()
        cy.get('[data-testid="table-cart-open"]').click()
        cy.get('[data-testid="table-cart-submit"]').click()
        cy.get('[data-testid="diner-order"]').should('have.length', 1)
    }

    it('se cambia a una mesa libre y llega a la página de la mesa nueva con sus pedidos', () => {
        const [from, to] = tables
        cy.visit(`/mesa/${from!.qrToken}`)
        orderFromPage()
        cy.get('[data-testid="diner-move-open"]').click()
        cy.get('[data-testid="diner-move-dialog"]').within(() => {
            cy.get('[data-testid="diner-move-party"]').should('have.text', '2')
            cy.get(`[data-testid="diner-move-option"][data-table-number="${to!.number}"]`)
                .should('have.attr', 'data-occupied', 'false')
                .click()
            cy.get('[data-testid="diner-move-confirm"]')
                .should('have.text', `Cambiarme a la mesa ${to!.number}`)
                .click()
        })
        cy.location('pathname').should('eq', `/mesa/${to!.qrToken}`)
        cy.get('[data-testid="diner-table-badge"]').should('contain.text', `Mesa ${to!.number}`)
        cy.get('[data-testid="diner-notice"]').should(
            'contain.text',
            `Ahora estás en la mesa ${to!.number}`,
        )
        cy.get('[data-testid="diner-order"]').should('have.length', 1)

        // Si vuelve al QR de la mesa que dejó, se le indica su mesa actual.
        cy.visit(`/mesa/${from!.qrToken}`)
        cy.get('[data-testid="diner-moved-away"]').should('contain.text', `mesa ${to!.number}`)
        cy.get('[data-testid="diner-go-to-table"]').click()
        cy.location('pathname').should('eq', `/mesa/${to!.qrToken}`)
    })

    it('a una mesa ocupada espera al mesero y, al aprobar, pasa a la mesa nueva solo', () => {
        const [from, to] = tables
        startDinerApi(seed.api, to!.qrToken).then((host) =>
            dinerOrderApi(seed.api, to!.qrToken, host, [
                { productId: seed.catalog.aguaId, quantity: 1 },
            ]),
        )
        cy.visit(`/mesa/${from!.qrToken}`)
        orderFromPage()
        cy.get('[data-testid="diner-move-open"]').click()
        cy.get(`[data-testid="diner-move-option"][data-table-number="${to!.number}"]`)
            .should('have.attr', 'data-occupied', 'true')
            .click()
        cy.get('[data-testid="diner-move-confirm"]')
            .should('have.text', `Pedir pasarme a la mesa ${to!.number}`)
            .click()
        cy.get('[data-testid="diner-move-request"]').should(
            'contain.text',
            `Esperando al mesero para pasarte a la mesa ${to!.number}`,
        )

        pendingRequestApi(seed.api, to!.id).then((request) =>
            cy.request('POST', `${seed.api}/businesses/tables/move-requests/${request.id}/approve`),
        )
        cy.location('pathname', { timeout: 15000 }).should('eq', `/mesa/${to!.qrToken}`)
        cy.get('[data-testid="diner-notice"]').should('contain.text', 'El mesero aprobó tu cambio')
    })

    it('el mesero aprueba desde el panel y la comanda muestra la mesa nueva', () => {
        const [from, to] = tables
        startDinerApi(seed.api, to!.qrToken).then((host) =>
            dinerOrderApi(seed.api, to!.qrToken, host, [
                { productId: seed.catalog.aguaId, quantity: 1 },
            ]),
        )
        startDinerApi(seed.api, from!.qrToken).then((diner) => {
            dinerOrderApi(seed.api, from!.qrToken, diner, [
                { productId: seed.catalog.tacosId, quantity: 1 },
            ]).then(({ body }) => {
                cy.request('POST', `${seed.api}/businesses/orders/${body.order.id}/approve`)
                dinerMoveApi(seed.api, from!.qrToken, diner, to!.number)

                loginAsTablesOwner()
                cy.visit('/dashboard/tables')
                cy.get(`[data-testid="table-card"][data-table-number="${to!.number}"]`)
                    .find('[data-testid="table-move-badge"]')
                    .should('be.visible')
                cy.visit(`/dashboard/tables/${to!.id}`)
                cy.get('[data-testid="table-move-request"]').should(
                    'contain.text',
                    `Un comensal de la mesa ${from!.number} quiere pasarse aquí`,
                )
                cy.get('[data-testid="table-move-approve"]').click()
                cy.contains('Cambio de mesa aprobado').should('be.visible')
                cy.get('[data-testid="table-move-request"]').should('not.exist')

                cy.visit('/dashboard/orders?vista=historial')
                cy.contains('article', `#${String(body.order.orderNumber).padStart(3, '0')}`)
                    .find('[data-cy="order-table"]')
                    .should('contain.text', `Mesa ${to!.number}`)
            })
        })
    })
})
