// Al entrar a Pedidos se ve el skeleton de la vista que se abre: la comanda (Cocina) por defecto
// y el historial solo con ?vista=historial. Antes la comanda enseñaba primero el del historial.

import { forgetSkeletons, skeletons, watchSkeletons } from '../routeSkeletonSupport'

const HISTORY = 'Cargando pedidos'
const KITCHEN = 'Cargando cocina'

function visit(path: string) {
    cy.visit(path, {
        onBeforeLoad(win) {
            watchSkeletons(win)
            cy.spy(win.console, 'error').as('consoleError')
        },
    })
}

function noHydrationErrors() {
    cy.get('@consoleError').then((spy) => {
        const messages = (spy as unknown as sinon.SinonSpy)
            .getCalls()
            .map((call) => String(call.args[0]))
            .filter((text) => /hydrat|did not match/i.test(text))
        expect(messages, 'errores de hidratación').to.have.length(0)
    })
}

for (const [width, height] of [
    [1440, 900],
    [390, 844],
]) {
    describe(`Pedidos: skeleton de carga (${width}px)`, () => {
        beforeEach(() => {
            cy.viewport(width, height)
            cy.login()
            // Lento a propósito: da tiempo de ver los skeletons.
            cy.intercept('GET', '**/businesses/*/orders*', (request) => {
                request.reply({ delay: 1500, body: { orders: [], page: 1, limit: 20, total: 0 } })
            }).as('orders')
        })

        it('la comanda solo muestra el skeleton de la comanda', () => {
            visit('/dashboard/orders')
            cy.contains('h1', 'Cocina').should('be.visible')
            cy.wait('@orders')
            skeletons().should('include', KITCHEN).and('not.include', HISTORY)
            noHydrationErrors()
        })

        it('el historial solo muestra el skeleton del historial', () => {
            visit('/dashboard/orders?vista=historial')
            cy.wait('@orders')
            skeletons().should('include', HISTORY).and('not.include', KITCHEN)
            noHydrationErrors()
        })

        it('entrando desde el resumen tampoco aparece el del historial', () => {
            visit('/dashboard')
            forgetSkeletons()
            cy.get('a[href="/dashboard/orders"]:visible').first().click()
            cy.contains('h1', 'Cocina').should('be.visible')
            skeletons().should('not.include', HISTORY)
        })
    })
}
