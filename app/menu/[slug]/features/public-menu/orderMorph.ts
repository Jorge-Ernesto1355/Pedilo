/**
 * Forma del panel del pedido en el momento en que se confirma: de aquí sale la animación que lo
 * convierte en la tarjeta de «Solicitud enviada».
 */
export type OrderMorphOrigin = {
    top: number
    left: number
    width: number
    height: number
    /** Las cuatro esquinas («24px 0px 0px 24px»), para que se redondeen sin saltos. */
    borderRadius: string
}

/** Mide el panel del pedido abierto. `null` si no está en pantalla o el usuario reduce el movimiento. */
export function readOrderDrawerOrigin(): OrderMorphOrigin | null {
    if (typeof window === 'undefined') return null
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return null
    const panel = document.querySelector<HTMLElement>(
        '[role="dialog"][aria-labelledby="order-title"]',
    )
    if (!panel) return null
    const rect = panel.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return null
    const style = window.getComputedStyle(panel)
    return {
        top: rect.top,
        left: rect.left,
        width: rect.width,
        height: rect.height,
        borderRadius: [
            style.borderTopLeftRadius,
            style.borderTopRightRadius,
            style.borderBottomRightRadius,
            style.borderBottomLeftRadius,
        ]
            .map((value) => value || '0px')
            .join(' '),
    }
}
