import {
    CUSTOMIZE_PRODUCT,
    loginAsCustomizeOwner,
    seedCustomization,
    type CustomizeSeed,
} from './productCustomizationSupport'

// "Nueva orden" tolerante a fallos, contra el backend real: las fallas se inyectan en la
// respuesta del POST para comprobar que la orden nunca se pierde ni se duplica.

const DRAWER = '[role="dialog"][aria-labelledby="new-restaurant-order-title"]'
const CREATE = '**/orders/restaurant'

function uniqueName(label: string) {
    return `E2E ${label} ${Date.now().toString(36)}`
}

/** La tarjeta capitaliza el nombre ("Sin Red"): se busca sin distinguir mayúsculas. */
function card(name: string) {
    return cy.contains('article', new RegExp(name, 'i'))
}

function openNewOrder() {
    cy.contains('button', 'Nueva orden').click()
    return cy.get(DRAWER).should('be.visible')
}

function addProduct() {
    cy.get(DRAWER).within(() => cy.contains('button', CUSTOMIZE_PRODUCT.name).click())
    cy.get('[data-testid="product-customize-dialog"]')
        .should('be.visible')
        .within(() => cy.contains('button', 'Agregar al pedido').click())
    cy.get('[data-testid="product-customize-dialog"]').should('not.exist')
}

function captureOrder(customerName: string) {
    openNewOrder()
    addProduct()
    cy.get(`${DRAWER} aside`).within(() => cy.contains('button', 'Continuar').click())
    cy.get(`${DRAWER} input[role="combobox"]`).type(customerName)
    cy.contains(`${DRAWER} button`, 'Crear orden').click()
    cy.get(DRAWER).should('not.exist')
}

/** Pedidos del negocio con ese nombre, según el servidor. */
function serverOrdersNamed(seed: CustomizeSeed, name: string) {
    return cy
        .request(
            `${seed.api}/businesses/${seed.businessId}/orders?page=1&limit=20&search=${encodeURIComponent(name)}`,
        )
        .then((response) => {
            const body = response.body.data ?? response.body
            return (body.orders as Array<{ customerName: string | null }>).filter(
                (order) => order.customerName === name,
            )
        })
}

describe('Nueva orden tolerante a fallos', () => {
    let seed: CustomizeSeed

    beforeEach(() => {
        cy.viewport(1280, 900)
        seedCustomization().then((value) => {
            seed = value
        })
        loginAsCustomizeOwner()
        // El historial muestra el nombre del cliente en cada tarjeta.
        cy.visit('/dashboard/orders?vista=historial')
    })

    it('si el servidor guardó pero la respuesta se perdió, reintenta con la misma llave y no duplica', () => {
        const name = uniqueName('Reintento')
        const keys: string[] = []
        let calls = 0
        cy.intercept('POST', CREATE, (request) => {
            keys.push(String(request.headers['idempotency-key']))
            calls += 1
            // 1ª vez: el servidor sí crea la orden, pero el navegador recibe un 503.
            if (calls === 1) {
                request.continue((response) => {
                    response.send({
                        statusCode: 503,
                        body: { error: { code: 'SERVICE_UNAVAILABLE', message: 'Caído' } },
                    })
                })
                return
            }
            request.continue()
        }).as('createOrder')

        captureOrder(name)

        cy.wait('@createOrder')
        cy.contains('No pudimos confirmar la orden').should('be.visible')
        cy.wait('@createOrder').its('response.statusCode').should('eq', 201)
        cy.contains('Orden enviada').should('be.visible')
        card(name).should('be.visible').and('not.contain', 'Sin confirmar')
        cy.get('[data-cy="order-outbox"]').should('not.exist')
        cy.then(() => {
            expect(keys).to.have.length(2)
            expect(keys[0]).to.match(/^[a-f0-9]{32}$/)
            expect(keys[1], 'misma llave de idempotencia').to.eq(keys[0])
        })
        serverOrdersNamed(seed, name).should('have.length', 1)
    })

    it('sin conexión la orden queda guardada, sobrevive a recargar la página y se envía sola', () => {
        const name = uniqueName('Sin red')
        cy.intercept('POST', CREATE, { forceNetworkError: true }).as('offlineCreate')

        captureOrder(name)

        cy.wait('@offlineCreate')
        card(name).should('contain', 'Sin confirmar · se reintenta sola')
        cy.get('[data-cy="order-outbox"]').should('contain', '1 orden sin enviar')
        cy.screenshot('order-outbox-retrying', { capture: 'viewport' })
        serverOrdersNamed(seed, name).should('have.length', 0)

        // Vuelve la red y se recarga la página: la orden no se perdió.
        cy.intercept('POST', CREATE, (request) => request.continue()).as('onlineCreate')
        cy.reload()
        cy.wait('@onlineCreate').its('response.statusCode').should('eq', 201)
        card(name).should('be.visible').and('not.contain', 'Sin confirmar')
        cy.get('[data-cy="order-outbox"]').should('not.exist')
        serverOrdersNamed(seed, name).should('have.length', 1)
    })

    it('si el servidor la rechaza, "Corregir y enviar" la reabre con todo lo capturado', () => {
        const name = uniqueName('Rechazo')
        const keys: string[] = []
        cy.intercept('POST', CREATE, (request) => {
            keys.push(String(request.headers['idempotency-key']))
            // 1ª vez: el servidor la rechaza por sus datos (no la guarda).
            if (keys.length === 1) {
                request.reply({
                    statusCode: 422,
                    body: {
                        error: {
                            code: 'INVALID_ORDER_ITEMS',
                            message: 'Algunos productos ya no están disponibles.',
                        },
                    },
                })
                return
            }
            request.continue()
        }).as('createOrder')

        captureOrder(name)

        cy.wait('@createOrder').its('response.statusCode').should('eq', 422)
        cy.contains('No se pudo crear la orden').should('be.visible')
        card(name).should('not.exist')
        cy.get('[data-cy="order-outbox"]')
            .should('contain', '1 necesita corrección')
            .and('contain', 'Algunos productos ya no están disponibles.')
        cy.screenshot('order-outbox-rejected', { capture: 'viewport' })
        cy.viewport(390, 844)
        cy.get('[data-cy="order-outbox"]').should('be.visible')
        cy.screenshot('order-outbox-rejected-mobile', { capture: 'viewport' })
        cy.viewport(1280, 900)
        cy.contains('[data-cy="order-outbox"] button', 'Corregir y enviar').click()
        cy.get('[data-cy="new-order-recovery-notice"]').should('be.visible')
        cy.screenshot('order-outbox-fix-drawer', { capture: 'viewport' })

        cy.get(DRAWER).within(() => {
            cy.get('[data-cy="new-order-recovery-notice"]').should(
                'contain',
                'Esta orden no se pudo crear.',
            )
            cy.get('aside').should('contain', CUSTOMIZE_PRODUCT.name).and('contain', '1 producto')
            cy.contains('button', 'Continuar').click()
            cy.get('input[role="combobox"]').should('have.value', name)
            cy.contains('button', 'Crear orden').click()
        })

        cy.wait('@createOrder').its('response.statusCode').should('eq', 201)
        card(name).should('be.visible')
        cy.get('[data-cy="order-outbox"]').should('not.exist')
        cy.then(() => {
            expect(keys).to.have.length(2)
            // La corregida es otra orden: lleva su propia llave.
            expect(keys[1]).to.not.eq(keys[0])
        })
        serverOrdersNamed(seed, name).should('have.length', 1)
    })

    it('si el servidor falla siempre (500), tras 2 minutos ofrece corregirla y no la duplica', () => {
        const name = uniqueName('Atascada')
        // Reportar a Sentry desde una prueba local no debe llegar al Sentry real.
        cy.intercept('POST', '**sentry.io/**', { statusCode: 200, body: {} }).as('sentry')
        cy.intercept('POST', CREATE, {
            statusCode: 500,
            body: { error: { code: 'INTERNAL_ERROR', message: 'Error interno' } },
        }).as('broken')

        captureOrder(name)
        cy.wait('@broken')
        card(name).should('contain', 'Sin confirmar · se reintenta sola')

        // Simula que ya pasaron 3 minutos desde que se capturó y recarga la página.
        cy.window().then((win) => {
            const key = Object.keys(win.localStorage).find((item) =>
                item.startsWith('pedilo:order-outbox:v1:'),
            )
            expect(key, 'orden guardada en el dispositivo').to.be.a('string')
            const stored = JSON.parse(win.localStorage.getItem(key!)!)
            stored.createdAt = Date.now() - 3 * 60 * 1000
            win.localStorage.setItem(key!, JSON.stringify(stored))
        })
        cy.reload()
        cy.wait('@broken')

        cy.contains('Una orden no logra enviarse').should('be.visible')
        cy.get('[data-cy="order-outbox"]')
            .should('contain', '1 no logra enviarse')
            .and('contain', 'No ha logrado enviarse tras')
        cy.contains('[data-cy="order-outbox"] button', 'Reintentar ahora').should('be.visible')
        cy.screenshot('order-outbox-stuck', { capture: 'viewport' })

        let created = 0
        cy.intercept('POST', CREATE, (request) => {
            created += 1
            request.continue()
        }).as('createOrder')
        cy.contains('[data-cy="order-outbox"] button', 'Corregir y enviar').click()
        cy.get('[data-cy="order-outbox-entry"]').should('have.attr', 'data-status', 'paused')
        cy.get(DRAWER).within(() => {
            cy.get('[data-cy="new-order-recovery-notice"]')
                .should('contain', 'Esta orden no ha logrado enviarse.')
                .and('contain', 'revisa en Pedidos que no se haya guardado ya')
            cy.contains('button', 'Continuar').click()
            cy.get('input[role="combobox"]').should('have.value', name)
            cy.contains('button', 'Crear orden').click()
        })

        cy.wait('@createOrder').its('response.statusCode').should('eq', 201)
        card(name).should('be.visible').and('not.contain', 'Sin confirmar')
        cy.get('[data-cy="order-outbox"]').should('not.exist')
        cy.then(() => expect(created, 'la original quedó descartada').to.eq(1))
        serverOrdersNamed(seed, name).should('have.length', 1)
    })

    it('cerrar el panel por accidente no pierde lo capturado', () => {
        openNewOrder()
        addProduct()
        cy.get(`${DRAWER} button[aria-label="Cerrar nueva orden"]`).click()
        cy.get(DRAWER).should('not.exist')

        openNewOrder().within(() => {
            cy.get('[data-cy="new-order-draft-restored"]').should(
                'contain',
                'Retomamos la orden que estabas capturando.',
            )
            cy.get('aside').should('contain', CUSTOMIZE_PRODUCT.name)
        })
        cy.screenshot('order-draft-restored', { capture: 'viewport' })
        cy.get(DRAWER).within(() => {
            cy.contains('button', 'Empezar de cero').click()
            cy.get('[data-cy="new-order-draft-restored"]').should('not.exist')
            cy.get('aside').should('contain', 'Agrega productos para comenzar.')
        })
        cy.get(`${DRAWER} button[aria-label="Cerrar nueva orden"]`).click()
        openNewOrder().find('[data-cy="new-order-draft-restored"]').should('not.exist')
    })
})
