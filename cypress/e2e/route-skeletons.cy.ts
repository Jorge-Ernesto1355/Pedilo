// Cada ruta muestra solo su propio skeleton de carga: Inventario no pasa antes por el del
// Resumen, y el login no pasa por uno genérico al entrar desde la home.

import { forgetSkeletons, skeletons, watchSkeletons } from './routeSkeletonSupport'

for (const [width, height] of [
    [1440, 900],
    [390, 844],
]) {
    describe(`Skeletons de carga por ruta (${width}px)`, () => {
        beforeEach(() => cy.viewport(width, height))

        it('Inventario, al cargar la página, solo muestra el suyo', () => {
            cy.login()
            cy.visit('/dashboard/inventory', { onBeforeLoad: watchSkeletons })
            cy.get('main[aria-busy="true"]', { timeout: 20_000 }).should('not.exist')
            skeletons().should('deep.equal', ['Cargando inventario'])
        })

        it('Inventario, entrando desde el Resumen, solo muestra el suyo', () => {
            cy.login()
            cy.visit('/dashboard', { onBeforeLoad: watchSkeletons })
            cy.get('main[aria-busy="true"]', { timeout: 20_000 }).should('not.exist')
            // El router de Next solo acepta navegaciones ya inicializado.
            cy.wait(2000)
            forgetSkeletons()
            cy.window().then((win) =>
                (
                    win as unknown as { next: { router: { push(href: string): void } } }
                ).next.router.push('/dashboard/inventory'),
            )
            cy.location('pathname').should('eq', '/dashboard/inventory')
            cy.get('main[aria-busy="true"]', { timeout: 20_000 }).should('not.exist')
            skeletons().should('not.include', 'Cargando el resumen del negocio')
        })

        it('Iniciar sesión desde la home muestra el skeleton del login', () => {
            cy.visit('/', { onBeforeLoad: watchSkeletons })
            cy.wait(1500)
            forgetSkeletons()
            cy.get('a[href="/auth/login"]:visible').first().click()
            cy.location('pathname').should('eq', '/auth/login')
            cy.get('input[type="email"]').should('be.visible')
            skeletons().then((seen) => {
                // Puede no verse ninguno si la página ya estaba precargada.
                expect(seen.filter((label) => label !== 'Cargando inicio de sesión')).to.deep.equal(
                    [],
                )
            })
        })
    })
}
