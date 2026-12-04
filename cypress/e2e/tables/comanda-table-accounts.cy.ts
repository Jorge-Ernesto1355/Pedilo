import {
    TABLES_OWNER,
    createTablesApi,
    dinerOrderApi,
    loginAsTablesOwner,
    seedTables,
    seedTablesFull,
    startDinerApi,
    type ApiTable,
    type TablesSeed,
} from './tablesSupport'

// Comanda: una cuenta de mesa es UNA tarjeta con todas sus rondas (pedidos). Lo nuevo va
// arriba, lo listo queda compacto y los pedidos sueltos siguen siendo tarjetas normales.

const pad = (orderNumber: number) => String(orderNumber).padStart(3, '0')

function qrRound(seed: TablesSeed, table: ApiTable, productId: string, quantity = 1) {
    return startDinerApi(seed.api, table.qrToken).then((diner) =>
        dinerOrderApi(seed.api, table.qrToken, diner, [{ productId, quantity }]).then(
            (response) => response.body.order,
        ),
    )
}

function approve(seed: TablesSeed, orderId: string) {
    cy.request('POST', `${seed.api}/businesses/orders/${orderId}/approve`)
}

function setStatus(seed: TablesSeed, orderId: string, status: string) {
    cy.request('PATCH', `${seed.api}/businesses/orders/${orderId}/status`, { status })
}

function round(orderNumber: number, options: Partial<Cypress.Timeoutable> = {}) {
    return cy.get(`[data-cy="table-account-round"][data-order-number="${orderNumber}"]`, options)
}

/** La tarjeta de cuenta que contiene esa ronda (las mesas se recrean en cada corrida y
 * el negocio de pruebas conserva tarjetas viejas, así que nunca se busca por "Mesa N"). */
function accountOf(orderNumber: number) {
    return round(orderNumber).closest('[data-cy="table-account-card"]')
}

function pill(label: string) {
    return cy.contains('button', new RegExp(`^${label}`))
}

const countOf = (text: string) => Number(text.replace(/\D/g, ''))

/** El conteo de una pestaña; espera a que deje de decir "–" (cargando). */
function pillCount(label: string) {
    return pill(label)
        .should(($pill) => expect($pill.text()).to.match(/\d/))
        .invoke('text')
        .then(countOf)
}

/** Aserción que reintenta mientras el conteo se actualiza por SSE o por una nueva consulta. */
function expectPillCount(label: string, expected: number) {
    pill(label).should(($pill) => expect(countOf($pill.text())).to.eq(expected))
}

describe('Comanda · una tarjeta por cuenta de mesa', () => {
    let seed: TablesSeed
    let tables: ApiTable[]

    beforeEach(() => {
        seedTablesFull(TABLES_OWNER).then((result) => {
            seed = result
            createTablesApi(result.api, 1, 2, 4).then((created) => {
                tables = created
            })
        })
    })

    after(() => {
        seedTables(TABLES_OWNER)
    })

    it('junta las rondas de la mesa en una tarjeta; otra mesa y un pedido suelto van aparte', () => {
        const looseName = `Suelta${Date.now()}`
        qrRound(seed, tables[0]!, seed.catalog.tacosId, 2).then((first) => {
            approve(seed, first.id)
            qrRound(seed, tables[0]!, seed.catalog.aguaId).then((second) => {
                qrRound(seed, tables[1]!, seed.catalog.aguaId).then((otherTable) => {
                    cy.request(
                        'POST',
                        `${seed.api}/businesses/${seed.businessId}/orders/restaurant`,
                        {
                            customerName: looseName,
                            items: [
                                { productId: seed.catalog.tacosId, quantity: 1, optionIds: [] },
                            ],
                            fulfillmentType: 'PICKUP',
                        },
                    )
                        .its('status')
                        .should('eq', 201)
                    loginAsTablesOwner()
                    cy.visit('/dashboard/orders?vista=historial')

                    // Las dos rondas de la mesa 1 están en la MISMA tarjeta.
                    accountOf(first.orderNumber)
                        .find('[data-cy="table-account-round"]')
                        .should('have.length', 2)
                    accountOf(first.orderNumber).within(() => {
                        cy.get('[data-cy="order-table"]').should('contain.text', 'Mesa 1')
                        round(first.orderNumber)
                            .should('contain.text', 'Ronda 1')
                            .and('contain.text', 'Tacos E2E Mesa')
                        round(second.orderNumber)
                            .should('contain.text', 'Ronda 2')
                            .and('contain.text', 'Agua E2E Mesa')
                            .and('contain.text', 'No llega a cocina')
                    })
                    // La otra mesa es otra tarjeta.
                    accountOf(otherTable.orderNumber).within(() => {
                        cy.get('[data-cy="order-table"]').should('contain.text', 'Mesa 2')
                        cy.get('[data-cy="table-account-round"]').should('have.length', 1)
                        round(first.orderNumber).should('not.exist')
                    })
                    // El pedido suelto sigue siendo una tarjeta normal (sin rondas).
                    cy.contains('article', looseName)
                        .should('be.visible')
                        .find('[data-cy="table-account-round"]')
                        .should('not.exist')

                    // Lo que espera al mesero va primero y manda en el estado de la tarjeta.
                    accountOf(first.orderNumber)
                        .should('have.attr', 'data-account-status', 'PENDING_APPROVAL')
                        .find('[data-cy="table-account-round"]')
                        .first()
                        .should('have.attr', 'data-order-number', String(second.orderNumber))
                    // Solo lo aceptado suma a la cuenta.
                    accountOf(first.orderNumber)
                        .find('[data-cy="table-account-total"]')
                        .should('have.text', '$100.00')
                })
            })
        })
    })

    it('cada ronda se atiende por separado: aceptar, preparar, marcar lista', () => {
        qrRound(seed, tables[0]!, seed.catalog.tacosId).then((first) => {
            qrRound(seed, tables[0]!, seed.catalog.aguaId).then((second) => {
                loginAsTablesOwner()
                cy.visit('/dashboard/orders?vista=historial')
                accountOf(first.orderNumber)
                    .find('[data-cy="table-account-round"]')
                    .should('have.length', 2)

                round(first.orderNumber).find('[data-cy="table-order-approve"]').click()
                round(first.orderNumber)
                    .should('have.attr', 'data-order-status', 'PENDING')
                    .and('contain.text', 'Preparar')
                // La otra ronda sigue esperando: no se mezcla el estado.
                round(second.orderNumber).should(
                    'have.attr',
                    'data-order-status',
                    'PENDING_APPROVAL',
                )

                round(first.orderNumber).contains('button', 'Preparar').click()
                round(first.orderNumber).should('have.attr', 'data-order-status', 'PREPARING')
                round(first.orderNumber).contains('button', 'Marcar listo').click()
                // Lista: queda compacta (sin botones de cocina) pero dentro de la misma tarjeta.
                round(first.orderNumber)
                    .should('have.attr', 'data-order-status', 'READY')
                    .and('contain.text', 'Lista')
                    .and('not.contain.text', 'Marcar listo')
                accountOf(first.orderNumber)
                    .find('[data-cy="table-account-round"]')
                    .should('have.length', 2)
                accountOf(first.orderNumber)
                    .find('[data-cy="table-account-total"]')
                    .should('have.text', '$50.00')

                // Rechazar la otra ronda: sale de la cuenta pero se queda como renglón.
                round(second.orderNumber).find('[data-cy="table-order-reject"]').click()
                cy.get('[data-cy="table-order-reject-confirm"]').click()
                round(second.orderNumber)
                    .should('have.attr', 'data-order-status', 'REJECTED')
                    .and('contain.text', 'Rechazado')
                accountOf(first.orderNumber).should('have.attr', 'data-account-status', 'READY')
            })
        })
    })

    it('cancelar una ronda pide confirmación y no toca las demás', () => {
        qrRound(seed, tables[0]!, seed.catalog.tacosId).then((first) => {
            approve(seed, first.id)
            qrRound(seed, tables[0]!, seed.catalog.aguaId).then((second) => {
                approve(seed, second.id)
                loginAsTablesOwner()
                cy.visit('/dashboard/orders?vista=historial')
                const cancelButton = () =>
                    round(second.orderNumber).find(
                        `[aria-label="Cancelar pedido #${second.orderNumber}"]`,
                    )
                cancelButton().click()
                // Pregunta primero: "No" no cancela nada.
                round(second.orderNumber)
                    .find('[data-cy="order-cancel-confirm"]')
                    .contains('button', 'No')
                    .click()
                round(second.orderNumber).should('have.attr', 'data-order-status', 'PENDING')

                cancelButton().click()
                cy.get('[data-cy="order-cancel-confirm-yes"]').click()
                round(second.orderNumber).should('have.attr', 'data-order-status', 'CANCELLED')
                round(first.orderNumber).should('have.attr', 'data-order-status', 'PENDING')
                accountOf(first.orderNumber)
                    .find('[data-cy="table-account-total"]')
                    .should('have.text', '$50.00')
            })
        })
    })

    it('los conteos de las pestañas cuentan cuentas, no rondas', () => {
        loginAsTablesOwner()
        cy.visit('/dashboard/orders?vista=historial')
        pillCount('Todos').then((todos) =>
            pillCount('Pendientes').then((pendientes) =>
                pillCount('Listas').then((listas) =>
                    pillCount('En preparación').then((enPreparacion) => {
                        qrRound(seed, tables[0]!, seed.catalog.tacosId).then((first) => {
                            approve(seed, first.id)
                            setStatus(seed, first.id, 'PREPARING')
                            setStatus(seed, first.id, 'READY')
                            qrRound(seed, tables[0]!, seed.catalog.aguaId).then((second) => {
                                approve(seed, second.id)
                                // Una cuenta con una ronda lista y otra pendiente: UNA más en
                                // "Todos" (no dos), y una en Pendientes y en Listas.
                                round(second.orderNumber, { timeout: 15000 }).should('exist')
                                expectPillCount('Todos', todos + 1)
                                expectPillCount('Pendientes', pendientes + 1)
                                expectPillCount('Listas', listas + 1)
                                expectPillCount('En preparación', enPreparacion)

                                // Cambiar el estado desde "otro dispositivo" corrige los conteos.
                                setStatus(seed, second.id, 'PREPARING')
                                expectPillCount('Pendientes', pendientes)
                                expectPillCount('En preparación', enPreparacion + 1)

                                pill('Listas').click()
                                // En "Listas" la cuenta sigue trayendo TODAS sus rondas.
                                accountOf(first.orderNumber)
                                    .find('[data-cy="table-account-round"]')
                                    .should('have.length', 2)
                            })
                        })
                    }),
                ),
            ),
        )
    })

    it('buscar el número de una ronda encuentra la cuenta completa', () => {
        qrRound(seed, tables[0]!, seed.catalog.tacosId).then((first) => {
            approve(seed, first.id)
            qrRound(seed, tables[0]!, seed.catalog.aguaId).then((second) => {
                loginAsTablesOwner()
                cy.visit('/dashboard/orders?vista=historial')
                cy.get('input[type="search"]').type(String(first.orderNumber))
                accountOf(first.orderNumber)
                    .find('[data-cy="table-account-round"]')
                    .should('have.length', 2)
                round(second.orderNumber).should('exist')
            })
        })
    })

    it('en el historial (Cancelados) los pedidos van sueltos, con su mesa', () => {
        qrRound(seed, tables[0]!, seed.catalog.tacosId).then((first) => {
            approve(seed, first.id)
            qrRound(seed, tables[0]!, seed.catalog.aguaId).then((second) => {
                approve(seed, second.id)
                setStatus(seed, second.id, 'CANCELLED')
                loginAsTablesOwner()
                cy.visit('/dashboard/orders?vista=historial')
                pill('Cancelados').click()
                cy.contains('article', `#${pad(second.orderNumber)}`)
                    .should('be.visible')
                    .find('[data-cy="order-table"]')
                    .should('contain.text', 'Mesa 1')
                cy.get('[data-cy="table-account-card"]').should('not.exist')
            })
        })
    })

    it('"Ver cuenta" lleva al detalle de la mesa y tocar una ronda abre su detalle', () => {
        qrRound(seed, tables[0]!, seed.catalog.tacosId).then((first) => {
            approve(seed, first.id)
            setStatus(seed, first.id, 'PREPARING')
            setStatus(seed, first.id, 'READY')
            loginAsTablesOwner()
            cy.visit('/dashboard/orders?vista=historial')
            // Una ronda lista es un renglón: al tocarlo abre el detalle del pedido.
            round(first.orderNumber).click()
            cy.get('[role="dialog"]').should('contain.text', `#${pad(first.orderNumber)}`)
            cy.get('button[aria-label="Cerrar detalle"]').click()
            accountOf(first.orderNumber).find('[data-cy="table-account-link"]').click()
            cy.location('pathname').should('eq', `/dashboard/tables/${tables[0]!.id}`)
        })
    })

    it('una ronda nueva del comensal aparece en la misma tarjeta sin recargar', () => {
        qrRound(seed, tables[0]!, seed.catalog.tacosId).then((first) => {
            approve(seed, first.id)
            loginAsTablesOwner()
            cy.visit('/dashboard/orders?vista=historial')
            accountOf(first.orderNumber)
                .find('[data-cy="table-account-round"]')
                .should('have.length', 1)
            qrRound(seed, tables[0]!, seed.catalog.aguaId).then((second) => {
                accountOf(first.orderNumber)
                    .find('[data-cy="table-account-round"]', { timeout: 15000 })
                    .should('have.length', 2)
                round(second.orderNumber).should('contain.text', 'Ronda 2')
            })
        })
    })

    it('en el celular la tarjeta cabe, sin scroll horizontal, y se puede atender', () => {
        cy.viewport(375, 740)
        qrRound(seed, tables[0]!, seed.catalog.tacosId, 2).then((first) => {
            approve(seed, first.id)
            qrRound(seed, tables[0]!, seed.catalog.aguaId).then((second) => {
                loginAsTablesOwner()
                cy.visit('/dashboard/orders?vista=historial')
                accountOf(first.orderNumber).scrollIntoView().should('be.visible')
                cy.document().then((doc) => {
                    expect(doc.documentElement.scrollWidth, 'sin scroll horizontal').to.be.at.most(
                        375,
                    )
                })
                round(second.orderNumber)
                    .find('[data-cy="table-order-approve"]')
                    .scrollIntoView()
                    .should('be.visible')
                    .click()
                round(second.orderNumber).should('have.attr', 'data-order-status', 'PENDING')
                round(first.orderNumber)
                    .contains('button', 'Preparar')
                    .scrollIntoView()
                    .should('be.visible')
            })
        })
    })
})
