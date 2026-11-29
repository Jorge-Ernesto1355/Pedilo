import {
    TABLES_OTHER_OWNER,
    TABLES_OWNER,
    apiLogin,
    createTablesApi,
    listTablesApi,
    seedTables,
    type ApiTable,
} from './tablesSupport'

// API de mesas: validación en el servidor y aislamiento entre restaurantes.

describe('Mesas · API', () => {
    it('exige sesión', () => {
        cy.clearCookies()
        cy.env(['backendUrl']).then(({ backendUrl }) => {
            cy.request({
                url: `${String(backendUrl).replace(/\/$/, '')}/api/v1/businesses/tables`,
                failOnStatusCode: false,
            })
                .its('status')
                .should('eq', 401)
        })
    })

    it('la capacidad es obligatoria y va de 1 a 20', () => {
        seedTables(TABLES_OWNER).then((api) => {
            const post = (body: object) =>
                cy.request({
                    method: 'POST',
                    url: `${api}/businesses/tables`,
                    body,
                    failOnStatusCode: false,
                })
            post({ number: 1 }).its('status').should('eq', 400)
            post({ number: 1, capacity: 0 }).its('status').should('eq', 400)
            post({ number: 1, capacity: 21 }).its('status').should('eq', 400)
            post({ number: 1, capacity: 2.5 }).its('status').should('eq', 400)
            post({ number: 1, capacity: 4, businessId: 'otro' }).its('status').should('eq', 400)
            post({ number: 1, capacity: 4 }).then((response) => {
                expect(response.status).to.eq(201)
                expect(response.body.table).to.include({ number: 1, capacity: 4 })
            })
            cy.request({
                method: 'PATCH',
                url: `${api}/businesses/tables/does-not-exist`,
                body: { capacity: 3 },
                failOnStatusCode: false,
            })
                .its('status')
                .should('eq', 404)
            seedTables(TABLES_OWNER)
        })
    })

    it('máximo 20 mesas por lote y 50 mesas activas', () => {
        seedTables(TABLES_OWNER).then((api) => {
            const batch = (from: number, to: number) =>
                cy.request({
                    method: 'POST',
                    url: `${api}/businesses/tables/batch`,
                    body: { from, to, capacity: 4 },
                    failOnStatusCode: false,
                })
            batch(1, 21).its('status').should('eq', 400)
            batch(1, 20).its('status').should('eq', 201)
            batch(21, 40).its('status').should('eq', 201)
            // Quedan 10 lugares: un lote de 11 no cabe y no crea ninguna.
            batch(41, 51).then((response) => {
                expect(response.status).to.eq(409)
                expect(response.body.error.code).to.eq('TABLE_LIMIT_REACHED')
            })
            batch(41, 50).its('status').should('eq', 201)
            cy.request({
                method: 'POST',
                url: `${api}/businesses/tables`,
                body: { number: 51, capacity: 4 },
                failOnStatusCode: false,
            }).then((response) => {
                expect(response.status).to.eq(409)
                expect(response.body.error.message).to.eq('Puedes tener hasta 50 mesas.')
            })
            listTablesApi(api).should('have.length', 50)
            seedTables(TABLES_OWNER)
        })
    })

    it('un restaurante no ve ni modifica las mesas de otro', () => {
        let foreign: ApiTable
        seedTables(TABLES_OWNER)
            .then((api) => createTablesApi(api, 1, 1, 4))
            .then((tables) => {
                foreign = tables[0]!
            })

        seedTables(TABLES_OTHER_OWNER).then((api) => {
            listTablesApi(api).should('have.length', 0)
            const attempt = (method: 'PATCH' | 'DELETE' | 'POST', path: string, body?: object) =>
                cy
                    .request({
                        method,
                        url: `${api}/businesses/tables/${foreign.id}${path}`,
                        body,
                        failOnStatusCode: false,
                    })
                    .then((response) => {
                        expect(response.status).to.eq(404)
                        expect(JSON.stringify(response.body)).to.not.contain(foreign.qrToken)
                    })
            attempt('PATCH', '', { capacity: 20 })
            attempt('POST', '/qr')
            attempt('DELETE', '')
            // Puede usar el mismo número: la numeración es por restaurante.
            createTablesApi(api, 1, 1, 2).should('have.length', 1)
            seedTables(TABLES_OTHER_OWNER)
        })

        apiLogin(TABLES_OWNER).then((api) =>
            listTablesApi(api).then((tables) => {
                expect(tables).to.have.length(1)
                expect(tables[0]).to.include({
                    id: foreign.id,
                    capacity: 4,
                    qrToken: foreign.qrToken,
                })
            }),
        )
        seedTables(TABLES_OWNER)
    })
})
