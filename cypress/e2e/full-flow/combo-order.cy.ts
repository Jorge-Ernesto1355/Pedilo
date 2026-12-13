import { acceptCustomerRequest, assertOrderAwaitingReview } from '../../support/orderRequests'
import {
    configureWhatsapp,
    createBusiness,
    createCombo,
    createMenuAndCategory,
    createProduct,
    newAccountEmail,
    registerAndLogin,
    stubWhatsappWindow,
    uniqueSuffix,
    watchRealBackendRequests,
} from '../../support/realBackendFlow'

// Flujo con backend real (sin respuestas simuladas), solo para local; ya no forma parte del humo de dev
// porque `full-flow/new-user-order-lifecycle` cubre lo mismo: crea productos y un combo con opciones,
// lo pide desde el menú público eligiendo una opción y lo ve en el dashboard.
// Se salta si no hay contraseña de registro (CYPRESS_TEST_REGISTER_PASSWORD).

const burger = { name: 'Hamburguesa Humo', description: 'Carne y queso.', price: 95 }
const fries = { name: 'Papas Humo', description: 'Papas gajo.', price: 35 }
const wings = { name: 'Alitas Humo', description: 'Alitas con salsa.', price: 70 }
const combo = {
    name: 'Combo Humo',
    description: 'Hamburguesa con acompañamiento a elegir.',
    price: 129,
}

const comboSpec = {
    ...combo,
    includedProduct: burger.name,
    optionProducts: [fries.name, wings.name],
    groupName: 'Acompañamiento',
}

describe('Flujo local · combo con opciones, pedido público y dashboard', () => {
    it('crea un combo, lo pide eligiendo una opción y lo muestra en la orden', function () {
        cy.env(['testRegisterEmail', 'testRegisterPassword']).then(function ({
            testRegisterEmail,
            testRegisterPassword,
        }) {
            if (!testRegisterPassword) {
                this.skip()
                return
            }
            const suffix = uniqueSuffix()
            const credentials = {
                email: newAccountEmail('combo', suffix, testRegisterEmail),
                password: testRegisterPassword,
            }
            const slug = `cb-${suffix}`
            const customer = `Cliente Combo ${suffix.slice(-4)}`

            watchRealBackendRequests()
            registerAndLogin(credentials)
            createBusiness(slug)
            createMenuAndCategory({ menu: 'Menú humo', category: 'Platillos' })
            createProduct(burger)
            createProduct(fries)
            createProduct(wings)
            configureWhatsapp()
            createCombo(comboSpec)
            cy.contains(combo.name).should('be.visible')
            cy.contains('COMBO').should('be.visible')

            // Cliente: abre el menú público, elige la opción y confirma el pedido.
            cy.visit(`/${slug}`)
            cy.contains(combo.name, { timeout: 15_000 }).should('be.visible')
            stubWhatsappWindow()
            cy.contains('article', combo.name).contains('button', 'Seleccionar opciones').click()
            cy.get('[role="dialog"][aria-labelledby="customize-title"]').within(() => {
                cy.contains('label', fries.name).click()
                cy.contains('button', 'Agregar al pedido').click()
            })
            cy.contains('button', 'Ver mi pedido').click()
            cy.get('#customer-name').clear().type(customer)
            cy.get('#customer-phone').clear().type('669-555-0143')
            cy.contains('[role="dialog"] button', 'Confirmar pedido').click()
            cy.wait('@createOrder').then(({ request, response }) => {
                expect(response?.statusCode).to.be.oneOf([200, 201])
                expect(request.body.items).to.have.length(1)
                expect(request.body.items[0].comboChoiceIds).to.have.length(1)
            })
            assertOrderAwaitingReview()
            acceptCustomerRequest(customer)

            // Dueño: la orden aparece en el dashboard con el combo y la opción elegida.
            cy.visit('/dashboard/orders?vista=historial')
            cy.contains('article', customer, { timeout: 15_000 }).should('contain', 'Pendiente')
            cy.contains('article', customer).find('button').first().click()
            cy.get('[role="dialog"][aria-labelledby="order-detail-title"]', { timeout: 15_000 })
                .should('be.visible')
                .and('contain', combo.name)
                .and('contain', fries.name)
        })
    })
})
