import { acceptCustomerRequest, assertOrderAwaitingReview } from '../../support/orderRequests'
import {
    configureWhatsapp,
    createBusiness,
    createMenuAndCategory,
    createProduct,
    newAccountEmail,
    registerAndLogin,
    stubWhatsappWindow,
    uniqueSuffix,
    watchRealBackendRequests,
} from '../../support/realBackendFlow'

// Humo con backend real: el dueño crea su tarjeta de lealtad con los valores por defecto, un
// cliente hace un pedido, el dueño lo termina y le da el sello. El sello debe quedar guardado
// (1 de 8) también después de recargar. Se salta sin CYPRESS_TEST_REGISTER_PASSWORD.

describe('Humo · tarjeta de lealtad y sello', () => {
    it('crea la tarjeta y da un sello a un pedido terminado', function () {
        cy.env(['testRegisterEmail', 'testRegisterPassword']).then(function ({
            testRegisterEmail,
            testRegisterPassword,
        }) {
            if (!testRegisterPassword) {
                this.skip()
                return
            }
            const suffix = uniqueSuffix()
            const slug = `ly-${suffix}`
            const customer = `Sello ${suffix.slice(-4)}`

            watchRealBackendRequests()
            cy.intercept('PUT', '**/api/v1/businesses/loyalty/program').as('createProgram')
            cy.intercept('POST', '**/orders/*/stamp').as('stamp')
            registerAndLogin({
                email: newAccountEmail('loyalty', suffix, testRegisterEmail),
                password: testRegisterPassword,
            })
            createBusiness(slug)
            createMenuAndCategory({ menu: 'Menú lealtad', category: 'Platillos' })
            createProduct({ name: 'Café Lealtad', description: 'Café de olla.', price: 45 })
            configureWhatsapp()

            // Dueño: crea la tarjeta con los valores por defecto (8 sellos, sello manual).
            cy.visit('/create-menu')
            cy.get('#tarjeta-de-lealtad', { timeout: 15_000 }).scrollIntoView()
            cy.get('[data-cy="loyalty-empty"]').within(() => {
                cy.contains('button', 'Crear mi tarjeta').click()
            })
            cy.get('[data-cy="loyalty-save"]').should('be.enabled').click()
            cy.wait('@createProgram').its('response.statusCode').should('be.oneOf', [200, 201])
            cy.get('[data-cy="loyalty-empty"]').should('not.exist')

            // Cliente: pide un café.
            cy.visit(`/${slug}`)
            cy.contains('article', 'Café Lealtad', { timeout: 15_000 }).should('be.visible')
            stubWhatsappWindow()
            cy.contains('button', 'Agregar al carrito').click()
            cy.contains('button', 'Ver mi pedido').click()
            cy.get('#customer-name').clear().type(customer)
            cy.get('#customer-phone').clear().type('669-555-0147')
            cy.contains('[role="dialog"] button', 'Confirmar pedido').click()
            cy.wait('@createOrder').its('response.statusCode').should('be.oneOf', [200, 201])
            assertOrderAwaitingReview()
            acceptCustomerRequest(customer)

            // Dueño: termina el pedido y le da el sello.
            cy.visit('/dashboard/orders?vista=historial')
            cy.contains('article', customer, { timeout: 15_000 }).should('contain', 'Pendiente')
            cy.contains('article', customer).contains('button', 'Preparar').click()
            cy.wait('@updateOrderStatus').its('response.statusCode').should('be.oneOf', [200, 204])
            cy.contains('article', customer).contains('button', 'Marcar listo').click()
            cy.wait('@updateOrderStatus').its('response.statusCode').should('be.oneOf', [200, 204])
            cy.contains('article', customer)
                .find('[data-cy="order-loyalty-stamp"]')
                .should('contain', 'Dar sello')
                .click()
            cy.wait('@stamp').its('response.statusCode').should('eq', 201)
            cy.contains('article', customer)
                .find('[data-cy="order-loyalty-stamped"]')
                .should('have.text', 'Sello dado 1/8')

            // El sello persiste: tras recargar sigue en 1/8 y ya no se ofrece darlo otra vez.
            cy.reload()
            cy.contains('article', customer, { timeout: 15_000 })
                .find('[data-cy="order-loyalty-stamped"]')
                .should('have.text', 'Sello dado 1/8')
            cy.contains('article', customer)
                .find('[data-cy="order-loyalty-stamp"]')
                .should('not.exist')
        })
    })
})
