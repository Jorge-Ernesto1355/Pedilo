'use client'

import { useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { motion, useReducedMotion } from 'motion/react'
import { Search } from 'lucide-react'

// La ayuda (preguntas, índice y modal) solo se descarga cuando hay intención: al pasar el
// cursor, enfocar o tocar la lupa. El panel no paga ese peso en cada carga.
const loadHelpDialog = () => import('./HelpCenterDialog')
const HelpCenterDialog = dynamic(loadHelpDialog, { ssr: false })

const COLLAPSED = 36
const EXPANDED = 236
// Por debajo de este ancho el campo no sirve: la lupa se queda cerrada y abre la ayuda al tocarla.
const MIN_EXPANDED = 150
// Aire entre el campo abierto y la marca de la barra.
const BRAND_GAP = 16

/** Ancho que puede tomar el campo sin pisar la marca (`data-nav-brand`) a su izquierda. */
function availableWidth(anchor: HTMLElement | null) {
    if (!anchor) return EXPANDED
    const brand = anchor.closest('header')?.querySelector<HTMLElement>('[data-nav-brand]')
    if (!brand) return EXPANDED
    const space = anchor.getBoundingClientRect().right - brand.getBoundingClientRect().right - BRAND_GAP
    return Math.min(EXPANDED, Math.floor(space))
}

function isEditable(target: EventTarget | null) {
    return (
        target instanceof HTMLElement &&
        (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
    )
}

/**
 * Lupa de la barra. Con el mouse encima se abre hacia la izquierda en un campo «¿Qué quieres
 * saber?»; al enfocarlo o escribir se abre el centro de ayuda. En pantallas táctiles abre la
 * ayuda directo. Atajos: ⌘K / Ctrl+K y «/».
 */
export function HelpSearchTrigger() {
    const reduceMotion = useReducedMotion()
    const [expanded, setExpanded] = useState(false)
    const [expandedWidth, setExpandedWidth] = useState(EXPANDED)
    const [draft, setDraft] = useState('')
    const [open, setOpen] = useState(false)
    // Cada apertura monta el modal de nuevo con la búsqueda que traía el campo.
    const [session, setSession] = useState(0)
    const [initialQuery, setInitialQuery] = useState('')
    const anchorRef = useRef<HTMLDivElement>(null)
    const buttonRef = useRef<HTMLButtonElement>(null)
    const inputRef = useRef<HTMLInputElement>(null)
    const collapseTimer = useRef<number | undefined>(undefined)
    const openRef = useRef(open)
    useEffect(() => {
        openRef.current = open
    })

    function openHelp(query: string) {
        if (openRef.current) return
        void loadHelpDialog()
        setInitialQuery(query)
        setSession((value) => value + 1)
        setOpen(true)
    }

    function closeHelp() {
        setOpen(false)
        setDraft('')
        setExpanded(false)
        // Vuelve el foco a la lupa (no al campo, que abriría la ayuda otra vez).
        requestAnimationFrame(() => buttonRef.current?.focus({ preventScroll: true }))
    }

    useEffect(() => {
        function handleKeyDown(event: KeyboardEvent) {
            const shortcut =
                ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') ||
                (event.key === '/' && !isEditable(event.target))
            if (!shortcut || openRef.current) return
            event.preventDefault()
            void loadHelpDialog()
            setInitialQuery('')
            setSession((value) => value + 1)
            setOpen(true)
        }
        document.addEventListener('keydown', handleKeyDown)
        return () => document.removeEventListener('keydown', handleKeyDown)
    }, [])

    useEffect(() => () => window.clearTimeout(collapseTimer.current), [])

    function expand() {
        window.clearTimeout(collapseTimer.current)
        void loadHelpDialog()
        const width = availableWidth(anchorRef.current)
        if (width < MIN_EXPANDED) return
        setExpandedWidth(width)
        setExpanded(true)
    }

    function scheduleCollapse() {
        window.clearTimeout(collapseTimer.current)
        collapseTimer.current = window.setTimeout(() => {
            if (document.activeElement === inputRef.current || draft) return
            setExpanded(false)
        }, 220)
    }

    return (
        <div ref={anchorRef} className="relative size-9 shrink-0">
            <motion.div
                onPointerEnter={(event) => {
                    if (event.pointerType === 'mouse') expand()
                }}
                onPointerLeave={(event) => {
                    if (event.pointerType === 'mouse') scheduleCollapse()
                }}
                initial={false}
                animate={{
                    width: expanded ? expandedWidth : COLLAPSED,
                    borderColor: expanded ? '#C9D7EA' : 'rgba(201, 215, 234, 0)',
                    boxShadow: expanded
                        ? '0 8px 22px rgb(20 48 105 / 0.08)'
                        : '0 0px 0px rgb(20 48 105 / 0)',
                }}
                transition={
                    reduceMotion
                        ? { duration: 0 }
                        : { type: 'spring', stiffness: 380, damping: 34, mass: 0.8 }
                }
                // Crece hacia la izquierda sobre la barra, sin mover nada de lugar. transform-gpu le da
                // una capa propia y fija: si no, Safari crea y destruye una capa al animar el campo y
                // vuelve a componer toda la barra, que salta unos píxeles al entrar y al salir.
                className="absolute right-0 top-0 z-10 flex h-9 transform-gpu items-center overflow-hidden rounded-lg border bg-white"
            >
                <button
                    data-tooltip="Busca respuestas en la ayuda"
                    ref={buttonRef}
                    type="button"
                    aria-label="Buscar en la ayuda"
                    title="Buscar en la ayuda"
                    onPointerDown={() => void loadHelpDialog()}
                    onClick={() => {
                        if (expanded) inputRef.current?.focus()
                        else openHelp('')
                    }}
                    className={`grid size-[34px] shrink-0 place-items-center rounded-lg transition-colors ${
                        expanded
                            ? 'text-[#2451C5]'
                            : 'text-[#65738A] hover:bg-[#F5F8FC] hover:text-[#1E40AF]'
                    }`}
                >
                    <Search className="size-[18px]" strokeWidth={2.2} />
                </button>
                <motion.input
                    ref={inputRef}
                    value={draft}
                    tabIndex={expanded ? 0 : -1}
                    aria-hidden={!expanded}
                    aria-label="¿Qué quieres saber?"
                    placeholder="¿Qué quieres saber?"
                    autoComplete="off"
                    spellCheck={false}
                    initial={false}
                    animate={{ opacity: expanded ? 1 : 0, x: expanded ? 0 : 8 }}
                    transition={
                        reduceMotion
                            ? { duration: 0 }
                            : {
                                  duration: 0.2,
                                  ease: [0.22, 1, 0.36, 1],
                                  delay: expanded ? 0.06 : 0,
                              }
                    }
                    onFocus={() => openHelp(draft)}
                    onChange={(event) => {
                        setDraft(event.target.value)
                        openHelp(event.target.value)
                    }}
                    onBlur={scheduleCollapse}
                    className="h-full min-w-0 flex-1 bg-transparent pr-3 text-sm font-medium text-[#12234A] outline-none placeholder:font-normal placeholder:text-[#8996A9]"
                />
            </motion.div>
            {session > 0 && (
                <HelpCenterDialog
                    key={session}
                    open={open}
                    initialQuery={initialQuery}
                    onClose={closeHelp}
                />
            )}
        </div>
    )
}
