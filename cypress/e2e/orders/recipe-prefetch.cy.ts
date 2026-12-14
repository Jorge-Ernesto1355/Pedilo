import {
    CUSTOMIZE_PRODUCT,
    ensureLongCatalog,
    LONG_PRODUCTS,
    loginAsCustomizeOwner,
    seedCustomization,
    type CustomizeSeed,
} from './productCustomizationSupport'

// Nueva orden: primero se pinta el catálogo; después se precarga la receta solo de los
// productos que se están viendo. Lo que está fuera de la pantalla se carga al hacer scroll.

function openNewOrder() {
    cy.visit('/dashboard/orders')
    cy.contains('button', 'Nueva orden').click()
    return cy.get('[aria-labelledby="new-restaurant-order-title"]').should('be.visible')
}

function productIdByName(name: string) {
    return cy
        .contains('[data-cy="public-product-card"]', name)
        .invoke('attr', 'data-product-id')
        .then((id) => String(id))
}

// Las recetas se piden por lotes: GET .../recipes/products?ids=a,b,c
function requestedRecipeIds() {
    return cy
        .get<{ request: { url: string } }[]>('@recipe.all')
        .then((calls) =>
            calls.flatMap((call) =>
                (new URL(call.request.url).searchParams.get('ids') ?? '')
                    .split(',')
                    .filter(Boolean),
            ),
        )
}

describe('Nueva orden: precarga de recetas de lo que se ve', { scrollBehavior: 'center' }, () => {
    let seed: CustomizeSeed

    beforeEach(() => {
        seedCustomization().then((value) => {
            seed = value
            ensureLongCatalog(value)
        })
        loginAsCustomizeOwner()
    })

    it('precarga solo lo visible, lo demás al hacer scroll, y el modal abre con la receta lista', () => {
        cy.viewport(1440, 900)
        cy.intercept({ method: 'GET', pathname: /\/inventory\/recipes\/products$/ }).as('recipe')
        openNewOrder()
        cy.contains('[data-cy="public-product-card"]', CUSTOMIZE_PRODUCT.name).should('be.visible')
        // El primer producto (a la vista) se precarga sin tocarlo.
        cy.then(() => cy.wait('@recipe'))
        cy.wait(600)

        const last = LONG_PRODUCTS.at(-1)!
        productIdByName(last).then((lastId) => {
            requestedRecipeIds().then((ids) => {
                expect(ids).to.include(seed.productId)
                // Lo que está fuera de la pantalla no se pidió.
                expect(ids).not.to.include(lastId)
                expect(ids.length).to.be.lessThan(LONG_PRODUCTS.length + 1)
                expect(new Set(ids).size, 'sin repetidos').to.eq(ids.length)
            })

            // Al bajar, ahora sí se precarga.
            cy.contains('[data-cy="public-product-card"]', last).scrollIntoView()
            cy.wait(600)
            requestedRecipeIds().should((ids) => expect(ids).to.include(lastId))
        })

        // Volver arriba y abrir un producto ya precargado: la receta aparece al instante y no
        // se vuelve a pedir (al subir pueden precargarse otros que recién entran a la vista).
        // Toda la tarjeta abre el modal.
        cy.contains('[data-cy="public-product-card"]', CUSTOMIZE_PRODUCT.name)
            .scrollIntoView()
            .click()
        cy.get('[data-testid="product-customize-dialog"]').within(() => {
            cy.get('[role="status"][aria-label="Cargando receta"]').should('not.exist')
            cy.get('[data-testid="customize-recipe"]').should('contain', '120 g')
        })
        cy.screenshot('recipe-prefetch-modal', { capture: 'viewport' })
        cy.wait(400)
        requestedRecipeIds().should((ids) =>
            expect(ids.filter((id) => id === seed.productId)).to.have.length(1),
        )
    })
})
