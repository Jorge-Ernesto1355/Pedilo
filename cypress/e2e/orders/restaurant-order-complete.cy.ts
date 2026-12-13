import { stubOrderCatalog } from './orderCatalogSupport'

const product = {
    id: 'product-restaurant-order-complete',
    name: 'Hamburguesa E2E',
    categoryId: 'category-restaurant-order-complete',
    description: 'Producto de prueba para nueva orden',
    price: 95,
    imageUrl: null,
    imageBlurUrl: null,
    isAvailable: true,
    active: true,
    sortOrder: 1,
    optionGroups: [],
}

const menuResponse = [
    {
        id: 'menu-restaurant-order-complete',
        name: 'Comidas E2E',
        description: null,
        isActive: true,
        categories: [
            {
                id: 'category-restaurant-order-complete',
                menuId: 'menu-restaurant-order-complete',
                name: 'Hamburguesas E2E',
                description: null,
                isActive: true,
                sortOrder: 1,
                products: [product],
            },
        ],
    },
]

function installOrderFlowApi() {
    cy.intercept('GET', '**/businesses/settings', {
        statusCode: 200,
        body: {
            id: 'settings-restaurant-order-complete',
            businessId: 'business-restaurant-order-complete',
            currency: 'MXN',
            phone: null,
            whatsapp: null,
            address: null,
            timezone: 'America/Mazatlan',
        },
    })

    stubOrderCatalog(menuResponse)

    cy.intercept('GET', '**/businesses/*/orders*', {
        statusCode: 200,
        body: { orders: [], page: 1, limit: 20, total: 0 },
    }).as('orders')
}

describe('Flujo completo de nueva orden desde el dashboard', () => {
    it('inicia sesión, abre Pedidos y crea una orden desde el dashboard', () => {
        cy.login()
        cy.location('pathname').should('eq', '/dashboard')

        cy.then(installOrderFlowApi)
        cy.visit('/dashboard/orders?vista=historial')
        cy.wait('@orders')
        cy.contains('h1', 'Pedidos').should('be.visible')

        cy.contains('button', '+ Nueva orden').should('be.visible').click()
        cy.get('[role="dialog"][aria-labelledby="new-restaurant-order-title"]')
            .should('be.visible')
            .within(() => {
                cy.contains('Hamburguesa E2E').should('be.visible')
                cy.contains('Hamburguesas E2E').should('be.visible')
                cy.contains('button', 'Agregar al carrito').click()
                cy.contains('1 producto').should('be.visible')
                cy.get('button[aria-label="Agregar una unidad de Hamburguesa E2E"]').click()
                cy.contains('2 productos').should('be.visible')
                cy.contains('button', 'Continuar').click()
            })

        cy.get('[role="dialog"][aria-labelledby="new-restaurant-order-title"]')
            .should('contain', 'Datos del cliente')
            .and('contain', 'Todos son opcionales.')
        cy.contains('label', 'Nombre').should('be.visible')
        cy.contains('Para identificar la orden').should('be.visible')
        cy.contains('label', 'Teléfono').should('be.visible')
        cy.contains('Para contactarlo si hace falta').should('be.visible')
        cy.contains('label', 'Notas').should('be.visible')
        cy.contains('Indicaciones para el equipo').should('be.visible')

        cy.get('input[role="combobox"][aria-controls="customer-suggestions"]').type('Juan E2E')
        cy.get('input[autocomplete="tel-national"]').type('6681234567')
        cy.get('textarea').type('Sin cebolla')

        cy.intercept('POST', '**/businesses/*/orders/restaurant', (request) => {
            expect(request.body).to.deep.equal({
                customerName: 'Juan E2E',
                customerPhone: '6681234567',
                notes: 'Sin cebolla',
                fulfillmentType: 'DINE_IN',
                items: [
                    {
                        productId: product.id,
                        quantity: 2,
                        optionIds: [],
                    },
                ],
            })
            expect(request.body).not.to.have.any.keys(
                'price',
                'subtotal',
                'total',
                'source',
                'status',
                'businessId',
            )
            request.reply({
                delay: 1000,
                statusCode: 201,
                body: {
                    order: {
                        id: 'order-restaurant-order-complete',
                        orderNumber: 1,
                        businessId: 'business-restaurant-order-complete',
                        customerId: null,
                        status: 'PENDING',
                        source: 'RESTAURANT',
                        subtotal: 190,
                        total: 190,
                        customerName: 'Juan E2E',
                        customerPhone: '6681234567',
                        notes: 'Sin cebolla',
                        items: [],
                        statusHistory: [],
                    },
                },
            })
        }).as('createRestaurantOrder')

        cy.contains('button', 'Crear orden').click()
        cy.get('[role="dialog"][aria-labelledby="new-restaurant-order-title"]').should('not.exist')
        cy.contains('article', 'Nueva orden').should('be.visible')
        cy.wait('@createRestaurantOrder')
    })
})
