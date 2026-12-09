'use client'

import { useEffect } from 'react'

/**
 * Respuesta táctil para todo lo presionable de la app, montada una sola vez en el layout raíz.
 *
 * Al presionar un `button`, `[role="button"]`, `input` de botón o un enlace con forma de bloque,
 * el elemento se encoge un poco y al soltarlo vuelve con un rebote corto. El encogimiento es de
 * unos pocos píxeles reales, así un botón chico y una tarjeta entera se sienten igual.
 *
 * Usa la propiedad `scale` con Web Animations, así no choca con las clases `transition-*` ni con
 * `transform`/`translate` de cada botón. No hace nada con movimiento reducido.
 *
 * `data-press="off"` en el elemento o en un contenedor lo desactiva. Los que ya traen su propio
 * efecto (`pedilo-squish`, `active:scale-*`) se respetan.
 */

const PRESSABLE =
    'button, [role="button"], input[type="button"], input[type="submit"], input[type="reset"], a[href], summary'
/** Cuánto se encoge, en píxeles, el lado más largo del elemento. */
const SHRINK_PX = 5
const MIN_SCALE = 0.95
const PRESS_MS = 90
const RELEASE_MS = 340
const RELEASE_EASING = 'cubic-bezier(0.34, 1.8, 0.64, 1)'

function pressableFrom(target: EventTarget | null) {
    if (!(target instanceof Element)) return null
    const element = target.closest<HTMLElement>(PRESSABLE)
    if (!element || element.closest('[data-press="off"]')) return null
    if (
        element.matches(':disabled') ||
        element.getAttribute('aria-disabled') === 'true' ||
        element.classList.contains('pedilo-squish') ||
        (element.getAttribute('class') ?? '').includes('active:scale')
    ) {
        return null
    }
    // Un enlace de texto dentro de un párrafo no es un botón.
    if (element instanceof HTMLAnchorElement && getComputedStyle(element).display === 'inline') {
        return null
    }
    return element
}

function pressedScale(element: HTMLElement) {
    const { width, height } = element.getBoundingClientRect()
    const side = Math.max(width, height)
    if (side <= 0) return 1
    return Math.max(MIN_SCALE, 1 - SHRINK_PX / side)
}

export function PressFeedback() {
    useEffect(() => {
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
        let pressed: { element: HTMLElement; animation: Animation } | null = null

        const release = () => {
            if (!pressed) return
            const { element, animation } = pressed
            pressed = null
            const current = getComputedStyle(element).scale
            animation.cancel()
            // Sin keyframe final: vuelve al `scale` propio del elemento, sea cual sea.
            element.animate([{ scale: current === 'none' ? '1' : current, offset: 0 }], {
                duration: RELEASE_MS,
                easing: RELEASE_EASING,
            })
        }

        const press = (event: PointerEvent) => {
            if (event.button !== 0 || reducedMotion.matches) return
            const element = pressableFrom(event.target)
            if (!element || typeof element.animate !== 'function') return
            release()
            const animation = element.animate([{ scale: String(pressedScale(element)) }], {
                duration: PRESS_MS,
                easing: 'ease-out',
                fill: 'forwards',
            })
            pressed = { element, animation }
        }

        document.addEventListener('pointerdown', press, { passive: true })
        window.addEventListener('pointerup', release, { passive: true })
        window.addEventListener('pointercancel', release, { passive: true })
        window.addEventListener('blur', release)
        document.addEventListener('dragstart', release)
        return () => {
            release()
            document.removeEventListener('pointerdown', press)
            window.removeEventListener('pointerup', release)
            window.removeEventListener('pointercancel', release)
            window.removeEventListener('blur', release)
            document.removeEventListener('dragstart', release)
        }
    }, [])

    return null
}
