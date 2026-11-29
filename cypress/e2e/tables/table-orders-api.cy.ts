import {
    TABLES_OTHER_OWNER,
    TABLES_OWNER,
    TABLES_PRODUCTS,
    apiLogin,
    createTablesApi,
    dinerOrderApi,
    getTableApi,
    seedTables,
    seedTablesFull,
    startDinerApi,
    type ApiTable,
    type TablesSeed,
} from './tablesSupport'

// Pedidos por QR de mesa contra el backend local real: nacen por aceptar, no suman hasta que
// se aceptan, el rechazo guarda motivo, la cuenta solo se cierra resuelta, y nada cruza entre
// restaurantes. El comensal nunca se registra.

describe('Mesas · pedidos por QR (API)', () => {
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

    it('el comensal pide sin registrarse y el pedido espera al mesero sin sumar a la cuenta', () => {
        startDinerApi(seed.api, table.qrToken).then((diner) => {
            dinerOrderApi(seed.api, table.qrToken, diner, [
                { productId: seed.catalog.tacosId, quantity: 2 },
            ]).then((response) => {
                expect(response.status).to.eq(201)
                expect(response.body.order.status).to.eq('PENDING_APPROVAL')
            })
            getTableApi(seed.api, table.id).then((current) => {
                expect(current.session).to.include({
                    pendingApprovalCount: 1,
                    acceptedCount: 0,
                    acceptedTotal: 0,
                })
            })
            // No acepta datos de cliente: el pedido de mesa es anónimo.
            cy.request({
                method: 'POST',
                url: `${seed.api}/public/tables/${table.qrToken}/orders`,
                headers: { 'X-Diner-Session': diner },
                body: {
                    items: [{ productId: seed.catalog.tacosId, quantity: 1, optionIds: [] }],
                    customer: { name: 'Ana', phone: '6691234567' },
                },
                failOnStatusCode: false,
            })
                .its('status')
                .should('eq', 400)
        })
    })

    it('aceptar suma a la cuenta y rechazar guarda el motivo que ve el comensal', () => {
        startDinerApi(seed.api, table.qrToken).then((diner) => {
            dinerOrderApi(seed.api, table.qrToken, diner, [
                { productId: seed.catalog.tacosId, quantity: 1 },
            ]).then(({ body: accepted }) => {
                dinerOrderApi(seed.api, table.qrToken, diner, [
                    { productId: seed.catalog.aguaId, quantity: 3 },
                ]).then(({ body: rejected }) => {
                    cy.request('POST', `${seed.api}/businesses/orders/${accepted.order.id}/approve`)
                        .its('body.order.status')
                        .should('eq', 'PENDING')
                    cy.request(
                        'POST',
                        `${seed.api}/businesses/orders/${rejected.order.id}/reject`,
                        {
                            reason: 'Se terminó el agua',
                        },
                    )
                        .its('body.order.status')
                        .should('eq', 'REJECTED')
                    // Responder dos veces el mismo pedido no se permite.
                    cy.request({
                        method: 'POST',
                        url: `${seed.api}/businesses/orders/${accepted.order.id}/reject`,
                        body: {},
                        failOnStatusCode: false,
                    })
                        .its('status')
                        .should('eq', 409)

                    getTableApi(seed.api, table.id).then((current) => {
                        expect(current.session).to.include({
                            pendingApprovalCount: 0,
                            acceptedCount: 1,
                            acceptedTotal: TABLES_PRODUCTS.tacos.price,
                        })
                    })
                    cy.request({
                        url: `${seed.api}/public/tables/${table.qrToken}/orders`,
                        headers: { 'X-Diner-Session': diner },
                    }).then((response) => {
                        const orders = response.body.orders as Array<{
                            id: string
                            status: string
                            rejectedReason: string | null
                        }>
                        expect(orders.find((order) => order.id === rejected.order.id)).to.include({
                            status: 'REJECTED',
                            rejectedReason: 'Se terminó el agua',
                        })
                        expect(
                            orders.find((order) => order.id === accepted.order.id)?.status,
                        ).to.eq('PENDING')
                    })
                })
            })
        })
    })

    it('un pedido por aceptar no se puede mandar a cocina con el cambio de estado normal', () => {
        startDinerApi(seed.api, table.qrToken).then((diner) =>
            dinerOrderApi(seed.api, table.qrToken, diner, [
                { productId: seed.catalog.tacosId, quantity: 1 },
            ]).then(({ body }) => {
                cy.request({
                    method: 'PATCH',
                    url: `${seed.api}/businesses/orders/${body.order.id}/status`,
                    body: { status: 'PREPARING' },
                    failOnStatusCode: false,
                })
                    .its('status')
                    .should('eq', 409)
            }),
        )
    })

    it('el pedido del mesero para la mesa entra aceptado y la comanda lo lista por cuenta', () => {
        cy.request('POST', `${seed.api}/businesses/${seed.businessId}/orders/restaurant`, {
            items: [{ productId: seed.catalog.tacosId, quantity: 2 }],
            tableId: table.id,
        }).then((response) => {
            expect(response.body.order).to.include({ status: 'PENDING' })
            expect(response.body.order.table).to.include({ id: table.id, number: table.number })
        })
        getTableApi(seed.api, table.id).then((current) => {
            expect(current.session).to.include({ acceptedTotal: TABLES_PRODUCTS.tacos.price * 2 })
            cy.request(
                `${seed.api}/businesses/${seed.businessId}/orders?limit=100&tableSessionId=${current.session!.id}`,
            )
                .its('body.orders')
                .should('have.length', 1)
        })
    })

    it('cerrar la cuenta exige resolver pendientes y libera la mesa', () => {
        startDinerApi(seed.api, table.qrToken).then((diner) =>
            dinerOrderApi(seed.api, table.qrToken, diner, [
                { productId: seed.catalog.tacosId, quantity: 1 },
            ]).then(({ body }) => {
                const close = () =>
                    cy.request({
                        method: 'POST',
                        url: `${seed.api}/businesses/tables/${table.id}/session/close`,
                        failOnStatusCode: false,
                    })
                close().then((response) => {
                    expect(response.status).to.eq(409)
                    expect(response.body.error.code).to.eq('TABLE_SESSION_HAS_ACTIVE_ORDERS')
                })
                cy.request('POST', `${seed.api}/businesses/orders/${body.order.id}/reject`, {})
                close().its('status').should('eq', 204)
                getTableApi(seed.api, table.id).its('session').should('eq', null)
                // La sesión del comensal de esa cuenta ya no sirve; al reabrir obtiene otra.
                dinerOrderApi(
                    seed.api,
                    table.qrToken,
                    diner,
                    [{ productId: seed.catalog.tacosId, quantity: 1 }],
                    { failOnStatusCode: false },
                )
                    .its('status')
                    .should('eq', 401)
                startDinerApi(seed.api, table.qrToken, diner).should('not.eq', diner)
            }),
        )
    })

    it('el mismo envío con la misma llave crea un solo pedido', () => {
        startDinerApi(seed.api, table.qrToken).then((diner) => {
            const key = `e2e-idem-${Date.now()}-abcdef`
            const send = () =>
                dinerOrderApi(
                    seed.api,
                    table.qrToken,
                    diner,
                    [{ productId: seed.catalog.tacosId, quantity: 1 }],
                    { idempotencyKey: key },
                ).then((response) => response.body.order.id)
            send().then((first) => send().should('eq', first))
            getTableApi(seed.api, table.id).its('session.pendingApprovalCount').should('eq', 1)
        })
    })

    it('un QR inválido o regenerado no abre la mesa', () => {
        cy.request({
            method: 'POST',
            url: `${seed.api}/public/tables/${'A'.repeat(43)}/diner-session`,
            body: {},
            failOnStatusCode: false,
        }).then((response) => {
            expect(response.status).to.eq(404)
            expect(response.body.error.code).to.eq('TABLE_NOT_FOUND')
        })
        cy.request('POST', `${seed.api}/businesses/tables/${table.id}/qr`)
        cy.request({
            method: 'POST',
            url: `${seed.api}/public/tables/${table.qrToken}/diner-session`,
            body: {},
            failOnStatusCode: false,
        })
            .its('status')
            .should('eq', 404)
    })

    it('otro restaurante no acepta, rechaza ni ve los pedidos y mesas de este', () => {
        startDinerApi(seed.api, table.qrToken).then((diner) =>
            dinerOrderApi(seed.api, table.qrToken, diner, [
                { productId: seed.catalog.tacosId, quantity: 1 },
            ]).then(({ body }) => {
                seedTables(TABLES_OTHER_OWNER).then((otherApi) => {
                    ;['approve', 'reject'].forEach((action) =>
                        cy
                            .request({
                                method: 'POST',
                                url: `${otherApi}/businesses/orders/${body.order.id}/${action}`,
                                body: {},
                                failOnStatusCode: false,
                            })
                            .its('status')
                            .should('eq', 404),
                    )
                    cy.request({
                        url: `${otherApi}/businesses/tables/${table.id}`,
                        failOnStatusCode: false,
                    })
                        .its('status')
                        .should('eq', 404)
                    cy.request({
                        method: 'POST',
                        url: `${otherApi}/businesses/tables/${table.id}/session/close`,
                        failOnStatusCode: false,
                    })
                        .its('status')
                        .should('eq', 404)
                })
                apiLogin(TABLES_OWNER).then((api) =>
                    getTableApi(api, table.id).its('session.pendingApprovalCount').should('eq', 1),
                )
            }),
        )
    })
})
