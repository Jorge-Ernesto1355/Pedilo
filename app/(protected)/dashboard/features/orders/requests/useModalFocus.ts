'use client'

import { useEffect, useRef, type RefObject } from 'react'

const FOCUSABLE =
    'button:not([disabled]), a[href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * Teclado de un panel o modal: el foco entra al abrir, Tab no se escapa, Escape cierra y al
 * cerrar el foco regresa a lo que lo abrió. `active` en false (p. ej. con otro modal encima)
 * deja el teclado a ese otro modal.
 */
export function useModalFocus(
    ref: RefObject<HTMLElement | null>,
    onEscape: () => void,
    active = true,
) {
    const onEscapeRef = useRef(onEscape)
    useEffect(() => {
        onEscapeRef.current = onEscape
    })

    useEffect(() => {
        const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
        const root = ref.current
        const first = root?.querySelector<HTMLElement>('[data-autofocus]') ?? root
        first?.focus({ preventScroll: true })
        return () => {
            if (opener?.isConnected) opener.focus({ preventScroll: true })
        }
    }, [ref])

    useEffect(() => {
        if (!active) return
        const onKeyDown = (event: KeyboardEvent) => {
            const root = ref.current
            if (!root) return
            if (event.key === 'Escape') {
                event.preventDefault()
                onEscapeRef.current()
                return
            }
            if (event.key !== 'Tab') return
            const items = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
                (element) => element.offsetParent !== null || element === document.activeElement,
            )
            if (items.length === 0) return
            const firstItem = items[0]!
            const lastItem = items[items.length - 1]!
            if (
                event.shiftKey &&
                (document.activeElement === firstItem || document.activeElement === root)
            ) {
                event.preventDefault()
                lastItem.focus()
            } else if (!event.shiftKey && document.activeElement === lastItem) {
                event.preventDefault()
                firstItem.focus()
            }
        }
        document.addEventListener('keydown', onKeyDown)
        return () => document.removeEventListener('keydown', onKeyDown)
    }, [active, ref])
}
