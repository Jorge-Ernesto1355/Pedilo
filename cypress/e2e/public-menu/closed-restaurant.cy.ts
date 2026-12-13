import { assertPageFitsViewport } from '../../support/responsive'

// Menú público cuando el restaurante no recibe pedidos: por horario, con el switch del menú
// público apagado o porque cerró mientras el cliente elegía (el servidor responde 409).

const slug = 'cocina-cerrada-e2e'
const businessId = 'business-closed-e2e'

const catalog = {
    business: {
        id: businessId,
        name: 'Cocina Cerrada',
        slug,
        description: 'Menú de prueba para el horario.',
        logoUrl: null,
        logoBlurUrl: null,
        coverUrl: null,
        coverBlurUrl: null,
        ubication: 'Mazatlán, Sinaloa',
        ubicationMaps: null,
        businessSchedule: null,
        whatsappNumber: '+526691234567',
    },
    menus: [
        {
            id: 'menu-closed-e2e',
            businessId,
            name: 'Menú principal',
            description: null,
            isActive: true,
            categories: [
                {
                    id: 'category-closed-e2e',
                    businessId,
                    menuId: 'menu-closed-e2e',
                    name: 'Bebidas',
                    description: null,
                    sortOrder: 0,
                    isActive: true,
                    products: [
                        {
                            id: 'product-agua-closed-e2e',
                            businessId,
                            categoryId: 'category-closed-e2e',
                            name: 'Agua fresca',
                            description: 'Jamaica o limón.',
                            price: 35,
                            imageUrl: null,
                            sortOrder: 0,
                            isAvailable: true,
                            optionGroups: [],
                        },
                    ],
                },
            ],
        },
    ],
}

type Ordering = {
    acceptingOrders: boolean
    open: boolean
    reason: string
    message: string | null
    closesAt: string | null
    ordersUntil: string | null
    nextOpenAt: string | null
}

const OPEN: Ordering = {
    acceptingOrders: true,
    open: true,
    reason: 'OPEN',
    message: null,
    closesAt: null,
    ordersUntil: null,
    nextOpenAt: null,
}

function closedByHours(): Ordering {
    // Abre mañana: la pantalla muestra cuándo.
    return {
        acceptingOrders: false,
        open: false,
        reason: 'CLOSED',
        message: 'Cerrado. Abrimos mañana.',
        closesAt: null,
        ordersUntil: null,
        nextOpenAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    }
}

const MENU_DISABLED: Ordering = {
    acceptingOrders: false,
    open: true,
    reason: 'MENU_DISABLED',
    message: 'Por ahora no estamos recibiendo pedidos en línea.',
    closesAt: null,
    ordersUntil: null,
    nextOpenAt: null,
}

function installMenu(initial: Ordering) {
    const state = { ordering: initial }
    cy.intercept('GET', `**/api/v1/public/businesses/${slug}/catalog`, {
        statusCode: 200,
        body: catalog,
    }).as('getPublicCatalog')
    cy.intercept('GET', `**/api/v1/public/businesses/${businessId}/ordering`, (request) => {
        request.reply({ statusCode: 200, body: { ordering: state.ordering } })
    }).as('getOrdering')
    return state
}

describe('Menú público sin recibir pedidos', () => {
    it('cerrado por horario: muestra la pantalla de cerrado y deja ver el menú sin pedir', () => {
        installMenu(closedByHours())
        cy.visit(`/${slug}`)
        cy.wait('@getPublicCatalog')
        cy.wait('@getOrdering')

        cy.get('[data-testid="closed-restaurant"]')
            .should('be.visible')
            .within(() => {
                cy.contains('Cocina Cerrada').should('be.visible')
                cy.contains('h1', 'Por ahora estamos cerrados').should('be.visible')
                cy.contains('Horario').should('be.visible')
                cy.get('svg').should('exist')
                cy.contains('button', 'Ver el menú').click()
            })

        cy.get('[data-testid="closed-restaurant"]').should('not.exist')
        cy.get('[data-testid="closed-menu-banner"]')
            .should('be.visible')
            .and('contain', 'Cerrado por ahora')
        cy.contains('article', 'Agua fresca').should('be.visible')
        cy.contains('button', 'Agregar al carrito').should('not.exist')
        cy.contains('button', 'Ver mi pedido').should('not.exist')
    })

    it('con el menú público en pausa muestra "Pedidos en pausa", no un horario', () => {
        installMenu(MENU_DISABLED)
        cy.visit(`/${slug}`)
        cy.wait('@getOrdering')

        cy.get('[data-testid="closed-restaurant"]')
            .should('be.visible')
            .within(() => {
                cy.contains('Pedidos en línea').should('be.visible')
                cy.contains('h1', 'Por ahora no estamos recibiendo pedidos').should('be.visible')
                cy.contains('Puedes ver el menú mientras tanto.').should('be.visible')
                cy.contains('button', 'Ver el menú').click()
            })

        cy.get('[data-testid="closed-menu-banner"]')
            .should('be.visible')
            .and('contain', 'Pedidos en línea en pausa')
        cy.contains('button', 'Agregar al carrito').should('not.exist')
    })

    it('si cierra mientras el cliente elige, el 409 muestra la pantalla y conserva el pedido', () => {
        const state = installMenu(OPEN)
        cy.intercept('POST', '**/businesses/*/orders', (request) => {
            // El servidor decide con su hora: ya cerró.
            state.ordering = closedByHours()
            request.reply({
                statusCode: 409,
                body: {
                    error: {
                        code: 'RESTAURANT_CLOSED',
                        message: 'Cerrado por ahora.',
                        ordering: state.ordering,
                    },
                },
            })
        }).as('createPublicOrder')

        cy.visit(`/${slug}`)
        cy.wait('@getOrdering')
        cy.get('[data-testid="closed-restaurant"]').should('not.exist')
        cy.contains('article', 'Agua fresca').contains('button', 'Agregar al carrito').click()
        cy.contains('button', 'Ver mi pedido').click()
        cy.get('[role="dialog"][aria-labelledby="order-title"]').within(() => {
            cy.get('#customer-name').clear().type('Ana')
            cy.get('#customer-phone').clear().type('6691234567')
            cy.contains('button', 'Confirmar pedido').should('not.be.disabled').click()
        })
        cy.wait('@createPublicOrder')

        cy.get('[data-testid="closed-restaurant"]')
            .should('be.visible')
            .and('contain', 'Tu pedido no se envió, pero lo guardamos aquí')
        cy.contains('button', 'Ver el menú').click()
        // El carrito se conserva para cuando vuelva a abrir.
        cy.get('[data-testid="closed-menu-banner"]').should('be.visible')
    })

    it('la pantalla de cerrado cabe en un celular', () => {
        cy.viewport(375, 812)
        installMenu(closedByHours())
        cy.visit(`/${slug}`)
        cy.wait('@getOrdering')

        cy.get('[data-testid="closed-restaurant"]').should('be.visible')
        cy.contains('button', 'Ver el menú').should('be.visible')
        assertPageFitsViewport()
    })
})
