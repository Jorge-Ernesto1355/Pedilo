import { revealDashboardModules } from '../../support/deferredModules'
import {
    createSmokeBusiness,
    loginSmokeOwner,
    SMOKE_PRODUCT,
    type SmokeBusiness,
} from '../../support/smokeBusiness'

// Humo con backend real: cada módulo del panel y cada página pública carga, muestra su título
// y no enseña ningún estado de error. Falla si:
//   - la página cae en la pantalla de error de la app o en una excepción sin capturar,
//   - alguna petición al backend responde 5xx mientras carga,
//   - aparece un aviso de error ("No pudimos cargar…", "Servicio no disponible", etc.).
// Usa un negocio nuevo y desechable (ver support/smokeBusiness.ts).

const ERROR_COPY =
    /No pudimos (cargar|obtener|abrir)|No se pudo cargar|Algo no salió como esperábamos|Algo salió mal|Ocurrió un error|Servicio no disponible|Application error/i

type ServerError = { method: string; url: string; status: number }

let business: SmokeBusiness
let serverErrors: ServerError[] = []

// cypress/support/e2e.ts ya ignora los avisos de hidratación, pero en el build de producción
// (dev.pedilo.mx) React los lanza minificados (#418, #423, #425) y no dicen "hydration".
// React se recupera solo volviendo a pintar en el cliente: no es un error que vea el usuario.
const MINIFIED_HYDRATION_ERROR = /Minified React error #(418|423|425)\b/

beforeEach(() => {
    cy.on('uncaught:exception', (error) =>
        MINIFIED_HYDRATION_ERROR.test(error.message) ? false : undefined,
    )
})

function watchBackendErrors() {
    serverErrors = []
    cy.intercept('**/api/v1/**', (request) => {
        request.on('response', (response) => {
            if (response.statusCode >= 500)
                serverErrors.push({
                    method: request.method,
                    url: request.url,
                    status: response.statusCode,
                })
        })
    })
}

/**
 * Recorre la página de arriba abajo: varios módulos se montan hasta entrar al viewport
 * (IntersectionObserver), y sin el scroll se quedarían como esqueleto para siempre.
 */
function revealWholePage() {
    revealDashboardModules()
    cy.window().then((win) => {
        const viewport = win.innerHeight
        const steps = Math.ceil(win.document.documentElement.scrollHeight / viewport)
        for (let step = 1; step <= steps; step += 1) {
            cy.scrollTo(0, step * viewport, { duration: 0, ensureScrollable: false })
            cy.wait(150)
        }
    })
    revealPendingSkeletons()
    cy.scrollTo('top', { duration: 0, ensureScrollable: false })
}

/**
 * Algunas columnas hacen scroll por su cuenta (por ejemplo /create-menu) y el scroll de la
 * ventana no las mueve: se lleva cada esqueleto pendiente a la vista, uno por uno.
 */
function revealPendingSkeletons(attemptsLeft = 10): void {
    cy.get('body').then(($body) => {
        const pending = $body.find('.animate-pulse:visible')
        if (pending.length === 0 || attemptsLeft === 0) return
        cy.wrap(pending.first()).scrollIntoView({ duration: 0 })
        cy.wait(300)
        revealPendingSkeletons(attemptsLeft - 1)
    })
}

/** Espera a que no quede ningún esqueleto ni contenido marcado como "cargando". */
function waitUntilSettled() {
    revealWholePage()
    cy.get('body', { timeout: 20_000 }).should(($body) => {
        expect($body.find('.animate-pulse:visible'), 'esqueletos de carga').to.have.length(0)
        expect($body.find('[aria-busy="true"]:visible'), 'contenido cargando').to.have.length(0)
    })
}

function expectNoErrors(label: string) {
    waitUntilSettled()
    cy.get('body').should(($body) => {
        const match = $body.text().match(ERROR_COPY)
        expect(match?.[0], `${label}: aviso de error en pantalla`).to.equal(undefined)
        // Las pantallas de error por sección tienen títulos propios («Los pedidos están en
        // pausa»…): se detectan por su marca, no por el texto.
        const screen = $body.find('[data-cy="service-error"]').attr('data-error-screen')
        expect(screen, `${label}: pantalla de error de sección`).to.equal(undefined)
    })
    cy.then(() => {
        expect(serverErrors, `${label}: respuestas 5xx del backend`).to.deep.equal([])
    })
}

/** Visita la ruta, espera su título y comprueba que no haya errores. */
function expectModuleLoads(path: string, heading: string | RegExp) {
    cy.log(`**${path}**`)
    watchBackendErrors()
    cy.visit(path)
    cy.location('pathname').should('eq', path.split('?')[0])
    cy.contains('h1', heading, { timeout: 20_000 }).should('be.visible')
    expectNoErrors(path)
}

describe('Humo · todos los módulos cargan sin errores', () => {
    before(() => {
        createSmokeBusiness('modules').then((created) => {
            business = created
        })
    })

    beforeEach(() => {
        loginSmokeOwner(business)
    })

    const modules: Array<[string, string | RegExp]> = [
        ['/dashboard', 'Ganancias'],
        ['/dashboard/orders', 'Cocina'],
        ['/dashboard/orders?vista=historial', 'Pedidos'],
        ['/dashboard/tables', 'Mesas'],
        ['/dashboard/inventory', 'Inventario'],
        ['/dashboard/products', 'Productos'],
        ['/dashboard/sales', 'Ventas'],
        ['/dashboard/customers', 'Clientes'],
        ['/dashboard/discounts', 'Descuentos'],
        ['/dashboard/achievements', 'Logros'],
        ['/dashboard/insights', 'Cómo va tu negocio'],
        ['/dashboard/account', 'Cuenta'],
    ]

    modules.forEach(([path, heading]) => {
        it(`${path} carga sin errores`, () => {
            expectModuleLoads(path, heading)
        })
    })

    it('el detalle de una mesa carga sin errores', () => {
        const path = `/dashboard/tables/${business.table.id}`
        watchBackendErrors()
        cy.visit(path)
        cy.get('[data-testid="table-detail-title"]', { timeout: 20_000 })
            .should('be.visible')
            .and('contain', `Mesa ${business.table.number}`)
        expectNoErrors(path)
    })

    it('el editor del menú (/create-menu) carga sin errores', () => {
        watchBackendErrors()
        cy.visit('/create-menu')
        cy.get('#business-profile-title', { timeout: 20_000 }).should('be.visible')
        cy.contains('Menú Humo', { timeout: 20_000 }).should('be.visible')
        expectNoErrors('/create-menu')
    })
})

describe('Humo · páginas públicas cargan sin errores', () => {
    before(() => {
        if (!business)
            createSmokeBusiness('modules').then((created) => {
                business = created
            })
    })

    it('el menú público por slug carga con el producto', () => {
        watchBackendErrors()
        cy.visit(`/${business.slug}`)
        cy.contains(SMOKE_PRODUCT.name, { timeout: 20_000 }).should('be.visible')
        expectNoErrors(`/${business.slug}`)
    })

    it('el menú público en /menu/[slug] carga con el producto', () => {
        watchBackendErrors()
        cy.visit(`/menu/${business.slug}`)
        cy.contains(SMOKE_PRODUCT.name, { timeout: 20_000 }).should('be.visible')
        expectNoErrors(`/menu/${business.slug}`)
    })

    it('el menú de la mesa por QR carga con el producto', () => {
        watchBackendErrors()
        cy.visit(`/mesa/${business.table.qrToken}`)
        cy.contains(`Mesa ${business.table.number}`, { timeout: 20_000 }).should('be.visible')
        cy.contains(SMOKE_PRODUCT.name).should('be.visible')
        expectNoErrors('/mesa/[token]')
    })
})
