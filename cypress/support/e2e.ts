import './commands'

Cypress.on('uncaught:exception', (error) => {
    if (/ResizeObserver loop|hydration/i.test(error.message)) return false
    // Next's development RSC performance probe can receive a negative mark
    // timestamp after Cypress changes the browser clock during navigation.
    // It is emitted by react-server-dom-webpack, does not affect rendering,
    // and is not present in the production bundle.
    if (/cannot have a negative time stamp/i.test(error.message)) return false
})

// Los negocios de prueba ganan logros mientras corren las suites, y el Resumen abre una
// celebración que tapa la pantalla. Fuera de las pruebas de humo (que usan el backend tal
// cual) se responde sin logros; un spec que quiera probarlos puede definir su intercept.
const NO_ACHIEVEMENTS = {
    businessName: 'E2E',
    timezone: 'America/Mazatlan',
    generatedAt: new Date(0).toISOString(),
    summary: { unlocked: 0, total: 0 },
    streak: { current: 0, longest: 0, activeThisWeek: false },
    next: [],
    records: [],
    tracks: [],
}

beforeEach(() => {
    if (Cypress.spec.relative.includes('/smoke/')) return
    cy.intercept('GET', '**/api/v1/dashboard/achievements*', {
        statusCode: 200,
        body: NO_ACHIEVEMENTS,
    })
})
