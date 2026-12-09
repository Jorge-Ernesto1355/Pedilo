'use client'

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Check, ChevronDown, FolderCheck, Plus } from 'lucide-react'

export type DestinationOption = { id: string; name: string; productCount: number }

type CategoryDestinationSelectProps = {
    /** `null` = crear una categoría nueva. */
    value: string | null
    options: DestinationOption[]
    onChange: (value: string | null) => void
    /** Nombre leído de la foto: se usa para describir la opción «nueva». */
    scannedName: string
    label: string
    /** Marca el selector en rojo (p. ej. la categoría elegida ya no existe). */
    invalid?: boolean
    /** Id del texto que explica el error, para lectores de pantalla. */
    describedBy?: string
}

type Item = { id: string | null; title: string; detail: string }

const LIST_MAX_HEIGHT = 288
const GAP = 6

/**
 * Selector de dónde guardar una categoría leída: crear una nueva o sumarla a una que ya existe en
 * el menú. Es un listbox propio (el <select> nativo no se puede diseñar): se abre en un portal para
 * que el scroll del modal no lo recorte, se mueve con flechas, Inicio/Fin, Enter y Escape.
 */
export function CategoryDestinationSelect({
    value,
    options,
    onChange,
    scannedName,
    label,
    invalid = false,
    describedBy,
}: CategoryDestinationSelectProps) {
    const reducedMotion = Boolean(useReducedMotion())
    const id = useId()
    const triggerRef = useRef<HTMLButtonElement>(null)
    const listRef = useRef<HTMLUListElement>(null)
    const [open, setOpen] = useState(false)
    const [active, setActive] = useState(0)
    const [position, setPosition] = useState<{
        left: number
        width: number
        top?: number
        bottom?: number
    } | null>(null)

    const items: Item[] = [
        {
            id: null,
            title: 'Crear categoría nueva',
            detail: scannedName.trim()
                ? `Se crea «${scannedName.trim()}» al guardar`
                : 'Se crea al guardar',
        },
        ...options.map((option) => ({
            id: option.id,
            title: option.name,
            detail:
                option.productCount === 0
                    ? 'Ya existe en este menú'
                    : option.productCount === 1
                      ? 'Ya existe · 1 producto'
                      : `Ya existe · ${option.productCount} productos`,
        })),
    ]
    const selectedIndex = Math.max(
        0,
        items.findIndex((item) => item.id === value),
    )
    const selected = items[selectedIndex]!

    const close = useCallback((returnFocus: boolean) => {
        setOpen(false)
        if (returnFocus) triggerRef.current?.focus()
    }, [])

    function openList() {
        setActive(selectedIndex)
        setOpen(true)
    }

    function choose(index: number) {
        const item = items[index]
        if (!item) return
        onChange(item.id)
        close(true)
    }

    // Se coloca debajo del botón; si no cabe, arriba. Sigue al botón si el modal se desplaza.
    const itemCount = items.length
    const place = useCallback(() => {
        const trigger = triggerRef.current
        if (!trigger) return
        const rect = trigger.getBoundingClientRect()
        const width = Math.max(rect.width, 260)
        const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))
        const expected = Math.min(LIST_MAX_HEIGHT, itemCount * 56 + 44)
        const below = window.innerHeight - rect.bottom
        setPosition(
            below >= expected + GAP || below >= rect.top
                ? { left, width, top: rect.bottom + GAP }
                : { left, width, bottom: window.innerHeight - rect.top + GAP },
        )
    }, [itemCount])

    useLayoutEffect(() => {
        if (open) place()
    }, [open, place])

    useEffect(() => {
        if (!open) return
        const onPointerDown = (event: PointerEvent) => {
            const target = event.target as Node
            if (listRef.current?.contains(target) || triggerRef.current?.contains(target)) return
            close(false)
        }
        const onScroll = (event: Event) => {
            if (listRef.current?.contains(event.target as Node)) return
            place()
        }
        document.addEventListener('pointerdown', onPointerDown, true)
        window.addEventListener('scroll', onScroll, true)
        window.addEventListener('resize', place)
        return () => {
            document.removeEventListener('pointerdown', onPointerDown, true)
            window.removeEventListener('scroll', onScroll, true)
            window.removeEventListener('resize', place)
        }
    }, [open, close, place])

    // La lista aparece cuando ya se calculó su posición: entonces recibe el foco del teclado.
    const placed = position !== null
    useEffect(() => {
        if (open && placed) listRef.current?.focus({ preventScroll: true })
    }, [open, placed])

    useEffect(() => {
        if (!open) return
        listRef.current
            ?.querySelector<HTMLElement>(`[data-index="${active}"]`)
            ?.scrollIntoView?.({ block: 'nearest' })
    }, [active, open])

    function onListKeyDown(event: React.KeyboardEvent) {
        const last = items.length - 1
        const keys: Record<string, () => void> = {
            ArrowDown: () => setActive((current) => Math.min(last, current + 1)),
            ArrowUp: () => setActive((current) => Math.max(0, current - 1)),
            Home: () => setActive(0),
            End: () => setActive(last),
            Enter: () => choose(active),
            ' ': () => choose(active),
            // Escape cierra solo la lista, no el modal.
            Escape: () => close(true),
            Tab: () => close(true),
        }
        const action = keys[event.key]
        if (!action) return
        if (event.key !== 'Tab') event.preventDefault()
        event.stopPropagation()
        action()
    }

    const isNew = selected.id === null

    return (
        <>
            <button
                ref={triggerRef}
                type="button"
                aria-haspopup="listbox"
                aria-expanded={open}
                aria-controls={open ? `${id}-list` : undefined}
                aria-label={`${label}: ${selected.title}`}
                aria-describedby={describedBy}
                data-invalid={invalid || undefined}
                onClick={() => (open ? close(false) : openList())}
                onKeyDown={(event) => {
                    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) {
                        event.preventDefault()
                        openList()
                    }
                }}
                className={`group flex w-full items-center gap-2.5 rounded-xl border bg-white py-2 pl-2 pr-3 text-left transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#2451C5]/15 ${open ? 'border-[#2451C5] ring-4 ring-[#2451C5]/10' : invalid ? 'border-[#E5484D]' : 'border-[#D7E1EF] hover:border-[#9EB3D8]'}`}
            >
                <OptionIcon isNew={isNew} />
                <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-[#10224A]">
                        {isNew ? 'Categoría nueva' : selected.title}
                    </span>
                    <span className="block truncate text-[11px] leading-4 text-[#65738A]">
                        {isNew ? 'Se crea al guardar' : 'Se suma a la que ya existe'}
                    </span>
                </span>
                <ChevronDown
                    className={`size-4 shrink-0 text-[#8996A9] transition-transform duration-200 ${open ? 'rotate-180 text-[#2451C5]' : 'group-hover:text-[#4D5D78]'}`}
                    aria-hidden="true"
                />
            </button>

            {typeof document !== 'undefined' &&
                createPortal(
                    <AnimatePresence>
                        {open && position && (
                            <motion.ul
                                ref={listRef}
                                id={`${id}-list`}
                                role="listbox"
                                tabIndex={-1}
                                aria-label={label}
                                aria-activedescendant={`${id}-option-${active}`}
                                onKeyDown={onListKeyDown}
                                initial={
                                    reducedMotion
                                        ? { opacity: 0 }
                                        : {
                                              opacity: 0,
                                              y: position.top !== undefined ? -6 : 6,
                                              scale: 0.98,
                                          }
                                }
                                animate={{ opacity: 1, y: 0, scale: 1 }}
                                exit={{ opacity: 0, transition: { duration: 0.1 } }}
                                transition={{ type: 'spring', stiffness: 520, damping: 34 }}
                                style={{
                                    left: position.left,
                                    width: position.width,
                                    top: position.top,
                                    bottom: position.bottom,
                                    maxHeight: LIST_MAX_HEIGHT,
                                    transformOrigin:
                                        position.top !== undefined ? 'top center' : 'bottom center',
                                }}
                                className="fixed z-[260] overflow-y-auto rounded-2xl border border-[#DCE5F3] bg-white p-1.5 shadow-[0_24px_60px_-24px_rgba(13,36,87,.45)] outline-none"
                            >
                                {items.map((item, index) => {
                                    const isSelected = index === selectedIndex
                                    return (
                                        <li key={item.id ?? 'new'}>
                                            {index === 1 && (
                                                <p className="px-2.5 pb-1 pt-2.5 text-[10px] font-bold uppercase tracking-[.13em] text-[#8996A9]">
                                                    Categorías de este menú
                                                </p>
                                            )}
                                            <div
                                                id={`${id}-option-${index}`}
                                                role="option"
                                                aria-selected={isSelected}
                                                data-index={index}
                                                onPointerEnter={() => setActive(index)}
                                                onClick={() => choose(index)}
                                                className={`flex cursor-pointer items-center gap-2.5 rounded-xl px-2 py-2 transition-colors ${index === active ? 'bg-[#F4F7FF]' : ''}`}
                                            >
                                                <OptionIcon isNew={item.id === null} />
                                                <span className="min-w-0 flex-1">
                                                    <span className="block truncate text-sm font-semibold text-[#10224A]">
                                                        {item.title}
                                                    </span>
                                                    <span className="block truncate text-[11px] leading-4 text-[#65738A]">
                                                        {item.detail}
                                                    </span>
                                                </span>
                                                {isSelected && (
                                                    <Check
                                                        className="size-4 shrink-0 text-[#2451C5]"
                                                        strokeWidth={2.75}
                                                        aria-hidden="true"
                                                    />
                                                )}
                                            </div>
                                        </li>
                                    )
                                })}
                            </motion.ul>
                        )}
                    </AnimatePresence>,
                    document.body,
                )}
        </>
    )
}

function OptionIcon({ isNew }: { isNew: boolean }) {
    return (
        <span
            className={`grid size-8 shrink-0 place-items-center rounded-lg ${isNew ? 'bg-[#EAF0FF] text-[#2451C5]' : 'bg-[#E5F4EC] text-[#23814C]'}`}
            aria-hidden="true"
        >
            {isNew ? <Plus className="size-4" /> : <FolderCheck className="size-4" />}
        </span>
    )
}
