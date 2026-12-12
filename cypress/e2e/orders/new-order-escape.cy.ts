import { stubOrderCatalog } from './orderCatalogSupport'

// «Nueva orden» se cierra con Escape, sin pisar a lo que ya usa Escape dentro del panel.
const DIALOG = '[role="dialog"][aria-labelledby="new-restaurant-order-title"]'
const base = {
    businessId: 'b',
    categoryId: 'c',
    description: null,
    imageUrl: null,
    isAvailable: true,
}
const burger = {
    ...base,
    id: 'p-burger',
    name: 'Hamburguesa',
    price: 120,
    sortOrder: 0,
    optionGroups: [
        {
            id: 'g',
            productId: 'p-burger',
            name: 'Extras',
            isRequired: false,
            minSelections: 0,
            maxSelections: 2,
            sortOrder: 0,
            isActive: true,
            options: [
                {
                    id: 'o',
                    optionGroupId: 'g',
                    name: 'Queso',
                    price: 15,
                    sortOrder: 0,
                    isAvailable: true,
                },
            ],
        },
    ],
}
const fries = { ...base, id: 'p-fries', name: 'Papas', price: 45, sortOrder: 1, optionGroups: [] }
const menus = [
    {
        id: 'm',
        businessId: 'b',
        name: 'Comidas',
        description: null,
        isActive: true,
        categories: [
            {
                id: 'c',
                businessId: 'b',
                menuId: 'm',
                name: 'Platillos',
                description: null,
                sortOrder: 1,
                isActive: true,
                products: [burger, fries],
            },
        ],
    },
]

function open() {
    cy.contains('button', '+ Nueva orden').click()
    cy.get(DIALOG).should('be.visible')
}

describe('Escape en nueva orden', () => {
    beforeEach(() => {
        cy.viewport(1440, 900)
        cy.login()
        cy.intercept('GET', '**/businesses/*/orders*', {
            body: { orders: [], page: 1, limit: 20, total: 0 },
        }).as('orders')
        stubOrderCatalog(menus, { alias: 'catalog' })
        cy.visit('/dashboard/orders')
        cy.wait('@orders')
    })

    it('cierra el panel', () => {
        open()
        cy.get('body').type('{esc}')
        cy.get(DIALOG).should('not.exist')
    })

    it('con el diálogo de un producto abierto solo cierra el diálogo', () => {
        open()
        cy.get('[data-product-id="p-burger"]')
            .find('button[aria-label^="Seleccionar opciones"]')
            .click()
        cy.get('[data-testid="product-customize-dialog"]').should('be.visible')
        cy.get('body').type('{esc}')
        cy.get('[data-testid="product-customize-dialog"]').should('not.exist')
        cy.get(DIALOG).should('be.visible')
        cy.get('body').type('{esc}')
        cy.get(DIALOG).should('not.exist')
    })

    it('con texto en el buscador primero lo limpia', () => {
        open()
        cy.get('[data-cy="new-order-product-search"]').type('papas{esc}').should('have.value', '')
        cy.get(DIALOG).should('be.visible')
        cy.get('[data-cy="new-order-product-search"]').type('{esc}')
        cy.get(DIALOG).should('not.exist')
    })

    it('lo capturado sigue ahí al volver a abrir', () => {
        open()
        cy.get('[data-product-id="p-fries"]')
            .find('button[aria-label^="Agregar al carrito"]')
            .click()
        cy.get(DIALOG).should('contain', '1 producto')
        cy.get('body').type('{esc}')
        cy.get(DIALOG).should('not.exist')
        open()
        cy.get(DIALOG).should('contain', '1 producto')
    })
})
