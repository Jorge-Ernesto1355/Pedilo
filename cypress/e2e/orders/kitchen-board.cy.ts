import {
    CUSTOMIZE_PRODUCT,
    loginAsCustomizeOwner,
    seedCustomization,
    type CustomizeSeed,
} from './productCustomizationSupport'

// Tablero de cocina (KDS) contra el backend real: Entrando → Preparando → Listos → Entregado.
// Usa el escenario de personalización (receta con E2E Cebolla) y deja el tablero vacío antes de
// cada prueba para que el orden y los conteos sean deterministas.
const ONION = 'E2E Cebolla'
// Los cambios de etapa reintentan solos un 500 (unos 8-15 s) antes de revertir.
const AUTO_RETRY_TIMEOUT = 20_000

type ApiOrder = { id: string; orderNumber: number; status: string; handedOverAt?: string | null }

function api(seed: CustomizeSeed, path: string) {
    return `${seed.api}/businesses${path}`
}

/** Cancela lo pendiente y entrega lo listo: el tablero arranca vacío. */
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

function createOrder(seed: CustomizeSeed, item: Record<string, unknown> = {}) {
    return cy
        .request('POST', api(seed, `/${seed.businessId}/orders/restaurant`), {
            items: [{ productId: seed.productId, quantity: 1, ...item }],
        })
        .then((response) => (response.body.order ?? response.body) as ApiOrder)
}

// Solo la tarjeta en su columna: al moverla, el tablero pinta una copia animada (aria-hidden)
// que vuela a su destino y no cuenta como ticket.
function ticket(order: ApiOrder, options?: { timeout: number }) {
    return cy.get(
        `[data-kitchen-list] [data-cy="kitchen-ticket"][data-order-id="${order.id}"]`,
        options,
    )
}

function column(name: 'incoming' | 'preparing' | 'ready') {
    return cy.get(`[data-cy="kitchen-column-${name}"]`)
}

describe('Cocina: tablero por etapas', () => {
    let seed: CustomizeSeed

    beforeEach(() => {
        seedCustomization().then((value) => {
            seed = value
            clearBoard(value)
        })
        loginAsCustomizeOwner()
    })

    it('lleva un pedido de Entrando a entregado con un clic por etapa', () => {
        cy.viewport(1440, 900)
        cy.then(() =>
            createOrder(seed, {
                quantity: 2,
                optionIds: [seed.extraId],
                removedIngredientIds: [seed.ingredients[ONION]],
            }),
        ).as('first')
        cy.then(() => createOrder(seed)).as('second')
        cy.get<ApiOrder>('@first').then((first) =>
            cy.get<ApiOrder>('@second').then((second) => {
                cy.visit('/dashboard/orders')

                // FIFO: el más antiguo arriba; la modificación se ve junto a su producto.
                column('incoming').within(() => {
                    cy.get('[data-cy="kitchen-ticket"]').should('have.length', 2)
                    cy.get('[data-cy="kitchen-ticket"]')
                        .first()
                        .should('have.attr', 'data-order-id', first.id)
                })
                ticket(first).within(() => {
                    cy.contains(`2×`)
                    cy.contains(CUSTOMIZE_PRODUCT.name)
                    cy.get('[data-cy="kitchen-removed"]').should('have.text', `Sin ${ONION}`)
                    cy.get('[data-cy="kitchen-extra"]').should('contain', 'Queso')
                    cy.contains('Comer aquí')
                })
                column('preparing').should('contain', 'No hay pedidos en preparación')
                column('ready').should('contain', 'No hay pedidos pendientes de entrega')
                cy.screenshot('kitchen-board-desktop', { capture: 'viewport' })

                cy.intercept('PATCH', `**/orders/${first.id}/status`).as('status')
                ticket(first).contains('button', 'Empezar a preparar').click()
                // Optimista: se mueve al instante, antes de que responda el servidor.
                column('preparing').find(`[data-order-id="${first.id}"]`).should('exist')
                column('incoming').find(`[data-order-id="${first.id}"]`).should('not.exist')
                cy.wait('@status').its('response.statusCode').should('eq', 200)
                // En Cocina la tarjeta movida es la confirmación: sin aviso de éxito.
                cy.contains('Orden en preparación').should('not.exist')

                ticket(first).within(() => cy.contains(/Empezó ahora|Preparando/))
                ticket(first).contains('button', 'Marcar como listo').click()
                cy.wait('@status').its('response.statusCode').should('eq', 200)
                column('ready').find(`[data-order-id="${first.id}"]`).should('exist')

                cy.intercept('POST', `**/orders/${first.id}/hand-over`).as('handOver')
                ticket(first).contains('button', 'Entregar pedido').click()
                ticket(first).should('not.exist')
                cy.wait('@handOver').its('response.statusCode').should('eq', 200)
                column('ready').should('contain', 'No hay pedidos pendientes de entrega')
                // El otro pedido no se movió ni se duplicó.
                cy.get(`[data-order-id="${second.id}"]`).should('have.length', 1)
                column('incoming').find(`[data-order-id="${second.id}"]`).should('exist')

                // Entregado no es borrado: sigue READY, con la marca, y en el historial.
                cy.then(() => cy.request(api(seed, `/orders/${first.id}`))).then((response) => {
                    expect(response.body.order.status).to.eq('READY')
                    expect(response.body.order.handedOverAt).to.be.a('string')
                })
                cy.contains('button', 'Historial').click()
                cy.location('search').should('eq', '?vista=historial')
                cy.get('input[type="search"]').type(String(first.orderNumber))
                cy.contains(`#${String(first.orderNumber).padStart(3, '0')}`).should('be.visible')
            }),
        )
    })

    it('si el servidor rechaza el cambio, la tarjeta vuelve a su columna con un error', () => {
        cy.viewport(1440, 900)
        cy.then(() => createOrder(seed)).then((order) => {
            cy.visit('/dashboard/orders')
            cy.intercept('PATCH', `**/orders/${order.id}/status`, {
                statusCode: 500,
                body: { error: 'boom' },
            })
            ticket(order).contains('button', 'Empezar a preparar').click()
            // Un 500 se reintenta solo (1 s, 2 s, 4 s, 8 s) antes de revertir y avisar.
            column('incoming')
                .find(`[data-order-id="${order.id}"]`, { timeout: AUTO_RETRY_TIMEOUT })
                .should('exist')
            ticket(order).find('[role="alert"]').should('be.visible')
            column('preparing').find(`[data-order-id="${order.id}"]`).should('not.exist')
        })
    })

    it('marca con texto los pedidos retrasados y mantiene el scroll por columna', () => {
        cy.viewport(1440, 900)
        for (let index = 0; index < 7; index += 1) cy.then(() => createOrder(seed))
        // Media hora después: todos superan el objetivo de Entrando (5 min).
        cy.clock(Date.now() + 30 * 60_000, ['Date'])
        cy.visit('/dashboard/orders')
        column('incoming').within(() => {
            cy.get('[data-cy="kitchen-ticket"]').should('have.length', 7)
            cy.get('[data-cy="kitchen-ticket"]')
                .first()
                .should('have.attr', 'data-urgency', 'critical')
                .and('contain', 'Retrasado')
        })
        // La página no hace scroll: la columna sí, y sin mover a las demás.
        cy.window().then((win) => {
            expect(win.document.documentElement.scrollHeight).to.equal(win.innerHeight)
        })
        column('incoming')
            .find('.lg\\:overflow-y-auto')
            .then(($list) => {
                const list = $list[0]!
                expect(list.scrollHeight).to.be.greaterThan(list.clientHeight)
            })
        cy.screenshot('kitchen-board-urgency', { capture: 'viewport' })
    })

    it('un pedido nuevo aparece sin recargar, una sola vez y resaltado si viene del menú', () => {
        cy.viewport(1440, 900)
        // Aviso en vivo (SSE) controlado por la prueba: el mismo evento llega dos veces para
        // comprobar que no se duplica la tarjeta.
        const stream = { orderId: null as string | null, sent: false }
        cy.intercept('GET', '**/api/orders/events', (request) => {
            const event = (id: string) =>
                `id: event-${id}\nevent: new_order\ndata: ${JSON.stringify({
                    eventId: `event-${id}`,
                    type: 'new_order',
                    orderId: id,
                    restaurantId: seed.businessId,
                    createdAt: new Date().toISOString(),
                    source: 'PUBLIC',
                })}\n\n`
            const body =
                stream.orderId && !stream.sent
                    ? event(stream.orderId) + event(stream.orderId)
                    : ': connected\n\n'
            if (stream.orderId) stream.sent = true
            request.reply({
                statusCode: 200,
                headers: { 'content-type': 'text/event-stream; charset=utf-8' },
                body,
            })
        })
        cy.visit('/dashboard/orders')
        column('incoming').should('contain', 'No hay pedidos nuevos')
        // Pedido del cliente desde el menú público.
        cy.then(() =>
            cy.request('POST', `${seed.api}/businesses/${seed.businessId}/orders`, {
                customer: { name: 'Cliente E2E', phone: '6681234567' },
                fulfillmentType: 'PICKUP',
                items: [{ productId: seed.productId, quantity: 1 }],
            }),
        ).then((response) => {
            const order = (response.body.order ?? response.body) as ApiOrder
            // Los pedidos del menú público esperan aceptación antes de entrar a cocina.
            cy.request('POST', api(seed, `/orders/${order.id}/approve`), {})
            cy.then(() => {
                stream.orderId = order.id
            })
            ticket(order, { timeout: 15_000 }).should('have.length', 1).and('contain', 'Nuevo')
            column('incoming').find('[data-cy="kitchen-ticket"]').should('have.length', 1)
        })
    })

    it('en móvil navega por etapas con pestañas y conserva las mismas acciones', () => {
        cy.viewport(390, 844)
        cy.then(() => createOrder(seed, { removedIngredientIds: [seed.ingredients[ONION]] })).then(
            (order) => {
                cy.visit('/dashboard/orders')
                cy.get('[role="tab"][aria-selected="true"]')
                    .should('contain', 'Entrando')
                    .and('contain', '1')
                column('preparing').should('not.be.visible')
                ticket(order).within(() =>
                    cy.get('[data-cy="kitchen-removed"]').should('be.visible'),
                )
                cy.screenshot('kitchen-board-mobile', { capture: 'viewport' })
                ticket(order).contains('button', 'Empezar a preparar').click()
                cy.contains('[role="tab"]', 'Preparando').should('contain', '1').click()
                ticket(order).contains('button', 'Marcar como listo').should('be.visible')
            },
        )
    })
})

describe('Cocina: Enter y próximos movimientos', () => {
    let seed: CustomizeSeed

    beforeEach(() => {
        seedCustomization().then((value) => {
            seed = value
            clearBoard(value)
        })
        loginAsCustomizeOwner()
    })

    function nextActions() {
        return cy.get('[data-cy="kitchen-next-action"]')
    }

    function pressEnter() {
        // Directo sobre <body>: `trigger` lo dispararía en el elemento que esté al centro de la
        // pantalla (a veces un botón, donde Enter no es atajo de cocina).
        cy.window().then((win) =>
            win.document.body.dispatchEvent(
                new win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
            ),
        )
        // Más que el antirrebote: la siguiente pulsación es deliberada.
        cy.wait(350)
    }

    it('Enter sigue la cola: arranca lo que entra y luego entrega lo que está listo', () => {
        cy.viewport(1440, 900)
        // #L ya está listo; #A y #B acaban de entrar.
        cy.then(() => createOrder(seed)).as('ready')
        cy.get<ApiOrder>('@ready').then((order) => {
            cy.request('PATCH', api(seed, `/orders/${order.id}/status`), { status: 'PREPARING' })
            cy.request('PATCH', api(seed, `/orders/${order.id}/status`), { status: 'READY' })
        })
        cy.then(() => createOrder(seed)).as('a')
        cy.then(() => createOrder(seed)).as('b')
        cy.get<ApiOrder>('@ready').then((ready) =>
            cy.get<ApiOrder>('@a').then((a) =>
                cy.get<ApiOrder>('@b').then((b) => {
                    const label = (order: ApiOrder) =>
                        `#${String(order.orderNumber).padStart(3, '0')}`
                    cy.visit('/dashboard/orders')
                    nextActions().should('have.length', 3)
                    nextActions()
                        .eq(0)
                        .should('contain', `${label(a)}·Entrando→Preparando`)
                    nextActions()
                        .eq(1)
                        .should('contain', `${label(b)}·Entrando→Preparando`)
                    nextActions()
                        .eq(2)
                        .should('contain', `${label(ready)}·Listo→Entregado`)
                    cy.screenshot('kitchen-next-actions', { capture: 'viewport' })

                    pressEnter()
                    column('preparing').find(`[data-order-id="${a.id}"]`).should('exist')
                    nextActions().first().should('contain', label(b))

                    pressEnter()
                    column('preparing').find(`[data-order-id="${b.id}"]`).should('exist')
                    // Recién empezados: no se ofrecen como "Listo" (un Enter de más no los termina).
                    nextActions().should('have.length', 1)
                    nextActions()
                        .first()
                        .should('contain', `${label(ready)}·Listo→Entregado`)

                    pressEnter()
                    ticket(ready).should('not.exist')
                    nextActions().should('have.length', 0)
                    cy.contains('[data-cy="kitchen-next-actions"]', 'Sin movimientos pendientes')

                    // Cada Enter movió exactamente un pedido, un solo paso.
                    for (const order of [a, b])
                        cy.then(() => cy.request(api(seed, `/orders/${order.id}`))).then(
                            (response) => expect(response.body.order.status).to.eq('PREPARING'),
                        )
                    cy.then(() => cy.request(api(seed, `/orders/${ready.id}`))).then((response) => {
                        expect(response.body.order.status).to.eq('READY')
                        expect(response.body.order.handedOverAt).to.be.a('string')
                    })
                }),
            ),
        )
    })

    it('el botón de una tarjeta la adelanta y la cola se recalcula sin duplicados', () => {
        cy.viewport(1440, 900)
        cy.then(() => createOrder(seed)).as('first')
        cy.then(() => createOrder(seed)).as('second')
        cy.then(() => createOrder(seed)).as('third')
        cy.get<ApiOrder>('@first').then((first) =>
            cy.get<ApiOrder>('@third').then((third) => {
                cy.visit('/dashboard/orders')
                nextActions().should('have.length', 3)
                // Adelantar el último sin tocar a los demás.
                ticket(third).contains('button', 'Empezar a preparar').click()
                column('preparing').find(`[data-order-id="${third.id}"]`).should('exist')
                nextActions().should('have.length', 2)
                nextActions().first().should('contain', String(first.orderNumber).padStart(3, '0'))
                nextActions().each(($item) =>
                    expect($item.text()).not.to.contain(String(third.orderNumber).padStart(3, '0')),
                )
            }),
        )
    })

    it('Enter no mueve pedidos mientras se escribe en un campo', () => {
        cy.viewport(1440, 900)
        cy.then(() => createOrder(seed)).then((order) => {
            cy.visit('/dashboard/orders')
            cy.contains('button', 'Tiempos').click()
            cy.get('#kitchen-targets input').first().clear().type('6{enter}')
            cy.wait(400)
            column('incoming').find(`[data-order-id="${order.id}"]`).should('exist')
            cy.then(() => cy.request(api(seed, `/orders/${order.id}`))).then((response) =>
                expect(response.body.order.status).to.eq('PENDING'),
            )
        })
    })

    it('si la API falla, el pedido vuelve a su lugar y encabeza la cola otra vez', () => {
        cy.viewport(1440, 900)
        cy.then(() => createOrder(seed)).then((order) => {
            cy.intercept('PATCH', `**/orders/${order.id}/status`, {
                statusCode: 500,
                body: { error: 'boom' },
            }).as('failing')
            cy.visit('/dashboard/orders')
            nextActions().first().should('contain', String(order.orderNumber).padStart(3, '0'))
            pressEnter()
            cy.wait('@failing')
            column('incoming')
                .find(`[data-order-id="${order.id}"]`, { timeout: AUTO_RETRY_TIMEOUT })
                .should('exist')
            ticket(order).find('[role="alert"]').should('be.visible')
            nextActions().first().should('contain', String(order.orderNumber).padStart(3, '0'))
        })
    })
})

describe('Cocina: conexión', () => {
    let seed: CustomizeSeed
    // Simula el servidor caído para el navegador (el resto del intercept local sigue igual).
    const server = { down: false }

    beforeEach(() => {
        server.down = false
        seedCustomization().then((value) => {
            seed = value
            clearBoard(value)
        })
        loginAsCustomizeOwner()
        cy.intercept({ url: /\/api\/(v1\/businesses|orders\/events)/ }, (request) => {
            if (server.down) request.reply({ forceNetworkError: true })
        })
    })

    function setOnline(online: boolean) {
        cy.window().then((win) => {
            Object.defineProperty(win.navigator, 'onLine', {
                configurable: true,
                get: () => online,
            })
            win.dispatchEvent(new win.Event(online ? 'online' : 'offline'))
        })
    }

    it('sin internet avisa y sigue moviendo pedidos: se guardan y se envían al volver', () => {
        cy.viewport(1440, 900)
        cy.then(() => createOrder(seed)).then((order) => {
            cy.visit('/dashboard/orders')
            ticket(order).should('be.visible')
            cy.intercept('PATCH', '**/orders/*/status').as('status')
            setOnline(false)
            cy.get('[data-cy="kitchen-connection"]')
                .should('have.attr', 'data-connection', 'offline')
                .and('contain', 'Sin conexión a internet')
                .and('contain', 'se envía solo cuando vuelva el internet')
            // La cocina no se detiene: el pedido cambia de etapa en este dispositivo…
            ticket(order).contains('button', 'Empezar a preparar').should('be.enabled').click()
            column('preparing').find(`[data-order-id="${order.id}"]`).should('exist')
            // …pero no se envía nada mientras no haya internet.
            cy.wait(400)
            cy.get('@status.all').should('have.length', 0)
            cy.screenshot('kitchen-offline', { capture: 'viewport' })

            setOnline(true)
            cy.get('[data-cy="kitchen-connection"]').should('not.exist')
            cy.wait('@status', { timeout: 15_000 })
                .its('response.statusCode')
                .should('eq', 200)
            cy.then(() => cy.request(api(seed, `/orders/${order.id}`))).then((response) =>
                expect(response.body.order.status).to.eq('PREPARING'),
            )
        })
    })

    it('con el servidor caído avisa "Servicio no disponible" y se recupera al volver', () => {
        cy.viewport(1440, 900)
        // Canal en vivo que el servidor cierra (como al caerse o reiniciarse): el navegador
        // reconecta, y mientras el servidor esté caído esa reconexión falla.
        cy.intercept('GET', '**/api/orders/events', (request) => {
            if (server.down) request.reply({ forceNetworkError: true })
            else
                request.reply({
                    statusCode: 200,
                    headers: { 'content-type': 'text/event-stream; charset=utf-8' },
                    body: ': connected\n\n',
                })
        })
        cy.then(() => createOrder(seed)).then((order) => {
            cy.visit('/dashboard/orders')
            ticket(order).should('be.visible')
            cy.then(() => {
                server.down = true
            })
            // Tras dos reconexiones fallidas se avisa.
            cy.get('[data-cy="kitchen-connection"]', { timeout: 20_000 })
                .should('have.attr', 'data-connection', 'unavailable')
                .and('contain', 'Servicio no disponible')
            ticket(order).should('be.visible')
            ticket(order).contains('button', 'Empezar a preparar').should('be.disabled')
            cy.screenshot('kitchen-unavailable', { capture: 'viewport' })

            cy.then(() => {
                server.down = false
            })
            cy.get('[data-cy="kitchen-connection"]').contains('button', 'Reintentar').click()
            cy.get('[data-cy="kitchen-connection"]', { timeout: 20_000 }).should('not.exist')
            ticket(order).contains('button', 'Empezar a preparar').should('be.enabled')
        })
    })

    it('al reabrir sin servidor muestra los pedidos guardados en el dispositivo', () => {
        cy.viewport(1440, 900)
        cy.then(() => createOrder(seed, { removedIngredientIds: [seed.ingredients[ONION]] })).then(
            (order) => {
                cy.visit('/dashboard/orders')
                ticket(order).should('be.visible')
                cy.then(() => {
                    server.down = true
                })
                cy.reload()
                cy.get('[data-cy="kitchen-connection"]', { timeout: 20_000 }).should(
                    'contain',
                    'guardados en este dispositivo',
                )
                ticket(order).within(() =>
                    cy.get('[data-cy="kitchen-removed"]').should('have.text', `Sin ${ONION}`),
                )
                ticket(order).contains('button', 'Empezar a preparar').should('be.disabled')
                cy.screenshot('kitchen-device-copy', { capture: 'viewport' })
            },
        )
    })

    it('en Cocina un cambio confirmado no vuelve a leer toda la lista', () => {
        cy.viewport(1440, 900)
        cy.then(() => createOrder(seed)).then((order) => {
            cy.intercept('GET', '**/orders?*kitchen=true*').as('board')
            cy.intercept('PATCH', `**/orders/${order.id}/status`).as('status')
            cy.visit('/dashboard/orders')
            cy.wait('@board')
            ticket(order).contains('button', 'Empezar a preparar').click()
            cy.wait('@status').its('response.statusCode').should('eq', 200)
            cy.wait(1_000)
            cy.get('@board.all').should('have.length', 1)
            column('preparing').find(`[data-order-id="${order.id}"]`).should('exist')
        })
    })
})
