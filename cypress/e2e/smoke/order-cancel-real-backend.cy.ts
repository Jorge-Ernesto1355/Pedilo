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

// Humo con backend real: cancelar un pedido pendiente desde el dashboard. La cancelación debe
// persistir tras recargar, salir de la cola de trabajo y quedar en "Cancelados", sin poder
// avanzarse de nuevo. Se salta sin CYPRESS_TEST_REGISTER_PASSWORD.

describe('Humo · cancelar un pedido', () => {
    it('cancela un pedido pendiente y la cancelación persiste', function () {
        cy.env(['testRegisterEmail', 'testRegisterPassword']).then(function ({
            testRegisterEmail,
            testRegisterPassword,
        }) {
            if (!testRegisterPassword) {
                this.skip()
                return
            }
            const suffix = uniqueSuffix()
            const customer = `Cancelar ${suffix.slice(-4)}`

            watchRealBackendRequests()
            cy.intercept('POST', '**/businesses/*/orders/restaurant').as('createRestaurantOrder')
            registerAndLogin({
                email: newAccountEmail('cancel', suffix, testRegisterEmail),
                password: testRegisterPassword,
            })
            createBusiness(`cn-${suffix}`)
            createMenuAndCategory({ menu: 'Menú cancelar', category: 'Platillos' })
            createProduct({ name: 'Torta Cancelar', description: 'Torta de prueba.', price: 85 })
            configureWhatsapp()

            cy.visit('/dashboard/orders?vista=historial')
            cy.contains('button', '+ Nueva orden').should('be.visible').click()
            cy.get('[role="dialog"][aria-labelledby="new-restaurant-order-title"]')
                .should('be.visible')
                .within(() => {
                    cy.contains('button', 'Agregar al carrito').click()
                    cy.contains('button', 'Continuar').click()
                })
            cy.get('input[role="combobox"][aria-controls="customer-suggestions"]').type(customer)
            cy.contains('button', 'Crear orden').click()
            cy.wait('@createRestaurantOrder').its('response.statusCode').should('be.oneOf', [200, 201])

            cy.contains('article', customer, { timeout: 15_000 }).should('contain', 'Pendiente')
            cy.contains('article', customer)
                .find('button[aria-label^="Cancelar pedido #"]')
                .click()
            cy.wait('@updateOrderStatus').then(({ request, response }) => {
                expect(response?.statusCode).to.be.oneOf([200, 204])
                expect(request.body.status).to.eq('CANCELLED')
            })
            cy.contains('article', customer).should('contain', 'Cancelado')

            // Tras recargar sigue cancelado, ya no ofrece acciones y vive en "Cancelados".
            cy.reload()
            cy.contains('button', /^Cancelados/, { timeout: 15_000 }).click()
            cy.contains('article', customer, { timeout: 15_000 })
                .should('contain', 'Cancelado')
                .within(() => {
                    cy.contains('button', 'Preparar').should('not.exist')
                    cy.contains('button', 'Marcar listo').should('not.exist')
                    cy.get('button[aria-label^="Cancelar pedido #"]').should('not.exist')
                })
            cy.contains('button', /^Pendientes/).click()
            cy.contains('article', customer).should('not.exist')
        })
    })
})
