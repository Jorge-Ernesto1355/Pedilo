// Crear una orden contra el backend real: lo que cambió en la rama improve-pedilo del backend.
// - El checkout guarda al cliente con una sola sentencia (crea o devuelve, sin modificarlo) y
//   sabe si lo creó ese pedido (solo entonces entrega la llave de la tarjeta de lealtad).
// - La vista previa del cupón personal responde sin sesión, como la usa el checkout.
// - El navegador puede guardar el permiso CORS previo (OPTIONS) 10 minutos.
import {
    asOwner,
    backendApi,
    createCustomer,
    type LoyaltySeed,
    owner,
    seedLoyalty,
    uniquePhone,
} from '../loyalty/loyaltySupport'

let seed: LoyaltySeed

type CustomerRow = { id: string; name: string | null; phone: string | null }

function orderBody(customer: { name: string; phone: string }) {
    return {
        customer,
        items: [{ productId: seed.a.productId, quantity: 1 }],
        fulfillmentType: 'PICKUP',
        paymentMethod: 'CASH',
    }
}

/** Pedido del menú público, sin la sesión del dueño. */
function publicOrder(customer: { name: string; phone: string }) {
    cy.clearCookies()
    return backendApi(`/businesses/${seed.a.businessId}/orders`).then((url) =>
        cy.request({ method: 'POST', url, body: orderBody(customer), failOnStatusCode: false }),
    )
}

/** Clientes del negocio A con ese teléfono (como dueño). */
function customersWithPhone(phone: string): Cypress.Chainable<CustomerRow[]> {
    asOwner(seed.a)
    return owner('GET', `/businesses/${seed.a.businessId}/customers?search=${phone}&limit=50`).then(
        (response) => {
            expect(response.status, JSON.stringify(response.body)).to.eq(200)
            const customers = (response.body.customers ?? []) as CustomerRow[]
            return customers.filter((customer) => customer.phone === phone)
        },
    )
}

describe('Crear una orden · backend real', () => {
    before(() => {
        seedLoyalty().then((value) => {
            seed = value
        })
    })

    it('el permiso CORS previo de crear una orden se puede guardar 10 minutos', () => {
        cy.env(['backendUrl']).then(({ backendUrl }) => {
            const origin = Cypress.config('baseUrl')!.replace(/\/$/, '')
            cy.request({
                method: 'OPTIONS',
                url: `${String(backendUrl).replace(/\/$/, '')}/api/v1/businesses/${seed.a.businessId}/orders`,
                headers: {
                    Origin: origin,
                    'Access-Control-Request-Method': 'POST',
                    'Access-Control-Request-Headers': 'content-type',
                },
            }).then((response) => {
                expect(response.status).to.be.oneOf([200, 204])
                expect(response.headers['access-control-allow-origin']).to.eq(origin)
                expect(response.headers['access-control-max-age']).to.eq('600')
            })
        })
    })

    it('el checkout ve el cupón personal del cliente sin sesión', () => {
        asOwner(seed.a)
        createCustomer(seed.a, 'Cupón Sin Sesión').then((customer) => {
            owner('POST', `/businesses/customers/${customer.id}/discounts`, {
                type: 'PERCENTAGE',
                value: 10,
            }).then((granted) => {
                expect(granted.status, JSON.stringify(granted.body)).to.eq(201)
            })
            cy.clearCookies()
            backendApi(`/businesses/${seed.a.businessId}/customer-discount/preview`).then((url) =>
                cy
                    .request({
                        method: 'POST',
                        url,
                        body: { customerPhone: customer.phone },
                        failOnStatusCode: false,
                    })
                    .then((response) => {
                        expect(response.status, JSON.stringify(response.body)).to.eq(200)
                        expect(response.body.discount).to.include({
                            type: 'PERCENTAGE',
                            value: 10,
                        })
                    }),
            )
        })
    })

    it('un teléfono nuevo crea al cliente y recibe su tarjeta; el siguiente pedido no lo cambia', () => {
        const phone = uniquePhone()
        publicOrder({ name: 'Primera Vez', phone }).then((first) => {
            expect(first.status, JSON.stringify(first.body)).to.eq(201)
            expect(first.body.order.loyaltyCardToken).to.match(/^[A-Za-z0-9_-]{43}$/)
        })
        publicOrder({ name: 'Otro Nombre', phone }).then((second) => {
            expect(second.status, JSON.stringify(second.body)).to.eq(201)
            expect(second.body.order).not.to.have.property('loyaltyCardToken')
        })
        customersWithPhone(phone).then((customers) => {
            expect(customers, 'un solo cliente con ese teléfono').to.have.length(1)
            expect(customers[0].name, 'el nombre no cambia').to.eq('Primera Vez')
        })
    })

    /** Crea los pedidos al mismo tiempo, desde el navegador (cy.request los haría uno a uno). */
    function simultaneousOrders(customers: { name: string; phone: string }[]) {
        cy.clearCookies()
        cy.visit(`/${seed.a.slug}`)
        return backendApi(`/businesses/${seed.a.businessId}/orders`).then((url) =>
            cy.window().then((win) =>
                Promise.all(
                    customers.map((customer) =>
                        win
                            .fetch(url, {
                                method: 'POST',
                                credentials: 'omit',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify(orderBody(customer)),
                            })
                            .then(async (response) => ({
                                status: response.status,
                                body: await response.json(),
                            })),
                    ),
                ),
            ),
        )
    }

    it('pedidos simultáneos de clientes distintos se crean todos, con números de orden distintos', () => {
        const customers = Array.from({ length: 6 }, (_, index) => ({
            name: `Paralelo ${index + 1}`,
            phone: uniquePhone(),
        }))
        simultaneousOrders(customers).then((responses) => {
            responses.forEach((response) =>
                expect(response.status, JSON.stringify(response.body)).to.eq(201),
            )
            const numbers = responses.map((response) => response.body.order.orderNumber as number)
            expect(new Set(numbers).size, 'números de orden distintos').to.eq(customers.length)
        })
    })

    it('pedidos simultáneos con el mismo teléfono nuevo dejan un solo cliente y una sola llave de tarjeta', () => {
        const phone = uniquePhone()
        const customers = Array.from({ length: 4 }, (_, index) => ({
            name: `Simultáneo ${index + 1}`,
            phone,
        }))
        simultaneousOrders(customers).then((responses) => {
            responses.forEach((response) =>
                expect(response.status, JSON.stringify(response.body)).to.eq(201),
            )
            const withToken = responses.filter((response) => response.body.order.loyaltyCardToken)
            expect(withToken, 'solo el pedido que creó al cliente lleva la llave').to.have.length(1)
        })
        customersWithPhone(phone).its('length').should('eq', 1)
    })
})
