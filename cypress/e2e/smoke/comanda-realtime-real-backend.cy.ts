import { pointAtRoadKm } from '../delivery/deliverySupport'
import { dinerOrderApi, startDinerApi } from '../tables/tablesSupport'
import {
    apiLoginOwner,
    loginSmokeOwner,
    createSmokeBusiness,
    SMOKE_DELIVERY_FEE,
    SMOKE_ORIGIN,
    type SmokeBusiness,
} from '../../support/smokeBusiness'

// Humo con backend real: la comanda (tablero de cocina en /dashboard/orders) queda abierta y
// recibe EN VIVO, sin recargar, pedidos de cada lugar desde donde pueden llegar:
//   1. Menú público · para llevar
//   2. Menú público · comer aquí
//   3. Menú público · a domicilio
//   4. QR de la mesa
// Los pedidos del menú público y del QR entran "por aceptar": primero aparecen en vivo en la
// bandeja de solicitudes y, al aprobarlos, llegan a cocina.
//   5. El mesero, para una mesa
//   6. El mostrador, desde otro dispositivo
// Los pedidos se crean por API, como lo haría el teléfono del cliente u otra pantalla del
// restaurante, mientras esta pestaña sigue abierta. La lista de cocina solo se vuelve a pedir
// cada 60 s, así que verlo antes de 15 s confirma que llegó por el tiempo real (SSE).

const LIVE_TIMEOUT = 15_000

type ApiOrder = { id: string; orderNumber: number; status: string }

let business: SmokeBusiness
let phoneSequence = 0

/** Teléfono de 10 dígitos distinto por pedido, para no topar límites por cliente. */
function nextPhone() {
    phoneSequence += 1
    return `669${String(Date.now() % 1_000_000).padStart(6, '0')}${phoneSequence % 10}`
}

function ticket(order: ApiOrder) {
    return cy.get(`[data-kitchen-list] [data-cy="kitchen-ticket"][data-order-id="${order.id}"]`, {
        timeout: LIVE_TIMEOUT,
    })
}

function expectLiveTicket(order: ApiOrder, label: string) {
    const number = `#${String(order.orderNumber).padStart(3, '0')}`
    ticket(order).should('be.visible').and('contain', number).and('contain', label)
}

/** Llega en vivo a la bandeja "por aceptar" (sin entrar a cocina) y se aprueba. */
function expectLiveRequestThenApprove(order: ApiOrder) {
    cy.get('[data-cy="requests-count"]', { timeout: LIVE_TIMEOUT }).should('have.text', '1')
    ticket(order).should('not.exist')
    cy.request('POST', `${business.api}/businesses/orders/${order.id}/approve`)
}

function publicOrder(
    fulfillmentType: 'PICKUP' | 'DINE_IN' | 'DELIVERY',
    customerName: string,
): Cypress.Chainable<ApiOrder> {
    return cy
        .request('POST', `${business.api}/businesses/${business.businessId}/orders`, {
            customer: { name: customerName, phone: nextPhone() },
            items: [{ productId: business.productId, quantity: 1, optionIds: [] }],
            fulfillmentType,
            paymentMethod: 'CASH',
            ...(fulfillmentType === 'DELIVERY'
                ? {
                      delivery: {
                          address: 'Av. del Mar 100',
                          neighborhood: 'Centro',
                          reference: 'Portón azul',
                          ...pointAtRoadKm(SMOKE_ORIGIN, 3),
                      },
                      expectedDeliveryFee: SMOKE_DELIVERY_FEE,
                  }
                : {}),
        })
        .then((response) => {
            expect(response.status, `pedido público ${fulfillmentType}`).to.be.oneOf([200, 201])
            return response.body.order as ApiOrder
        })
}

function restaurantOrder(body: Record<string, unknown>): Cypress.Chainable<ApiOrder> {
    return cy
        .request('POST', `${business.api}/businesses/${business.businessId}/orders/restaurant`, {
            items: [{ productId: business.productId, quantity: 1, optionIds: [] }],
            ...body,
        })
        .then((response) => {
            expect(response.status, 'pedido del restaurante').to.be.oneOf([200, 201])
            return (response.body.order ?? response.body) as ApiOrder
        })
}

describe('Humo · comanda en tiempo real', () => {
    before(() => {
        createSmokeBusiness('comanda').then((created) => {
            business = created
        })
    })

    it('recibe en vivo los pedidos de todos los orígenes sin recargar', () => {
        loginSmokeOwner(business)
        cy.visit('/dashboard/orders')
        cy.contains('h1', 'Cocina', { timeout: 20_000 }).should('be.visible')
        cy.get('[data-cy="kitchen-connection"]').should('not.exist')
        // El indicador de la barra confirma que el canal en vivo está abierto.
        cy.get('[aria-label="Conexión en tiempo real: En tiempo real"]', { timeout: 20_000 }).should(
            'exist',
        )
        // Marca en la ventana: si la página se recargara, la marca desaparecería.
        cy.window().then((win) => {
            ;(win as Window & { __comandaSinRecargar?: boolean }).__comandaSinRecargar = true
        })

        // Aprobar por API, como desde otra pantalla del restaurante.
        apiLoginOwner(business)

        // 1–3. Menú público: para llevar, comer aquí y a domicilio.
        publicOrder('PICKUP', 'Cliente Recoge').then((order) => {
            expectLiveRequestThenApprove(order)
            expectLiveTicket(order, 'Para llevar')
        })
        publicOrder('DINE_IN', 'Cliente Local').then((order) => {
            expectLiveRequestThenApprove(order)
            expectLiveTicket(order, 'Comer aquí')
        })
        publicOrder('DELIVERY', 'Cliente Domicilio').then((order) => {
            expectLiveRequestThenApprove(order)
            expectLiveTicket(order, 'A domicilio')
        })

        // 4. QR de la mesa: primero aparece "por aceptar"; al aprobarlo entra a cocina.
        startDinerApi(business.api, business.table.qrToken).then((dinerToken) =>
            dinerOrderApi(business.api, business.table.qrToken, dinerToken, [
                { productId: business.productId, quantity: 1 },
            ]).then((response) => {
                const order = response.body.order
                apiLoginOwner(business)
                expectLiveRequestThenApprove(order)
                expectLiveTicket(order, `Mesa ${business.table.number}`)
            }),
        )

        // 5. El mesero agrega un pedido a la mesa desde otro dispositivo.
        apiLoginOwner(business)
        restaurantOrder({ tableId: business.table.id }).then((order) =>
            expectLiveTicket(order, `Mesa ${business.table.number}`),
        )

        // 6. El mostrador registra un pedido desde otra pantalla.
        restaurantOrder({ customerName: 'Cliente Mostrador', fulfillmentType: 'PICKUP' }).then(
            (order) => expectLiveTicket(order, 'Cliente Mostrador'),
        )

        // Todo llegó sin recargar y la comanda sigue sana.
        cy.get('[data-kitchen-list] [data-cy="kitchen-ticket"]').should('have.length', 6)
        cy.window()
            .its('__comandaSinRecargar' as keyof Window)
            .should('equal', true)
        cy.get('[data-cy="kitchen-connection"]').should('not.exist')
    })
})
