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

// Humo con backend real: marcar un producto como "No disponible" lo saca de la venta en el menú
// público (el cliente ya no puede agregarlo) y volver a activarlo lo devuelve. Es lo que usa
// el dueño cuando se le acaba algo. Se salta sin CYPRESS_TEST_REGISTER_PASSWORD.

const product = { name: 'Quesadilla Agotable', description: 'Con queso.', price: 55 }

describe('Humo · disponibilidad de productos', () => {
    it('un producto no disponible no se puede pedir y al reactivarlo vuelve', function () {
        cy.env(['testRegisterEmail', 'testRegisterPassword']).then(function ({
            testRegisterEmail,
            testRegisterPassword,
        }) {
            if (!testRegisterPassword) {
                this.skip()
                return
            }
            const suffix = uniqueSuffix()
            const slug = `av-${suffix}`

            watchRealBackendRequests()
            cy.intercept('PATCH', '**/businesses/products/*/status').as('updateProductStatus')
            registerAndLogin({
                email: newAccountEmail('availability', suffix, testRegisterEmail),
                password: testRegisterPassword,
            })
            createBusiness(slug)
            createMenuAndCategory({ menu: 'Menú disponibilidad', category: 'Platillos' })
            createProduct(product)
            configureWhatsapp()

            cy.visit(`/${slug}`)
            cy.contains('article', product.name, { timeout: 15_000 })
                .contains('button', 'Agregar al carrito')
                .should('be.visible')

            // Dueño: lo marca como no disponible.
            cy.visit('/create-menu')
            cy.contains('button', 'Menú disponibilidad', { timeout: 15_000 }).click()
            cy.contains(product.name).should('be.visible')
            cy.contains('button', 'Disponible').click()
            cy.wait('@updateProductStatus').its('response.statusCode').should('be.oneOf', [200, 204])
            cy.contains('button', 'No disponible').should('be.visible')

            // Cliente: ya no puede agregarlo.
            cy.visit(`/${slug}`)
            cy.contains('Menú disponibilidad', { timeout: 15_000 }).should('be.visible')
            cy.contains('button', 'Agregar al carrito').should('not.exist')

            // Dueño: lo reactiva y vuelve a poder pedirse.
            cy.visit('/create-menu')
            cy.contains('button', 'Menú disponibilidad', { timeout: 15_000 }).click()
            cy.contains('button', 'No disponible').click()
            cy.wait('@updateProductStatus').its('response.statusCode').should('be.oneOf', [200, 204])
            cy.contains('button', 'Disponible').should('be.visible')
            cy.visit(`/${slug}`)
            cy.contains('article', product.name, { timeout: 15_000 })
                .contains('button', 'Agregar al carrito')
                .should('be.visible')
        })
    })
})
