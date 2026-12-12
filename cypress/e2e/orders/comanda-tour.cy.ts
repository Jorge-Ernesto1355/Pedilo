import {
    loginAsCustomizeOwner,
    seedCustomization,
    type CustomizeSeed,
} from './productCustomizationSupport'

// Recorrido de la Comanda: aparece la primera vez (versión guardada por usuario en la base de
// datos), se navega con Siguiente/Atrás/Saltar paso y se guarda al terminarlo o saltarlo.
// El guardado se simula con un servidor falso que conserva el valor entre recargas, como la
// base de datos; la última prueba usa el backend real para el tablero.

const CURRENT_VERSION = 1
const TOTAL_STEPS = 5

type FakeTours = { saved: number | null; saves: number[]; failSaves: boolean }

/** GET/PUT de /account/tours con estado propio (tiene prioridad sobre el stub global). */
function fakeTourServer(initial: number | null, options: { failSaves?: boolean } = {}) {
    const state: FakeTours = { saved: initial, saves: [], failSaves: options.failSaves ?? false }
    cy.intercept('GET', '**/api/v1/account/tours', (request) => {
        request.reply({ success: true, data: { tours: { comanda: state.saved } } })
    }).as('getTours')
    cy.intercept('PUT', '**/api/v1/account/tours/comanda', (request) => {
        const version = (request.body as { version: number }).version
        state.saves.push(version)
        if (state.failSaves) {
            request.reply({ statusCode: 500, body: { success: false } })
            return
        }
        state.saved = Math.max(state.saved ?? 0, version)
        request.reply({ success: true, data: { tour: 'comanda', version: state.saved } })
    }).as('saveTour')
    return state
}

const tour = () => cy.get('[data-cy="comanda-tour"]')
const progress = () => cy.get('[data-cy="comanda-tour-progress"]')
const next = () => cy.get('[data-cy="comanda-tour-next"]')

function openComanda() {
    cy.visit('/dashboard/orders')
    cy.wait('@getTours')
}

function expectNoTour() {
    cy.contains('h1', 'Cocina').should('be.visible')
    // El recorrido espera ~0.6 s a que la Comanda se pinte; se da margen de sobra.
    cy.wait(1500)
    tour().should('not.exist')
}

function expectStep(position: number) {
    progress().should('have.text', `${position} de ${TOTAL_STEPS}`)
}

describe('Comanda: recorrido de bienvenida', () => {
    beforeEach(() => {
        cy.viewport(1280, 860)
        cy.login()
    })

    it('aparece para un usuario que nunca lo vio (versión null)', () => {
        fakeTourServer(null)
        openComanda()
        tour()
            .should('be.visible')
            .and('have.attr', 'role', 'dialog')
            .and('have.attr', 'aria-modal', 'true')
        tour()
            .invoke('attr', 'aria-labelledby')
            .then((id) =>
                cy.get(`[id="${id}"]`).should('have.text', 'Cambia el estado arrastrando'),
            )
        expectStep(1)
        cy.contains('Arrastra un pedido a la siguiente columna para cambiar su estado').should(
            'be.visible',
        )
        cy.get('[data-cy="comanda-tour-skip-all"]').should('be.visible')
    })

    it('también aparece si tiene guardada una versión anterior', () => {
        fakeTourServer(CURRENT_VERSION - 1)
        openComanda()
        tour().should('be.visible')
    })

    it('no aparece si ya tiene la versión actual', () => {
        fakeTourServer(CURRENT_VERSION)
        openComanda()
        expectNoTour()
    })

    it('Siguiente, Atrás y Saltar paso recorren los pasos', () => {
        fakeTourServer(null)
        openComanda()
        expectStep(1)
        cy.get('[data-cy="comanda-tour-back"]').should('be.disabled')

        next().click()
        expectStep(2)
        cy.contains('h2', 'Ordena tus prioridades').should('be.visible')

        cy.get('[data-cy="comanda-tour-back"]').should('not.be.disabled').click()
        expectStep(1)

        cy.get('[data-cy="comanda-tour-skip-step"]').click()
        expectStep(2)
        cy.get('[data-cy="comanda-tour-skip-step"]').click()
        expectStep(3)
        cy.contains('También puedes presionar Enter y el pedido avanza').should('be.visible')
        next().click()
        expectStep(4)
        cy.contains('aparecen los productos de tu menú público').should('be.visible')
        next().click()
        expectStep(5)
        cy.contains('Cambia entre la comanda activa y el historial de pedidos').should('be.visible')

        // Último paso: el botón principal dice Empezar y ya no hay paso que saltar.
        next().should('have.text', 'Empezar')
        cy.get('[data-cy="comanda-tour-skip-step"]').should('not.exist')
        cy.get('[data-cy="comanda-tour-skip-all"]').should('be.visible')
        cy.get('[data-cy="comanda-tour-progress"]').should('have.text', '5 de 5')
        cy.get('[role="progressbar"]').should('have.attr', 'aria-valuenow', '5')
    })

    it('navegando no guarda nada hasta terminar o saltar', () => {
        const server = fakeTourServer(null)
        openComanda()
        next().click()
        cy.get('[data-cy="comanda-tour-back"]').click()
        cy.get('[data-cy="comanda-tour-skip-step"]').click()
        cy.wait(300).then(() => expect(server.saves).to.deep.equal([]))
    })

    it('«Saltar todo» lo guarda y no vuelve a aparecer al recargar', () => {
        const server = fakeTourServer(null)
        openComanda()
        next().click()
        cy.get('[data-cy="comanda-tour-skip-all"]').click()
        tour().should('not.exist')
        cy.wait('@saveTour').its('request.body').should('deep.equal', { version: CURRENT_VERSION })
        cy.then(() => expect(server.saved).to.equal(CURRENT_VERSION))

        cy.reload()
        cy.wait('@getTours')
        expectNoTour()
    })

    it('completar todos los pasos lo guarda', () => {
        const server = fakeTourServer(null)
        openComanda()
        for (let step = 1; step < TOTAL_STEPS; step += 1) {
            expectStep(step)
            next().click()
        }
        expectStep(TOTAL_STEPS)
        next().should('have.text', 'Empezar').click()
        tour().should('not.exist')
        cy.wait('@saveTour').its('request.body').should('deep.equal', { version: CURRENT_VERSION })
        cy.then(() => expect(server.saves).to.deep.equal([CURRENT_VERSION]))

        cy.reload()
        cy.wait('@getTours')
        expectNoTour()
    })

    it('Escape cuenta como saltar todo', () => {
        const server = fakeTourServer(null)
        openComanda()
        tour().should('be.visible')
        cy.get('body').type('{esc}')
        tour().should('not.exist')
        cy.wait('@saveTour')
        cy.then(() => expect(server.saved).to.equal(CURRENT_VERSION))
    })

    it('la X cuenta como saltar todo', () => {
        const server = fakeTourServer(null)
        openComanda()
        cy.get('[data-cy="comanda-tour-close"]')
            .should('have.attr', 'aria-label', 'Cerrar recorrido')
            .click()
        tour().should('not.exist')
        cy.wait('@saveTour')
        cy.then(() => expect(server.saved).to.equal(CURRENT_VERSION))
    })

    it('el teclado se queda dentro del recorrido (Tab, Espacio)', () => {
        fakeTourServer(null)
        openComanda()
        // Al abrir, el foco está en Siguiente y el teclado lo activa. (Enter se prueba en
        // tests/comanda-tour.test.tsx: en Electron, cy.press no activa botones con Enter.)
        next().should('have.focus')
        cy.press(Cypress.Keyboard.Keys.SPACE)
        expectStep(2)
        next().should('have.focus')
        // Tab da la vuelta dentro del diálogo, sin salir a la Comanda.
        for (let press = 0; press < 8; press += 1) {
            cy.press(Cypress.Keyboard.Keys.TAB)
            cy.focused().closest('[data-cy="comanda-tour"]').should('exist')
        }
    })

    it('si el guardado falla, se cierra igual, reintenta y vuelve en la siguiente visita', () => {
        const server = fakeTourServer(null, { failSaves: true })
        openComanda()
        cy.get('[data-cy="comanda-tour-skip-all"]').click()
        // No bloquea: se cierra en el acto y la Comanda sigue usable.
        tour().should('not.exist')
        cy.contains('button', '+ Nueva orden').should('be.visible')
        // Primer intento + dos reintentos en segundo plano (1.5 s y 5 s).
        cy.wait(['@saveTour', '@saveTour', '@saveTour'], { timeout: 12_000 })
        cy.then(() => expect(server.saves).to.have.length(3))
        // En la misma visita no se vuelve a abrir…
        cy.wait(1500)
        tour().should('not.exist')
        // …pero en la siguiente sí, porque no quedó guardado.
        cy.reload()
        cy.wait('@getTours')
        tour().should('be.visible')
    })

    it('se abre una sola vez aunque se vuelva a la Comanda en la misma sesión', () => {
        fakeTourServer(null)
        openComanda()
        tour().should('be.visible')
        cy.get('[data-cy="comanda-tour-skip-all"]').click()
        cy.wait('@saveTour')
        // Navegación interna (sin recargar): ir a historial y volver a Cocina.
        cy.contains('button', 'Historial').click()
        cy.location('search').should('contain', 'vista=historial')
        cy.contains('button', 'Cocina').click()
        expectNoTour()
    })

    it('en el celular cabe completo en la pantalla', () => {
        cy.viewport(375, 700)
        fakeTourServer(null)
        openComanda()
        tour().should('be.visible')
        for (let step = 1; step <= TOTAL_STEPS; step += 1) {
            expectStep(step)
            // Mide con el paso ya asentado (la entrada desliza el contenido unos píxeles).
            cy.wait(400)
            tour().then(($dialog) => {
                const rect = $dialog[0].getBoundingClientRect()
                expect(rect.left, 'izquierda').to.be.at.least(0)
                expect(rect.right, 'derecha').to.be.at.most(375)
                expect($dialog[0].scrollWidth, 'sin desborde horizontal').to.be.at.most(
                    Math.ceil(rect.width),
                )
            })
            next().should('be.visible')
            if (step < TOTAL_STEPS) next().click()
        }
    })
})

/** Enter o Espacio sobre la página (como `kitchen-board`): `trigger` los dispararía en el
 * elemento del centro de la pantalla, que puede ser un botón, y ahí no son atajo de cocina. */
function pressOnPage(key: 'Enter' | ' ') {
    cy.window().then((win) =>
        win.document.body.dispatchEvent(
            new win.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
        ),
    )
    cy.wait(350)
}

type BoardOrder = { id: string; status: string }

/** Cancela lo pendiente y entrega lo listo: el único pedido en juego es el de la prueba. */
function clearBoard(seed: CustomizeSeed) {
    const base = `${seed.api}/businesses`
    cy.request(`${base}/${seed.businessId}/orders?kitchen=true&page=1&limit=100`).then(
        (response) => {
            for (const order of response.body.orders as BoardOrder[]) {
                if (order.status === 'READY')
                    cy.request('POST', `${base}/orders/${order.id}/hand-over`, {})
                else
                    cy.request('PATCH', `${base}/orders/${order.id}/status`, {
                        status: 'CANCELLED',
                    })
            }
        },
    )
}

describe('Comanda: el recorrido no toca los pedidos', () => {
    let seed: CustomizeSeed

    beforeEach(() => {
        cy.viewport(1440, 900)
        seedCustomization().then((value) => {
            seed = value
            clearBoard(value)
        })
        loginAsCustomizeOwner()
    })

    it('sin escrituras a la API de pedidos, ni con Enter o Espacio, mientras está abierto', () => {
        // Un pedido real en Entrando: con la Comanda libre, Enter lo movería a Preparando.
        cy.then(() =>
            cy.request('POST', `${seed.api}/businesses/${seed.businessId}/orders/restaurant`, {
                items: [{ productId: seed.productId, quantity: 1 }],
            }),
        )
            .its('body')
            .then((body) => (body.order ?? body) as { id: string })
            .as('order')

        fakeTourServer(null)
        const orderWrites: string[] = []
        // Cualquier ruta de pedidos: /businesses/<id>/orders/… y /businesses/orders/<id>/….
        cy.intercept({ url: /\/api\/v1\/businesses\/.*orders/ }, (request) => {
            if (request.method !== 'GET') orderWrites.push(`${request.method} ${request.url}`)
        })

        openComanda()
        tour().should('be.visible')
        cy.get<{ id: string }>('@order').then((order) =>
            cy
                .get(
                    `[data-cy="kitchen-column-incoming"] [data-cy="kitchen-ticket"][data-order-id="${order.id}"]`,
                )
                .should('exist'),
        )

        // Enter y Espacio sobre la página, antes y después de recorrer todos los pasos.
        pressOnPage('Enter')
        pressOnPage(' ')
        for (let step = 1; step < TOTAL_STEPS; step += 1) next().click()
        pressOnPage('Enter')
        pressOnPage(' ')
        cy.wait(800)

        cy.then(() => expect(orderWrites, 'escrituras a pedidos').to.deep.equal([]))
        cy.get<{ id: string }>('@order').then((order) =>
            cy
                .get(
                    `[data-cy="kitchen-column-incoming"] [data-cy="kitchen-ticket"][data-order-id="${order.id}"]`,
                )
                .should('exist'),
        )

        // Control: con el recorrido cerrado, el mismo Enter sí mueve el pedido. Así la prueba de
        // arriba detectaría una escritura si el recorrido dejara pasar el teclado.
        cy.get('[data-cy="comanda-tour-skip-all"]').click()
        tour().should('not.exist')
        pressOnPage('Enter')
        // Los movimientos se envían en segundo plano: se espera a que salga la escritura.
        cy.wrap(orderWrites, { timeout: 15_000 }).should('have.length.greaterThan', 0)
        cy.get<{ id: string }>('@order').then((order) =>
            cy
                .get(
                    `[data-cy="kitchen-column-preparing"] [data-cy="kitchen-ticket"][data-order-id="${order.id}"]`,
                    { timeout: 15_000 },
                )
                .should('exist'),
        )

        // Limpieza: el pedido de prueba no se queda en el tablero.
        cy.get<{ id: string }>('@order').then((order) =>
            cy.request({
                method: 'PATCH',
                url: `${seed.api}/businesses/orders/${order.id}/status`,
                body: { status: 'CANCELLED' },
                failOnStatusCode: false,
            }),
        )
    })
})
