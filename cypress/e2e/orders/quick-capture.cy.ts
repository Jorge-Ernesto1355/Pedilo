import { stubOrderCatalog } from './orderCatalogSupport'

// Captura rápida de «Nueva orden»: agregar con un toque, buscar con teclado, «Lo más pedido»
// y repetir el último pedido de un cliente. Todo contra un backend simulado.

const BUSINESS_ID = 'business-quick-capture-e2e'
const DIALOG = '[role="dialog"][aria-labelledby="new-restaurant-order-title"]'

function product(id: string, name: string, price: number, extra: Record<string, unknown> = {}) {
    return {
        id,
        businessId: BUSINESS_ID,
        categoryId: 'category-quick-food',
        name,
        description: null,
        price,
        imageUrl: null,
        sortOrder: 1,
        isAvailable: true,
        optionGroups: [],
        ...extra,
    }
}

const burger = product('product-quick-burger', 'Hamburguesa clásica', 120, {
    optionGroups: [
        {
            id: 'group-quick-extras',
            productId: 'product-quick-burger',
            name: 'Extras',
            isRequired: false,
            minSelections: 0,
            maxSelections: 2,
            sortOrder: 0,
            isActive: true,
            options: [
                {
                    id: 'option-quick-cheese',
                    optionGroupId: 'group-quick-extras',
                    name: 'Queso',
                    price: 15,
                    sortOrder: 0,
                    isAvailable: true,
                },
            ],
        },
    ],
})
const fries = product('product-quick-fries', 'Papas a la francesa', 45)
const coffee = product('product-quick-coffee', 'Café americano', 35)

const menus = [
    {
        id: 'menu-quick',
        businessId: BUSINESS_ID,
        name: 'Comidas',
        description: null,
        isActive: true,
        categories: [
            {
                id: 'category-quick-food',
                businessId: BUSINESS_ID,
                menuId: 'menu-quick',
                name: 'Platillos',
                description: null,
                sortOrder: 1,
                isActive: true,
                products: [burger, fries, coffee],
            },
        ],
    },
]

const customer = {
    id: 'customer-quick-juan',
    businessId: BUSINESS_ID,
    name: 'Juan Pérez',
    phone: '6681234567',
    orderCount: 4,
}

const lastOrder = {
    id: 'order-quick-last',
    businessId: BUSINESS_ID,
    orderNumber: 12,
    status: 'DELIVERED',
    source: 'RESTAURANT',
    subtotal: 300,
    total: 300,
    customerId: customer.id,
    customerName: customer.name,
    customerPhone: customer.phone,
    notes: null,
    createdAt: '2026-11-28T19:00:00.000Z',
    statusHistory: [],
    items: [
        {
            productId: burger.id,
            productName: burger.name,
            quantity: 2,
            options: [
                {
                    id: 'row-1',
                    optionId: 'option-quick-cheese',
                    name: 'Queso',
                    groupName: 'Extras',
                    price: 10,
                },
            ],
        },
        { productId: 'product-quick-deleted', productName: 'Pay de queso', quantity: 1, options: [] },
    ],
}

function installApi() {
    cy.intercept('GET', '**/businesses/settings', {
        body: { id: 'settings-quick', businessId: BUSINESS_ID, currency: 'MXN', timezone: 'America/Mazatlan' },
    })
    cy.intercept('GET', '**/businesses/mine', { body: { business: { slug: 'quick-capture-e2e' } } })
    cy.intercept('GET', '**/businesses/*/orders*', (request) => {
        const search = new URL(request.url).searchParams.get('search')
        request.reply({
            body:
                search === customer.phone
                    ? { orders: [lastOrder], page: 1, limit: 10, total: 1 }
                    : { orders: [], page: 1, limit: 20, total: 0 },
        })
    }).as('orders')
    cy.intercept('GET', '**/businesses/*/customers?*', (request) => {
        const search = new URL(request.url).searchParams.get('search') ?? ''
        request.reply({
            body: {
                customers: customer.name.toLowerCase().includes(search.toLowerCase()) ? [customer] : [],
                page: 1,
                limit: 5,
                total: 1,
            },
        })
    }).as('customers')
    stubOrderCatalog(menus, { alias: 'catalog' })
    // Se registra después: tiene prioridad sobre el ranking vacío del soporte compartido.
    cy.intercept('GET', '**/products/analytics/most-requested*', {
        body: [
            { productId: coffee.id, name: coffee.name, ordersCount: 9, quantityRequested: 12 },
            { productId: fries.id, name: fries.name, ordersCount: 8, quantityRequested: 10 },
            { productId: burger.id, name: burger.name, ordersCount: 7, quantityRequested: 9 },
            { productId: 'product-quick-deleted', name: 'Pay', ordersCount: 6, quantityRequested: 6 },
        ],
    }).as('mostOrdered')
}

function openNewOrder() {
    cy.visit('/dashboard/orders')
    cy.wait('@orders')
    cy.contains('button', '+ Nueva orden').click()
    return cy.get(DIALOG).should('be.visible')
}

describe('Nueva orden: captura rápida', () => {
    beforeEach(() => {
        cy.viewport(1440, 900)
        cy.login()
        cy.then(installApi)
    })

    it('agrega con un toque lo que no tiene opciones y abre las opciones de lo demás', () => {
        openNewOrder().within(() => {
            cy.get('[data-product-id="product-quick-fries"]')
                .find('button[aria-label="Agregar al carrito: Papas a la francesa"]')
                .click()
            cy.root().should('contain', '1 producto')
            cy.get('[data-product-id="product-quick-burger"]')
                .find('button[aria-label="Seleccionar opciones para Hamburguesa clásica"]')
                .click()
        })
        cy.get('[data-testid="product-customize-dialog"]').should('be.visible')
    })

    it('busca con teclado: Enter agrega y deja el campo listo; vacío, Enter continúa', () => {
        openNewOrder()
        cy.get('[data-cy="new-order-product-search"]').should('be.focused').type('cafe')
        cy.get('[data-cy="new-order-search-result"]').should('have.length', 1).and('contain', coffee.name)
        cy.get('[data-cy="new-order-product-search"]').type('{enter}').should('have.value', '')
        cy.get('[data-cy="new-order-product-search"]').type('papas{enter}')
        cy.get(DIALOG).should('contain', '2 productos')
        cy.get('[data-cy="new-order-product-search"]').type('{enter}')
        cy.contains('h3', 'Datos del cliente').should('be.visible')
    })

    it('muestra lo más pedido con los productos que siguen en el catálogo', () => {
        openNewOrder()
        cy.wait('@mostOrdered')
        cy.get('[data-cy="new-order-most-ordered"]')
            .should('contain', 'Lo más pedido hoy')
            .find('button')
            .should('have.length', 3)
            .first()
            .should('contain', coffee.name)
            .click()
        cy.get(DIALOG).should('contain', '1 producto')
    })

    it('repite el último pedido de un cliente con los precios de hoy y avisa lo que falta', () => {
        openNewOrder()
        cy.get('[data-cy="new-order-repeat-toggle"]').click()
        cy.get('[data-cy="repeat-last-order-panel"]').within(() => {
            cy.get('input').should('be.focused').type('juan')
            cy.contains('button', customer.name).should('be.visible')
            cy.get('input').type('{enter}')
        })
        cy.get('[data-cy="new-order-repeat-notice"]')
            .should('contain', 'Juan Pérez')
            .and('contain', 'Pay de queso')
        // 2 × (120 + 15 de hoy, no los 10 de entonces).
        cy.get(DIALOG).should('contain', 'Extras: Queso')
        cy.get(DIALOG).should('contain', '$270.00')
        cy.contains('button', 'Continuar').click()
        cy.get('input[autocomplete="tel-national"]').should('have.value', customer.phone)
        cy.get('input[role="combobox"][aria-controls="customer-suggestions"]').should(
            'have.value',
            customer.name,
        )
    })
})
