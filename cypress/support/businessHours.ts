/**
 * Elige una hora ("HH:mm", 24 horas) en el selector de ruedas de "Horario de atención".
 * Usa el teclado sobre cada rueda (Inicio y flecha abajo), que no depende del desplazamiento.
 */
export function setBusinessTime(field: 'open' | 'close', value: string) {
    const [hour, minute] = value.split(':').map(Number)
    const positions = {
        // La rueda de horas va 12, 1, 2 … 11.
        hour: hour % 12,
        minute: minute / 5,
        period: hour < 12 ? 0 : 1,
    }
    cy.get(`#${field}-time`).click()
    for (const [column, index] of Object.entries(positions)) {
        cy.get(`[data-cy="${field}-time-wheel-${column}"]`)
            .focus()
            .type(`{home}${'{downArrow}'.repeat(index)}`)
    }
    cy.get(`#${field}-time`).should('have.attr', 'data-value', value)
}
