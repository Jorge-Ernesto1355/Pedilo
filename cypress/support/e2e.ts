import './commands'

// En el build de producción (next start, dev.pedilo.mx) React lanza los avisos de hidratación
// minificados (#418, #423, #425) y el mensaje no dice "hydration". React se recupera solo
// volviendo a pintar en el cliente: no es un error que vea el usuario.
const MINIFIED_HYDRATION_ERROR = /Minified React error #(418|423|425)\b/

Cypress.on('uncaught:exception', (error) => {
    if (/ResizeObserver loop|hydration/i.test(error.message)) return false
    if (MINIFIED_HYDRATION_ERROR.test(error.message)) return false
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

// El recorrido de la Comanda se abre sobre el tablero la primera vez y taparía las pruebas de
// pedidos. En todos los specs (también los de humo) cuenta como ya visto; los specs del
// recorrido definen su propio intercept, que tiene prioridad por ser posterior.
beforeEach(() => {
    cy.intercept('GET', '**/api/v1/account/tours', {
        statusCode: 200,
        body: { success: true, data: { tours: { comanda: Number.MAX_SAFE_INTEGER } } },
    })
})

// Con `next dev`, el indicador de Next (y su botón "Issue" ante avisos como el de hidratación
// que provoca el propio Cypress al poner `scroll-behavior` en <html>) flota abajo a la
// izquierda y tapa botones reales, como la barra del carrito en móvil. No es parte de la app.
Cypress.on('window:before:load', (win) => {
    win.document.addEventListener('DOMContentLoaded', () => {
        const style = win.document.createElement('style')
        style.textContent = 'nextjs-portal { display: none !important; }'
        win.document.head.appendChild(style)
    })
})
