// En una carga completa, el resumen y Ventas reciben las cifras de "Hoy" desde el servidor
// (getOverviewInitialData) y el navegador no las pide: los mocks de cy.intercept no
// aplicarían. En una navegación interna (isClientNavigation) el servidor no las consulta y
// el cliente pide todos los periodos, así que los intercepts definen los datos.

/** Espera a que React hidrate el área protegida. */
export function waitForProtectedShellHydration() {
    // El indicador de tiempo real sale de "Conectando" solo después de hidratar: un clic
    // anterior haría una carga completa del documento (con datos del servidor).
    cy.get('[aria-label^="Estado de actualizaciones"]', { timeout: 15_000 }).should(
        'not.have.attr',
        'aria-label',
        'Estado de actualizaciones: Conectando',
    )
}

/** Abre `pathname` desde la navegación del dashboard, sin recargar el documento. */
export function visitViaClientNavigation(pathname: string) {
    cy.visit('/dashboard/account')
    waitForProtectedShellHydration()
    // Escritorio o móvil: se usa la navegación visible en el viewport actual. Las secciones
    // que no viven en la barra (Ventas, Clientes, Productos…) se abren desde "Más".
    const bars = 'nav[aria-label="Navegación principal"], nav[aria-label="Navegación móvil"]'
    cy.get(bars)
        .filter(':visible')
        .first()
        .then(($bar) => {
            const direct = $bar.find(`a[href="${pathname}"]:visible`)
            if (direct.length) {
                cy.wrap(direct.first()).click()
                return
            }
            cy.wrap($bar).find('button[aria-label="Más secciones"]').click()
            // El panel de "Más" se monta en un portal, fuera de la barra.
            cy.get(`a[href="${pathname}"]`).filter(':visible').first().click()
        })
    // En local, `next dev` compila la ruta la primera vez y el cambio puede tardar.
    cy.location('pathname', { timeout: 20_000 }).should('eq', pathname)
}
