import {
    ensureLongCatalog,
    LONG_PRODUCTS,
    CUSTOMIZE_EXTRA,
    CUSTOMIZE_PRODUCT,
    ingredientStock,
    loginAsCustomizeOwner,
    seedCustomization,
    type CustomizeSeed,
} from './productCustomizationSupport'

// Nueva orden → tocar un producto abre "Personaliza tu pedido": receta para quitar
// ingredientes, extras y cantidad. Corre contra el backend real (escenario propio).
const ONION = 'E2E Cebolla'
const CILANTRO = 'E2E Cilantro'
const BEEF = 'E2E Carne asada'

function openNewOrder() {
    cy.visit('/dashboard/orders')
    cy.contains('button', 'Nueva orden').click()
    return cy
        .get('[role="dialog"][aria-labelledby="new-restaurant-order-title"]')
        .should('be.visible')
}

function customizeDialog() {
    return cy.get('[data-testid="product-customize-dialog"]').should('be.visible')
}

// Centrar al hacer clic: pegado arriba, el foco desplaza la página bajo el encabezado fijo entre
// mousedown y click, y el clic cae en el encabezado o en el fondo del panel (que lo cierra).
describe('Nueva orden: personalizar producto (receta + extras)', { scrollBehavior: 'center' }, () => {
    let seed: CustomizeSeed

    beforeEach(() => {
        seedCustomization().then((value) => {
            seed = value
        })
        loginAsCustomizeOwner()
    })

    it('quita un ingrediente, agrega un extra y la modificación llega a la comanda', () => {
        cy.viewport(1280, 900)
        cy.intercept('POST', '**/orders/restaurant').as('createOrder')
        // Toda la tarjeta abre el modal: aquí se toca la imagen, no el nombre ni el botón.
        openNewOrder().within(() => cy.get(`[data-product-image="${seed.productId}"]`).click())

        customizeDialog().within(() => {
            cy.contains('h2', CUSTOMIZE_PRODUCT.name)
            cy.get('[data-testid="customize-recipe"]').within(() => {
                cy.contains('li', BEEF).should('contain', '120 g')
                cy.contains('li', ONION).should('contain', '20 g')
                cy.contains('li', CILANTRO).should('contain', '10 g')
                cy.get('input[type="checkbox"]').should('have.length', 3).and('be.checked')
            })
            cy.contains('h3', 'Extras')
            cy.get('[data-testid="customize-total"]').should('have.text', '$30.00')

            cy.get(`input[aria-label="Incluir ${ONION}"]`).uncheck()
            cy.contains('li', ONION).should('contain', `Sin ${ONION}`)
            cy.get(`button[aria-label="Agregar ${CUSTOMIZE_EXTRA.name}"]`).click()
            cy.get('[data-testid="customize-total"]').should('have.text', '$40.00')
            cy.get('button[aria-label="Agregar una unidad"]').click()
            cy.get('[data-testid="customize-quantity"]').should('have.text', '2')
            cy.get('[data-testid="customize-total"]').should('have.text', '$80.00')
            cy.get('[data-testid="customize-price-breakdown"]').should(
                'contain',
                'Base $30.00 · Extras +$10.00',
            )
        })
        cy.screenshot('product-customization-desktop', { capture: 'viewport' })
        cy.contains('[data-testid="product-customize-dialog"] button', 'Agregar al pedido').click()
        cy.get('[data-testid="product-customize-dialog"]').should('not.exist')

        // El mismo producto sin cambios es otro renglón: no hereda "Sin cebolla".
        cy.get('[aria-labelledby="new-restaurant-order-title"]').within(() =>
            cy.contains('button', CUSTOMIZE_PRODUCT.name).click(),
        )
        customizeDialog().within(() => {
            cy.focused().should('contain', 'Agregar al pedido')
            cy.get(`input[aria-label="Incluir ${ONION}"]`).should('be.checked')
            cy.contains('button', 'Agregar al pedido').click()
        })

        cy.get('[aria-labelledby="new-restaurant-order-title"] aside').within(() => {
            cy.contains('3 productos')
            cy.contains(`Sin ${ONION}`).should('have.length', 1)
            cy.contains('$110.00')
            cy.contains('button', 'Continuar').click()
        })
        cy.contains('[role="dialog"] button', 'Crear orden').click()

        cy.wait('@createOrder').then(({ request, response }) => {
            expect(request.body.items).to.deep.equal([
                {
                    productId: seed.productId,
                    quantity: 2,
                    optionIds: [seed.extraId],
                    removedIngredientIds: [seed.ingredients[ONION]],
                },
                { productId: seed.productId, quantity: 1, optionIds: [] },
            ])
            expect(response?.statusCode).to.eq(201)
            const items = (response?.body.order ?? response?.body).items
            expect(items[0].removedIngredients).to.deep.equal([
                { ingredientId: seed.ingredients[ONION], name: ONION },
            ])
            expect(items[1].removedIngredients).to.deep.equal([])
        })
        cy.contains(`Sin ${ONION}`).should('be.visible')
        cy.screenshot('product-customization-comanda', { capture: 'viewport' })
    })

    it('no descuenta el ingrediente quitado al marcar Lista y la receta no cambia', () => {
        let before: Record<string, number>
        cy.then(() => ingredientStock(seed)).then((stock) => {
            before = stock
        })
        cy.then(() =>
            cy.request('POST', `${seed.api}/businesses/${seed.businessId}/orders/restaurant`, {
                items: [
                    {
                        productId: seed.productId,
                        quantity: 2,
                        removedIngredientIds: [seed.ingredients[ONION]],
                    },
                ],
            }),
        ).then((created) => {
            const order = created.body.order ?? created.body
            cy.request('PATCH', `${seed.api}/businesses/orders/${order.id}/status`, {
                status: 'PREPARING',
            })
            cy.request('PATCH', `${seed.api}/businesses/orders/${order.id}/status`, {
                status: 'READY',
            })
        })
        cy.then(() => ingredientStock(seed)).then((after) => {
            expect(before[ONION] - after[ONION], 'cebolla quitada').to.eq(0)
            expect(before[BEEF] - after[BEEF], 'carne: 2 × 120 g').to.eq(240)
            expect(before[CILANTRO] - after[CILANTRO], 'cilantro: 2 × 10 g').to.eq(20)
        })
        cy.then(() =>
            cy.request(
                `${seed.api}/businesses/${seed.businessId}/inventory/recipes/products/${seed.productId}`,
            ),
        ).then((recipe) => {
            expect(
                recipe.body.lines.map((line: { ingredientName: string }) => line.ingredientName),
            ).to.have.members([BEEF, ONION, CILANTRO])
        })
    })

    it('rechaza quitar un ingrediente que no es de la receta del producto', () => {
        cy.then(() =>
            cy.request({
                method: 'POST',
                url: `${seed.api}/businesses/${seed.businessId}/orders/restaurant`,
                body: {
                    items: [
                        {
                            productId: seed.productId,
                            quantity: 1,
                            removedIngredientIds: ['ingrediente-ajeno'],
                        },
                    ],
                },
                failOnStatusCode: false,
            }),
        ).then((response) => {
            expect(response.status).to.eq(400)
            expect(JSON.stringify(response.body)).to.contain('ORDER_INVALID_REMOVED_INGREDIENTS')
        })
    })

    it('en móvil se abre al tocar el producto y el carrito muestra "Sin …"', () => {
        cy.viewport(390, 844)
        // En móvil se toca el precio: cualquier parte de la tarjeta abre el modal.
        openNewOrder().within(() =>
            cy.get(`[data-product-id="${seed.productId}"]`).contains('$30.00').click(),
        )
        customizeDialog().within(() => {
            cy.get(`input[aria-label="Incluir ${CILANTRO}"]`).uncheck()
            cy.contains(`Sin ${CILANTRO}`)
            cy.contains('button', 'Agregar al pedido').should('be.visible')
        })
        cy.screenshot('product-customization-mobile', { capture: 'viewport' })
        cy.contains('[data-testid="product-customize-dialog"] button', 'Agregar al pedido').click()
        cy.get('[aria-labelledby="new-restaurant-order-title"]')
            .contains('button[aria-expanded]', '1 producto')
            .click()
        cy.get('[aria-label="Productos de la orden"]').should('contain', `Sin ${CILANTRO}`)
    })

    it('un producto sin ingredientes ni extras abre un modal compacto que lo explica', () => {
        cy.then(() => ensureLongCatalog(seed))
        const plain = LONG_PRODUCTS[0]!
        for (const [width, height, name] of [
            [1440, 900, 'desktop'],
            [390, 844, 'mobile'],
        ] as const) {
            cy.viewport(width, height)
            openNewOrder().within(() => {
                // En móvil se ve una categoría a la vez.
                cy.contains('button', 'E2E Lista larga').click()
                cy.contains('[data-cy="public-product-card"]', plain).click()
            })
            customizeDialog().within(() => {
                cy.get('[data-testid="customize-nothing"]').should(
                    'contain',
                    'Este producto no tiene ingredientes ni extras para personalizar.',
                )
                cy.get('[data-testid="customize-recipe"]').should('not.exist')
                cy.get('[data-testid="customize-total"]').should('have.text', '$50.00')
            })
            cy.screenshot(`product-without-customization-${name}`, { capture: 'viewport' })
            cy.contains(
                '[data-testid="product-customize-dialog"] button',
                'Agregar al pedido',
            ).click()
            cy.get('[data-testid="product-customize-dialog"]').should('not.exist')
        }
    })

    it('con teclado: Enter agrega, Enter pasa a datos del cliente y Enter crea el pedido', () => {
        cy.viewport(1440, 900)
        cy.intercept('POST', '**/orders/restaurant').as('create')
        openNewOrder()
        // Sin productos en el carrito, Enter no avanza.
        cy.get('body').trigger('keydown', { key: 'Enter' })
        cy.contains('h3', 'Datos del cliente').should('not.exist')

        cy.get('[aria-labelledby="new-restaurant-order-title"]').within(() =>
            cy.contains('button', CUSTOMIZE_PRODUCT.name).click(),
        )
        // 1er Enter: el botón "Agregar al pedido" ya tiene el foco. Cypress no reproduce la
        // activación nativa de un botón con Enter, así que se comprueba el foco y se activa.
        customizeDialog().within(() => cy.focused().should('contain', 'Agregar al pedido').click())
        cy.get('[data-testid="product-customize-dialog"]').should('not.exist')

        // 2º Enter: pasa a "Datos del cliente" con el nombre listo para escribir.
        cy.get('body').trigger('keydown', { key: 'Enter' })
        cy.contains('h3', 'Datos del cliente').should('be.visible')
        cy.focused().should('have.attr', 'placeholder', 'Ej. Jorge Pérez')
        cy.screenshot('new-order-keyboard-customer', { capture: 'viewport' })

        // 3er Enter (escribiendo el nombre): crea el pedido una sola vez.
        cy.focused().type('Cliente Teclado{enter}')
        cy.wait('@create').then(({ request, response }) => {
            expect(request.body.customerName).to.eq('Cliente Teclado')
            expect(request.body.items).to.have.length(1)
            expect(response?.statusCode).to.eq(201)
        })
        cy.get('[aria-labelledby="new-restaurant-order-title"]').should('not.exist')
        cy.wait(500)
        cy.get('@create.all').should('have.length', 1)
    })
})
