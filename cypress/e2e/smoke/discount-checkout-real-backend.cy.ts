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

// Humo con backend real: un descuento creado por el dueño aparece en el menú público y en el
// checkout con el precio rebajado, y el pedido se cobra con ese precio. Es dinero: si el
// descuento no llega al checkout el cliente paga de más (o el negocio de menos).
// Se salta sin CYPRESS_TEST_REGISTER_PASSWORD.

const product = { name: 'Pizza Descuento', description: 'Pizza grande.', price: 200 }

describe('Humo · descuento visible en el checkout', () => {
    it('crea un descuento del 10 % y el cliente lo ve y lo paga en el pedido', function () {
        cy.env(['testRegisterEmail', 'testRegisterPassword']).then(function ({
            testRegisterEmail,
            testRegisterPassword,
        }) {
            if (!testRegisterPassword) {
                this.skip()
                return
            }
            const suffix = uniqueSuffix()
            const slug = `ds-${suffix}`
            const customer = `Descuento ${suffix.slice(-4)}`

            watchRealBackendRequests()
            cy.intercept('POST', '**/api/v1/businesses/*/discounts').as('createDiscount')
            registerAndLogin({
                email: newAccountEmail('discount', suffix, testRegisterEmail),
                password: testRegisterPassword,
            })
            createBusiness(slug)
            createMenuAndCategory({ menu: 'Menú descuento', category: 'Platillos' })
            createProduct(product)
            configureWhatsapp()

            // Sin descuento el cliente ve el precio completo.
            cy.visit(`/${slug}`)
            cy.contains('article', product.name, { timeout: 15_000 })
                .should('contain', '$200.00')
                .and('not.contain', 'de descuento')

            // Dueño: descuento de 10 % sobre todo el menú.
            cy.visit('/create-menu')
            cy.get('[data-cy="create-discount"]', { timeout: 15_000 }).scrollIntoView().click()
            cy.get('[data-cy="discount-create-dialog"]').within(() => {
                cy.get('[data-cy="discount-name"]').type('Promo Humo')
                cy.get('[data-cy="discount-value"]').clear().type('10')
                cy.contains('label', 'Menú descuento').find('input[type="checkbox"]').check()
                cy.get('[data-cy="save-discount"]').click()
            })
            cy.wait('@createDiscount').its('response.statusCode').should('be.oneOf', [200, 201])
            cy.contains('Descuento creado correctamente.').should('be.visible')

            // Cliente: el menú muestra el precio rebajado junto al original.
            cy.visit(`/${slug}`)
            cy.contains('article', product.name, { timeout: 15_000 })
                .should('contain', '$180.00')
                .and('contain', '$200.00')

            // Checkout: el resumen y la línea del pedido usan el precio con descuento.
            stubWhatsappWindow()
            cy.contains('article', product.name)
                .find('button[aria-label^="Agregar al carrito"]')
                .click()
            cy.contains('button', 'Ver mi pedido').click()
            cy.get('[role="dialog"][aria-labelledby="order-title"]')
                .should('be.visible')
                .within(() => {
                    cy.get('#customer-name').clear().type(customer)
                    cy.get('#customer-phone').clear().type('669-555-0146')
                    cy.contains('$180.00 c/u').should('be.visible')
                })
            cy.get('[data-cy="checkout-summary"]')
                .should('be.visible')
                .and('contain', '$180.00')
            cy.contains('[role="dialog"] button', 'Confirmar pedido').click()
            cy.wait('@createOrder').then(({ request, response }) => {
                expect(response?.statusCode).to.be.oneOf([200, 201])
                expect(request.body.expectedSubtotal).to.eq(180)
                expect(response?.body.order.total).to.eq(180)
            })

            // El pedido del menú público espera a que el restaurante lo acepte.
            assertOrderAwaitingReview()
            acceptCustomerRequest(customer)

            // Dueño: la orden quedó cobrada con el precio rebajado.
            cy.visit('/dashboard/orders?vista=historial')
            cy.contains('article', customer, { timeout: 15_000 })
                .should('contain', 'Pendiente')
                .and('contain', '$180.00')
        })
    })
})
