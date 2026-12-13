import { acceptCustomerRequest, assertOrderAwaitingReview } from '../../support/orderRequests'
import {
    createBusiness,
    createMenuAndCategory,
    createProduct,
    newAccountEmail,
    registerAndLogin,
    stubWhatsappWindow,
    uniqueSuffix,
    watchRealBackendRequests,
} from '../../support/realBackendFlow'

// Humo con backend real: un negocio sin número de WhatsApp no puede recibir pedidos. El cliente
// ve el aviso y no se crea ninguna orden; en sus primeros pasos el dueño empieza por el WhatsApp,
// lo guarda y a partir de ahí los pedidos entran. Se salta sin CYPRESS_TEST_REGISTER_PASSWORD.

function orderAsCustomer(customer: string) {
    stubWhatsappWindow()
    cy.contains('button', 'Agregar al carrito').click()
    cy.contains('button', 'Ver mi pedido').click()
    cy.get('#customer-name').clear().type(customer)
    cy.get('#customer-phone').clear().type('669-555-0145')
    cy.contains('[role="dialog"] button', 'Confirmar pedido').click()
}

describe('Humo · el negocio necesita WhatsApp para recibir pedidos', () => {
    it('bloquea pedidos sin número, guía a registrarlo y luego permite pedir', function () {
        cy.env(['testRegisterEmail', 'testRegisterPassword']).then(function ({
            testRegisterEmail,
            testRegisterPassword,
        }) {
            if (!testRegisterPassword) {
                this.skip()
                return
            }
            const suffix = uniqueSuffix()
            const slug = `wa-${suffix}`
            const customer = `Cliente Whats ${suffix.slice(-4)}`

            watchRealBackendRequests()
            registerAndLogin({
                email: newAccountEmail('whatsapp', suffix, testRegisterEmail),
                password: testRegisterPassword,
            })
            createBusiness(slug)
            createMenuAndCategory({ menu: 'Menú WhatsApp', category: 'Platillos' })
            createProduct({ name: 'Taco WhatsApp', description: 'Taco de prueba.', price: 40 })

            // Sin número: el cliente no puede pedir y no se crea ninguna orden.
            cy.visit(`/${slug}`)
            cy.contains('Taco WhatsApp', { timeout: 15_000 }).should('be.visible')
            orderAsCustomer(customer)
            cy.contains('Este negocio todavía no tiene un número de WhatsApp válido.').should(
                'be.visible',
            )
            cy.get('@createOrder.all').should('have.length', 0)

            // El dueño entra a sus primeros pasos: ya tiene productos, así que empieza por el
            // WhatsApp (lo que falta) y guarda el número ahí.
            cy.visit('/dashboard/primeros-pasos')
            cy.contains('h2', '¿A qué WhatsApp te llegan los pedidos?', { timeout: 15_000 }).should(
                'be.visible',
            )
            cy.intercept('PATCH', '**/api/v1/businesses/settings').as('saveBusinessSettings')
            cy.get('#business-whatsapp', { timeout: 15_000 })
                .should('be.visible')
                .type('6981119319')
            cy.contains('button', 'Guardar número').click()
            cy.wait('@saveBusinessSettings').its('response.statusCode').should('eq', 200)
            cy.contains('Número guardado correctamente.').should('be.visible')

            // Con número: el mismo cliente ya puede pedir y la orden llega al dashboard.
            cy.visit(`/${slug}`)
            cy.contains('Taco WhatsApp', { timeout: 15_000 }).should('be.visible')
            orderAsCustomer(customer)
            cy.wait('@createOrder').its('response.statusCode').should('be.oneOf', [200, 201])
            assertOrderAwaitingReview()
            acceptCustomerRequest(customer)

            cy.visit('/dashboard/orders?vista=historial')
            cy.contains('article', customer, { timeout: 15_000 }).should('contain', 'Pendiente')
            cy.get('article').should('have.length', 1)
        })
    })
})
