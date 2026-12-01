import { loginAsCustomizeOwner, seedCustomization } from './productCustomizationSupport'

// Historial de órdenes: una orden que ya está lista no ofrece "Cancelar" en su tarjeta.

function order(orderNumber: number, status: 'PENDING' | 'PREPARING' | 'READY') {
    const at = new Date().toISOString()
    return {
        id: `order-history-cancel-${orderNumber}`,
        orderNumber,
        status,
        source: 'RESTAURANT',
        fulfillmentType: 'PICKUP',
        paymentMethod: 'CASH',
        customerId: null,
        customerName: `Cliente ${orderNumber}`,
        customerPhone: null,
        subtotal: 30,
        discountAmount: 0,
        total: 30,
        notes: null,
        items: [
            {
                id: `item-${orderNumber}`,
                productId: 'product',
                productName: 'Taco',
                quantity: 1,
                unitPrice: 30,
                subtotal: 30,
                options: [],
            },
        ],
        statusHistory: [{ status, createdAt: at }],
        createdAt: at,
        updatedAt: at,
    }
}

const orders = [order(41, 'PENDING'), order(42, 'PREPARING'), order(43, 'READY')]

describe('Historial: no se cancela una orden lista', () => {
    beforeEach(() => {
        cy.viewport(1280, 900)
        seedCustomization()
        loginAsCustomizeOwner()
        cy.intercept('GET', '**/businesses/*/orders*', {
            statusCode: 200,
            body: { orders, page: 1, limit: 20, total: orders.length },
        }).as('orders')
        cy.visit('/dashboard/orders?vista=historial')
        cy.wait('@orders')
    })

    it('la tarjeta de una orden lista no muestra "Cancelar"; las demás sí', () => {
        cy.contains('article', '#043').within(() => {
            cy.contains('Lista').should('be.visible')
            cy.get('button[aria-label="Cancelar pedido #43"]').should('not.exist')
        })
        cy.contains('article', '#041')
            .find('button[aria-label="Cancelar pedido #41"]')
            .should('be.visible')
        cy.contains('article', '#042')
            .find('button[aria-label="Cancelar pedido #42"]')
            .should('be.visible')
        cy.screenshot('history-ready-no-cancel', { capture: 'viewport' })
    })
})
