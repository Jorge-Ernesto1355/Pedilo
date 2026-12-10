import { assertPageFitsViewport } from '../../support/responsive'
import {
    TABLES_OWNER,
    TABLES_PRODUCTS,
    apiLogin,
    createTablesApi,
    seedTables,
    seedTablesFull,
    type ApiTable,
    type TablesSeed,
} from './tablesSupport'

// Página que abre el QR de la mesa (/mesa/:token): el comensal pide sin registrarse y ve en
// vivo el estado de sus pedidos. Backend local real; el mesero responde por API.

function addProduct(name: string) {
    cy.get(`[aria-label="Agregar al carrito: ${name}"]`).first().click()
}

function dinerOrderIdByStatus(status: string) {
    return cy
        .get(`[data-testid="diner-order"][data-order-status="${status}"]`)
        .should('have.length.at.least', 1)
}

describe('Mesas · página del comensal', () => {
    let seed: TablesSeed
    let table: ApiTable

    beforeEach(() => {
        seedTablesFull(TABLES_OWNER).then((result) => {
            seed = result
            createTablesApi(result.api, 1, 1, 4).then((tables) => {
                table = tables[0]!
            })
        })
        cy.clearAllLocalStorage()
    })

    after(() => {
        seedTables(TABLES_OWNER)
    })

    it('abre la mesa y pide sin pedir nombre, teléfono ni cuenta', () => {
        cy.visit(`/mesa/${table.qrToken}`)
        cy.get('[data-testid="diner-table-badge"]')
            .should('contain.text', 'Mesa 1')
            .and('contain.text', '4 personas')
        cy.get('input[type="tel"], input[name*="phone" i], input[autocomplete="tel"]').should(
            'not.exist',
        )

        addProduct(TABLES_PRODUCTS.tacos.name)
        addProduct(TABLES_PRODUCTS.tacos.name)
        cy.get('[data-testid="table-cart-open"]').should('contain.text', '2 productos').click()
        cy.get('[data-testid="table-cart"]').within(() => {
            // Cada agregado va en su propia línea (2 tacos y otros 2 tacos se piden aparte).
            cy.get('[data-testid="table-cart-line"]').should('have.length', 2)
            cy.contains('Nombre').should('not.exist')
            cy.contains('Teléfono').should('not.exist')
            cy.get('[data-testid="table-cart-notes"]').type('Sin cebolla')
            cy.get('[data-testid="table-cart-submit"]').click()
        })

        cy.get('[data-testid="diner-notice"]').should('contain.text', 'le llegó al mesero')
        cy.get('[data-testid="table-cart-open"]').should('not.exist')
        dinerOrderIdByStatus('PENDING_APPROVAL')
            .first()
            .find('[data-testid="diner-order-status"]')
            .should('have.text', 'Esperando confirmación')
        // Lo pendiente no suma a la cuenta.
        cy.get('[data-testid="diner-accepted-total"]').should('contain.text', '$0.00')
    })

    it('ve en vivo cuando el mesero acepta y cuando rechaza con motivo', () => {
        cy.visit(`/mesa/${table.qrToken}`)
        addProduct(TABLES_PRODUCTS.tacos.name)
        cy.get('[data-testid="table-cart-open"]').click()
        cy.get('[data-testid="table-cart-submit"]').click()
        cy.get('[data-testid="diner-order"]').should('have.length', 1)
        addProduct(TABLES_PRODUCTS.agua.name)
        cy.get('[data-testid="table-cart-open"]').click()
        cy.get('[data-testid="table-cart-submit"]').click()
        cy.get('[data-testid="diner-order"]').should('have.length', 2)

        apiLogin(TABLES_OWNER).then((api) =>
            cy
                .request(`${api}/businesses/tables/${table.id}`)
                .its('body.table.session.id')
                .then((sessionId) =>
                    cy
                        .request(
                            `${api}/businesses/${seed.businessId}/orders?limit=10&tableSessionId=${sessionId}`,
                        )
                        .its('body.orders'),
                )
                .then((orders: Array<{ id: string; items: Array<{ productName: string }> }>) => {
                    const tacos = orders.find(
                        (order) => order.items[0]?.productName === TABLES_PRODUCTS.tacos.name,
                    )!
                    const agua = orders.find(
                        (order) => order.items[0]?.productName === TABLES_PRODUCTS.agua.name,
                    )!
                    cy.request('POST', `${api}/businesses/orders/${tacos.id}/approve`)
                    cy.request('POST', `${api}/businesses/orders/${agua.id}/reject`, {
                        reason: 'Se terminó el agua',
                    })
                }),
        )

        // Sin recargar: la página consulta sola el estado.
        cy.get('[data-testid="diner-order"][data-order-status="PENDING"]', { timeout: 15000 })
            .find('[data-testid="diner-order-status"]')
            .should('have.text', 'Aceptado')
        cy.get('[data-testid="diner-order"][data-order-status="REJECTED"]', { timeout: 15000 })
            .find('[data-testid="diner-order-reason"]')
            .should('have.text', 'Motivo: Se terminó el agua')
        cy.get('[data-testid="diner-accepted-total"]').should('contain.text', '$50.00')
    })

    it('al recargar conserva su sesión anónima y sus pedidos', () => {
        cy.visit(`/mesa/${table.qrToken}`)
        addProduct(TABLES_PRODUCTS.tacos.name)
        cy.get('[data-testid="table-cart-open"]').click()
        cy.get('[data-testid="table-cart-submit"]').click()
        cy.get('[data-testid="diner-order"]').should('have.length', 1)
        cy.reload()
        cy.get('[data-testid="diner-order"]').should('have.length', 1)
    })

    it('un QR que ya no existe muestra un aviso claro', () => {
        cy.visit(`/mesa/${'A'.repeat(43)}`)
        cy.get('[data-testid="table-unavailable"]').should('contain.text', 'Este QR ya no funciona')
    })

    it('en el celular la página cabe y el botón del pedido queda a la mano', () => {
        cy.viewport(375, 740)
        cy.visit(`/mesa/${table.qrToken}`)
        addProduct(TABLES_PRODUCTS.tacos.name)
        assertPageFitsViewport()
        cy.get('[data-testid="table-cart-open"]').should('be.visible').click()
        cy.get('[data-testid="table-cart-submit"]').should('be.visible')
        assertPageFitsViewport()
    })
})
