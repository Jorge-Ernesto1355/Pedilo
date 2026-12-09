/**
 * Animación de «agregar al carrito»: una copia de la imagen del producto rebota, se encoge y cae
 * en arco hasta el carrito; al llegar, el carrito la «atrapa» (se aplasta y rebota).
 *
 * Cada pantalla solo marca su ícono de carrito con `data-cart-target` (y, si quiere que también
 * se mueva, la barra que lo contiene con `data-cart-bar`). El origen es la imagen de la tarjeta
 * del producto (`data-product-id` + `data-product-image`). Todo va con la Web Animations API sobre
 * una capa fija: no mueve el layout ni depende de React.
 *
 * Con «reducir movimiento» no vuela nada: el carrito ya muestra el nuevo total.
 */

const FLIGHT_MS = 760
const CATCH_MS = 520
/** Cuánto sube el producto en el rebote inicial y cuánto se curva el arco hacia arriba. */
const BOUNCE_PX = 16
const ARC_PX = 90
const MAX_GHOST_PX = 132
/** Puntos del arco: suficientes para que la curva se vea suave sin generar muchos keyframes. */
const ARC_STEPS = 7

type FlyToCartOptions = {
    /** Producto agregado: se busca su tarjeta visible para salir desde su imagen. */
    productId?: string
    /** Elemento de origen explícito (gana a `productId`). */
    source?: Element | null
}

export function flyToCart(options: FlyToCartOptions = {}): void {
    if (typeof window === 'undefined' || prefersReducedMotion()) return
    // El control que se acaba de tocar (un resultado del buscador, p. ej.): origen de respaldo
    // cuando no hay tarjeta con imagen. Se toma ahora, antes de que cambie el foco.
    const touched = document.activeElement !== document.body ? document.activeElement : null
    // Dos cuadros: si era el primer producto, la barra del carrito apenas se está montando.
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => launch(options, touched)))
}

function launch({ productId, source }: FlyToCartOptions, touched: Element | null) {
    const target = visibleTarget()
    if (!target || typeof target.animate !== 'function') return
    const card = source ?? (productId ? productSource(productId) : null)
    const origin = card ?? (touched && visibleRect(touched) ? touched : null)
    const from = origin ? visibleRect(origin) : null
    const to = target.getBoundingClientRect()

    // Sin tarjeta visible (p. ej. se agregó desde el buscador) sale del centro de la pantalla.
    const size = from && card ? Math.min(MAX_GHOST_PX, from.width, from.height) : 44
    const startX = from ? from.left + from.width / 2 : window.innerWidth / 2
    const startY = from ? from.top + from.height / 2 : window.innerHeight / 2
    const endX = to.left + to.width / 2
    const endY = to.top + to.height / 2
    const endScale = Math.max(0.12, Math.min(to.width, to.height) / size) * 0.7

    const ghost = buildGhost(card, size)
    ghost.style.left = `${startX - size / 2}px`
    ghost.style.top = `${startY - size / 2}px`
    document.body.appendChild(ghost)

    const dx = endX - startX
    const dy = endY - startY
    // Punto de control del arco: a medio camino y por encima del más alto de los dos extremos.
    const controlX = dx * 0.5
    const controlY = Math.min(0, dy) - ARC_PX

    const keyframes: Keyframe[] = [
        { offset: 0, transform: 'translate(0, 0) scale(1)', opacity: 1, easing: 'ease-out' },
        // Rebote: sube un poco y crece antes de salir disparado.
        {
            offset: 0.16,
            transform: `translate(0, ${-BOUNCE_PX}px) scale(1.08)`,
            opacity: 1,
            easing: 'ease-in',
        },
    ]
    for (let step = 1; step <= ARC_STEPS; step += 1) {
        const t = step / ARC_STEPS
        const x = 2 * (1 - t) * t * controlX + t * t * dx
        const y = (1 - t) * (1 - t) * -BOUNCE_PX + 2 * (1 - t) * t * controlY + t * t * dy
        const scale = 1.08 + (endScale - 1.08) * smoothstep(t)
        keyframes.push({
            offset: 0.16 + 0.84 * t,
            transform: `translate(${x}px, ${y}px) scale(${scale})`,
            opacity: t < 0.85 ? 1 : 0.85,
        })
    }

    const flight = ghost.animate(keyframes, { duration: FLIGHT_MS, fill: 'forwards' })
    const finish = () => {
        ghost.remove()
        catchProduct(target)
    }
    flight.onfinish = finish
    flight.oncancel = () => ghost.remove()
}

/** El carrito recibe el producto: se aplasta, rebota y se endereza; su barra se infla un poco. */
function catchProduct(target: HTMLElement) {
    target.animate(
        [
            { transform: 'translateY(0) scale(1) rotate(0deg)' },
            { transform: 'translateY(3px) scale(1.18, 0.78) rotate(0deg)', offset: 0.22 },
            { transform: 'translateY(-4px) scale(0.92, 1.14) rotate(-8deg)', offset: 0.5 },
            { transform: 'translateY(0) scale(1.06, 0.96) rotate(5deg)', offset: 0.74 },
            { transform: 'translateY(0) scale(1) rotate(0deg)' },
        ],
        { duration: CATCH_MS, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    )
    const bar = target.closest<HTMLElement>('[data-cart-bar]')
    bar?.animate(
        [
            { transform: 'scale(1)' },
            { transform: 'scale(1.035)', offset: 0.35 },
            { transform: 'scale(0.995)', offset: 0.7 },
            { transform: 'scale(1)' },
        ],
        { duration: CATCH_MS, easing: 'ease-out' },
    )
}

function buildGhost(origin: Element | null, size: number): HTMLElement {
    const ghost = document.createElement('div')
    ghost.setAttribute('aria-hidden', 'true')
    ghost.dataset.cartGhost = ''
    Object.assign(ghost.style, {
        position: 'fixed',
        width: `${size}px`,
        height: `${size}px`,
        zIndex: '2147483000',
        pointerEvents: 'none',
        borderRadius: '16px',
        overflow: 'hidden',
        background: '#EEF3FF',
        boxShadow: '0 14px 30px -12px rgba(16, 34, 74, .45)',
        willChange: 'transform, opacity',
    })
    const image = origin?.querySelector('img:not([aria-hidden="true"])') as HTMLImageElement | null
    if (image?.currentSrc || image?.src) {
        const copy = document.createElement('img')
        copy.src = image.currentSrc || image.src
        copy.alt = ''
        Object.assign(copy.style, { width: '100%', height: '100%', objectFit: 'cover' })
        ghost.appendChild(copy)
    } else {
        // Sin foto: una bolita azul de Pedilo con un punto blanco, como un producto en miniatura.
        Object.assign(ghost.style, {
            borderRadius: '999px',
            background: '#2451C5',
            display: 'grid',
            placeItems: 'center',
        })
        const dot = document.createElement('span')
        Object.assign(dot.style, {
            width: '34%',
            height: '34%',
            borderRadius: '999px',
            background: 'rgba(255,255,255,.9)',
        })
        ghost.appendChild(dot)
    }
    return ghost
}

/** El carrito que se ve ahora (puede haber uno por pantalla y otro oculto en móvil o escritorio). */
function visibleTarget(): HTMLElement | null {
    const targets = document.querySelectorAll<HTMLElement>('[data-cart-target]')
    for (const target of targets) if (visibleRect(target)) return target
    return null
}

function productSource(productId: string): Element | null {
    const escaped = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(productId) : productId
    const images = document.querySelectorAll(`[data-product-id="${escaped}"] [data-product-image]`)
    for (const image of images) if (visibleRect(image)) return image
    return null
}

/** El rectángulo del elemento si se ve en la pantalla; `null` si está oculto o fuera de ella. */
function visibleRect(element: Element): DOMRect | null {
    const rect = element.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return null
    if (rect.bottom < 0 || rect.right < 0) return null
    if (rect.top > window.innerHeight || rect.left > window.innerWidth) return null
    return rect
}

/** Se encoge parejo a lo largo de la caída: lento al salir y al llegar, rápido a la mitad. */
function smoothstep(t: number) {
    return t * t * (3 - 2 * t)
}

function prefersReducedMotion() {
    return (
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
    )
}
