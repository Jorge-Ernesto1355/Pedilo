import {
    TABLES_OTHER_OWNER,
    TABLES_OWNER,
    apiLogin,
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

// Cambio de mesa del mesero: cuenta completa, unir cuentas y parcial, con aviso de capacidad
// y opción de forzar. Sin cuentas duplicadas ni huérfanas; la comanda muestra la mesa nueva.

function staffMoveApi(api: string, fromTableId: string, body: Record<string, unknown>) {
    return cy.request<{
        move?: { originClosed: boolean; orderIds: string[]; toTable: { number: number } }
        error?: { code: string; details?: Record<string, unknown> }
    }>({
        method: 'POST',
        url: `${api}/businesses/tables/${fromTableId}/move`,
        body: { partySize: 2, ...body },
        failOnStatusCode: false,
    })
}

function qrOrder(seed: TablesSeed, table: ApiTable, productId = seed.catalog.tacosId) {
    return startDinerApi(seed.api, table.qrToken).then((diner) =>
        dinerOrderApi(seed.api, table.qrToken, diner, [{ productId, quantity: 1 }]).then(
            (response) => response.body.order,
        ),
    )
}

describe('Mesas · cambio de mesa del mesero (API)', () => {
    let seed: TablesSeed
    let tables: ApiTable[]

    beforeEach(() => {
        seedTablesFull(TABLES_OWNER).then((result) => {
            seed = result
            createTablesApi(result.api, 1, 3, 4).then((created) => {
                tables = created
                createTablesApi(result.api, 4, 4, 2).then((small) => tables.push(small[0]!))
            })
        })
    })

    after(() => {
        seedTables(TABLES_OWNER)
    })

    it('cuenta completa a una mesa libre: la origen queda libre y no hay cuentas dobles', () => {
        const [from, to] = tables
        qrOrder(seed, from!).then((order) => {
            cy.request('POST', `${seed.api}/businesses/orders/${order.id}/approve`)
            staffMoveApi(seed.api, from!.id, { toTableId: to!.id, mode: 'FULL' }).then(
                (response) => {
                    expect(response.status).to.eq(200)
                    expect(response.body.move).to.deep.include({
                        originClosed: true,
                        orderIds: [order.id],
                    })
                },
            )
            getTableApi(seed.api, from!.id).its('session').should('eq', null)
            getTableApi(seed.api, to!.id).its('session.acceptedTotal').should('eq', 50)
            // Una mesa ocupada no recibe "cuenta completa": se unen.
            qrOrder(seed, tables[2]!)
            staffMoveApi(seed.api, to!.id, { toTableId: tables[2]!.id, mode: 'FULL' })
                .its('body.error.code')
                .should('eq', 'TABLE_NOT_FREE')
        })
    })

    it('unir cuentas suma todo en la mesa destino y cierra la origen', () => {
        const [from, to] = tables
        qrOrder(seed, from!)
        qrOrder(seed, to!, seed.catalog.aguaId)
        staffMoveApi(seed.api, from!.id, { toTableId: to!.id, mode: 'MERGE' })
            .its('status')
            .should('eq', 200)
        getTableApi(seed.api, from!.id).its('session').should('eq', null)
        getTableApi(seed.api, to!.id).its('session.pendingApprovalCount').should('eq', 2)
    })

    it('parcial: solo el pedido elegido cambia de mesa', () => {
        const [from, to] = tables
        qrOrder(seed, from!).then((stays) =>
            qrOrder(seed, from!, seed.catalog.aguaId).then((leaves) => {
                staffMoveApi(seed.api, from!.id, {
                    toTableId: to!.id,
                    mode: 'PARTIAL',
                    orderIds: [leaves.id],
                }).then((response) => {
                    expect(response.body.move).to.deep.include({
                        originClosed: false,
                        orderIds: [leaves.id],
                    })
                })
                getTableApi(seed.api, from!.id).its('session.pendingApprovalCount').should('eq', 1)
                getTableApi(seed.api, to!.id).its('session.pendingApprovalCount').should('eq', 1)
                cy.request(`${seed.api}/businesses/orders/${stays.id}`)
                    .its('body.order.table.number')
                    .should('eq', from!.number)
            }),
        )
    })

    it('avisa si la mesa destino no alcanza y solo mueve si se fuerza', () => {
        const [from] = tables
        const small = tables[3]!
        qrOrder(seed, from!)
        staffMoveApi(seed.api, from!.id, { toTableId: small.id, mode: 'FULL', partySize: 4 }).then(
            (response) => {
                expect(response.status).to.eq(409)
                expect(response.body.error).to.deep.include({
                    code: 'TABLE_CAPACITY_EXCEEDED',
                    details: { capacity: 2, partySize: 4 },
                })
            },
        )
        getTableApi(seed.api, from!.id).its('session').should('not.eq', null)
        staffMoveApi(seed.api, from!.id, {
            toTableId: small.id,
            mode: 'FULL',
            partySize: 4,
            force: true,
        })
            .its('status')
            .should('eq', 200)
    })

    it('otro restaurante no puede mover mesas de este', () => {
        const [from, to] = tables
        qrOrder(seed, from!)
        seedTables(TABLES_OTHER_OWNER).then((otherApi) =>
            staffMoveApi(otherApi, from!.id, { toTableId: to!.id, mode: 'FULL' })
                .its('status')
                .should('eq', 404),
        )
        apiLogin(TABLES_OWNER).then((api) =>
            getTableApi(api, from!.id).its('session').should('not.eq', null),
        )
    })
})

describe('Mesas · cambio de mesa del mesero (panel)', () => {
    let seed: TablesSeed
    let tables: ApiTable[]

    beforeEach(() => {
        seedTablesFull(TABLES_OWNER).then((result) => {
            seed = result
            createTablesApi(result.api, 1, 2, 4).then((created) => {
                tables = created
                createTablesApi(result.api, 3, 3, 2).then((small) => tables.push(small[0]!))
            })
        })
    })

    after(() => {
        seedTables(TABLES_OWNER)
    })

    it('mueve la cuenta completa y la comanda muestra la mesa nueva', () => {
        const [from, to] = tables
        qrOrder(seed, from!).then((order) => {
            cy.request('POST', `${seed.api}/businesses/orders/${order.id}/approve`)
            loginAsTablesOwner()
            cy.visit(`/dashboard/tables/${from!.id}`)
            cy.get('[data-testid="table-move-open"]').click()
            cy.get('[data-testid="staff-move-dialog"]').within(() => {
                cy.get(
                    `[data-testid="staff-move-target"][data-table-number="${to!.number}"]`,
                ).click()
                cy.contains('Toda la cuenta').should('be.visible')
                cy.get('[data-testid="staff-move-reason"]').type('Pidieron ventana')
                cy.get('[data-testid="staff-move-confirm"]')
                    .should('have.text', `Mover la cuenta a la mesa ${to!.number}`)
                    .click()
            })
            cy.location('pathname').should('eq', `/dashboard/tables/${to!.id}`)
            cy.get('[data-testid="table-detail-title"]').should('have.text', `Mesa ${to!.number}`)
            cy.get('[data-testid="table-detail-total"]').should('contain.text', '$50.00')

            cy.visit('/dashboard/orders?vista=historial')
            cy.contains('article', `#${String(order.orderNumber).padStart(3, '0')}`)
                .find('[data-cy="order-table"]')
                .should('contain.text', `Mesa ${to!.number}`)
        })
    })

    it('unir con una mesa ocupada pide confirmar y avisa la capacidad', () => {
        const [from] = tables
        const small = tables[2]!
        qrOrder(seed, from!)
        qrOrder(seed, small, seed.catalog.aguaId)
        loginAsTablesOwner()
        cy.visit(`/dashboard/tables/${from!.id}`)
        cy.get('[data-testid="table-move-open"]').click()
        cy.get('[data-testid="staff-move-dialog"]').within(() => {
            cy.get(`[data-testid="staff-move-target"][data-table-number="${small.number}"]`)
                .should('have.attr', 'data-occupied', 'true')
                .click()
            cy.contains('Unir las cuentas').should('be.visible')
            cy.get('[aria-label="Una persona más"]').click()
            cy.get('[data-testid="staff-move-capacity-warning"]').should(
                'contain.text',
                `La mesa ${small.number} es para 2 personas y se cambian 3`,
            )
            cy.get('[data-testid="staff-move-confirm"]').should('be.disabled')
            cy.get('[data-testid="staff-move-force"]').check()
            cy.get('[data-testid="staff-move-confirm"]')
                .should('have.text', `Unir con la cuenta de la mesa ${small.number}`)
                .click()
        })
        cy.location('pathname').should('eq', `/dashboard/tables/${small.id}`)
        cy.get('[data-testid="table-detail-pending"]').should('have.text', '2')
        getTableApi(seed.api, from!.id).its('session').should('eq', null)
    })

    it('mueve solo el pedido elegido y la mesa origen conserva lo demás', () => {
        const [from, to] = tables
        qrOrder(seed, from!).then(() =>
            qrOrder(seed, from!, seed.catalog.aguaId).then((leaves) => {
                loginAsTablesOwner()
                cy.visit(`/dashboard/tables/${from!.id}`)
                cy.get('[data-testid="table-detail-order"]').should('have.length', 2)
                cy.get('[data-testid="table-move-open"]').click()
                cy.get('[data-testid="staff-move-dialog"]').within(() => {
                    cy.get(
                        `[data-testid="staff-move-target"][data-table-number="${to!.number}"]`,
                    ).click()
                    cy.get('[data-testid="staff-move-mode-partial"]').check()
                    cy.get('[data-testid="staff-move-confirm"]').should('be.disabled')
                    cy.get(`[data-testid="staff-move-order"][data-order-id="${leaves.id}"]`).check()
                    cy.get('[data-testid="staff-move-confirm"]').click()
                })
                cy.contains('Se movieron 1 pedido').should('be.visible')
                cy.location('pathname').should('eq', `/dashboard/tables/${from!.id}`)
                cy.get('[data-testid="table-detail-order"]').should('have.length', 1)
                getTableApi(seed.api, to!.id).its('session.pendingApprovalCount').should('eq', 1)
            }),
        )
    })
})
