import { assertPageFitsViewport, assertTouchTargets } from '../../support/responsive'

type PublicOption = {
    id: string
    optionGroupId: string
    name: string
    price: number
    minSelections: number
    maxSelections: number
    sortOrder: number
    isAvailable: boolean
}

type PublicProduct = {
    id: string
    businessId: string
    categoryId: string
    name: string
    description: string | null
    price: number
    imageUrl: string | null
    sortOrder: number
    isAvailable: boolean
    optionGroups: {
        id: string
        productId: string
        name: string
        isRequired: boolean
        minSelections: number
        maxSelections: number
        sortOrder: number
        isActive: boolean
        options: PublicOption[]
    }[]
}

const slug = 'cocina-de-luna'
const mobileViewports = [
    { width: 375, height: 812 },
    { width: 390, height: 844 },
]
const catalog = {
    business: {
        id: 'business-public-e2e',
        name: 'Cocina de Luna',
        slug,
        description: 'Sabores caseros preparados al momento.',
        logoUrl: 'https://cdn.example.com/cocina-de-luna-logo.webp',
        logoBlurUrl: null,
        coverUrl: 'https://cdn.example.com/cocina-de-luna-cover.webp',
        coverBlurUrl: null,
        ubication: 'Culiacán, Sinaloa',
        ubicationMaps: null,
        businessSchedule: {
            days: [
                { key: 'monday', label: 'Lun', enabled: true },
                { key: 'tuesday', label: 'Mar', enabled: true },
                { key: 'wednesday', label: 'Mié', enabled: true },
                { key: 'thursday', label: 'Jue', enabled: false },
            ],
            openTime: '10:00',
            closeTime: '22:00',
            isClosed: false,
        },
        whatsappNumber: '+526671234567',
    },
    menus: [
        {
            id: 'menu-principal-public-e2e',
            businessId: 'business-public-e2e',
            name: 'Menú principal',
            description: 'Nuestros platos favoritos.',
            isActive: true,
            categories: [
                {
                    id: 'category-tacos-public-e2e',
                    businessId: 'business-public-e2e',
                    menuId: 'menu-principal-public-e2e',
                    name: 'Tacos',
                    description: 'Tacos hechos al momento.',
                    sortOrder: 0,
                    isActive: true,
                    products: [
                        {
                            id: 'product-taco-public-e2e',
                            businessId: 'business-public-e2e',
                            categoryId: 'category-tacos-public-e2e',
                            name: 'Taco de asada',
                            description: 'Tortilla, asada y cebolla.',
                            price: 89,
                            imageUrl: 'https://cdn.example.com/taco.webp',
                            sortOrder: 0,
                            isAvailable: true,
                            optionGroups: [
                                {
                                    id: 'group-extras-public-e2e',
                                    productId: 'product-taco-public-e2e',
                                    name: 'Extras',
                                    isRequired: true,
                                    minSelections: 1,
                                    maxSelections: 2,
                                    sortOrder: 0,
                                    isActive: true,
                                    options: [
                                        {
                                            id: 'option-aguacate-public-e2e',
                                            optionGroupId: 'group-extras-public-e2e',
                                            name: 'Aguacate',
                                            price: 20,
                                            minSelections: 0,
                                            maxSelections: 2,
                                            sortOrder: 0,
                                            isAvailable: true,
                                        },
                                        {
                                            id: 'option-tocino-public-e2e',
                                            optionGroupId: 'group-extras-public-e2e',
                                            name: 'Tocino',
                                            price: 25,
                                            minSelections: 0,
                                            maxSelections: 1,
                                            sortOrder: 1,
                                            isAvailable: true,
                                        },
                                    ],
                                },
                            ],
                        },
                    ] satisfies PublicProduct[],
                },
                {
                    id: 'category-bebidas-public-e2e',
                    businessId: 'business-public-e2e',
                    menuId: 'menu-principal-public-e2e',
                    name: 'Bebidas',
                    description: 'Opciones frías para acompañar.',
                    sortOrder: 1,
                    isActive: true,
                    products: [
                        {
                            id: 'product-agua-public-e2e',
                            businessId: 'business-public-e2e',
                            categoryId: 'category-bebidas-public-e2e',
                            name: 'Agua fresca',
                            description: 'Jamaica o limón.',
                            price: 35,
                            imageUrl: null,
                            sortOrder: 0,
                            isAvailable: true,
                            optionGroups: [],
                        },
                    ],
                },
                {
                    id: 'category-hidden-public-e2e',
                    businessId: 'business-public-e2e',
                    menuId: 'menu-principal-public-e2e',
                    name: 'Categoría oculta',
                    description: null,
                    sortOrder: 2,
                    isActive: false,
                    products: [],
                },
            ],
        },
        {
            id: 'menu-postres-public-e2e',
            businessId: 'business-public-e2e',
            name: 'Postres',
            description: 'Algo dulce para terminar.',
            isActive: true,
            categories: [
                {
                    id: 'category-postres-public-e2e',
                    businessId: 'business-public-e2e',
                    menuId: 'menu-postres-public-e2e',
                    name: 'Postres',
                    description: 'Preparados en casa.',
                    sortOrder: 0,
                    isActive: true,
                    products: [
                        {
                            id: 'product-flan-public-e2e',
                            businessId: 'business-public-e2e',
                            categoryId: 'category-postres-public-e2e',
                            name: 'Flan de vainilla',
                            description: 'Porción individual.',
                            price: 55,
                            imageUrl: null,
                            sortOrder: 0,
                            isAvailable: true,
                            optionGroups: [],
                        },
                    ],
                },
            ],
        },
        {
            id: 'menu-inactive-public-e2e',
            businessId: 'business-public-e2e',
            name: 'Menú privado',
            description: 'No debe publicarse.',
            isActive: false,
            categories: [],
        },
    ],
}

function installPublicCatalogApi(response = catalog) {
    // Las imágenes del catálogo de prueba viven en un CDN ficticio: se sirve una imagen real para
    // que se pinten (si no cargaran, el menú mostraría su ícono de respaldo).
    cy.intercept('GET', 'https://cdn.example.com/**', { fixture: 'images/catalog-image.png' })
    cy.intercept('GET', `**/api/v1/public/businesses/${slug}/catalog`, {
        statusCode: 200,
        body: response,
    }).as('getPublicCatalog')
}

describe('Catálogo público', () => {
    it('muestra el negocio, menús, categorías, productos, precios y opciones sin autenticación', () => {
        installPublicCatalogApi()

        cy.visit(`/${slug}`)
        cy.wait('@getPublicCatalog')

        cy.get('body').should('not.contain', 'Iniciar sesión')
        cy.get('img[alt="Logo de Cocina de Luna"]')
            .should('be.visible')
            .and('have.attr', 'src', catalog.business.logoUrl)
        cy.get('img[alt="Portada de Cocina de Luna"]')
            .should('be.visible')
            .and('have.attr', 'src', catalog.business.coverUrl)

        cy.contains('h1', 'Cocina de Luna').should('be.visible')
        cy.contains('Sabores caseros preparados al momento.').should('be.visible')
        cy.contains('Culiacán, Sinaloa').should('be.visible')
        cy.contains('Horario disponible').should('be.visible')
        cy.contains('Lun · Mar · Mié').should('be.visible')
        cy.contains('10:00–22:00').should('be.visible')

        cy.get('section[aria-label="Menús"]')
            .should('contain', 'Menú principal')
            .and('contain', 'Postres')
            .and('not.contain', 'Menú privado')
        cy.contains('p', 'Nuestros platos favoritos.').should('be.visible')

        cy.get('nav[aria-label="Categorías del menú"]')
            .should('contain', 'Tacos')
            .and('contain', 'Bebidas')
            .and('not.contain', 'Categoría oculta')
        cy.get('#category-category-tacos-public-e2e')
            .should('be.visible')
            .and('contain', 'Tacos hechos al momento.')
        cy.get('#category-category-bebidas-public-e2e').should('be.visible')

        cy.get('article')
            .should('contain', 'Taco de asada')
            .and('contain', 'Tortilla, asada y cebolla.')
            .and('contain', '$89.00')
        cy.get('article')
            .find('img[alt=""]')
            .should('have.attr', 'src', 'https://cdn.example.com/taco.webp')

        cy.contains('button', 'Seleccionar opciones').click()
        cy.get('[role="dialog"][aria-labelledby="customize-title"]')
            .should('be.visible')
            .within(() => {
                cy.contains('h2', 'Taco de asada').should('be.visible')
                // Con selector de cantidad el modal muestra el total, no la línea «Precio base».
                cy.root().should('contain', '$89')
                cy.contains('legend', 'Extras').should('contain', 'Selecciona al menos una opción')
                cy.contains('Aguacate').should('be.visible')
                cy.contains('Tocino').should('be.visible')
                cy.contains('Aguacate').should('contain', '0–2')
                cy.contains('Tocino').should('contain', '0–1')
                cy.get('button[aria-label="Agregar Aguacate"]').click()
                cy.get('button[aria-label="Agregar Aguacate"]').click()
                cy.get('button[aria-label="Agregar Aguacate"]').should('be.disabled')
                cy.get('button[aria-label="Agregar Tocino"]').click()
                cy.get('button[aria-label="Agregar Tocino"]').should('be.disabled')
                cy.contains('button', 'Agregar al pedido').should('not.be.disabled').click()
            })

        cy.contains('button', 'Ver mi pedido').should('contain', '1 producto').click()
        cy.get('[role="dialog"][aria-labelledby="order-title"]')
            .should('be.visible')
            .and('contain', 'Taco de asada')
            .and('contain', 'Extras: Aguacate')
            .and('contain', 'Extras: Tocino')
            .and('contain', '$154')
    })

    it('agrega productos, cambia cantidades, actualiza el total y elimina el producto', () => {
        installPublicCatalogApi()

        cy.visit(`/${slug}`)
        cy.wait('@getPublicCatalog')

        const agua = cy.contains('article', 'Agua fresca')
        agua.contains('button', 'Agregar al carrito').click()
        cy.contains('button', 'Ver mi pedido').should('contain', '1 producto').and('contain', '$35')

        // Cada agregado va en su propia línea (2 aguas y otras 2 aguas se piden aparte); la
        // cantidad de una línea sube con su selector.
        agua.contains('button', 'Agregar al carrito').click()
        cy.contains('button', 'Ver mi pedido')
            .should('contain', '2 productos')
            .and('contain', '$70')
            .click()

        cy.get('[role="dialog"][aria-labelledby="order-title"]')
            .should('be.visible')
            .within(() => {
                const increment = 'button[aria-label="Agregar una unidad de Agua fresca"]'
                const decrement = 'button[aria-label="Quitar una unidad de Agua fresca"]'
                cy.contains('Agua fresca').should('be.visible')
                cy.contains('$35.00 c/u').should('be.visible')
                cy.get(increment).should('have.length', 2)

                cy.get(increment).first().click()
                cy.get(increment).first().prev('span').should('contain', '2')
                cy.contains('button', 'Confirmar pedido').should('contain', '$105')

                cy.get(decrement).first().click()
                cy.get(decrement).first().next('span').should('contain', '1')
                cy.contains('button', 'Confirmar pedido').should('contain', '$70')

                // En 1, quitar una unidad elimina la línea.
                cy.get(decrement).first().click()
                cy.get(decrement).should('have.length', 1)
                cy.contains('button', 'Confirmar pedido').should('contain', '$35')

                cy.get(decrement).click()
                cy.contains('Tu pedido está vacío').should('be.visible')
            })

        cy.get('button[aria-label="Cerrar pedido"]').click()
        cy.contains('button', 'Ver mi pedido').should('not.exist')
    })

    it('envuelve descripciones largas de productos en pantallas pequeñas', () => {
        const longDescription =
            'Hamburguesa preparada al momento con carne, queso, vegetales frescos y una salsa especial de la casa para compartir.'
        const longDescriptionCatalog = Cypress._.cloneDeep(catalog)
        longDescriptionCatalog.menus[0]!.categories[0]!.products[0]!.description = longDescription
        installPublicCatalogApi(longDescriptionCatalog)
        cy.viewport(375, 812)
        cy.visit(`/${slug}`)
        cy.wait('@getPublicCatalog')
        cy.contains('article', 'Taco de asada')
            .contains('p', longDescription)
            .should('be.visible')
        assertPageFitsViewport()
    })

    it('mantiene visible el control de cantidad con nombres largos en el pedido móvil', () => {
        const longName = 'Hamburguesa artesanal especial de la casa con queso y vegetales frescos'
        const longNameCatalog = Cypress._.cloneDeep(catalog)
        longNameCatalog.menus[0]!.categories[1]!.products[0]!.name = longName
        installPublicCatalogApi(longNameCatalog)
        cy.viewport(375, 812)
        cy.visit(`/${slug}`)
        cy.wait('@getPublicCatalog')
        cy.contains('article', longName)
            .find(`button[aria-label="Agregar al carrito: ${longName}"]`)
            .click()
        cy.contains('button', 'Ver mi pedido').click()
        cy.get('[role="dialog"][aria-labelledby="order-title"]')
            .find(`button[aria-label="Agregar una unidad de ${longName}"]`)
            .should('be.visible')
        assertPageFitsViewport()
    })

    mobileViewports.forEach(({ width, height }) => {
        it(`muestra el catálogo sin cortes en ${width}×${height}`, () => {
            installPublicCatalogApi()

            cy.viewport(width, height)
            cy.visit(`/${slug}`)
            cy.wait('@getPublicCatalog')

            cy.contains('h1', 'Cocina de Luna').should('be.visible')
            cy.get('section[aria-label="Menús"]').should('be.visible')
            cy.get('nav[aria-label="Categorías del menú"]').should('be.visible')
            cy.get('#category-category-tacos-public-e2e')
                .should('be.visible')
                .and('contain', 'Taco de asada')
                .and('contain', '$89.00')
            assertTouchTargets('button[aria-label="Seleccionar opciones para Taco de asada"]')
            assertPageFitsViewport()

            cy.get('section[aria-label="Menús"] button').contains('Postres').click()
            cy.contains('p', 'Algo dulce para terminar.').should('be.visible')
            cy.get('nav[aria-label="Categorías del menú"]').contains('Postres').should('be.visible')
            cy.get('#category-category-postres-public-e2e')
                .should('be.visible')
                .and('contain', 'Flan de vainilla')
                .and('contain', '$55.00')
            assertPageFitsViewport()
        })
    })

    it('muestra el estado vacío cuando un menú no tiene categorías', () => {
        const emptyMenuCatalog = {
            ...catalog,
            menus: [{ ...catalog.menus[0], categories: [] }],
        }
        installPublicCatalogApi(emptyMenuCatalog)

        cy.visit(`/${slug}`)
        cy.wait('@getPublicCatalog')

        cy.contains('h2', 'La carta está tomando forma.').should('be.visible')
        cy.contains('Este menú todavía no tiene categorías').should('be.visible')
        cy.get('nav[aria-label="Categorías del menú"]').should('not.exist')
    })

    it('muestra el estado vacío cuando una categoría no tiene productos', () => {
        const emptyCategoryCatalog = {
            ...catalog,
            menus: [
                {
                    ...catalog.menus[0],
                    categories: [{ ...catalog.menus[0].categories[0], products: [] }],
                },
            ],
        }
        installPublicCatalogApi(emptyCategoryCatalog)

        cy.visit(`/${slug}`)
        cy.wait('@getPublicCatalog')

        cy.get('#category-category-tacos-public-e2e')
            .should('be.visible')
            .and('contain', 'Esta sección está entre bastidores.')
            .and('contain', '“Tacos”')
        cy.get('nav[aria-label="Categorías del menú"]').should('contain', 'Tacos')
    })

    it('aplica mínimos y máximos individuales sin mezclarlos entre opciones', () => {
        const independentLimitsCatalog = structuredClone(catalog)
        const options = independentLimitsCatalog.menus[0].categories[0].products[0].optionGroups[0]
            .options
        options[0] = { ...options[0], minSelections: 1, maxSelections: 2 }
        options[1] = { ...options[1], minSelections: 0, maxSelections: 1 }
        installPublicCatalogApi(independentLimitsCatalog)

        cy.visit(`/${slug}`)
        cy.wait('@getPublicCatalog')
        cy.contains('button', 'Seleccionar opciones').click()
        cy.get('[role="dialog"]').within(() => {
            cy.contains('button', 'Agregar al pedido').should('be.disabled')
            cy.get('button[aria-label="Agregar Aguacate"]').click()
            cy.contains('button', 'Agregar al pedido').should('not.be.disabled')
            cy.get('button[aria-label="Agregar Aguacate"]').click()
            cy.get('button[aria-label="Agregar Aguacate"]').should('be.disabled')
            cy.get('button[aria-label="Agregar Tocino"]').click()
            cy.get('button[aria-label="Agregar Tocino"]').should('be.disabled')
            cy.get('button[aria-label="Quitar Aguacate"]').click()
            cy.contains('button', 'Agregar al pedido').should('not.be.disabled')
        })
    })
})

export {}
