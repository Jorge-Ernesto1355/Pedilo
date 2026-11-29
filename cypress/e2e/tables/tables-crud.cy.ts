import {
    TABLES_OWNER,
    card,
    createTablesApi,
    listTablesApi,
    loginAsTablesOwner,
    seedTables,
} from './tablesSupport'

// Panel /dashboard/tables contra el backend local real: crear (una y en lote), capacidad,
// edición, números repetidos y eliminación.

describe('Mesas · alta, capacidad y edición', () => {
    beforeEach(() => {
        seedTables(TABLES_OWNER)
    })

    it('sin mesas muestra los pasos y crea varias con la capacidad elegida', () => {
        loginAsTablesOwner()
        cy.visit('/dashboard/tables')
        cy.get('[data-testid="tables-empty"]').should('be.visible')

        cy.get('[data-testid="tables-batch-open"]').first().click()
        cy.get('[data-testid="tables-batch-modal"]').within(() => {
            cy.get('[data-testid="tables-batch-from"]').should('have.value', '1').clear().type('1')
            cy.get('[data-testid="tables-batch-to"]').clear().type('3')
            cy.get('[data-testid="table-capacity-input"]').should('have.value', '4')
            cy.get('[aria-label="Una persona más"]').click().click()
            cy.get('[data-testid="table-capacity-input"]').should('have.value', '6')
            cy.get('[data-testid="tables-batch-submit"]')
                .should('contain.text', 'Crear 3 mesas')
                .click()
        })

        cy.get('[data-testid="tables-notice"]').should('contain.text', '3 mesas agregadas')
        cy.get('[data-testid="table-card"]').should('have.length', 3)
        card(2).find('[data-testid="table-capacity"]').should('have.text', '6 personas')
        cy.get('[data-testid="tables-summary"]').should(
            'have.text',
            '3 mesas · 18 lugares en total',
        )
    })

    it('agrega una mesa sugiriendo el siguiente número y la capacidad se guarda', () => {
        seedTables(TABLES_OWNER).then((api) => createTablesApi(api, 1, 2, 4))
        loginAsTablesOwner()
        cy.visit('/dashboard/tables')

        cy.get('[data-testid="table-create-open"]').click()
        cy.get('[data-testid="table-form-modal"]').within(() => {
            cy.get('[data-testid="table-number-input"]').should('have.value', '3')
            cy.get('[data-testid="table-capacity-input"]').clear().type('2')
            cy.get('[data-testid="table-form-submit"]').click()
        })
        card(3).find('[data-testid="table-capacity"]').should('have.text', '2 personas')

        cy.reload()
        card(3).find('[data-testid="table-capacity"]').should('have.text', '2 personas')
        cy.get('[data-testid="tables-summary"]').should(
            'have.text',
            '3 mesas · 10 lugares en total',
        )
    })

    it('edita la capacidad y el número de una mesa', () => {
        seedTables(TABLES_OWNER).then((api) => createTablesApi(api, 1, 2, 4))
        loginAsTablesOwner()
        cy.visit('/dashboard/tables')

        card(1).find('[data-testid="table-edit-open"]').click()
        cy.get('[data-testid="table-form-modal"]').within(() => {
            cy.get('[data-testid="table-number-input"]').clear().type('10')
            cy.get('[data-testid="table-capacity-input"]').clear().type('8')
            cy.get('[data-testid="table-form-submit"]').click()
        })
        cy.get('[data-testid="tables-notice"]').should('contain.text', 'Mesa 10 actualizada')
        card(10).find('[data-testid="table-capacity"]').should('have.text', '8 personas')
        card(1).should('not.exist')
        // La lista sigue ordenada por número.
        cy.get('[data-testid="table-card"]').last().should('have.attr', 'data-table-number', '10')

        seedTables(TABLES_OWNER)
    })

    it('rechaza números repetidos sin crear mesas a medias', () => {
        seedTables(TABLES_OWNER).then((api) => createTablesApi(api, 2, 2, 4))
        loginAsTablesOwner()
        cy.visit('/dashboard/tables')

        cy.get('[data-testid="table-create-open"]').click()
        cy.get('[data-testid="table-number-input"]').clear().type('2')
        cy.get('[data-testid="table-form-submit"]').click()
        cy.get('[data-testid="table-form-error"]').should('contain.text', 'Ya tienes una mesa 2')
        cy.get('[data-testid="table-form-modal"]').find('button[aria-label="Cerrar"]').click()

        cy.get('[data-testid="tables-batch-open"]').click()
        cy.get('[data-testid="tables-batch-from"]').clear().type('1')
        cy.get('[data-testid="tables-batch-to"]').clear().type('3')
        cy.get('[data-testid="tables-batch-submit"]').click()
        cy.get('[data-testid="tables-batch-error"]').should('contain.text', 'Ya tienes una mesa 2')
        cy.get('[data-testid="table-card"]').should('have.length', 1)
    })

    it('valida la capacidad antes de enviar (obligatoria, de 1 a 20)', () => {
        loginAsTablesOwner()
        cy.visit('/dashboard/tables')
        let posts = 0
        cy.intercept('POST', '**/api/v1/businesses/tables', () => {
            posts += 1
        })

        cy.get('[data-testid="table-create-open"]').first().click()
        cy.get('[data-testid="table-capacity-input"]').clear()
        cy.get('[data-testid="table-form-submit"]').click()
        cy.get('[data-testid="table-capacity-input"]').should('have.attr', 'aria-invalid', 'true')
        cy.get('[data-testid="table-capacity-input"]').type('21')
        cy.get('[data-testid="table-form-submit"]').click()
        cy.get('[data-testid="table-capacity-input"]').should('have.attr', 'aria-invalid', 'true')
        cy.wrap(null).should(() => expect(posts).to.eq(0))
    })

    it('con 50 mesas desactiva agregar y lo explica', () => {
        seedTables(TABLES_OWNER).then((api) => {
            createTablesApi(api, 1, 20, 4)
            createTablesApi(api, 21, 40, 4)
            createTablesApi(api, 41, 50, 4)
        })
        loginAsTablesOwner()
        cy.visit('/dashboard/tables')
        cy.get('[data-testid="table-card"]').should('have.length', 50)
        cy.get('[data-testid="tables-limit-reached"]').should(
            'contain.text',
            'Llegaste al máximo de 50 mesas',
        )
        cy.get('[data-testid="table-create-open"]').should('be.disabled')
        cy.get('[data-testid="tables-batch-open"]').should('be.disabled')

        card(50).find('[data-testid="table-delete-open"]').click()
        cy.get('[data-testid="table-delete-confirm"]').click()
        cy.get('[data-testid="tables-limit-reached"]').should('not.exist')
        cy.get('[data-testid="tables-batch-open"]').should('not.be.disabled').click()
        // Solo cabe una mesa más: el lote sugerido es de 1.
        cy.get('[data-testid="tables-batch-submit"]').should('contain.text', 'Crear 1 mesa')
        seedTables(TABLES_OWNER)
    })

    it('elimina una mesa y su número queda libre', () => {
        seedTables(TABLES_OWNER).then((api) => createTablesApi(api, 1, 2, 4))
        loginAsTablesOwner()
        cy.visit('/dashboard/tables')

        card(2).find('[data-testid="table-delete-open"]').click()
        cy.get('[data-testid="table-delete-confirm"]').click()
        cy.get('[data-testid="tables-notice"]').should('contain.text', 'Mesa 2 eliminada')
        card(2).should('not.exist')

        cy.get('[data-testid="table-create-open"]').click()
        cy.get('[data-testid="table-number-input"]').should('have.value', '2')
        cy.get('[data-testid="table-form-submit"]').click()
        card(2).should('exist')
        seedTables(TABLES_OWNER).then((api) => listTablesApi(api).should('have.length', 0))
    })
})
