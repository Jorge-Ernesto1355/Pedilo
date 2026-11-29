import {
    TABLES_OTHER_OWNER,
    TABLES_OWNER,
    createTablesApi,
    dinerCallApi,
    loginAsTablesOwner,
    seedTables,
    seedTablesFull,
    startDinerApi,
    type ApiTable,
    type TablesSeed,
} from './tablesSupport'

// "Llamar al mesero" y "Pedir la cuenta": sin duplicados, espera entre llamadas, aviso en el
// panel con el número de mesa, "Atendida" y persistencia al recargar. Backend local real.

type PanelCall = { id: string; tableNumber: number; type: string; createdAt: string }

function pendingCallsApi(api: string) {
    return cy
        .request<{ calls: PanelCall[] }>(`${api}/businesses/tables/calls`)
        .then((response) => response.body.calls)
}

describe('Mesas · llamar al mesero (API)', () => {
    let seed: TablesSeed
    let table: ApiTable

    beforeEach(() => {
        seedTablesFull(TABLES_OWNER).then((result) => {
            seed = result
            createTablesApi(result.api, 1, 2, 4).then((tables) => {
                table = tables[0]!
            })
        })
    })

    after(() => {
        seedTables(TABLES_OWNER)
    })

    it('no duplica la llamada pendiente y "pedir la cuenta" es otro aviso', () => {
        startDinerApi(seed.api, table.qrToken).then((diner) => {
            dinerCallApi(seed.api, table.qrToken, diner, 'WAITER').then((response) => {
                expect(response.status).to.eq(201)
                expect(response.body).to.include({ created: true, cooldownSeconds: 60 })
            })
            startDinerApi(seed.api, table.qrToken).then((other) =>
                dinerCallApi(seed.api, table.qrToken, other, 'WAITER').then((response) => {
                    expect(response.status).to.eq(200)
                    expect(response.body.created).to.eq(false)
                }),
            )
            dinerCallApi(seed.api, table.qrToken, diner, 'BILL').its('status').should('eq', 201)
            pendingCallsApi(seed.api).then((calls) => {
                expect(calls.map((call) => call.type)).to.deep.eq(['WAITER', 'BILL'])
                expect(calls.every((call) => call.tableNumber === 1)).to.eq(true)
            })
        })
    })

    it('"Atendida" la cierra y volver a llamar antes de 60 s responde 429 con Retry-After', () => {
        startDinerApi(seed.api, table.qrToken).then((diner) => {
            dinerCallApi(seed.api, table.qrToken, diner, 'WAITER')
            pendingCallsApi(seed.api).then((calls) => {
                cy.request('POST', `${seed.api}/businesses/tables/calls/${calls[0]!.id}/attend`)
                    .its('body.call.status')
                    .should('eq', 'ATTENDED')
            })
            pendingCallsApi(seed.api).should('have.length', 0)
            dinerCallApi(seed.api, table.qrToken, diner, 'WAITER', false).then((response) => {
                expect(response.status).to.eq(429)
                expect(response.body.error?.code).to.eq('RATE_LIMITED')
                expect(Number(response.headers['retry-after'])).to.be.within(1, 60)
                expect(response.body.error?.message).to.match(/Podrás llamar de nuevo/)
            })
        })
    })

    it('exige la sesión del comensal y otro restaurante no ve ni atiende las llamadas', () => {
        cy.request({
            method: 'POST',
            url: `${seed.api}/public/tables/${table.qrToken}/calls`,
            body: { type: 'WAITER' },
            failOnStatusCode: false,
        })
            .its('status')
            .should('eq', 401)
        startDinerApi(seed.api, table.qrToken).then((diner) =>
            dinerCallApi(seed.api, table.qrToken, diner, 'WAITER'),
        )
        pendingCallsApi(seed.api).then((calls) => {
            seedTables(TABLES_OTHER_OWNER).then((otherApi) => {
                pendingCallsApi(otherApi).should('have.length', 0)
                cy.request({
                    method: 'POST',
                    url: `${otherApi}/businesses/tables/calls/${calls[0]!.id}/attend`,
                    failOnStatusCode: false,
                })
                    .its('status')
                    .should('eq', 404)
            })
        })
    })
})

describe('Mesas · llamar al mesero (pantallas)', () => {
    let seed: TablesSeed
    let table: ApiTable

    beforeEach(() => {
        seedTablesFull(TABLES_OWNER).then((result) => {
            seed = result
            createTablesApi(result.api, 1, 2, 4).then((tables) => {
                table = tables[0]!
            })
        })
        cy.clearAllLocalStorage()
    })

    after(() => {
        seedTables(TABLES_OWNER)
    })

    it('el comensal llama, ve la confirmación y el botón queda en espera', () => {
        cy.visit(`/mesa/${table.qrToken}`)
        cy.get('[data-testid="diner-call-waiter"]').should('have.text', 'Llamar al mesero').click()
        cy.get('[data-testid="diner-call-message"]').should('have.text', 'Ya avisamos al mesero.')
        cy.get('[data-testid="diner-call-waiter"]')
            .should('be.disabled')
            .and('have.attr', 'data-call-state', 'pending')
            .and('contain.text', 'Mesero avisado')
        // Pedir la cuenta sigue disponible (es otro aviso).
        cy.get('[data-testid="diner-call-bill"]').should('not.be.disabled')
    })

    it('si la mesa ya llamó desde otro celular, ve que la llamada ya fue enviada', () => {
        startDinerApi(seed.api, table.qrToken).then((other) =>
            dinerCallApi(seed.api, table.qrToken, other, 'BILL'),
        )
        cy.visit(`/mesa/${table.qrToken}`)
        cy.get('[data-testid="diner-call-bill"]')
            .should('have.attr', 'data-call-state', 'pending')
            .and('contain.text', 'Cuenta pedida')
    })

    it('después de atendida, el botón espera unos segundos antes de volver a llamar', () => {
        cy.visit(`/mesa/${table.qrToken}`)
        cy.get('[data-testid="diner-call-waiter"]').click()
        cy.get('[data-testid="diner-call-waiter"]').should(
            'have.attr',
            'data-call-state',
            'pending',
        )
        pendingCallsApi(seed.api).then((calls) =>
            cy.request('POST', `${seed.api}/businesses/tables/calls/${calls[0]!.id}/attend`),
        )
        cy.get('[data-testid="diner-call-waiter"]', { timeout: 10000 })
            .should('have.attr', 'data-call-state', 'cooldown')
            .and('be.disabled')
            .invoke('text')
            .should('match', /Llamar al mesero \(\d+ s\)/)
    })

    it('el panel muestra qué mesa llama, se marca atendida y sigue visible al recargar', () => {
        startDinerApi(seed.api, table.qrToken).then((diner) =>
            dinerCallApi(seed.api, table.qrToken, diner, 'WAITER'),
        )
        loginAsTablesOwner()
        cy.visit('/dashboard/tables')
        cy.get('[data-testid="table-card"][data-table-number="1"]')
            .should('have.attr', 'data-has-call', 'true')
            .find('[data-testid="table-call-badge"]')
            .should('contain.text', 'Llama al mesero')
        cy.reload()
        cy.get('[data-testid="table-card"][data-table-number="1"]')
            .find('[data-testid="table-call-badge"]')
            .should('be.visible')

        cy.visit(`/dashboard/tables/${table.id}`)
        cy.get('[data-testid="table-call"][data-call-type="WAITER"]').should('be.visible')
        cy.get('[data-testid="table-call-attend"]').click()
        cy.get('[data-testid="table-call"]').should('not.exist')
        pendingCallsApi(seed.api).should('have.length', 0)
    })
})
