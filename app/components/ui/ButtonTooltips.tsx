'use client'

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

/**
 * Popover breve para todos los botones de la app, montado una sola vez en el layout raíz.
 *
 * Aparece tras mantener el mouse 700ms sobre un `button` (o `[role="button"]`). Si acabas de
 * ver uno y pasas a otro botón, el siguiente aparece sin esperar. Solo con mouse: en pantallas
 * táctiles no hay hover. Se oculta al salir, presionar, escribir o hacer scroll.
 *
 * El texto sale, en este orden, de:
 * 1. `data-tooltip="…"`: descripción escrita a mano (la usan los botones de solo ícono).
 * 2. `title`: se pasa a `data-tooltip` para no mostrar también el globo nativo del navegador.
 * 3. `aria-label`.
 * 4. El texto visible del botón, si es corto.
 * `data-tooltip="off"` en el botón o en un contenedor lo desactiva.
 */

const SHOW_DELAY_MS = 700
/** Tras ocultar uno, durante este tiempo el siguiente aparece sin esperar. */
const WARM_MS = 400
/** Un texto visible más largo que esto no es una etiqueta (p. ej. una tarjeta entera). */
const MAX_AUTO_TEXT = 60
const GAP = 8
const EDGE = 8

type Tip = { text: string; target: HTMLElement }

const BUTTON = 'button, [role="button"]'

function tooltipText(element: HTMLElement) {
    if (element.closest('[data-tooltip="off"]')) return null
    const title = element.getAttribute('title')
    if (title && !element.dataset.tooltip) {
        element.dataset.tooltip = title
        element.removeAttribute('title')
    }
    const written = element.dataset.tooltip?.trim()
    if (written) return written
    const label = element.getAttribute('aria-label')?.trim()
    if (label) return label
    const visible = element.textContent?.replace(/\s+/g, ' ').trim()
    return visible && visible.length <= MAX_AUTO_TEXT ? visible : null
}

export function ButtonTooltips() {
    const id = useId()
    const [tip, setTip] = useState<Tip | null>(null)
    const bubble = useRef<HTMLDivElement>(null)

    useEffect(() => {
        let timer: ReturnType<typeof setTimeout> | undefined
        let pending: HTMLElement | null = null
        let shown: HTMLElement | null = null
        let hiddenAt = 0

        const hide = () => {
            clearTimeout(timer)
            pending = null
            if (shown) {
                if (shown.getAttribute('aria-describedby') === id)
                    shown.removeAttribute('aria-describedby')
                hiddenAt = performance.now()
            }
            shown = null
            setTip(null)
        }

        const show = (target: HTMLElement) => {
            pending = null
            const text = tooltipText(target)
            if (!text || !target.isConnected) return
            shown = target
            // Solo una descripción escrita aporta algo a los lectores de pantalla.
            if (target.dataset.tooltip && !target.hasAttribute('aria-describedby'))
                target.setAttribute('aria-describedby', id)
            setTip({ text, target })
        }

        const onOver = (event: PointerEvent) => {
            if (event.pointerType !== 'mouse') return
            const target = (event.target as Element | null)?.closest<HTMLElement>(BUTTON)
            if (!target || target === pending || target === shown) return
            const warm = shown !== null || performance.now() - hiddenAt < WARM_MS
            hide()
            pending = target
            if (warm) show(target)
            else timer = setTimeout(() => pending === target && show(target), SHOW_DELAY_MS)
        }

        const onOut = (event: PointerEvent) => {
            const current = pending ?? shown
            if (!current) return
            const next = event.relatedTarget as Node | null
            if (next && current.contains(next)) return
            hide()
        }

        const onScroll = () => {
            if (pending || shown) hide()
        }
        const onPress = () => {
            hide()
            hiddenAt = 0 // presionar no deja "calientes" a los demás
        }

        document.addEventListener('pointerover', onOver)
        document.addEventListener('pointerout', onOut)
        document.addEventListener('pointerdown', onPress, true)
        document.addEventListener('keydown', onPress, true)
        window.addEventListener('scroll', onScroll, true)
        window.addEventListener('resize', onScroll)
        window.addEventListener('blur', onScroll)
        return () => {
            clearTimeout(timer)
            document.removeEventListener('pointerover', onOver)
            document.removeEventListener('pointerout', onOut)
            document.removeEventListener('pointerdown', onPress, true)
            document.removeEventListener('keydown', onPress, true)
            window.removeEventListener('scroll', onScroll, true)
            window.removeEventListener('resize', onScroll)
            window.removeEventListener('blur', onScroll)
        }
    }, [id])

    // Arriba del botón y centrado; abajo si no cabe arriba. Nunca se sale de la pantalla.
    useLayoutEffect(() => {
        const el = bubble.current
        if (!tip || !el) return
        const anchor = tip.target.getBoundingClientRect()
        const box = el.getBoundingClientRect()
        const above = anchor.top - GAP - box.height
        const top = above >= EDGE ? above : anchor.bottom + GAP
        const left = Math.min(
            Math.max(EDGE, anchor.left + anchor.width / 2 - box.width / 2),
            window.innerWidth - EDGE - box.width,
        )
        el.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`
        el.dataset.side = above >= EDGE ? 'top' : 'bottom'
        el.dataset.ready = ''
    }, [tip])

    if (!tip) return null
    return createPortal(
        <div
            ref={bubble}
            id={id}
            role="tooltip"
            className="pedilo-tooltip pointer-events-none fixed left-0 top-0 z-[200] max-w-[240px] rounded-lg bg-[#12234A] px-2.5 py-1.5 text-xs font-medium leading-snug text-white shadow-[0_6px_16px_rgb(18_35_74_/_0.18)]"
        >
            {tip.text}
        </div>,
        document.body,
    )
}
