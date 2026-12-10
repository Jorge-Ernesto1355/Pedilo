import { stubOrderCatalog } from './orderCatalogSupport'

type RestaurantOrderStatus = 'PENDING' | 'PREPARING' | 'READY' | 'CANCELLED'

const product = {
    id: 'product-restaurant-order-burger',
    businessId: 'business-restaurant-order-e2e',
    categoryId: 'category-restaurant-order-food',
    name: 'Hamburguesa de la casa',
    description: 'Con papas',
    price: 120,
    imageUrl: null,
    sortOrder: 1,
    isAvailable: true,
    optionGroups: [],
}

const catalog = {
    business: {
        id: 'business-restaurant-order-e2e',
        name: 'Restaurante E2E',
        slug: 'restaurante-order-e2e',
        description: null,
        logoUrl: null,
        logoBlurUrl: null,
        coverUrl: null,
        coverBlurUrl: null,
        ubication: null,
        ubicationMaps: null,
        businessSchedule: null,
    },
    menus: [
        {
            id: 'menu-restaurant-order-food',
            businessId: 'business-restaurant-order-e2e',
            name: 'Comidas',
            description: null,
            isActive: true,
            categories: [
                {
                    id: 'category-restaurant-order-food',
                    businessId: 'business-restaurant-order-e2e',
                    menuId: 'menu-restaurant-order-food',
                    name: 'Hamburguesas',
                    description: null,
                    sortOrder: 1,
                    isActive: true,
                    products: [product],
                },
            ],
        },
    ],
}

function installRestaurantOrderApi() {
    cy.intercept('GET', '**/businesses/settings', {
        statusCode: 200,
        body: {
            id: 'settings-restaurant-order-e2e',
            businessId: 'business-restaurant-order-e2e',
            currency: 'MXN',
            timezone: 'America/Mazatlan',
        },
    })
    cy.intercept('GET', '**/businesses/*/orders*', {
        body: { orders: [], page: 1, limit: 20, total: 0 },
    }).as('orders')
    cy.intercept('GET', '**/businesses/mine', {
        body: { business: { slug: 'restaurante-order-e2e' } },
    }).as('mineBusiness')
    // «Nueva orden» pide su catálogo en una sola petición (misma caché que el menú público).
    stubOrderCatalog(catalog.menus, { alias: 'restaurantCatalog' })
}

describe('Nueva orden desde el dashboard', () => {
    beforeEach(() => {
        cy.login()
        cy.then(installRestaurantOrderApi)
    })

    // Las simulaciones de cada prueba se registran antes de visitar: el catálogo se precarga en
    // segundo plano poco después de entrar.
    function visitOrders() {
        cy.visit('/dashboard/orders?vista=historial')
        cy.wait('@orders')
    }

    it('abre el flujo, agrega un producto y permite continuar sin datos de cliente', () => {
        visitOrders()
        cy.contains('button', '+ Nueva orden').click()
        cy.contains('[role="dialog"]', 'Nueva orden').should('be.visible')
        cy.wait('@restaurantCatalog')
        cy.contains('Hamburguesa de la casa').should('be.visible')
        cy.contains('button', 'Agregar al carrito').click()
        cy.contains('[role="dialog"]', 'Tu orden').should('contain', '1 producto')
        cy.contains('button', 'Continuar').click()
        cy.contains('h3', 'Datos del cliente').should('be.visible')
        cy.get('button').contains('Crear orden').should('be.enabled')
    })

    it('envía solamente el contrato de restaurante y muestra el total del backend', () => {
        cy.intercept('POST', '**/businesses/*/orders/restaurant', (request) => {
            expect(request.headers['idempotency-key']).to.match(/^[A-Za-z0-9_-]{16,128}$/)
            expect(request.body).to.deep.equal({
                customerName: 'Juan',
                customerPhone: '6681234567',
                notes: 'Sin cebolla',
                // «¿Cómo lo recibe?» empieza en «Comer aquí».
                fulfillmentType: 'DINE_IN',
                items: [
                    {
                        productId: product.id,
                        quantity: 2,
                        optionIds: [],
                    },
                ],
            })
            request.reply({
                delay: 1000,
                statusCode: 201,
                body: {
                    order: {
                        id: 'order-restaurant-order-e2e-31',
                        orderNumber: 31,
                        status: 'PENDING' satisfies RestaurantOrderStatus,
                        source: 'RESTAURANT',
                        subtotal: 240,
                        total: 240,
                        customerId: null,
                        customerName: 'Juan',
                        customerPhone: '668-123-4567',
                        notes: 'Sin cebolla',
                        items: [],
                        statusHistory: [],
                    },
                },
            })
        }).as('createRestaurantOrder')

        visitOrders()
        cy.contains('button', '+ Nueva orden').click()
        cy.wait('@restaurantCatalog')
        cy.contains('button', 'Agregar al carrito').click()
        cy.get('button[aria-label="Agregar una unidad de Hamburguesa de la casa"]').click()
        cy.contains('button', 'Continuar').click()
        cy.get('input').filter('[role="combobox"][aria-controls="customer-suggestions"]').type('Juan')
        cy.get('input').filter('[autocomplete="tel-national"]').type('6681234567')
        cy.get('textarea').type('Sin cebolla')
        cy.contains('button', 'Crear orden').click()
        cy.get('[role="dialog"][aria-labelledby="new-restaurant-order-title"]').should('not.exist')
        cy.contains('article', 'Nueva orden').should('be.visible')
        cy.contains('article', 'Juan').should('contain', 'Hamburguesa de la casa')
        cy.wait('@createRestaurantOrder')
    })

    it('muestra el estado vacío cuando el restaurante todavía no tiene catálogo', () => {
        stubOrderCatalog([], { alias: 'emptyCatalog' })
        visitOrders()

        cy.contains('button', '+ Nueva orden').click()
        cy.wait('@emptyCatalog')
        cy.contains('[role="dialog"]', 'Tu catálogo está vacío').should('be.visible')
        cy.contains('Agrega un menú y sus categorías para empezar a crear la orden.').should('be.visible')
        cy.get('button[aria-label="Cerrar nueva orden"]').should('be.visible')
    })

    it('muestra el estado vacío cuando el menú no tiene categorías', () => {
        stubOrderCatalog([{ ...catalog.menus[0], categories: [] }], { alias: 'menuWithoutCategories' })
        visitOrders()

        cy.contains('button', '+ Nueva orden').click()
        cy.wait('@menuWithoutCategories')
        cy.contains('[role="dialog"]', 'Este menú aún no tiene categorías').should('be.visible')
        cy.contains('Agrega una categoría para empezar a crear la orden.').should('be.visible')
    })

    it('muestra un skeleton del catálogo mientras carga el menú de la nueva orden', () => {
        stubOrderCatalog(catalog.menus, { alias: 'slowCatalog', delay: 5000 })
        // Sin la copia del catálogo que se guarda en el dispositivo (para trabajar sin internet)
        // de pruebas anteriores: así se ve la primera carga.
        cy.visit('/dashboard/orders?vista=historial', {
            onBeforeLoad: (win) => void win.indexedDB.deleteDatabase('pedilo-offline'),
        })
        cy.wait('@orders')

        cy.contains('button', '+ Nueva orden').click()
        cy.get('[data-testid="restaurant-catalog-skeleton"]')
            .should('be.visible')
            .and('have.attr', 'aria-label', 'Cargando catálogo')
        cy.wait('@slowCatalog')
        cy.contains('Hamburguesa de la casa').should('be.visible')
        cy.get('[data-testid="restaurant-catalog-skeleton"]').should('not.exist')
    })
})
