// Switch del menú público junto a "Copiar enlace", contra el backend real: apagado, los clientes
// ven el menú pero no pueden pedir; encendido, todo vuelve a la normalidad.

function loginAsSeed() {
    cy.env(['e2eSeedEmail', 'e2eSeedPassword']).then(({ e2eSeedEmail, e2eSeedPassword }) => {
        if (!e2eSeedEmail || !e2eSeedPassword)
            throw new Error('Ejecuta npm run e2e:seed antes de probar el switch del menú público.')
        cy.loginWithApi({ email: e2eSeedEmail, password: e2eSeedPassword })
    })
}

function setPublicMenu(enabled: boolean) {
    // Deja el negocio sembrado como estaba aunque el test falle a la mitad.
    cy.env(['backendUrl']).then(({ backendUrl }) => {
        cy.request({
            method: 'PUT',
            url: `${backendUrl}/api/v1/businesses/ordering-hours/public-menu`,
            body: { enabled },
            failOnStatusCode: false,
        })
    })
}

function toggle() {
    return cy.get('[data-testid="public-menu-toggle"]').filter(':visible')
}

describe('Switch del menú público', () => {
    beforeEach(() => {
        loginAsSeed()
        setPublicMenu(true)
    })

    afterEach(() => setPublicMenu(true))

    it('pausa los pedidos del menú público y los vuelve a activar', () => {
        cy.intercept('PUT', '**/businesses/ordering-hours/public-menu').as('setPublicMenu')
        cy.visit('/create-menu')

        toggle().should('have.attr', 'aria-checked', 'true').and('not.be.disabled')
        cy.contains('#public-menu-switch-label', 'Menú activo').should('be.visible')

        toggle().click()
        cy.wait('@setPublicMenu').then(({ request, response }) => {
            expect(request.body).to.deep.equal({ enabled: false })
            expect(response?.statusCode).to.eq(200)
            expect(response?.body.hours.publicMenuEnabled).to.eq(false)
        })
        toggle().should('have.attr', 'aria-checked', 'false')
        cy.contains('#public-menu-switch-label', 'Menú en pausa').should('be.visible')
        cy.get('#public-menu-paused-hint')
            .should('be.visible')
            .and('contain', 'no hacer pedidos hasta que lo vuelvas a activar')

        // Sigue en pausa al recargar: lo guarda el servidor.
        cy.reload()
        toggle().should('have.attr', 'aria-checked', 'false')

        // Lo que ve un cliente.
        cy.env(['e2eSeedSlug']).then(({ e2eSeedSlug }) => {
            cy.visit(`/${e2eSeedSlug}`)
        })
        cy.get('[data-testid="closed-restaurant"]')
            .should('be.visible')
            .and('contain', 'Por ahora no estamos recibiendo pedidos')

        cy.visit('/create-menu')
        toggle().click()
        cy.wait('@setPublicMenu').its('request.body').should('deep.equal', { enabled: true })
        toggle().should('have.attr', 'aria-checked', 'true')
        cy.get('#public-menu-paused-hint').should('not.exist')

        cy.env(['e2eSeedSlug']).then(({ e2eSeedSlug }) => {
            cy.visit(`/${e2eSeedSlug}`)
        })
        cy.get('body').should('not.contain', 'Por ahora no estamos recibiendo pedidos')
    })

    it('el switch cabe junto al texto en un celular', () => {
        cy.viewport(375, 812)
        cy.visit('/create-menu')
        toggle()
            .should('be.visible')
            .and(($button) => {
                const rect = $button[0].getBoundingClientRect()
                expect(rect.right).to.be.at.most(375)
                expect(rect.height).to.be.at.least(24)
            })
    })
})
