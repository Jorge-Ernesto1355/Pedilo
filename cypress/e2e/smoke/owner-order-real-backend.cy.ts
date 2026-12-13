import {
    configureWhatsapp,
    createBusiness,
    createMenuAndCategory,
    createProduct,
    newAccountEmail,
    registerAndLogin,
    uniqueSuffix,
    watchRealBackendRequests,
} from '../../support/realBackendFlow'

// Humo con backend real (sin respuestas simuladas): el dueño registra un pedido de mostrador
// desde el dashboard ("+ Nueva orden"), con cliente y notas, y lo lleva hasta "Lista".
// Complementa a `full-flow/new-user-order-lifecycle`, que cubre el pedido hecho por el cliente.
// Se salta si no hay contraseña de registro (CYPRESS_TEST_REGISTER_PASSWORD).

const drawer = '[role="dialog"][aria-labelledby="new-restaurant-order-title"]'

describe('Humo · pedido del dueño desde el dashboard', () => {
    it('crea una orden de mostrador con cliente y notas, y la completa', function () {
        cy.env(['testRegisterEmail', 'testRegisterPassword']).then(function ({
            testRegisterEmail,
            testRegisterPassword,
        }) {
            if (!testRegisterPassword) {
                this.skip()
                return
            }
            const suffix = uniqueSuffix()
            const customer = `Mostrador ${suffix.slice(-4)}`
            const notes = 'Sin cebolla, por favor'

            watchRealBackendRequests()
            cy.intercept('POST', '**/businesses/*/orders/restaurant').as('createRestaurantOrder')
            registerAndLogin({
                email: newAccountEmail('owner-order', suffix, testRegisterEmail),
                password: testRegisterPassword,
            })
            createBusiness(`ow-${suffix}`)
            createMenuAndCategory({ menu: 'Menú mostrador', category: 'Platillos' })
            createProduct({
                name: 'Hamburguesa Mostrador',
                description: 'Carne y queso.',
                price: 120,
            })
            configureWhatsapp()

            cy.visit('/dashboard/orders?vista=historial')
            cy.contains('h1', 'Pedidos').should('be.visible')
            cy.contains('button', '+ Nueva orden').should('be.visible').click()
            cy.get(drawer)
                .should('be.visible')
                .within(() => {
                    cy.contains('Hamburguesa Mostrador').should('be.visible')
                    cy.contains('button', 'Agregar al carrito').click()
                    cy.get(
                        'button[aria-label="Agregar una unidad de Hamburguesa Mostrador"]',
                    ).click()
                    cy.contains('2 productos').should('be.visible')
                    cy.contains('button', 'Continuar').click()
                })
            cy.get('input[role="combobox"][aria-controls="customer-suggestions"]').type(customer)
            cy.get('input[autocomplete="tel-national"]').type('6695550144')
            cy.get('textarea').type(notes)
            cy.contains('button', 'Crear orden').click()

            cy.wait('@createRestaurantOrder').then(({ request, response }) => {
                expect(response?.statusCode).to.be.oneOf([200, 201])
                expect(request.body.notes).to.eq(notes)
                expect(request.body.items[0].quantity).to.eq(2)
            })
            cy.get(drawer).should('not.exist')

            // La orden aparece pendiente con el total correcto (2 × $120).
            cy.contains('article', customer, { timeout: 15_000 })
                .should('contain', 'Pendiente')
                .and('contain', '$240.00')

            // Pendiente → En preparación → Lista.
            cy.contains('article', customer).contains('button', 'Preparar').click()
            cy.wait('@updateOrderStatus').its('response.statusCode').should('be.oneOf', [200, 204])
            cy.contains('article', customer).should('contain', 'En preparación')
            cy.contains('article', customer).contains('button', 'Marcar listo').click()
            cy.wait('@updateOrderStatus').its('response.statusCode').should('be.oneOf', [200, 204])
            cy.contains('article', customer).should('contain', 'Lista')

            // El detalle conserva producto, notas y cliente.
            cy.contains('article', customer).find('button').first().click()
            cy.get('[role="dialog"][aria-labelledby="order-detail-title"]', { timeout: 15_000 })
                .should('be.visible')
                .and('contain', customer)
                .and('contain', '2 × Hamburguesa Mostrador')
                .and('contain', notes)
        })
    })
})
