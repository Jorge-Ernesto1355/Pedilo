import {
    TABLES_OTHER_OWNER,
    TABLES_OWNER,
    TABLES_PRODUCTS,
    apiLogin,
    createTablesApi,
    loginAsTablesOwner,
    seedTables,
    seedTablesFull,
    type ApiTable,
    type TablesSeed,
} from './tablesSupport'

// "Resumen del día" de cada mesa: cuántas veces se ocupó, cuánto se cobró y, de cada cuenta,
// de qué hora a qué hora. Las horas reales no se pueden fijar aquí (las cuentas se abren "ahora"):
// lo exacto por hora, medianoche y zona horaria lo cubren las pruebas de integración del backend.

const TIME = /\d{1,2}:\d{2}/

function addTableOrder(seed: TablesSeed, table: ApiTable, productId: string, quantity = 1) {
    return cy
        .request<{ order: { id: string } }>(
            'POST',
            `${seed.api}/businesses/${seed.businessId}/orders/restaurant`,
            { items: [{ productId, quantity, optionIds: [] }], tableId: table.id },
        )
        .its('body.order.id')
}

function setStatus(seed: TablesSeed, orderId: string, status: string) {
    cy.request('PATCH', `${seed.api}/businesses/orders/${orderId}/status`, { status })
}

function closeAccount(seed: TablesSeed, table: ApiTable) {
    cy.request('POST', `${seed.api}/businesses/tables/${table.id}/session/close`)
}

/** Una cuenta cobrada: pedido listo y cuenta cerrada. */
function chargedAccount(seed: TablesSeed, table: ApiTable, productId: string, quantity = 1) {
    addTableOrder(seed, table, productId, quantity).then((orderId) => {
        setStatus(seed, orderId, 'PREPARING')
        setStatus(seed, orderId, 'READY')
    })
    closeAccount(seed, table)
}

describe('Mesas · resumen del día', () => {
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

    it('una mesa sin uso hoy muestra ceros, en la cuadrícula y en su detalle', () => {
        loginAsTablesOwner()
        cy.visit('/dashboard/tables')
        cy.get(`[data-testid="table-card"][data-table-number="${table.number}"]`).within(() => {
            cy.get('[data-testid="table-today-count"]').should('have.text', '0 veces')
            cy.get('[data-testid="table-today-revenue"]').should('have.text', '$0.00')
        })
        cy.visit(`/dashboard/tables/${table.id}`)
        // El resumen empieza plegado: se abre para revisar el detalle.
        cy.get('[data-testid="table-day-toggle"]').click()
        cy.get('[data-testid="table-day-summary"]').within(() => {
            cy.get('[data-testid="table-day-label"]').should('contain.text', 'Hoy')
            cy.get('[data-testid="table-day-count"]').should('have.text', '0')
            cy.get('[data-testid="table-day-revenue"]').should('have.text', '$0.00')
            cy.get('[data-testid="table-day-empty"]').should(
                'contain.text',
                'todavía no se ha ocupado hoy',
            )
            cy.get('[data-testid="table-day-account"]').should('not.exist')
        })
    })

    it('cuenta las veces ocupada, suma lo cobrado y lista la hora de cada cuenta', () => {
        // Dos cuentas ya cobradas (100 y 20) y una tercera todavía abierta (50).
        chargedAccount(seed, table, seed.catalog.tacosId, 2)
        chargedAccount(seed, table, seed.catalog.aguaId)
        addTableOrder(seed, table, seed.catalog.tacosId)

        loginAsTablesOwner()
        cy.visit('/dashboard/tables')
        cy.get(`[data-testid="table-card"][data-table-number="${table.number}"]`).within(() => {
            cy.get('[data-testid="table-today-count"]').should('have.text', '3 veces')
            // Solo lo cobrado: la cuenta abierta todavía no es dinero ganado.
            cy.get('[data-testid="table-today-revenue"]').should(
                'have.text',
                `$${TABLES_PRODUCTS.tacos.price * 2 + TABLES_PRODUCTS.agua.price}.00`,
            )
        })

        cy.visit(`/dashboard/tables/${table.id}`)
        // El resumen empieza plegado: se abre para revisar el detalle.
        cy.get('[data-testid="table-day-toggle"]').click()
        cy.get('[data-testid="table-day-summary"]').within(() => {
            cy.get('[data-testid="table-day-count"]').should('have.text', '3')
            cy.get('[data-testid="table-day-revenue"]').should('have.text', '$120.00')
            cy.get('[data-testid="table-day-open-total"]').should('have.text', '$50.00')

            cy.get('[data-testid="table-day-account"]').should('have.length', 3)
            // Cada cuenta, de la más temprana a la última, con su hora de apertura y de cierre.
            cy.get('[data-testid="table-day-account"]')
                .eq(0)
                .should('have.attr', 'data-account-open', 'false')
                .within(() => {
                    cy.get('[data-testid="table-day-account-range"]')
                        .invoke('text')
                        .should('match', new RegExp(`${TIME.source}.*→.*${TIME.source}`))
                    cy.get('[data-testid="table-day-account-open"]').should('not.exist')
                    cy.get('[data-testid="table-day-account-total"]').should('have.text', '$100.00')
                    cy.contains('ocupada').should('be.visible')
                    cy.contains('Cerró').should('be.visible')
                })
            cy.get('[data-testid="table-day-account"]')
                .eq(1)
                .find('[data-testid="table-day-account-total"]')
                .should('have.text', '$20.00')
            // La abierta no tiene hora de cierre: dice "Abierta".
            cy.get('[data-testid="table-day-account"]')
                .eq(2)
                .should('have.attr', 'data-account-open', 'true')
                .within(() => {
                    cy.get('[data-testid="table-day-account-open"]').should('have.text', 'Abierta')
                    cy.contains('Sigue ocupada').should('be.visible')
                })
        })
    })

    it('al cobrar la cuenta abierta desde el detalle, el resumen se actualiza', () => {
        addTableOrder(seed, table, seed.catalog.tacosId, 3).then((orderId) => {
            setStatus(seed, orderId, 'PREPARING')
            setStatus(seed, orderId, 'READY')
        })
        loginAsTablesOwner()
        cy.visit(`/dashboard/tables/${table.id}`)
        // El resumen empieza plegado: se abre para revisar el detalle.
        cy.get('[data-testid="table-day-toggle"]').click()
        cy.get('[data-testid="table-day-revenue"]').should('have.text', '$0.00')
        cy.get('[data-testid="table-day-open-total"]').should('have.text', '$150.00')

        cy.get('[data-testid="table-close-open"]').click()
        cy.get('[data-testid="table-close-confirm"]').click()
        cy.get('[data-testid="table-detail-free"]').should('be.visible')

        cy.get('[data-testid="table-day-revenue"]').should('have.text', '$150.00')
        cy.get('[data-testid="table-day-open-total"]').should('not.exist')
        cy.get('[data-testid="table-day-account-open"]').should('not.exist')
        cy.get('[data-testid="table-day-account-range"]')
            .invoke('text')
            .should('match', new RegExp(`${TIME.source}.*→.*${TIME.source}`))
    })

    it('las flechas cambian de día; hoy no tiene "siguiente"', () => {
        chargedAccount(seed, table, seed.catalog.tacosId)
        loginAsTablesOwner()
        cy.visit(`/dashboard/tables/${table.id}`)
        // El resumen empieza plegado: se abre para revisar el detalle.
        cy.get('[data-testid="table-day-toggle"]').click()
        cy.get('[data-testid="table-day-count"]').should('have.text', '1')
        cy.get('[data-testid="table-day-next"]').should('be.disabled')

        cy.get('[data-testid="table-day-prev"]').click()
        cy.get('[data-testid="table-day-label"]').should('not.contain.text', 'Hoy')
        // Una mesa nueva no se ocupó ayer.
        cy.get('[data-testid="table-day-count"]').should('have.text', '0')
        cy.get('[data-testid="table-day-empty"]').should('contain.text', 'no se ocupó este día')
        cy.get('[data-testid="table-day-next"]').should('not.be.disabled').click()

        cy.get('[data-testid="table-day-label"]').should('contain.text', 'Hoy')
        cy.get('[data-testid="table-day-count"]').should('have.text', '1')
        cy.get('[data-testid="table-day-next"]').should('be.disabled')
    })

    it('API: fecha futura o mal escrita se rechaza y otro restaurante no ve la mesa', () => {
        const get = (query: string) =>
            cy.request({
                url: `${seed.api}/businesses/tables/${table.id}/day-summary${query}`,
                failOnStatusCode: false,
            })
        get('').then((response) => {
            expect(response.status).to.eq(200)
            expect(response.body.summary).to.include({ isToday: true, accountsCount: 0 })
            expect(response.body.summary.date).to.match(/^\d{4}-\d{2}-\d{2}$/)
        })
        get('?date=2999-01-01').then((response) => {
            expect(response.status).to.eq(400)
            expect(response.body.error.code).to.eq('TABLE_DAY_INVALID')
        })
        get('?date=2026-02-30').its('status').should('eq', 400)
        get('?date=hoy').its('status').should('eq', 400)
        get('?date=2026-01-01&otra=1').its('status').should('eq', 400)

        apiLogin(TABLES_OTHER_OWNER).then((api) =>
            cy
                .request({
                    url: `${api}/businesses/tables/${table.id}/day-summary`,
                    failOnStatusCode: false,
                })
                .its('status')
                .should('eq', 404),
        )
    })

    it('en el celular el resumen cabe sin scroll horizontal', () => {
        cy.viewport(375, 740)
        chargedAccount(seed, table, seed.catalog.tacosId, 2)
        addTableOrder(seed, table, seed.catalog.aguaId)
        loginAsTablesOwner()
        cy.visit(`/dashboard/tables/${table.id}`)
        // El resumen empieza plegado: se abre para revisar el detalle.
        cy.get('[data-testid="table-day-toggle"]').click()
        cy.get('[data-testid="table-day-summary"]').scrollIntoView().should('be.visible')
        cy.get('[data-testid="table-day-account"]').should('have.length', 2)
        cy.get('[data-testid="table-day-prev"]').should('be.visible')
        cy.document().then((doc) => {
            expect(doc.documentElement.scrollWidth, 'sin scroll horizontal').to.be.at.most(375)
        })
    })
})
