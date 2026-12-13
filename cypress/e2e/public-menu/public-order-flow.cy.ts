import {
    assertDialogFitsViewport,
    assertPageFitsViewport,
    assertTouchTargets,
} from '../../support/responsive'

const slug = 'antojitos-del-barrio'
const mobileViewports = [
    { width: 375, height: 812 },
    { width: 390, height: 844 },
]
const businessId = 'business-public-order-e2e'
const tacoId = 'product-taco-order-e2e'
const aguaId = 'product-agua-order-e2e'
const extrasGroupId = 'group-extras-order-e2e'
const salsaGroupId = 'group-salsa-order-e2e'
const aguacateId = 'option-aguacate-order-e2e'
const salsaId = 'option-salsa-order-e2e'

const catalog = {
    business: {
        id: businessId,
        name: 'Antojitos del Barrio',
        slug,
        description: 'Comida casera para compartir.',
        logoUrl: null,
        logoBlurUrl: null,
        coverUrl: null,
        coverBlurUrl: null,
        ubication: 'Mazatlán, Sinaloa',
        ubicationMaps: null,
        businessSchedule: null,
        whatsappNumber: '+526691234567',
    },
    menus: [
        {
            id: 'menu-order-e2e',
            businessId,
            name: 'Menú del día',
            description: 'Favoritos de la casa.',
            isActive: true,
            categories: [
                {
                    id: 'category-order-e2e',
                    businessId,
                    menuId: 'menu-order-e2e',
                    name: 'Comida',
                    description: 'Hecho al momento.',
                    sortOrder: 0,
                    isActive: true,
                    products: [
                        {
                            id: tacoId,
                            businessId,
                            categoryId: 'category-order-e2e',
                            name: 'Taco especial',
                            description: 'Taco con opciones de personalización.',
                            price: 89,
                            imageUrl: null,
                            sortOrder: 0,
                            isAvailable: true,
                            optionGroups: [
                                {
                                    id: extrasGroupId,
                                    productId: tacoId,
                                    name: 'Extras',
                                    isRequired: true,
                                    minSelections: 1,
                                    maxSelections: 2,
                                    sortOrder: 0,
                                    isActive: true,
                                    options: [
                                        {
                                            id: aguacateId,
                                            optionGroupId: extrasGroupId,
                                            name: 'Aguacate',
                                            price: 20,
                                            minSelections: 0,
                                            maxSelections: 2,
                                            sortOrder: 0,
                                            isAvailable: true,
                                        },
                                    ],
                                },
                                {
                                    id: salsaGroupId,
                                    productId: tacoId,
                                    name: 'Salsa extra',
                                    isRequired: false,
                                    minSelections: 0,
                                    maxSelections: 1,
                                    sortOrder: 1,
                                    isActive: true,
                                    options: [
                                        {
                                            id: salsaId,
                                            optionGroupId: salsaGroupId,
                                            name: 'Salsa verde',
                                            price: 10,
                                            minSelections: 0,
                                            maxSelections: 1,
                                            sortOrder: 0,
                                            isAvailable: true,
                                        },
                                    ],
                                },
                            ],
                        },
                        {
                            id: aguaId,
                            businessId,
                            categoryId: 'category-order-e2e',
                            name: 'Agua fresca',
                            description: 'Jamaica natural.',
                            price: 35,
                            imageUrl: null,
                            sortOrder: 1,
                            isAvailable: true,
                            optionGroups: [],
                        },
                    ],
                },
            ],
        },
    ],
}

function installOrderApi() {
    const requests = { orders: 0 }

    cy.intercept('GET', `**/api/v1/public/businesses/${slug}/catalog`, {
        statusCode: 200,
        body: catalog,
    }).as('getPublicCatalog')

    cy.intercept('POST', '**/businesses/*/orders', (request) => {
        request.alias = 'createPublicOrder'
        requests.orders += 1
        request.reply({
            delay: 350,
            statusCode: 201,
            body: {
                order: {
                    id: 'order-public-e2e',
                    orderNumber: 2042,
                    status: 'PENDING',
                    customerId: 'customer-public-e2e',
                    customerName: request.body.customer.name,
                    customerPhone: request.body.customer.phone,
                    subtotal: 119,
                    total: 119,
                    notes: request.body.notes,
                    items: request.body.items,
                    statusHistory: [],
                },
            },
        })
    })

    return requests
}

function addConfiguredTacoAndOpenOrder() {
    cy.contains('button', 'Seleccionar opciones').click()
    cy.get('[role="dialog"][aria-labelledby="customize-title"]').within(() => {
        cy.get('button[aria-label="Agregar Aguacate"]').click()
        cy.contains('button', 'Agregar al pedido').click()
    })
    cy.contains('button', 'Ver mi pedido').click()
    cy.get('#customer-name').clear().type('Jorge Pérez')
    cy.get('#customer-phone').clear().type('669-123-4567')
}

describe('Crear pedido desde el catálogo público', () => {
    it('agrega productos, valida opciones, modifica cantidades y crea el pedido', () => {
        installOrderApi()

        cy.visit(`/${slug}`)
        cy.wait('@getPublicCatalog')
        const whatsappPopup = {
            document: { title: '', body: { innerHTML: '' } },
            location: { href: '' },
            close: () => undefined,
        }
        cy.window().then((window) => {
            cy.stub(window, 'open').as('openWhatsApp').returns(whatsappPopup)
        })

        cy.contains('article', 'Agua fresca').within(() => {
            cy.contains('button', 'Agregar al carrito').click()
            cy.contains('button', 'Agregar al carrito').click()
        })
        cy.contains('button', 'Seleccionar opciones').click()

        cy.get('[role="dialog"][aria-labelledby="customize-title"]')
            .should('be.visible')
            .within(() => {
                cy.contains('h2', 'Taco especial').should('be.visible')
                cy.contains('legend', 'Extras').should('contain', 'Selecciona al menos una opción')
                cy.contains('legend', 'Salsa extra').should('contain', 'Opciones individuales')
                cy.contains('button', 'Agregar al pedido').should('be.disabled')

                cy.get('button[aria-label="Agregar Aguacate"]').click()
                cy.get('button[aria-label="Agregar Salsa verde"]').click()
                cy.contains('button', 'Agregar al pedido').should('not.be.disabled').click()
            })

        cy.contains('button', 'Ver mi pedido')
            .should('contain', '3 productos')
            .and('contain', '$189')
            .click()

        cy.get('[role="dialog"][aria-labelledby="order-title"]')
            .should('be.visible')
            .within(() => {
                cy.contains('Taco especial').should('be.visible')
                cy.contains('Extras: Aguacate').should('be.visible')
                cy.contains('Salsa extra: Salsa verde').should('be.visible')
                cy.contains('Agua fresca').should('be.visible')
                cy.contains('$119.00 c/u').should('be.visible')
                cy.contains('$35.00 c/u').should('be.visible')

                // Cada agregado de Agua fresca va en su propia línea.
                cy.get(`button[aria-label="Agregar una unidad de Agua fresca"]`).should('have.length', 2)
                cy.get(`button[aria-label="Agregar una unidad de Agua fresca"]`).first().click()
                cy.contains('button', 'Confirmar pedido')
                    .should('contain', '$224')
                    .and('be.disabled')

                // 2 → 1 y se quita la primera línea; luego la segunda.
                cy.get(`button[aria-label="Quitar una unidad de Agua fresca"]`).first().click()
                cy.contains('button', 'Confirmar pedido').should('contain', '$189')
                cy.get(`button[aria-label="Quitar una unidad de Agua fresca"]`).first().click()
                cy.get(`button[aria-label="Quitar una unidad de Agua fresca"]`).should('have.length', 1)
                cy.get(`button[aria-label="Quitar una unidad de Agua fresca"]`).click()
                cy.contains('Agua fresca').should('not.exist')
                cy.contains('button', 'Confirmar pedido').should('contain', '$119')

                cy.get('#customer-name').clear().type('Jorge Pérez')
                cy.get('#customer-phone').clear().type('123')
                cy.get('[data-testid="customer-phone-hint"]')
                    .should('be.visible')
                    .and(
                        'have.text',
                        'Faltan 7 dígitos. El número debe tener 10, sin +52 ni espacios.',
                    )
                cy.contains('button', 'Confirmar pedido').should('be.disabled')

                cy.get('#customer-phone').clear().type('669-123-4567')
                cy.get('#order-notes').type('Sin cebolla')
                cy.contains('button', 'Confirmar pedido').should('not.be.disabled').click()
            })

        cy.wait('@createPublicOrder').then(({ request }) => {
            expect(request.body).to.deep.equal({
                customer: { name: 'Jorge Pérez', phone: '6691234567' },
                fulfillmentType: 'DINE_IN',
                items: [
                    {
                        productId: tacoId,
                        quantity: 1,
                        expectedUnitPrice: 119,
                        optionIds: [aguacateId, salsaId],
                    },
                ],
                notes: 'Sin cebolla',
                expectedSubtotal: 119,
            })
        })

        cy.get('[role="dialog"][data-cy="order-confirmation"]')
            .should('be.visible')
            .and('contain', '¡Tu pedido está listo!')
            .and('contain', 'Continúa en WhatsApp para enviarlo al negocio y esperar su respuesta.')
        cy.then(() => {
            expect(whatsappPopup.document.body.innerHTML).to.contain('¡Tu pedido va en camino!')
            expect(whatsappPopup.document.body.innerHTML).to.contain('Abrir WhatsApp manualmente')
            expect(whatsappPopup.location.href).to.match(/^https:\/\/wa\.me\//)
        })
    })

    it('evita crear pedidos duplicados al confirmar dos veces', () => {
        const requests = installOrderApi()

        cy.visit(`/${slug}`)
        cy.wait('@getPublicCatalog')
        cy.window().then((window) => {
            cy.stub(window, 'open')
                .as('openWhatsApp')
                .returns({
                    document: { title: '', body: { innerHTML: '' } },
                    location: { href: '' },
                    close: () => undefined,
                })
        })

        addConfiguredTacoAndOpenOrder()

        cy.get('[role="dialog"][aria-labelledby="order-title"]')
            .contains('button', 'Confirmar pedido')
            .click()
        // El texto vive en un span solo para lectores de pantalla; se pide el botón que lo contiene.
        cy.get('[role="dialog"][aria-labelledby="order-title"]')
            .contains('button', 'Enviando pedido…')
            .should('be.disabled')
            .click({ force: true })

        cy.wait('@createPublicOrder')
        cy.then(() => expect(requests.orders).to.eq(1))
        cy.get('[role="dialog"][data-cy="order-confirmation"]').should(
            'contain',
            '¡Tu pedido está listo!',
        )
    })

    it('muestra un enlace manual si el navegador bloquea la ventana de WhatsApp', () => {
        installOrderApi()

        cy.visit(`/${slug}`)
        cy.wait('@getPublicCatalog')
        cy.window().then((window) => {
            cy.stub(window, 'open').as('blockedWhatsApp').returns(null)
        })

        addConfiguredTacoAndOpenOrder()
        cy.get('[role="dialog"][aria-labelledby="order-title"]')
            .contains('button', 'Confirmar pedido')
            .click()
        cy.wait('@createPublicOrder')

        cy.get('[data-testid="manual-whatsapp-link"]')
            .should('be.visible')
            .and('contain', 'Abrir WhatsApp')
            .and('have.attr', 'href')
            .and('match', /^https:\/\/wa\.me\//)
    })

    mobileViewports.forEach(({ width, height }) => {
        it(`permite personalizar, revisar el carrito y crear un pedido en ${width}×${height}`, () => {
            const requests = installOrderApi()

            cy.viewport(width, height)
            cy.visit(`/${slug}`)
            cy.wait('@getPublicCatalog')
            cy.window().then((window) => {
                cy.stub(window, 'open')
                    .as('openWhatsApp')
                    .returns({
                        document: { title: '', body: { innerHTML: '' } },
                        location: { href: '' },
                        close: () => undefined,
                    })
            })

            assertPageFitsViewport()
            assertTouchTargets('button[aria-label="Seleccionar opciones para Taco especial"]')
            cy.contains('button', 'Seleccionar opciones').click()
            assertDialogFitsViewport('[role="dialog"][aria-labelledby="customize-title"]')
            assertPageFitsViewport()
            assertTouchTargets(`button[aria-label="Agregar Aguacate"]`)
            cy.get(`button[aria-label="Agregar Aguacate"]`).click()
            cy.contains('button', 'Agregar al pedido').click()

            cy.contains('button', 'Ver mi pedido').should('be.visible').click()
            assertDialogFitsViewport('[role="dialog"][aria-labelledby="order-title"]')
            cy.get('[role="dialog"][aria-labelledby="order-title"]').within(() => {
                assertTouchTargets(`button[aria-label="Agregar una unidad de Taco especial"]`)
                assertTouchTargets(`button[aria-label="Quitar una unidad de Taco especial"]`)
                cy.get('button[aria-label="Agregar una unidad de Taco especial"]').click()
                cy.contains('button', 'Confirmar pedido').should('contain', '$218')
                cy.get('button[aria-label="Quitar una unidad de Taco especial"]').click()
                cy.contains('button', 'Confirmar pedido').should('contain', '$109')
                cy.get('#customer-name').clear().type('Jorge Pérez')
                cy.get('#customer-phone').clear().type('669-123-4567')
                cy.get('#order-notes').type('Sin cebolla')
                cy.contains('button', 'Confirmar pedido').should('not.be.disabled')
            })
            assertPageFitsViewport()
            cy.get('[role="dialog"][aria-labelledby="order-title"]')
                .contains('button', 'Confirmar pedido')
                .click()
            cy.wait('@createPublicOrder')
            cy.then(() => expect(requests.orders).to.eq(1))

            assertDialogFitsViewport('[role="dialog"][data-cy="order-confirmation"]')
            cy.get('[role="dialog"][data-cy="order-confirmation"]').should(
                'contain',
                '¡Tu pedido está listo!',
            )
            assertPageFitsViewport()
        })
    })
})

export {}
