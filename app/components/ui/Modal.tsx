'use client'

import { AnimatePresence, motion } from 'motion/react'
import { X } from 'lucide-react'
import { useEffect, useId, useRef, useSyncExternalStore, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

const subscribeNothing = () => () => undefined
/** false al renderizar en el servidor y al hidratar; true en el cliente ya hidratado. */
function useHydrated() {
    return useSyncExternalStore(
        subscribeNothing,
        () => true,
        () => false,
    )
}

type ModalProps = {
    open: boolean
    title: string
    description?: string
    onClose: () => void
    children: ReactNode
    footer?: ReactNode
    size?: 'sm' | 'lg' | 'xl'
    closeDisabled?: boolean
    testId?: string
}

export function Modal({
    open,
    title,
    description,
    onClose,
    children,
    footer,
    size = 'sm',
    closeDisabled = false,
    testId,
}: ModalProps) {
    const hydrated = useHydrated()
    const modalId = useId()
    const titleId = `${modalId}-title`
    const descriptionId = `${modalId}-description`
    const closeButtonRef = useRef<HTMLButtonElement>(null)
    const dialogRef = useRef<HTMLDivElement>(null)
    const onCloseRef = useRef(onClose)
    const closeDisabledRef = useRef(closeDisabled)

    useEffect(() => {
        onCloseRef.current = onClose
        closeDisabledRef.current = closeDisabled
    }, [closeDisabled, onClose])

    useEffect(() => {
        if (!open) return

        const previousOverflow = document.body.style.overflow
        document.body.style.overflow = 'hidden'
        closeButtonRef.current?.focus()

        function handleKeyDown(event: KeyboardEvent) {
            if (event.key === 'Escape' && !closeDisabledRef.current) onCloseRef.current()
            if (event.key !== 'Tab') return

            const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
                'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
            )
            if (!focusable?.length) return
            const first = focusable[0]
            const last = focusable[focusable.length - 1]
            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault()
                last.focus()
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault()
                first.focus()
            }
        }

        document.addEventListener('keydown', handleKeyDown)
        return () => {
            document.body.style.overflow = previousOverflow
            document.removeEventListener('keydown', handleKeyDown)
        }
    }, [open])

    const dialog = (
        <AnimatePresence>
            {open && (
                <motion.div
                    className="fixed inset-0 z-[200] flex items-end justify-center overflow-y-auto bg-[#0B1730]/35 p-0 pb-[var(--mobile-nav-h)] backdrop-blur-[3px] sm:items-center sm:p-6 sm:pb-[calc(var(--mobile-nav-h)+1.5rem)]"
                    role="presentation"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    onMouseDown={(event) => {
                        if (event.currentTarget === event.target && !closeDisabled) onClose()
                    }}
                >
                    <motion.div
                        ref={dialogRef}
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby={titleId}
                        aria-describedby={description ? descriptionId : undefined}
                        data-testid={testId}
                        className={`flex max-h-[calc(100svh-var(--mobile-nav-h)-0.5rem)] w-full min-h-0 flex-col overflow-hidden rounded-t-[24px] border border-[#DCE5F3] bg-white shadow-[0_28px_90px_-34px_rgba(13,36,87,.4)] sm:max-h-[calc(100svh-var(--mobile-nav-h)-3rem)] sm:rounded-[24px] ${size === 'xl' ? 'max-w-5xl' : size === 'lg' ? 'max-w-2xl' : 'max-w-md'}`}
                        initial={{ opacity: 0, y: 20, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 12, scale: 0.98 }}
                        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                    >
                        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-[#E8EEF6] px-4 py-4 sm:gap-5 sm:px-7 sm:py-5">
                            <div>
                                <h2
                                    id={titleId}
                                    className="font-display text-xl tracking-[-.035em] text-[#12234A]"
                                >
                                    {title}
                                </h2>
                                {description && (
                                    <p
                                        id={descriptionId}
                                        className="mt-1.5 text-sm leading-6 text-[#65738A]"
                                    >
                                        {description}
                                    </p>
                                )}
                            </div>
                            <button
                                data-tooltip="Cierra esta ventana"
                                ref={closeButtonRef}
                                type="button"
                                onClick={onClose}
                                disabled={closeDisabled}
                                aria-label="Cerrar"
                                className="grid size-9 shrink-0 place-items-center rounded-lg text-[#65738A] transition hover:bg-[#F0F4FA] hover:text-[#12234A] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#1E40AF]/15 disabled:cursor-wait disabled:opacity-40"
                            >
                                <X className="size-4" />
                            </button>
                        </div>
                        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-7 sm:py-5">
                            {children}
                        </div>
                        {footer && (
                            <div className="shrink-0 border-t border-[#E8EEF6] bg-white px-4 py-4 sm:px-7 sm:py-5">
                                {footer}
                            </div>
                        )}
                    </motion.div>
                </motion.div>
            )}
        </AnimatePresence>
    )

    // En el panel, `.dashboard-shell` aísla su apilamiento (isolation: isolate): un modal
    // renderizado dentro quedaba DEBAJO del botón flotante "Nueva orden", que vive fuera
    // del shell. Se monta en `.has-mobile-nav` para quedar por encima y seguir heredando
    // --mobile-nav-h; fuera del panel (p. ej. el menú público) se monta en <body>.
    // Durante la hidratación se pinta lo mismo que el servidor (sin portal): mover el diálogo a
    // `.has-mobile-nav` en ese primer render no coincidía con el HTML y rompía la hidratación.
    if (!hydrated) return dialog
    const panelRoot = document.querySelector('.has-mobile-nav')
    return createPortal(
        panelRoot ? <div className="text-[var(--pedilo-ink)]">{dialog}</div> : dialog,
        panelRoot ?? document.body,
    )
}
