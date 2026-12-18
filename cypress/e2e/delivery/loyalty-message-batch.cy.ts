// Aviso "En camino" con la línea de la tarjeta de lealtad: con varios pedidos en camino a la vista,
// las tarjetas de todos sus clientes se buscan en UNA consulta de lista (no una por pedido).
import {
    claimOffer,
    createOffer,
    deliveryOrderBody,
    getOrder,
    loginOwner,
    newCourier,
    ownerPost,
    productId,
    setOrderStatus,
} from './deliveryApi'
import {
    backendApi,
    type DeliverySeed,
    loginAsDeliveryOwner,
    seedDelivery,
} from './deliverySupport'
import { programBody } from '../loyalty/loyaltySupport'

let seed: DeliverySeed

type PickedUp = { id: string; orderNumber: number; customerId: string; phone: string }

let phoneSequence = 0
function uniquePhone() {
    phoneSequence += 1
    return `66${`${Date.now() % 1_000_000}`.padStart(6, '0')}${String(phoneSequence).padStart(2, '0')}`
}

/** Pedido a domicilio de un cliente propio, ya entregado al repartidor ("En camino"). */
function pickedUpOrderFor(name: string): Cypress.Chainable<PickedUp> {
    const phone = uniquePhone()
    loginOwner(seed)
    return productId(seed).then((product) =>
        backendApi(`/businesses/${seed.businessId}/orders`).then((url) =>
            cy
                .request('POST', url, {
                    ...deliveryOrderBody(product, seed),
                    customer: { name, phone },
                })
                .then((created) => {
                    const order = created.body.order as { id: string; orderNumber: number }
                    loginOwner(seed)
                    ownerPost(`/businesses/orders/${order.id}/approve`)
                        .its('status')
                        .should('eq', 200)
                    setOrderStatus(order.id, 'PREPARING').its('status').should('eq', 200)
                    return createOffer(order.id).then((offer) => {
                        expect(offer.status, 'crear oferta').to.eq(201)
                        return claimOffer(offer.body.offerToken as string, newCourier()).then(
                            (claimed) => {
                                expect(claimed.status, 'tomar').to.eq(201)
                                return ownerPost(
                                    `/businesses/orders/${order.id}/delivery/handoff`,
                                ).then((handoff) => {
                                    expect(handoff.status, 'entregar al repartidor').to.eq(200)
                                    return getOrder(order.id).then((current) => ({
                                        id: order.id,
                                        orderNumber: order.orderNumber,
                                        customerId: current.customerId as string,
                                        phone,
                                    }))
                                })
                            },
                        )
                    })
                }),
        ),
    )
}

function stamp(customerId: string) {
    return backendApi(`/businesses/loyalty/customers/${customerId}/stamps`).then((url) =>
        cy.request('POST', url, {}).its('status').should('eq', 201),
    )
}

function saveProgram(enabled: boolean) {
    loginOwner(seed)
    return backendApi('/businesses/loyalty/program').then((url) =>
        cy.request('PUT', url, programBody({ enabled })),
    )
}

function orderCard(order: PickedUp) {
    return cy.contains('article', `#${String(order.orderNumber).padStart(3, '0')}`)
}

describe('Entregas · línea de lealtad en "En camino"', () => {
    before(() => {
        seedDelivery().then((value) => {
            seed = value
        })
    })

    after(() => {
        if (seed) saveProgram(false)
    })

    it('busca las tarjetas de todos los pedidos en camino con una sola consulta', () => {
        saveProgram(true)
        pickedUpOrderFor('Lealtad Uno').then((first) => {
            pickedUpOrderFor('Lealtad Dos').then((second) => {
                loginOwner(seed)
                stamp(first.customerId)
                stamp(second.customerId)

                const cardLookups: string[][] = []
                cy.intercept('GET', '**/businesses/loyalty/cards?*', (request) => {
                    const ids = String(request.query.customerIds ?? '')
                        .split(',')
                        .filter(Boolean)
                    if (ids.includes(first.customerId) || ids.includes(second.customerId))
                        cardLookups.push(ids)
                }).as('cards')
                cy.intercept('GET', '**/businesses/loyalty/cards/*').as('cardDetail')

                loginAsDeliveryOwner(seed)
                cy.visit('/dashboard/orders?vista=historial')

                for (const order of [first, second]) {
                    orderCard(order)
                        .find('[data-cy="delivery-notify-customer"]', { timeout: 15_000 })
                        .should('have.attr', 'href')
                        .and('contain', `https://wa.me/52${order.phone}?text=`)
                        .and('contain', encodeURIComponent('Llevas 1 de 8 sellos'))
                }

                cy.then(() => {
                    expect(cardLookups, 'una sola consulta para los dos clientes').to.have.length(1)
                    expect(cardLookups[0]).to.include.members([
                        first.customerId,
                        second.customerId,
                    ])
                })
            })
        })
    })
})
