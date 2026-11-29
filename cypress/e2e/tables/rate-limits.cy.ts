import {
    TABLES_OWNER,
    createTablesApi,
    dinerCallApi,
    dinerOrderApi,
    seedTables,
    seedTablesFull,
    startDinerApi,
    type ApiTable,
    type TablesSeed,
} from './tablesSupport'

// Limitador persistente por capas (PostgreSQL) de los endpoints públicos de mesa: 429
// RATE_LIMITED con Retry-After, bloqueo por comensal sin afectar a los demás y bloqueo por
// rechazos acumulados. Las capas de IP no se prueban aquí: bloquearían localhost para el resto
// de la suite (cubiertas en las pruebas del backend).

describe('Mesas · límites anti-abuso (API)', () => {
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

    it('el comensal que insiste recibe 429 con Retry-After; otro comensal de la mesa no', () => {
        startDinerApi(seed.api, table.qrToken).then((diner) => {
            // 6 avisos por comensal en 10 min (el 1.º crea la llamada; los demás no la duplican).
            for (let index = 0; index < 6; index += 1)
                dinerCallApi(seed.api, table.qrToken, diner, 'WAITER')
            dinerCallApi(seed.api, table.qrToken, diner, 'WAITER', false).then((response) => {
                expect(response.status).to.eq(429)
                expect(response.headers['retry-after']).to.eq('300')
                expect(response.body.error).to.deep.include({
                    code: 'RATE_LIMITED',
                    message: 'Demasiados intentos. Espera un momento y vuelve a intentarlo.',
                })
                expect(response.body.error?.details?.retryAfterSeconds).to.eq(300)
            })
            // Sigue bloqueado (el bloqueo vive en la base, no en memoria).
            dinerCallApi(seed.api, table.qrToken, diner, 'BILL', false).then((response) => {
                expect(response.status).to.eq(429)
                expect(Number(response.headers['retry-after'])).to.be.within(290, 300)
            })
            // Solo se bloqueó ese comensal: puede ver sus pedidos y otro comensal puede llamar.
            cy.request({
                url: `${seed.api}/public/tables/${table.qrToken}/orders`,
                headers: { 'X-Diner-Session': diner },
            })
                .its('status')
                .should('eq', 200)
            startDinerApi(seed.api, table.qrToken).then((other) =>
                dinerCallApi(seed.api, table.qrToken, other, 'BILL')
                    .its('status')
                    .should('eq', 201),
            )
        })
    })

    it('3 pedidos rechazados por el mesero bloquean al comensal para pedir', () => {
        startDinerApi(seed.api, table.qrToken).then((diner) => {
            const order = (failOnStatusCode = true) =>
                dinerOrderApi(
                    seed.api,
                    table.qrToken,
                    diner,
                    [{ productId: seed.catalog.tacosId, quantity: 1 }],
                    { failOnStatusCode },
                )
            for (let index = 0; index < 3; index += 1)
                order().then((response) =>
                    cy.request(
                        'POST',
                        `${seed.api}/businesses/orders/${response.body.order.id}/reject`,
                        { reason: 'Pedido de prueba' },
                    ),
                )
            order(false).then((response) => {
                expect(response.status).to.eq(429)
                expect(response.body.error?.code).to.eq('RATE_LIMITED')
                expect(response.headers['retry-after']).to.eq('300')
            })
            // Otro comensal de la misma mesa sí puede pedir.
            startDinerApi(seed.api, table.qrToken).then((other) =>
                dinerOrderApi(seed.api, table.qrToken, other, [
                    { productId: seed.catalog.tacosId, quantity: 1 },
                ])
                    .its('body.order.status')
                    .should('eq', 'PENDING_APPROVAL'),
            )
        })
    })
})
