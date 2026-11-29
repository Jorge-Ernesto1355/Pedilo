import {
    TABLES_OWNER,
    card,
    createTablesApi,
    listTablesApi,
    loginAsTablesOwner,
    seedTables,
    type ApiTable,
} from './tablesSupport'

// QR por mesa: vista previa, descarga y regenerar (el token anterior deja de valer).

describe('Mesas · QR', () => {
    let original: ApiTable

    beforeEach(() => {
        seedTables(TABLES_OWNER)
            .then((api) => createTablesApi(api, 1, 1, 4))
            .then((tables) => {
                original = tables[0]!
            })
        loginAsTablesOwner()
        cy.visit('/dashboard/tables')
    })

    it('muestra el QR de la mesa con su número y capacidad', () => {
        card(1).find('[data-testid="table-qr-open"]').click()
        cy.get('[data-testid="table-qr-modal"]').within(() => {
            cy.contains('h2', 'QR de la mesa 1').should('be.visible')
            cy.get('[data-testid="table-qr-image"]')
                .should('be.visible')
                .and('have.attr', 'src')
                .and('match', /^data:image\/png;base64,/)
            cy.contains('4 personas').should('be.visible')
            cy.get('[data-testid="table-qr-download-png"]').should('not.be.disabled')
            cy.get('[data-testid="table-qr-download-svg"]').should('not.be.disabled')
        })
    })

    it('regenerar pide confirmación y cambia el token', () => {
        card(1).find('[data-testid="table-qr-open"]').click()
        cy.get('[data-testid="table-qr-image"]')
            .invoke('attr', 'src')
            .then((previousSrc) => {
                cy.get('[data-testid="table-qr-regenerate"]').click()
                cy.contains('dejará de funcionar de inmediato').should('be.visible')
                cy.get('[data-testid="table-qr-regenerate-confirm"]').click()
                cy.get('[data-testid="table-qr-regenerated"]').should('be.visible')
                cy.get('[data-testid="table-qr-image"]').should('not.have.attr', 'src', previousSrc)
            })

        seedTablesListAfterRotation()
    })

    function seedTablesListAfterRotation() {
        cy.env(['backendUrl']).then(({ backendUrl }) => {
            const api = `${String(backendUrl).replace(/\/$/, '')}/api/v1`
            listTablesApi(api).then((tables) => {
                expect(tables).to.have.length(1)
                expect(tables[0]!.qrToken).to.not.eq(original.qrToken)
                expect(tables[0]!.qrToken).to.match(/^[A-Za-z0-9_-]{43}$/)
                expect(tables[0]!.qrRotatedAt).to.be.a('string')
            })
        })
    }
})
