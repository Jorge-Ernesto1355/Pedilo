/**
 * Composición compartida por el panel «Nueva orden» y su skeleton: pantalla completa en todos
 * los tamaños, catálogo con tantas columnas como quepan y «Tu orden» ancha para leerla completa.
 */

/** Capa de pantalla completa (encima de la barra de navegación). */
export const NEW_ORDER_OVERLAY = 'fixed inset-0 z-[110] flex bg-[#F8FAFE]'

/**
 * El panel ocupa toda la pantalla y entra con una animación corta. Sus listas (catálogo, «Tu
 * orden», pestañas) se desplazan sin mostrar la barra de scroll (ver globals.css).
 */
export const NEW_ORDER_PANEL =
    'pedilo-hide-scrollbars flex h-dvh w-full flex-col overflow-hidden bg-[#F8FAFE]'
export const NEW_ORDER_ENTER = 'pedilo-new-order-enter'

/** Catálogo + «Tu orden»: dos columnas desde lg; el carrito crece con la pantalla. */
export const NEW_ORDER_COLUMNS =
    'lg:grid-cols-[minmax(0,1fr)_400px] xl:grid-cols-[minmax(0,1fr)_440px] 2xl:grid-cols-[minmax(0,1fr)_500px]'

/**
 * Tarjetas de producto: tantas columnas como quepan (4 en 1440 px, 5 en 1920 px). Más angostas
 * que 13.5rem, los nombres largos se partían a media palabra.
 */
export const NEW_ORDER_PRODUCT_GRID = 'grid grid-cols-[repeat(auto-fill,minmax(13.5rem,1fr))] gap-4'

let skeletonShownAt = Number.NEGATIVE_INFINITY

/** El skeleton ya hizo la animación de entrada: el panel que lo reemplaza no la repite. */
export function noteNewOrderSkeletonShown() {
    skeletonShownAt = performance.now()
}

export function newOrderSkeletonJustShown() {
    return performance.now() - skeletonShownAt < 5_000
}
