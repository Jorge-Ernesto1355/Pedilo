import { stubOrderCatalog, type FixtureDiscount } from './orderCatalogSupport'

const businessId = 'business-restaurant-order-discounts-e2e'
const menuFoodId = 'menu-restaurant-order-discounts-food'
const menuDrinksId = 'menu-restaurant-order-discounts-drinks'
const categoryFoodId = 'category-restaurant-order-discounts-food'
const categoryDrinksId = 'category-restaurant-order-discounts-drinks'

const products = [
    { id: 'product-discount-burger', name: 'Hamburguesa con descuento', price: 100, categoryId: categoryFoodId },
    { id: 'product-discount-coke', name: 'Coca con descuento', price: 50, categoryId: categoryDrinksId },
    { id: 'product-discount-sushi', name: 'Sushi con descuento', price: 80, categoryId: categoryFoodId },
    { id: 'product-discount-plain', name: 'Producto sin descuento', price: 30, categoryId: categoryDrinksId },
].map((product, sortOrder) => ({
    ...product,
    businessId,
    description: null,
    imageUrl: null,
    imageBlurUrl: null,
    isAvailable: true,
    active: true,
    sortOrder,
    optionGroups: [],
    type: 'PRODUCT',
}))

const menus = [
    {
        id: menuFoodId,
        businessId,
        name: 'Comidas con descuentos',
        description: null,
        isActive: true,
        categories: [{ id: categoryFoodId, menuId: menuFoodId, businessId, name: 'Comidas', description: null, sortOrder: 0, isActive: true, products: [products[0], products[2]] }],
    },
    {
        id: menuDrinksId,
        businessId,
        name: 'Bebidas con descuentos',
        description: null,
        isActive: true,
        categories: [{ id: categoryDrinksId, menuId: menuDrinksId, businessId, name: 'Bebidas', description: null, sortOrder: 0, isActive: true, products: [products[1], products[3]] }],
    },
]

function activeDiscount(overrides: Partial<FixtureDiscount> = {}): FixtureDiscount {
    return {
        id: 'discount-active-product',
        name: 'Descuento activo',
        type: 'PERCENT',
        value: 10,
        scope: 'PRODUCTS',
        status: 'ACTIVE',
        startsAt: '2026-01-01T00:00:00.000Z',
        endsAt: '2027-01-01T00:00:00.000Z',
        createdAt: '2026-11-06T20:00:00.000Z',
        product_ids: ['product-discount-burger'],
        category_ids: [],
        menu_ids: [],
        ...overrides,
    }
}

function installApi(discounts: FixtureDiscount[] | (() => FixtureDiscount[])) {
    cy.intercept('GET', '**/businesses/settings', { statusCode: 200, body: { currency: 'MXN', timezone: 'America/Mazatlan' } })
    cy.intercept('GET', '**/businesses/*/orders*', { statusCode: 200, body: { orders: [], page: 1, limit: 20, total: 0 } }).as('orders')
    cy.intercept('GET', '**/businesses/mine', { statusCode: 200, body: { business: { id: businessId, name: 'Restaurante descuentos', slug: 'restaurant-order-discounts-e2e' } } }).as('mine')
    // Una sola petición: catálogo de la caché del menú público + precios con descuento del servidor.
    stubOrderCatalog(menus, { discounts, alias: 'restaurantCatalog' })
}

function openNewOrder() {
    cy.contains('button', '+ Nueva orden').click()
    cy.get('[role="dialog"][aria-labelledby="new-restaurant-order-title"]').should('be.visible')
    // Ya precargado se pinta al instante, pero al abrir siempre se revalida.
    cy.wait('@restaurantCatalog')
}

/**
 * Petición 1: la precarga en segundo plano tras entrar. Petición 2: la revalidación al abrir
 * «Nueva orden». Petición 3: la revisión de descuentos antes de crear la orden.
 */
function visitOrders() {
    cy.visit('/dashboard/orders')
    cy.wait('@orders')
    cy.wait('@restaurantCatalog', { timeout: 20_000 })
}

function productCard(productId: string) {
    return cy.get(`[data-cy="public-product-card"][data-product-id="${productId}"]`)
}

function selectMenu(name: string) {
    cy.get('[role="dialog"]').get('div[aria-label="Menús"]').contains('button', name).click()
}

function addBurgerAndContinue() {
    productCard('product-discount-burger').contains('button', 'Agregar al carrito').click()
    cy.get('[role="dialog"]').contains('button', 'Continuar').click()
    cy.get('[role="dialog"]').should('contain', 'Datos del cliente')
}

function interceptRestaurantOrder() {
    cy.intercept('POST', '**/businesses/*/orders/restaurant', {
        statusCode: 201,
        body: {
            order: {
                id: 'order-restaurant-discount-refresh',
                orderNumber: 99,
                status: 'PENDING',
                source: 'RESTAURANT',
                customerId: null,
                customerName: null,
                customerPhone: null,
                subtotal: 100,
                discountAmount: 0,
                total: 100,
                items: [],
                statusHistory: [],
            },
        },
    }).as('createRestaurantOrder')
}

describe('Nueva orden: descuentos activos en el catálogo interno', () => {
    beforeEach(() => {
        cy.login()
    })

    it('carga descuentos por producto, categoría y menú con precio final correcto', () => {
        installApi([
            activeDiscount({ id: 'discount-product', name: 'Producto 15%', value: 15, createdAt: '2026-11-06T19:00:00.000Z', product_ids: ['product-discount-burger'] }),
            activeDiscount({ id: 'discount-category', name: 'Categoría 10%', value: 10, scope: 'CATEGORIES', createdAt: '2026-11-06T19:30:00.000Z', product_ids: [], category_ids: [categoryDrinksId] }),
            activeDiscount({ id: 'discount-menu', name: 'Menú 25%', value: 25, scope: 'MENU', createdAt: '2026-11-06T20:00:00.000Z', product_ids: [], category_ids: [], menu_ids: [menuFoodId] }),
        ])
        visitOrders()
        openNewOrder()
        productCard('product-discount-burger').should('contain', '$75.00').and('contain', '$100.00').and('contain', '-25%')
        productCard('product-discount-sushi').should('contain', '$60.00').and('contain', '-25%')
        selectMenu('Bebidas con descuentos')
        productCard('product-discount-coke').should('contain', '$45.00').and('contain', '-10%')
        productCard('product-discount-plain').should('contain', '$30.00').and('not.contain', '-%').and('not.contain', '-$')
    })

    it('prioriza el descuento más reciente para el mismo producto', () => {
        installApi([
            activeDiscount({ id: 'discount-old', name: 'Anterior 10%', value: 10, createdAt: '2026-11-06T19:00:00.000Z' }),
            activeDiscount({ id: 'discount-new', name: 'Nuevo 20%', value: 20, createdAt: '2026-11-06T20:00:00.000Z' }),
        ])
        visitOrders()
        openNewOrder()
        productCard('product-discount-burger').should('contain', '$80.00').and('contain', '-20%').and('not.contain', '-10%')
    })

    it('aplica correctamente un descuento de monto fijo', () => {
        installApi([activeDiscount({ id: 'discount-fixed', name: 'Menos $12', type: 'FIXED', value: 12, product_ids: ['product-discount-coke'] })])
        visitOrders()
        openNewOrder()
        selectMenu('Bebidas con descuentos')
        productCard('product-discount-coke').should('contain', '$38.00').and('contain', '-$12.00')
    })

    it('ignora descuentos vencidos, finalizados, eliminados o futuros', () => {
        installApi([
            activeDiscount({ id: 'expired', status: 'ACTIVE', endsAt: '2026-01-01T00:00:00.000Z', product_ids: ['product-discount-burger'] }),
            activeDiscount({ id: 'finished', status: 'FINISHED', product_ids: ['product-discount-coke'] }),
            activeDiscount({ id: 'deleted', status: 'DELETED', scope: 'MENU', product_ids: [], menu_ids: [menuFoodId] }),
            activeDiscount({ id: 'future', startsAt: '2099-01-01T00:00:00.000Z', product_ids: ['product-discount-sushi'] }),
        ])
        visitOrders()
        openNewOrder()
        productCard('product-discount-burger').should('contain', '$100.00').and('not.contain', '-%')
        selectMenu('Bebidas con descuentos')
        productCard('product-discount-coke').should('contain', '$50.00').and('not.contain', '-%')
        selectMenu('Comidas con descuentos')
        productCard('product-discount-sushi').should('contain', '$80.00').and('not.contain', '-%')
    })

    it('muestra un aviso si no se pudo cargar el catálogo', () => {
        // Si solo fallan los descuentos, el servidor responde el catálogo con precio base (ver
        // GetPublicBusinessCatalog.test.ts en el backend). Aquí falla la petición completa.
        installApi([])
        stubOrderCatalog(menus, { alias: 'restaurantCatalog', statusCode: 503 })
        cy.visit('/dashboard/orders')
        cy.wait('@orders')
        cy.contains('button', '+ Nueva orden').click()
        cy.get('[role="dialog"]', { timeout: 15_000 }).should('contain', 'No pudimos cargar los productos de tu catálogo.')
    })

    it('vuelve a consultar descuentos al cerrar y abrir nuevamente la nueva orden', () => {
        let attempts = 0
        installApi(() => {
            attempts += 1
            // 1: precarga, 2: al abrir. 3: al volver a abrir.
            return attempts <= 2 ? [] : [activeDiscount({ value: 20, product_ids: ['product-discount-burger'] })]
        })
        visitOrders()
        openNewOrder()
        productCard('product-discount-burger').should('contain', '$100.00')
        cy.get('[role="dialog"]').find('button[aria-label="Cerrar nueva orden"]').click()
        openNewOrder()
        productCard('product-discount-burger').should('contain', '$80.00').and('contain', '-20%')
        cy.then(() => expect(attempts).to.eq(3))
    })

    it('mantiene productos con y sin descuento en el mismo pedido', () => {
        installApi([activeDiscount({ value: 10, product_ids: ['product-discount-burger'] })])
        visitOrders()
        openNewOrder()
        productCard('product-discount-burger').contains('button', 'Agregar al carrito').click()
        cy.get('[role="dialog"]').should('contain', '$90.00 c/u').and('contain', '-10%')
        selectMenu('Bebidas con descuentos')
        productCard('product-discount-plain').contains('button', 'Agregar al carrito').click()
        cy.get('[role="dialog"]').should('contain', '2 productos').and('contain', '$120.00')
        cy.get('[role="dialog"]').contains('button', 'Continuar').click()
        cy.get('[role="dialog"]').should('contain', 'Datos del cliente')
    })

    it('detecta un descuento eliminado antes de confirmar y actualiza el carrito al precio base', () => {
        let refreshCount = 0
        installApi(() => {
            refreshCount += 1
            // 1: precarga, 2: al abrir; la 3 es la revisión antes de crear la orden.
            return refreshCount <= 2
                ? [activeDiscount({ value: 20, product_ids: ['product-discount-burger'] })]
                : [activeDiscount({ status: 'DELETED', value: 20, product_ids: ['product-discount-burger'] })]
        })
        interceptRestaurantOrder()
        visitOrders()
        openNewOrder()
        addBurgerAndContinue()

        cy.contains('button', 'Crear orden').click()
        cy.get('[data-testid="restaurant-price-change-warning"]')
            .should('be.visible')
            .and('contain', 'El descuento cambió mientras preparabas la orden')
            .and('contain', 'El subtotal ahora es $100.00')
            .and('contain', 'subió $20.00')
        cy.get('@createRestaurantOrder.all').should('have.length', 0)

        cy.contains('[data-testid="restaurant-price-change-warning"] button', 'Cancelar').click()
        cy.get('[data-testid="restaurant-price-change-warning"]').should('not.exist')
        cy.get('[role="dialog"]').contains('button', 'Volver').click()
        productCard('product-discount-burger').should('contain', '$100.00').and('not.contain', '-20%')
    })

    it('detecta un descuento vencido antes de confirmar y permite continuar con el precio actualizado', () => {
        let refreshCount = 0
        installApi(() => {
            refreshCount += 1
            // 1: precarga, 2: al abrir; la 3 es la revisión antes de crear la orden.
            return refreshCount <= 2
                ? [activeDiscount({ value: 20, product_ids: ['product-discount-burger'] })]
                : [activeDiscount({ endsAt: '2026-01-01T00:00:00.000Z', value: 20, product_ids: ['product-discount-burger'] })]
        })
        interceptRestaurantOrder()
        visitOrders()
        openNewOrder()
        addBurgerAndContinue()

        cy.contains('button', 'Crear orden').click()
        cy.get('[data-testid="restaurant-price-change-warning"]').should('be.visible')
        cy.contains('[data-testid="restaurant-price-change-warning"] button', 'Continuar con precio actualizado').click()
        cy.wait('@createRestaurantOrder')
        cy.get('[role="dialog"]').should('not.exist')
    })

    it('detecta un descuento finalizado y no crea la orden hasta que el usuario lo confirme', () => {
        let refreshCount = 0
        installApi(() => {
            refreshCount += 1
            // 1: precarga, 2: al abrir; la 3 es la revisión antes de crear la orden.
            return refreshCount <= 2
                ? [activeDiscount({ value: 20, product_ids: ['product-discount-burger'] })]
                : [activeDiscount({ status: 'FINISHED', value: 20, product_ids: ['product-discount-burger'] })]
        })
        interceptRestaurantOrder()
        visitOrders()
        openNewOrder()
        addBurgerAndContinue()

        cy.contains('button', 'Crear orden').click()
        cy.get('[data-testid="restaurant-price-change-warning"]')
            .should('be.visible')
            .and('contain', 'El descuento ya no está disponible')
        cy.get('@createRestaurantOrder.all').should('have.length', 0)
    })
})
