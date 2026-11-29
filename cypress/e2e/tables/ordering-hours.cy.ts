import {
    TABLES_OTHER_OWNER,
    TABLES_OWNER,
    alwaysOpenWeek,
    apiLogin,
    loginAsTablesOwner,
    seedTables,
    seedTablesFull,
    type TablesSeed,
} from './tablesSupport'

// Ajustes → Horario para pedidos por QR: turnos por día (incluso nocturnos), varios turnos,
// días cerrados, minutos antes del cierre, "Cerrar ahora" y reabrir. Backend local real.

type HoursResponse = {
    hours: {
        week: Record<string, Array<{ open: string; close: string }>> | null
        lastOrderMinutes: number
        manualClosed: boolean
        status: { acceptingOrders: boolean; reason: string }
        message: string | null
    }
}

function getHours(api: string) {
    return cy
        .request<HoursResponse>(`${api}/businesses/ordering-hours`)
        .then((response) => response.body.hours)
}

function openPanel() {
    loginAsTablesOwner()
    cy.visit('/create-menu')
    cy.get('[data-cy="ordering-hours"]', { timeout: 20000 }).scrollIntoView().should('be.visible')
}

function day(key: string) {
    return cy.get(`[data-cy="ordering-hours-day"][data-day="${key}"]`)
}

describe('Mesas · horario para pedidos (Ajustes)', () => {
    let seed: TablesSeed

    beforeEach(() => {
        seedTablesFull(TABLES_OWNER).then((result) => {
            seed = result
        })
    })

    after(() => {
        seedTables(TABLES_OWNER)
    })

    it('guarda varios turnos, un turno nocturno y un día cerrado', () => {
        openPanel()
        day('mon').within(() => {
            cy.get('[data-cy="ordering-hours-shift"]').should('have.length', 2)
            cy.get('[aria-label="Quitar turno de Lunes"]').last().click()
            cy.get('[data-cy="ordering-hours-open"]').clear().type('09:00')
            cy.get('[data-cy="ordering-hours-close-time"]').clear().type('15:00')
            cy.get('[data-cy="ordering-hours-add-shift"]').click()
            cy.get('[data-cy="ordering-hours-open"]').last().clear().type('18:00')
            cy.get('[data-cy="ordering-hours-close-time"]').last().clear().type('02:00')
            cy.get('[data-cy="ordering-hours-overnight"]').should(
                'have.text',
                'cierra al día siguiente',
            )
        })
        day('sun').find('[data-cy="ordering-hours-day-open"]').uncheck()
        day('sun').should('contain.text', 'Cerrado')
        cy.get('[data-cy="ordering-hours-last-order"]').clear().type('15')
        cy.get('[data-cy="ordering-hours-save"]').click()
        cy.get('[data-cy="ordering-hours-saved"]').should('have.text', 'Horario guardado.')

        getHours(seed.api).then((hours) => {
            expect(hours.week?.mon).to.deep.eq([
                { open: '09:00', close: '15:00' },
                { open: '18:00', close: '02:00' },
            ])
            expect(hours.week?.sun).to.deep.eq([])
            expect(hours.lastOrderMinutes).to.eq(15)
        })
        cy.reload()
        cy.get('[data-cy="ordering-hours"]', { timeout: 20000 }).scrollIntoView()
        day('mon').find('[data-cy="ordering-hours-shift"]').should('have.length', 2)
        day('sun').should('contain.text', 'Cerrado')
    })

    it('no guarda turnos que se enciman', () => {
        let puts = 0
        cy.intercept('PUT', '**/api/v1/businesses/ordering-hours', () => {
            puts += 1
        })
        openPanel()
        day('tue').within(() => {
            cy.get('[data-cy="ordering-hours-open"]').last().clear().type('10:00')
        })
        cy.get('[data-cy="ordering-hours-save"]').click()
        cy.get('[data-cy="ordering-hours-error"]').should(
            'have.text',
            'Martes: los turnos se enciman.',
        )
        cy.wrap(null).should(() => expect(puts).to.eq(0))
    })

    it('"Cerrar ahora" deja de aceptar pedidos al instante y "Reabrir ahora" los reactiva', () => {
        openPanel()
        cy.get('[data-cy="ordering-hours-status"]').should('have.text', 'Recibiendo pedidos')
        cy.get('[data-cy="ordering-hours-close"]').click()
        cy.get('[data-cy="ordering-hours-close-confirm"]').click()
        cy.get('[data-cy="ordering-hours-status"]').should('have.text', 'Cerrado manualmente')
        cy.get('[data-cy="ordering-hours-status-line"]').should('contain.text', 'Cerrado.')
        getHours(seed.api).should((hours) => {
            expect(hours.manualClosed).to.eq(true)
            expect(hours.status).to.deep.include({
                acceptingOrders: false,
                reason: 'MANUAL_CLOSED',
            })
        })
        cy.get('[data-cy="ordering-hours-reopen"]').click()
        cy.get('[data-cy="ordering-hours-status"]').should('have.text', 'Recibiendo pedidos')
        getHours(seed.api).its('status.acceptingOrders').should('eq', true)
    })

    it('el servidor valida el horario y cada restaurante solo ve el suyo', () => {
        const week = { ...alwaysOpenWeek(), fri: [{ open: '10:00', close: '10:00' }] }
        cy.request({
            method: 'PUT',
            url: `${seed.api}/businesses/ordering-hours`,
            body: { week, lastOrderMinutes: 0 },
            failOnStatusCode: false,
        }).then((response) => {
            expect(response.status).to.eq(400)
            expect(response.body.error.code).to.eq('ORDERING_HOURS_INVALID')
        })
        cy.request({
            method: 'PUT',
            url: `${seed.api}/businesses/ordering-hours`,
            body: { week: alwaysOpenWeek(), lastOrderMinutes: 500 },
            failOnStatusCode: false,
        })
            .its('status')
            .should('eq', 400)
        cy.request('POST', `${seed.api}/businesses/ordering-hours/close-now`)
        seedTables(TABLES_OTHER_OWNER).then((otherApi) =>
            getHours(otherApi).its('manualClosed').should('eq', false),
        )
        apiLogin(TABLES_OWNER).then((api) => getHours(api).its('manualClosed').should('eq', true))
    })
})
