/**
 * El detalle del producto «sale» de su tarjeta: el modal arranca con el tamaño y la posición de
 * la tarjeta tocada (`[data-product-id]`) y crece hasta su lugar, mientras el fondo se oscurece.
 * Sin tarjeta visible (p. ej. al editar desde el carrito) o con «reducir movimiento», no anima.
 */

const GROW_MS = 360
const EASING = 'cubic-bezier(0.2, 0.8, 0.2, 1)'

export function growFromProduct(
    dialog: HTMLElement,
    backdrop: HTMLElement | null,
    productId: string,
): void {
    if (typeof window === 'undefined' || typeof dialog.animate !== 'function') return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const card = visibleCard(productId)
    if (!card) return
    // Una animación anterior (otro montaje, p. ej. el doble efecto de desarrollo) movería la
    // medida: se cancela para medir el modal en su lugar final.
    for (const element of [dialog, backdrop])
        element?.getAnimations?.().forEach((animation) => animation.cancel())
    const from = card.getBoundingClientRect()
    const to = dialog.getBoundingClientRect()
    if (to.width === 0 || to.height === 0) return

    const scaleX = from.width / to.width
    const scaleY = from.height / to.height
    const dx = from.left - to.left
    const dy = from.top - to.top
    dialog.animate(
        [
            {
                transformOrigin: 'top left',
                transform: `translate(${dx}px, ${dy}px) scale(${scaleX}, ${scaleY})`,
                opacity: 0.35,
            },
            // El contenido se aclara pronto para que no se note el estiramiento del texto.
            { transformOrigin: 'top left', opacity: 1, offset: 0.4 },
            { transformOrigin: 'top left', transform: 'none', opacity: 1 },
        ],
        { duration: GROW_MS, easing: EASING },
    )

    if (backdrop && typeof backdrop.animate === 'function') {
        const color = window.getComputedStyle(backdrop).backgroundColor
        backdrop.animate([{ backgroundColor: 'rgba(16, 34, 74, 0)' }, { backgroundColor: color }], {
            duration: GROW_MS,
            easing: 'ease-out',
        })
    }
}

function visibleCard(productId: string): HTMLElement | null {
    const escaped = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(productId) : productId
    const cards = document.querySelectorAll<HTMLElement>(`[data-product-id="${escaped}"]`)
    for (const card of cards) {
        const rect = card.getBoundingClientRect()
        if (rect.width === 0 || rect.height === 0) continue
        if (rect.bottom < 0 || rect.top > window.innerHeight) continue
        if (rect.right < 0 || rect.left > window.innerWidth) continue
        return card
    }
    return null
}
