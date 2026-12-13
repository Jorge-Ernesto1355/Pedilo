// Lo que pide un cliente desde el menú público llega como solicitud (PENDING_APPROVAL) a la
// bandeja de la cocina, y solo entra como "Entrando" (Pendiente) cuando el restaurante la acepta.

/** El cliente acaba de confirmar: el modal muestra el seguimiento mientras el restaurante decide. */
export function assertOrderAwaitingReview() {
    cy.get('[role="dialog"][data-cy="order-confirmation"]')
        .should('be.visible')
        .find('[data-cy="order-tracking"]')
        .should('have.attr', 'data-state', 'REVIEWING')
        .and('contain', 'Estamos revisando tu pedido')
}

/** El dueño acepta desde la bandeja de la cocina la solicitud del cliente `customer`. */
export function acceptCustomerRequest(customer: string) {
    cy.visit('/dashboard/orders')
    openRequestsTray()
    cy.contains('[data-cy="request-card"]', customer, { timeout: 15_000 })
        .find('[data-cy="request-card-accept"]')
        .click()
    cy.contains('[data-cy="request-card"]', customer, { timeout: 15_000 }).should('not.exist')
}

/** La bandeja empieza plegada ("Tienes N pedidos pendientes por aceptar"): la despliega. */
export function openRequestsTray() {
    cy.get('[data-cy="requests-alert"]', { timeout: 15_000 }).then(($alert) => {
        if ($alert.attr('aria-expanded') !== 'true') cy.wrap($alert).click()
    })
    cy.get('[data-cy="requests-alert"]').should('have.attr', 'aria-expanded', 'true')
}
