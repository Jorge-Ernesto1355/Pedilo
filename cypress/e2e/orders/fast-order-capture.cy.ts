import {
    CUSTOMIZE_PRODUCT,
    loginAsCustomizeOwner,
    seedCustomization,
    type CustomizeSeed,
} from './productCustomizationSupport'

// Crear una orden se debe sentir instantáneo, contra el backend real: la tarjeta aparece al
// confirmar, se puede empezar a preparar mientras se guarda, "Guardando" solo aparece si tarda,
// la tarjeta temporal se convierte en la definitiva sin parpadear y no se repiten lecturas.

const DRAWER = '[role="dialog"][aria-labelledby="new-restaurant-order-title"]'
const CREATE = '**/orders/restaurant'
const SAVE_DELAY_MS = 2_500

type ApiOrder = { id: string; orderNumber: number; status: string }

function api(seed: CustomizeSeed, path: string) {
    return `${seed.api}/businesses${path}`
}

/** El tablero arranca vacío: lo pendiente se cancela y lo listo se entrega. */
function clearBoard(seed: CustomizeSeed) {
    cy.request(api(seed, `/${seed.businessId}/orders?kitchen=true&page=1&limit=100`)).then(
        (response) => {
            for (const order of response.body.orders as ApiOrder[]) {
                if (order.status === 'READY')
                    cy.request('POST', api(seed, `/orders/${order.id}/hand-over`), {})
                else
                    cy.request('PATCH', api(seed, `/orders/${order.id}/status`), {
                        status: 'CANCELLED',
                    })
            }
        },
    )
}

function captureOrder() {
    cy.contains('button', 'Nueva orden').click()
    cy.get(DRAWER).should('be.visible')
    cy.get(DRAWER).within(() => cy.contains('button', CUSTOMIZE_PRODUCT.name).click())
    cy.get('[data-testid="product-customize-dialog"]')
        .should('be.visible')
        .within(() => cy.contains('button', 'Agregar al pedido').click())
    cy.get(`${DRAWER} aside`).within(() => cy.contains('button', 'Continuar').click())
    cy.contains(`${DRAWER} button`, 'Crear orden').click()
    cy.get(DRAWER).should('not.exist')
}

/** La tarjeta en su columna (no la copia animada que vuela al moverla). */
const NEW_TICKET = '[data-kitchen-list] [data-cy="kitchen-ticket"]'

function column(name: 'incoming' | 'preparing') {
    return cy.get(`[data-cy="kitchen-column-${name}"]`)
}

describe('Captura rápida de órdenes en la comanda', () => {
    let seed: CustomizeSeed

    beforeEach(() => {
        cy.viewport(1440, 900)
        seedCustomization().then((value) => {
            seed = value
            clearBoard(value)
        })
        loginAsCustomizeOwner()
        cy.visit('/dashboard/orders')
        column('incoming').should('contain', 'No hay pedidos nuevos')
    })

    it('se puede empezar a preparar mientras se guarda; "Guardando" solo aparece si tarda', () => {
        cy.intercept('POST', CREATE, (request) => {
            request.on('response', (response) => {
                response.setDelay(SAVE_DELAY_MS)
            })
        }).as('create')
        cy.intercept('PATCH', '**/orders/*/status').as('status')

        captureOrder()

        // La tarjeta temporal aparece al instante; el aviso existe pero aún no se ve.
        cy.get(`${NEW_TICKET}[data-order-id^="optimistic-"]`)
            .should('have.length', 1)
            .as('ticket')
        cy.get('@ticket')
            .find('[data-cy="kitchen-ticket-saving"]')
            .should('have.css', 'opacity', '0')
        cy.get('@ticket').find('[data-cy="kitchen-ticket-saving"]').should('have.css', 'opacity', '1')

        // Se mueve ya a Preparando; el cambio espera en el dispositivo a que se confirme.
        cy.get('@ticket').contains('button', 'Empezar a preparar').click()
        column('preparing').find('[data-order-id^="optimistic-"]').should('exist')
        cy.get('@status.all').should('have.length', 0)

        cy.wait('@create').then(({ response }) => {
            const order = (response?.body.order ?? response?.body) as ApiOrder
            cy.wait('@status').then(({ request }) => {
                expect(request.url).to.contain(`/orders/${order.id}/status`)
                expect(request.body).to.deep.include({ status: 'PREPARING' })
            })
            column('preparing')
                .find(`[data-order-id="${order.id}"]`)
                .should('contain', `#${String(order.orderNumber).padStart(3, '0')}`)
                .find('[data-cy="kitchen-ticket-saving"]')
                .should('not.exist')
            cy.request(api(seed, `/orders/${order.id}`))
                .its('body')
                .then((body) => expect((body.order ?? body).status).to.eq('PREPARING'))
        })
        // No queda ningún cambio esperando en el dispositivo.
        cy.window().should((win) => {
            expect(win.localStorage.getItem('pedilo:kitchen-moves:v1')).to.be.oneOf([null, '[]'])
        })
    })

    it('la tarjeta temporal se convierte en la definitiva sin duplicarse ni volver a montarse', () => {
        cy.intercept('POST', CREATE, (request) => {
            request.on('response', (response) => {
                response.setDelay(800)
            })
        }).as('create')

        captureOrder()
        cy.get(`${NEW_TICKET}[data-order-id^="optimistic-"]`)
            .should('have.length', 1)
            .parents('[data-kitchen-card]')
            .then(($card) => {
                cy.wait('@create').then(({ response }) => {
                    const order = (response?.body.order ?? response?.body) as ApiOrder
                    column('incoming').find(`[data-order-id="${order.id}"]`).should('exist')
                    // Mismo elemento: la tarjeta no salió y entró otra.
                    cy.wrap(null).should(() => {
                        expect(Cypress.dom.isAttached($card[0])).to.eq(true)
                        expect($card.attr('data-kitchen-card')).to.eq(order.id)
                    })
                    cy.get(NEW_TICKET).should('have.length', 1)
                    cy.get('[data-order-id^="optimistic-"]').should('not.exist')
                })
            })
    })

    it('al confirmar no vuelve a pedir la orden y recarga la lista una sola vez, después', () => {
        const orderReads: string[] = []
        const listReads: number[] = []
        let confirmedAt = 0
        cy.intercept('POST', CREATE, (request) => {
            request.on('response', () => {
                confirmedAt = Date.now()
            })
        }).as('create')
        cy.intercept('GET', '**/businesses/orders/*', (request) => {
            if (/\/businesses\/orders\/[A-Za-z0-9_-]+(\?|$)/.test(request.url))
                orderReads.push(request.url)
        })
        cy.intercept('GET', '**/orders?*kitchen=true*', () => {
            listReads.push(Date.now())
        })

        captureOrder()
        cy.wait('@create').then(({ response }) => {
            const order = (response?.body.order ?? response?.body) as ApiOrder
            column('incoming').find(`[data-order-id="${order.id}"]`).should('exist')
            // El aviso en vivo de esta misma orden no la vuelve a pedir.
            cy.wait(1_500).then(() => {
                expect(orderReads.filter((url) => url.includes(order.id))).to.have.length(0)
                expect(listReads.filter((at) => at >= confirmedAt)).to.have.length(0)
            })
            // Ya con calma, una sola recarga de la lista.
            cy.wrap(null, { timeout: 6_000 }).should(() => {
                expect(listReads.filter((at) => at >= confirmedAt)).to.have.length(1)
            })
        })
    })
})
