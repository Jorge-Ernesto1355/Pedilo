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

/**
 * Deja el negocio de la sesión actual recibiendo pedidos las 24 horas. Fuera de horario el
 * backend rechaza solo ("Restaurante cerrado") los pedidos por aceptar, así que sin esto las
 * pruebas con negocio recién creado (09:00–22:00) fallan si corren de noche.
 */
export function openBusinessAllDay() {
    const shifts = [
        { open: '00:00', close: '12:00' },
        { open: '12:00', close: '00:00' },
    ]
    cy.env(['backendUrl']).then(({ backendUrl }) => {
        const api = `${String(backendUrl).replace(/\/$/, '')}/api/v1`
        cy.request('PUT', `${api}/businesses/ordering-hours`, {
            week: Object.fromEntries(
                ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((day) => [day, shifts]),
            ),
            lastOrderMinutes: 0,
        })
    })
}
