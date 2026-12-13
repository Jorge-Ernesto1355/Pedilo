'use client'

import {
    useCallback,
    useEffect,
    useLayoutEffect,
    useRef,
    useState,
    type PointerEvent as ReactPointerEvent,
    type RefObject,
} from 'react'
import { animate, useMotionValue } from 'motion/react'
import type { KitchenColumn } from './kitchenRules'

// Arrastrar tarjetas del tablero de cocina. Pointer Events propios (sin dependencias nuevas):
// - Mouse o lápiz: arranca al moverse unos píxeles, sin espera (un clic sigue siendo un clic).
// - Pantalla táctil: arranca al mantener presionada la tarjeta ~200 ms; si el dedo se mueve
//   antes, es un scroll normal.
// La tarjeta flotante se mueve con valores de motion (sin renders por cuadro); React solo se
// entera cuando cambia la columna o el lugar de destino.

/** Distancia que debe recorrer el mouse para que un clic se vuelva arrastre. */
export const MOUSE_ACTIVATION_PX = 5
/** Pantallas táctiles: tiempo presionando antes de levantar la tarjeta. */
export const TOUCH_HOLD_MS = 200
/** Movimiento del dedo que se tolera mientras se espera (más es scroll). */
const TOUCH_TOLERANCE_PX = 8
/** Cerca del borde de una columna (o de la pantalla) se desplaza sola. */
const EDGE_PX = 72
const MAX_SCROLL_STEP_PX = 18

/** Caída y reacomodo: con peso, un rebote mínimo y sin vaivenes. */
export const settleSpring = { type: 'spring', stiffness: 480, damping: 34, mass: 0.9 } as const
/** Levantar la tarjeta: inmediato, sin sensación de retraso. */
const liftSpring = { type: 'spring', stiffness: 700, damping: 36 } as const
const reducedTween = { duration: 0.16, ease: 'easeOut' } as const

export const LIFTED_SCALE = 1.03

export type KitchenDragTarget = { column: KitchenColumn; via: 'column' | 'tab' }

export type KitchenDragState = {
    orderId: string
    from: KitchenColumn
    /** Lugar original en su columna. */
    fromIndex: number
    width: number
    height: number
    /** Columna (o pestaña, en celular) bajo el puntero. */
    target: KitchenDragTarget | null
    /** Se puede soltar en `target`. */
    allowed: boolean
    /** Por qué no se puede soltar en `target`. */
    reason: string | null
    /** Lugar que ocupará en la columna de destino (contando sin la tarjeta arrastrada). */
    index: number
    /**
     * dragging: siguiendo al puntero · dropping: volando a su nuevo lugar · returning: volviendo
     * a su lugar · committing: ya soltada, esperando que el pedido aparezca en su nueva columna.
     */
    phase: 'dragging' | 'dropping' | 'returning' | 'committing'
    /** Se soltó sobre una columna que no lo acepta (la tarjeta se sacude antes de volver). */
    rejected: boolean
}

export type KitchenDrop = {
    orderId: string
    from: KitchenColumn
    to: KitchenColumn
    fromIndex: number
    index: number
    via: KitchenDragTarget['via']
}

type Options = {
    rootRef: RefObject<HTMLElement | null>
    enabled: boolean
    reducedMotion: boolean
    canDrag: (orderId: string) => boolean
    decide: (
        orderId: string,
        from: KitchenColumn,
        to: KitchenColumn,
    ) => { allowed: boolean; reason: string | null }
    /** Pedidos en la columna sin contar el arrastrado (cambiar de columna = al final). */
    countIn: (column: KitchenColumn, orderId: string) => number
    onStart?: (state: KitchenDragState) => void
    /** Se llama cuando la tarjeta ya llegó a su lugar. `committing`: esperar a que el pedido cambie. */
    onDrop: (drop: KitchenDrop) => 'done' | 'committing'
    onReject?: (state: KitchenDragState) => void
    onCancel?: (state: KitchenDragState) => void
}

type Pending = {
    orderId: string
    column: KitchenColumn
    index: number
    element: HTMLElement
    pointerId: number
    touch: boolean
    startX: number
    startY: number
    timer: number | null
}

const INTERACTIVE = 'button, a, input, textarea, select, label, summary, [data-no-drag]'

export function useKitchenDrag(options: Options) {
    const latest = useRef(options)
    useLayoutEffect(() => {
        latest.current = options
    })

    const [state, setState] = useState<KitchenDragState | null>(null)
    const stateRef = useRef<KitchenDragState | null>(null)
    const commit = useCallback((next: KitchenDragState | null) => {
        stateRef.current = next
        setState(next)
    }, [])
    const [pressingId, setPressingId] = useState<string | null>(null)

    const x = useMotionValue(0)
    const y = useMotionValue(0)
    const scale = useMotionValue(1)
    const lift = useMotionValue(0)
    const opacity = useMotionValue(1)

    const pending = useRef<Pending | null>(null)
    const pointer = useRef({ x: 0, y: 0 })
    const grab = useRef({ x: 0, y: 0 })
    const frame = useRef<number | null>(null)
    const commitTimer = useRef<number | null>(null)
    const detach = useRef<(() => void) | null>(null)

    const root = () => latest.current.rootRef.current

    // -----------------------------------------------------------------------------------------
    // Destino bajo el puntero

    const updateTarget = useCallback(() => {
        const current = stateRef.current
        const board = root()
        if (!current || current.phase !== 'dragging' || !board) return
        const { x: px, y: py } = pointer.current
        let target = hitTest(board, px, py)
        // La pestaña de su propia columna no es un destino.
        if (target?.via === 'tab' && target.column === current.from) target = null
        let allowed = false
        let reason: string | null = null
        let index = current.fromIndex
        if (target) {
            const decision = latest.current.decide(current.orderId, current.from, target.column)
            allowed = decision.allowed
            reason = decision.reason
            if (allowed)
                index =
                    target.column === current.from
                        ? indexInList(board, current.from, current.orderId, py)
                        : latest.current.countIn(target.column, current.orderId)
        }
        if (
            target?.column === current.target?.column &&
            target?.via === current.target?.via &&
            allowed === current.allowed &&
            reason === current.reason &&
            index === current.index
        )
            return
        commit({ ...current, target, allowed, reason, index })
        // El cursor también dice si aquí se puede soltar.
        document.documentElement.setAttribute(
            'data-kitchen-dragging',
            target && !allowed ? 'blocked' : '',
        )
    }, [commit])

    // -----------------------------------------------------------------------------------------
    // Scroll automático cerca de los bordes

    const stopAutoScroll = useCallback(() => {
        if (frame.current !== null) window.cancelAnimationFrame(frame.current)
        frame.current = null
    }, [])

    const startAutoScroll = useCallback(() => {
        stopAutoScroll()
        const tick = () => {
            const current = stateRef.current
            const board = root()
            if (!current || current.phase !== 'dragging' || !board) {
                frame.current = null
                return
            }
            const delta = autoScrollDelta(board, current, pointer.current)
            if (delta) {
                delta.scroller.scrollBy(0, delta.dy)
                updateTarget()
            }
            frame.current = window.requestAnimationFrame(tick)
        }
        frame.current = window.requestAnimationFrame(tick)
    }, [stopAutoScroll, updateTarget])

    // -----------------------------------------------------------------------------------------
    // Ciclo de vida

    const clear = useCallback(() => {
        if (commitTimer.current !== null) window.clearTimeout(commitTimer.current)
        commitTimer.current = null
        stopAutoScroll()
        document.documentElement.removeAttribute('data-kitchen-dragging')
        commit(null)
    }, [commit, stopAutoScroll])

    const cancelPending = useCallback(() => {
        const current = pending.current
        if (current?.timer != null) window.clearTimeout(current.timer)
        pending.current = null
        setPressingId(null)
        if (!stateRef.current) {
            detach.current?.()
            detach.current = null
        }
    }, [])

    const move = useCallback(
        (clientX: number, clientY: number) => {
            pointer.current = { x: clientX, y: clientY }
            x.set(clientX - grab.current.x)
            y.set(clientY - grab.current.y)
            updateTarget()
        },
        [updateTarget, x, y],
    )

    const activate = useCallback(
        (clientX: number, clientY: number) => {
            const current = pending.current
            if (!current) return
            if (current.timer !== null) window.clearTimeout(current.timer)
            pending.current = null
            setPressingId(null)
            const rect = current.element.getBoundingClientRect()
            grab.current = { x: current.startX - rect.left, y: current.startY - rect.top }
            x.set(rect.left)
            y.set(rect.top)
            scale.set(1)
            lift.set(0)
            opacity.set(1)
            const next: KitchenDragState = {
                orderId: current.orderId,
                from: current.column,
                fromIndex: current.index,
                width: rect.width,
                height: rect.height,
                target: { column: current.column, via: 'column' },
                allowed: true,
                reason: null,
                index: current.index,
                phase: 'dragging',
                rejected: false,
            }
            commit(next)
            const reduced = latest.current.reducedMotion
            void animate(lift, 1, reduced ? reducedTween : liftSpring)
            void animate(scale, reduced ? 1 : LIFTED_SCALE, reduced ? reducedTween : liftSpring)
            // Confirmación táctil (Android); en iOS basta la tarjeta que se levanta.
            if (current.touch) navigator.vibrate?.(12)
            document.documentElement.setAttribute('data-kitchen-dragging', '')
            latest.current.onStart?.(next)
            startAutoScroll()
            move(clientX, clientY)
        },
        [commit, lift, move, opacity, scale, startAutoScroll, x, y],
    )

    const release = useCallback(
        (cancelled: boolean) => {
            detach.current?.()
            detach.current = null
            stopAutoScroll()
            const current = stateRef.current
            if (!current || current.phase !== 'dragging') return
            if (!cancelled) updateTarget()
            const final = stateRef.current ?? current
            suppressNextClick()
            const unchanged = final.target?.column === final.from && final.index === final.fromIndex
            if (!cancelled && final.target && final.allowed && !unchanged) {
                commit({ ...final, phase: 'dropping' })
                return
            }
            const rejected = !cancelled && Boolean(final.target) && !final.allowed
            const returning: KitchenDragState = {
                ...final,
                target: null,
                allowed: false,
                index: final.fromIndex,
                phase: 'returning',
                rejected,
            }
            commit(returning)
            if (rejected) latest.current.onReject?.(final)
            else if (cancelled) latest.current.onCancel?.(final)
        },
        [commit, stopAutoScroll, updateTarget],
    )

    const onPointerDown = useCallback(
        (
            event: ReactPointerEvent<HTMLElement>,
            orderId: string,
            column: KitchenColumn,
            index: number,
        ) => {
            const options = latest.current
            if (!options.enabled || !event.isPrimary) return
            if (event.pointerType === 'mouse' && event.button !== 0) return
            if (stateRef.current || pending.current) return
            if ((event.target as HTMLElement).closest(INTERACTIVE)) return
            if (!options.canDrag(orderId)) return
            const touch = event.pointerType === 'touch'
            const started: Pending = {
                orderId,
                column,
                index,
                element: event.currentTarget,
                pointerId: event.pointerId,
                touch,
                startX: event.clientX,
                startY: event.clientY,
                timer: null,
            }
            pending.current = started
            if (touch) {
                setPressingId(orderId)
                started.timer = window.setTimeout(() => {
                    if (pending.current === started) activate(pointer.current.x, pointer.current.y)
                }, TOUCH_HOLD_MS)
            }
            pointer.current = { x: event.clientX, y: event.clientY }

            const onMove = (moveEvent: PointerEvent) => {
                if (moveEvent.pointerId !== started.pointerId) return
                const waiting = pending.current
                if (waiting && !stateRef.current) {
                    const distance = Math.hypot(
                        moveEvent.clientX - waiting.startX,
                        moveEvent.clientY - waiting.startY,
                    )
                    if (waiting.touch) {
                        // El dedo se movió antes de tiempo: es scroll, no arrastre.
                        if (distance > TOUCH_TOLERANCE_PX) cancelPending()
                        else pointer.current = { x: moveEvent.clientX, y: moveEvent.clientY }
                        return
                    }
                    if (distance >= MOUSE_ACTIVATION_PX)
                        activate(moveEvent.clientX, moveEvent.clientY)
                    return
                }
                if (stateRef.current?.phase === 'dragging')
                    move(moveEvent.clientX, moveEvent.clientY)
            }
            const onUp = (upEvent: PointerEvent) => {
                if (upEvent.pointerId !== started.pointerId) return
                if (pending.current) cancelPending()
                else release(false)
            }
            const onCancel = (cancelEvent: PointerEvent) => {
                if (cancelEvent.pointerId !== started.pointerId) return
                if (pending.current) cancelPending()
                else release(true)
            }
            const onKey = (keyEvent: KeyboardEvent) => {
                if (keyEvent.key !== 'Escape') return
                keyEvent.preventDefault()
                if (pending.current) cancelPending()
                else release(true)
            }
            const onBlur = () => {
                if (pending.current) cancelPending()
                else release(true)
            }
            const onScroll = () => {
                if (stateRef.current?.phase === 'dragging') updateTarget()
            }
            // Una pulsación larga no abre el menú del sistema ni selecciona texto.
            const onContextMenu = (menuEvent: Event) => {
                if (pending.current || stateRef.current) menuEvent.preventDefault()
            }
            window.addEventListener('pointermove', onMove)
            window.addEventListener('pointerup', onUp)
            window.addEventListener('pointercancel', onCancel)
            window.addEventListener('keydown', onKey)
            window.addEventListener('blur', onBlur)
            window.addEventListener('scroll', onScroll, true)
            window.addEventListener('contextmenu', onContextMenu)
            detach.current = () => {
                window.removeEventListener('pointermove', onMove)
                window.removeEventListener('pointerup', onUp)
                window.removeEventListener('pointercancel', onCancel)
                window.removeEventListener('keydown', onKey)
                window.removeEventListener('blur', onBlur)
                window.removeEventListener('scroll', onScroll, true)
                window.removeEventListener('contextmenu', onContextMenu)
            }
        },
        [activate, cancelPending, move, release, updateTarget],
    )

    // Táctil: con la tarjeta levantada el dedo mueve la tarjeta, no la página. iOS solo respeta
    // preventDefault si el listener (no pasivo) ya existía al tocar, por eso vive todo el tiempo.
    useEffect(() => {
        const onTouchMove = (event: TouchEvent) => {
            if (stateRef.current?.phase === 'dragging' && event.cancelable) event.preventDefault()
        }
        window.addEventListener('touchmove', onTouchMove, { passive: false })
        return () => window.removeEventListener('touchmove', onTouchMove)
    }, [])

    // Limpieza al desmontar.
    useEffect(
        () => () => {
            detach.current?.()
            if (pending.current?.timer != null) window.clearTimeout(pending.current.timer)
            if (frame.current !== null) window.cancelAnimationFrame(frame.current)
            if (commitTimer.current !== null) window.clearTimeout(commitTimer.current)
            document.documentElement.removeAttribute('data-kitchen-dragging')
        },
        [],
    )

    // -----------------------------------------------------------------------------------------
    // Soltar: la tarjeta vuela a su lugar (nuevo u original) y solo entonces cambia el tablero.

    const phase = state?.phase
    const orderId = state?.orderId
    useLayoutEffect(() => {
        const current = stateRef.current
        const board = root()
        if (!current || !board || (current.phase !== 'dropping' && current.phase !== 'returning'))
            return
        let stopped = false
        const reduced = latest.current.reducedMotion
        const transition = reduced ? reducedTween : settleSpring
        const run = async () => {
            if (current.rejected && !reduced) {
                // "No": una sacudida corta en su sitio antes de volver.
                const base = x.get()
                await animate(x, [base, base - 9, base + 7, base - 4, base + 2, base], {
                    duration: 0.32,
                    ease: 'easeInOut',
                })
                if (stopped) return
            }
            const destination = measureDestination(board, current)
            await Promise.all([
                animate(x, destination.left, transition),
                animate(y, destination.top, transition),
                animate(scale, destination.scale, transition),
                animate(lift, 0, transition),
                animate(
                    opacity,
                    destination.opacity,
                    destination.opacity < 1 ? { duration: 0.22, ease: 'easeIn' } : { duration: 0 },
                ),
            ])
            if (stopped) return
            if (current.phase === 'returning' || !current.target) {
                clear()
                return
            }
            const result = latest.current.onDrop({
                orderId: current.orderId,
                from: current.from,
                to: current.target.column,
                fromIndex: current.fromIndex,
                index: current.index,
                via: current.target.via,
            })
            if (result === 'done') {
                clear()
                return
            }
            commit({ ...current, phase: 'committing' })
            // Si el pedido no llega a su columna (p. ej. el cambio se rechazó), no se espera más.
            commitTimer.current = window.setTimeout(clear, 1_600)
        }
        void run()
        return () => {
            stopped = true
        }
        // Solo al cambiar de fase: lo demás se lee de stateRef.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [phase, orderId])

    return {
        state,
        pressingId,
        motion: { x, y, scale, lift, opacity },
        onPointerDown,
        /** El pedido ya aparece en su nueva columna: se quita la tarjeta flotante. */
        finishCommit: clear,
    }
}

// ---------------------------------------------------------------------------------------------
// Medidas (DOM)

function hitTest(board: HTMLElement, x: number, y: number): KitchenDragTarget | null {
    for (const tab of board.querySelectorAll<HTMLElement>('[data-kitchen-drop-tab]')) {
        const rect = tab.getBoundingClientRect()
        if (!rect.width) continue
        if (x >= rect.left - 4 && x <= rect.right + 4 && y >= rect.top - 6 && y <= rect.bottom + 6)
            return { column: tab.dataset.kitchenDropTab as KitchenColumn, via: 'tab' }
    }
    for (const section of board.querySelectorAll<HTMLElement>('[data-kitchen-drop]')) {
        const rect = section.getBoundingClientRect()
        if (!rect.width) continue
        // Un poco de margen: pasar por el espacio entre columnas no "suelta" el destino.
        if (
            x >= rect.left - 8 &&
            x <= rect.right + 8 &&
            y >= rect.top - 24 &&
            y <= rect.bottom + 24
        )
            return { column: section.dataset.kitchenDrop as KitchenColumn, via: 'column' }
    }
    return null
}

function listOf(board: HTMLElement, column: KitchenColumn) {
    return board.querySelector<HTMLElement>(`[data-kitchen-list="${column}"]`)
}

/**
 * Lugar dentro de la misma columna: cuántas tarjetas tienen su mitad por encima del puntero.
 * Se mide sobre la posición final de cada tarjeta (offsetTop, sin las transformaciones de las
 * animaciones) y como si el hueco no existiera, así el lugar no titubea mientras todo se mueve.
 */
function indexInList(board: HTMLElement, column: KitchenColumn, orderId: string, clientY: number) {
    const list = listOf(board, column)
    if (!list) return 0
    const y = clientY - list.getBoundingClientRect().top
    const gap = Number.parseFloat(getComputedStyle(list).rowGap) || 0
    let shift = 0
    let index = 0
    for (const child of Array.from(list.children) as HTMLElement[]) {
        if (child.hasAttribute('data-kitchen-slot')) {
            shift += child.offsetHeight + gap
            continue
        }
        const id = child.dataset.kitchenCard
        if (!id || id === orderId) continue
        if (child.offsetTop - shift + child.offsetHeight / 2 < y) index += 1
    }
    return index
}

/** Dónde termina la tarjeta flotante al soltarla. */
function measureDestination(board: HTMLElement, state: KitchenDragState) {
    const dropping = state.phase === 'dropping' && state.target
    if (dropping && state.target?.via === 'tab') {
        // Celular: la tarjeta "entra" en la pestaña de su nueva etapa.
        const tab = board.querySelector<HTMLElement>(
            `[data-kitchen-drop-tab="${state.target.column}"]`,
        )
        const rect = tab?.getBoundingClientRect()
        if (rect)
            return {
                left: rect.left + rect.width / 2 - state.width / 2,
                top: rect.top + rect.height / 2 - state.height / 2,
                scale: 0.2,
                opacity: 0,
            }
    }
    const column = dropping && state.target ? state.target.column : state.from
    const list = listOf(board, column)
    const slot = list?.querySelector<HTMLElement>(':scope > [data-kitchen-placeholder]')
    if (!list || !slot) return { left: 0, top: 0, scale: 0.96, opacity: 0 }
    const listRect = list.getBoundingClientRect()
    const left = listRect.left + slot.offsetLeft
    let top = listRect.top + slot.offsetTop
    // Si su lugar quedó fuera de vista, la tarjeta se desliza hasta el borde y se desvanece.
    const visible = visibleBounds(list)
    if (top > visible.bottom - 48)
        return { left, top: visible.bottom - 48, scale: 0.96, opacity: 0 }
    if (top + state.height < visible.top + 48)
        return { left, top: visible.top - state.height + 48, scale: 0.96, opacity: 0 }
    top = Math.round(top)
    return { left: Math.round(left), top, scale: 1, opacity: 1 }
}

function scrollerOf(list: HTMLElement): HTMLElement | null {
    const scroller = list.closest<HTMLElement>('[data-kitchen-scroll]')
    if (scroller && scroller.scrollHeight > scroller.clientHeight + 1) return scroller
    return null
}

function visibleBounds(list: HTMLElement) {
    const scroller = scrollerOf(list)
    const viewport = { top: 0, bottom: window.innerHeight }
    if (!scroller) return viewport
    const rect = scroller.getBoundingClientRect()
    return { top: Math.max(rect.top, 0), bottom: Math.min(rect.bottom, viewport.bottom) }
}

function autoScrollDelta(
    board: HTMLElement,
    state: KitchenDragState,
    point: { x: number; y: number },
): { scroller: HTMLElement | Window; dy: number } | null {
    if (!state.target || state.target.via !== 'column' || !state.allowed) return null
    const list = listOf(board, state.target.column)
    if (!list) return null
    let scroller: HTMLElement | Window | null = scrollerOf(list)
    let top: number
    let bottom: number
    if (scroller) {
        const rect = scroller.getBoundingClientRect()
        top = rect.top
        bottom = rect.bottom
    } else {
        // Celular: se desplaza la página, entre las pestañas fijas y la barra inferior.
        scroller = window
        const tabs = board
            .querySelector<HTMLElement>('[data-kitchen-tabs]')
            ?.getBoundingClientRect()
        const bar = board
            .querySelector<HTMLElement>('[data-cy="kitchen-next-actions"]')
            ?.getBoundingClientRect()
        top = tabs?.height ? tabs.bottom : 0
        bottom = bar?.height ? Math.min(bar.top, window.innerHeight) : window.innerHeight
    }
    const step = (distance: number) =>
        Math.ceil(Math.min(1, distance / EDGE_PX) ** 2 * MAX_SCROLL_STEP_PX)
    if (point.y < top + EDGE_PX && point.y > top - EDGE_PX)
        return { scroller, dy: -step(top + EDGE_PX - point.y) }
    if (point.y > bottom - EDGE_PX && point.y < bottom + EDGE_PX)
        return { scroller, dy: step(point.y - (bottom - EDGE_PX)) }
    return null
}

/** Al soltar, el navegador puede mandar un clic al elemento de abajo: se ignora. */
function suppressNextClick() {
    const stop = (event: MouseEvent) => {
        event.stopPropagation()
        event.preventDefault()
    }
    window.addEventListener('click', stop, { capture: true, once: true })
    window.setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 0)
}
