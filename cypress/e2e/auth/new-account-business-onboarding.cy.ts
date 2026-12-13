import { setBusinessTime } from '../../support/businessHours'
const uniqueSuffix = () => `${Date.now()}${Cypress._.random(100, 999)}`

describe('Auth · acceso condicionado a negocio', () => {
    it('registra e inicia sesión, bloquea el dashboard sin negocio y lo habilita al crearlo sin recargar', () => {
        const suffix = uniqueSuffix()
        const email = `cypress-onboarding-${suffix}@example.test`
        const password = 'Strong-pass-123'
        const businessName = `Negocio ${suffix}`

        cy.visit('/auth/register')
        cy.get('[data-testid="register-name"]').type('Cypress Onboarding Owner')
        cy.get('[data-testid="register-email"]').type(email)
        cy.get('[data-testid="register-password"]').type(password)
        cy.get('[data-testid="register-confirm-password"]').type(password)
        cy.get('[data-testid="register-legal"]').check()
        cy.get('[data-testid="register-submit"]').click()

        cy.location('pathname', { timeout: 15_000 }).should('eq', '/auth/login')
        cy.get('[data-testid="login-email"]').type(email)
        cy.get('[data-testid="login-password"]').type(password)
        cy.get('[data-testid="login-submit"]').click()
        cy.location('pathname', { timeout: 15_000 }).should('eq', '/create-menu')
        cy.location('search').should('eq', '')

        // Una sesión autenticada sin negocio debe conservar el perfil predeterminado.
        cy.get('button[aria-label="Abrir menú de Tu negocio"]')
            .should('be.visible')
            .and('contain', 'Tu negocio')
        cy.get('button[aria-label="Abrir menú de Tu negocio"] span[aria-hidden="true"]')
            .should('be.visible')
            .and('contain', 'TN')

        // Intentar entrar al editor de menú sin negocio no debe habilitar el catálogo.
        cy.visit('/create-menu')
        cy.contains('h1', 'Cuéntanos sobre tu negocio.').should('be.visible')
        cy.contains('button', 'Agregar categoría').should('not.exist')
        cy.contains('button', 'Agregar producto').should('not.exist')
        cy.get('a[href="/dashboard"]').should('be.visible')

        // El dashboard requiere negocio y devuelve al flujo de configuración sin crear uno.
        cy.visit('/dashboard')
        cy.location('pathname', { timeout: 15_000 }).should('eq', '/create-menu')
        cy.location('search').should('include', 'notice=business-required')
        cy.contains('h1', 'Cuéntanos sobre tu negocio.').should('be.visible')

        cy.intercept('GET', 'https://nominatim.openstreetmap.org/search**', { body: [] })
        cy.intercept('POST', '**/api/v1/businesses').as('createBusiness')
        cy.get('#businessName').clear().type(businessName)
        cy.get('#slug').clear().type(`negocio-${suffix}`)
        cy.get('#location').clear().type('Culiacán, Sinaloa')
        cy.get('#description').clear().type('Negocio creado durante la prueba de onboarding.')
        setBusinessTime('open', '10:00')
        setBusinessTime('close', '20:00')
        cy.get('#business-logo').selectFile('public/logoPediloSinfondo.png', { force: true })
        cy.get('#business-cover').selectFile(
            'app/home/components/Gemini_Generated_Image_4tokpo4tokpo4tok-2.jpg',
            { force: true },
        )
        // Las imágenes se revisan antes de aceptarlas: crear solo cuando ya se ven.
        cy.get('img[alt="Vista previa del logo"]').should('exist')
        cy.get('img[alt="Vista previa de la portada"]').should('exist')
        cy.contains('button', 'Crear mi negocio').click()

        // El negocio creado ya trae las imágenes subidas. (Un GET /businesses/mine en vuelo
        // desde antes del clic todavía respondería sin negocio, por eso no se usa aquí.)
        cy.wait('@createBusiness').then(({ request, response }) => {
            expect(response?.statusCode).to.be.oneOf([200, 201])
            expect(request.headers['content-type']).to.include('multipart/form-data')
            const business = response?.body?.business
            expect(business).to.be.an('object')
            expect(business?.logoUrl).to.be.a('string').and.not.be.empty
            expect(business?.coverUrl).to.be.a('string').and.not.be.empty
        })
        // El asistente confirma la creación y continúa solo con los primeros pasos.
        cy.get('aside[aria-label="Guía para crear tu negocio"] [role="status"]', {
            timeout: 15_000,
        }).should('contain', `«${businessName}» ya está en Pedilo`)
        cy.location('pathname', { timeout: 15_000 }).should('eq', '/dashboard/primeros-pasos')
        cy.contains('h1', `¡«${businessName}» ya está en Pedilo!`).should('be.visible')
        cy.contains('h2', '¿A qué WhatsApp te llegan los pedidos?').should('be.visible')

        // El navbar debe reflejar el negocio en el estado actual, sin reload.
        cy.get(`button[aria-label="Abrir menú de ${businessName}"]`, { timeout: 15_000 })
            .should('be.visible')
            .and('contain', businessName)
        cy.get(`button[aria-label="Abrir menú de ${businessName}"] span[aria-hidden="true"]`)
            .should('have.css', 'background-image')
            .and('not.equal', 'none')

        // La navegación al dashboard funciona con el estado actualizado, sin recargar la página.
        cy.contains('nav[aria-label="Navegación principal"] a', 'Resumen').click()
        cy.location('pathname', { timeout: 15_000 }).should('eq', '/dashboard')
        cy.get('[aria-label="Resumen del negocio"]', { timeout: 15_000 }).should('be.visible')
        // Mientras falte configurar, el resumen lleva de vuelta a los primeros pasos.
        cy.get('section[aria-labelledby="setup-progress-title"]')
            .should('contain', 'Agrega el WhatsApp donde recibirás los pedidos')
            .find('a[href="/dashboard/primeros-pasos"]')
            .should('be.visible')
        cy.get(`button[aria-label="Abrir menú de ${businessName}"] span[aria-hidden="true"]`)
            .should('have.css', 'background-image')
            .and('not.equal', 'none')

        cy.reload()
        cy.location('pathname', { timeout: 15_000 }).should('eq', '/dashboard')
        cy.get(`button[aria-label="Abrir menú de ${businessName}"] span[aria-hidden="true"]`, {
            timeout: 15_000,
        })
            .should('have.css', 'background-image')
            .and('not.equal', 'none')
    })
})

export {}
