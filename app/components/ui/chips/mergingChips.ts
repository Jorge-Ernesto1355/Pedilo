/**
 * Chips que se unen como líquido. Adaptado de `chips.js` de UI Peak (uipeak/ui), con el
 * dibujo en SVG (sin la versión WebGL ni su brillo bajo el cursor).
 *
 * - Un chip elegido se llena desde el centro hacia afuera.
 * - Dos chips elegidos que están lado a lado se estiran uno hacia el otro y forman una sola
 *   forma; al quitar uno, la forma se separa otra vez.
 * - Con el mouse, un chip elegido se inclina un poco hacia el cursor.
 * Con "reducir movimiento" las formas aparecen unidas, sin animación.
 */

export type MergingChipsOptions = {
    /** Qué tan rápido se llenan y se unen. Más alto es más rápido. */
    speed?: number
    /** Los vecinos elegidos se unen en una sola forma. */
    join?: boolean
    /** Cuánto se inclina un chip elegido hacia el cursor, en píxeles. 0 lo apaga. */
    attract?: number
}

type Hooks = {
    /** Los chips, en orden. */
    chips: () => HTMLElement[]
    checked: (index: number) => boolean
}

export type MergingChips = {
    /** Redibuja (p. ej. cuando cambia la selección). */
    run: () => void
    destroy: () => void
}

type ChipState = { on: number; bridge: number; pull: number; pullTo: number }

export function mergingChips(
    shape: SVGSVGElement,
    rects: SVGRectElement[],
    hooks: Hooks,
    options: MergingChipsOptions = {},
): MergingChips {
    const { speed = 12, join = true, attract = 3 } = options
    // Sin matchMedia (p. ej. jsdom) se asume movimiento normal.
    const motion =
        typeof window.matchMedia === 'function'
            ? window.matchMedia('(prefers-reduced-motion: reduce)')
            : null
    const still = () => motion?.matches ?? false

    const elements = hooks.chips()
    const chips: ChipState[] = elements.map((_, i) => {
        const on = hooks.checked(i) ? 1 : 0
        return {
            on,
            // Empieza en su lugar, sin animación.
            bridge: join && on && i + 1 < elements.length && hooks.checked(i + 1) ? 1 : 0,
            pull: 0,
            pullTo: 0,
        }
    })
    let frame = 0
    let last = 0

    function rect(
        el: SVGRectElement | undefined,
        x: number,
        y: number,
        w: number,
        h: number,
        r: number,
    ) {
        if (!el) return
        el.setAttribute('x', x.toFixed(2))
        el.setAttribute('y', y.toFixed(2))
        el.setAttribute('width', Math.max(0, w).toFixed(2))
        el.setAttribute('height', Math.max(0, h).toFixed(2))
        el.setAttribute('rx', Math.max(0, Math.min(r, h / 2, w / 2)).toFixed(2))
    }

    function tick(now: number) {
        frame = 0
        const dt = Math.min(0.032, Math.max(0.001, (now - last) / 1000 || 0.016))
        last = now
        const calm = still()
        const rate = calm ? 1 : Math.min(1, dt * speed)
        const els = hooks.chips()
        if (!els.length) return
        const radius = parseFloat(getComputedStyle(els[0]).borderTopLeftRadius) || 999
        const origin = shape.getBoundingClientRect()
        const boxes = els.map((el) => {
            const r = el.getBoundingClientRect()
            return { x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height }
        })
        let moving = false

        chips.forEach((chip, i) => {
            const box = boxes[i]
            if (!box) return
            const next = boxes[i + 1]
            const goal = hooks.checked(i) ? 1 : 0
            // Se forma un puente al siguiente chip si ambos están elegidos y en la misma fila.
            const sameRow = !!next && Math.abs(next.y - box.y) < 4
            const bridgeGoal = join && goal && sameRow && hooks.checked(i + 1) ? 1 : 0
            chip.on += (goal - chip.on) * rate
            chip.bridge += (bridgeGoal - chip.bridge) * (calm ? 1 : Math.min(1, dt * speed * 0.8))
            chip.pull += (chip.pullTo * goal - chip.pull) * (calm ? 1 : Math.min(1, dt * 12))
            if (
                Math.abs(goal - chip.on) > 0.004 ||
                Math.abs(bridgeGoal - chip.bridge) > 0.004 ||
                Math.abs(chip.pullTo * goal - chip.pull) > 0.02
            )
                moving = true

            const { x, y, w, h } = box
            // El relleno crece desde el centro del chip.
            const fw = w * chip.on
            const fh = h * Math.min(1, chip.on * 1.6)
            const lean = calm ? 0 : chip.pull
            rect(
                rects[i * 2],
                x + (w - fw) / 2 + Math.min(0, lean),
                y + (h - fh) / 2,
                fw + Math.abs(lean),
                fh,
                radius,
            )
            // El puente: un cuello que cruza el hueco y se engrosa al unirse.
            if (sameRow && next) {
                const bh = h * chip.bridge
                rect(rects[i * 2 + 1], x + w - h / 2, y + (h - bh) / 2, next.x - (x + w) + h, bh, 0)
            } else {
                rect(rects[i * 2 + 1], 0, 0, 0, 0, 0)
            }
        })
        if (moving) run()
    }

    function run() {
        if (!frame) {
            last = performance.now()
            frame = requestAnimationFrame(tick)
        }
    }

    function onNear(event: PointerEvent) {
        if (event.pointerType !== 'mouse' || still() || !attract) return
        hooks.chips().forEach((el, i) => {
            const chip = chips[i]
            if (!chip) return
            const box = el.getBoundingClientRect()
            if (!box.width) return
            const dx = event.clientX - (box.left + box.width / 2)
            const dy = event.clientY - (box.top + box.height / 2)
            const inside = Math.abs(dy) < box.height
            const next =
                inside && Math.abs(dx) < box.width / 2 + 40 && Math.abs(dx) > box.width / 2
                    ? Math.sign(dx) * attract * (1 - (Math.abs(dx) - box.width / 2) / 40)
                    : 0
            if (next !== chip.pullTo) {
                chip.pullTo = next
                run()
            }
        })
    }

    window.addEventListener('pointermove', onNear, { passive: true })
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(run)
    const root = shape.parentElement
    if (root) resize?.observe(root)
    root?.setAttribute('data-live', '')
    run()

    return {
        run,
        destroy: () => {
            cancelAnimationFrame(frame)
            resize?.disconnect()
            window.removeEventListener('pointermove', onNear)
            root?.removeAttribute('data-live')
        },
    }
}
