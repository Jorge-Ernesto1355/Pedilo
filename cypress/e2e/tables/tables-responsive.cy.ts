import { assertPageFitsViewport, assertTouchTargets } from '../../support/responsive'
import { TABLES_OWNER, createTablesApi, loginAsTablesOwner, seedTables } from './tablesSupport'

// Composición móvil de /dashboard/tables y de la navegación con el enlace "Mesas".

describe('Mesas · móvil', () => {
    beforeEach(() => {
        seedTables(TABLES_OWNER).then((api) => createTablesApi(api, 1, 6, 4))
        cy.viewport(375, 740)
        loginAsTablesOwner()
        cy.visit('/dashboard/tables')
        cy.get('[data-testid="table-card"]').should('have.length', 6)
    })

    after(() => {
        seedTables(TABLES_OWNER)
    })

    it('la cuadrícula cabe en pantalla y los botones se pueden tocar', () => {
        assertPageFitsViewport()
        assertTouchTargets('[data-testid="table-edit-open"]', 36)
        assertTouchTargets('[data-testid="table-delete-open"]', 36)
        // Dos columnas en móvil.
        cy.get('[data-testid="table-card"]').then(($cards) => {
            const tops = Array.from($cards, (element) => element.getBoundingClientRect().top)
            expect(tops[0]).to.eq(tops[1])
            expect(tops[2]).to.be.greaterThan(tops[0]!)
        })
    })

    it('la navegación móvil muestra "Mesas" en una sola fila', () => {
        cy.get('nav[aria-label="Navegación móvil"] a').then(($links) => {
            // "Pedidos" va elevado unos píxeles a propósito; una segunda fila estaría ~64 px abajo.
            const tops = Array.from($links, (link) => link.getBoundingClientRect().top)
            // Productos, Ventas, Clientes, Descuentos y Logros viven en "Más".
            expect($links).to.have.length(4)
            expect(
                Math.max(...tops) - Math.min(...tops),
                'todos los enlaces en la misma fila',
            ).to.be.lessThan(10)
        })
        cy.get('nav[aria-label="Navegación móvil"]')
            .contains('a', 'Mesas')
            .should('be.visible')
            .and('have.attr', 'aria-current', 'page')
    })

    it('los formularios caben en pantalla', () => {
        cy.get('[data-testid="table-create-open"]').click()
        cy.get('[data-testid="table-form-modal"]').should('be.visible')
        assertPageFitsViewport()
        assertTouchTargets('[aria-label="Una persona más"]')
        // El botón flotante "Nueva orden" no debe tapar el botón de guardar del modal.
        cy.get('[data-testid="table-form-submit"]').should(($button) => {
            const rect = $button[0]!.getBoundingClientRect()
            const hit = $button[0]!.ownerDocument.elementFromPoint(
                rect.left + rect.width * 0.75,
                rect.top + rect.height / 2,
            )
            expect($button[0]!.contains(hit), 'guardar recibe el toque').to.eq(true)
        })
    })
})

describe('Mesas · escritorio', () => {
    before(() => {
        seedTables(TABLES_OWNER).then((api) => createTablesApi(api, 1, 12, 4))
    })

    after(() => {
        seedTables(TABLES_OWNER)
    })

    ;[768, 1024, 1280, 1366, 1440].forEach((width) => {
        it(`la barra superior con "Mesas" no se desborda a ${width}px`, () => {
            cy.viewport(width, 900)
            loginAsTablesOwner()
            cy.visit('/dashboard/tables')
            cy.get('[data-testid="table-card"]').should('have.length', 12)
            assertPageFitsViewport()
            cy.get('nav[aria-label="Navegación principal"] a[aria-label="Mesas"]').should(
                'be.visible',
            )
            // El encabezado recorta lo que no cabe: hay que medir que nada se encime ni se salga.
            cy.document().should((doc) => {
                const logo = doc
                    .querySelector('header a[href="/dashboard"]')!
                    .getBoundingClientRect()
                const links = Array.from(
                    doc.querySelectorAll('nav[aria-label="Navegación principal"] a'),
                    (link) => link.getBoundingClientRect(),
                )
                const account = doc
                    .querySelector('header button[aria-haspopup="menu"]')!
                    .getBoundingClientRect()
                const more = doc
                    .querySelector('nav[aria-label="Navegación principal"] button[aria-label="Más secciones"]')!
                    .getBoundingClientRect()
                expect(links).to.have.length(4)
                expect(logo.right, 'logo antes del menú').to.be.at.most(links[0]!.left)
                expect(links[3]!.right, '"Más" después de los enlaces').to.be.at.most(more.left)
                expect(more.right, 'menú antes de la cuenta').to.be.at.most(account.left)
                expect(account.right, 'cuenta dentro de la pantalla').to.be.at.most(width)
                // "Editar menú" en una sola línea.
                const editMenu = doc
                    .querySelector('header a[href="/create-menu"]')!
                    .getBoundingClientRect()
                expect(editMenu.height, 'Editar menú sin partirse').to.be.below(40)
            })
        })
    })
})
