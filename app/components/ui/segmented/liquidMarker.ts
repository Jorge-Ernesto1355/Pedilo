/**
 * Marcador líquido del control segmentado. Adaptado del marcador SVG de UI Peak
 * (`segmented.js`, uipeak/ui), sin la versión WebGL (brillo y gota bajo el cursor).
 *
 * - El frente se desliza a la nueva opción y la cola lo sigue un momento después, así que el
 *   marcador se alarga un poco al viajar y llega sin rebote.
 * - Las letras cambian de color justo donde pasa el borde del marcador (`ink` se recorta con su forma).
 * - Con el mouse cerca, el marcador se estira hacia el cursor y vuelve al alejarse.
 * - Se hunde un poco al presionar y se puede arrastrar; al soltar cae en la opción más cercana.
 * Con "reducir movimiento" el marcador solo salta.
 */

type Spring = { x: number; v: number; to: number }

export type LiquidMarkerOptions = {
    /** Qué tan rápido llega el frente. */
    lead?: number
    /** Qué tan rápido lo sigue la cola; menos deja una estela más larga. */
    follow?: number
    /** Lo más que se alarga al viajar, como fracción de una opción (0 a 0.6). */
    stretch?: number
    /** Cuánto se estira hacia el cursor, en opciones. 0 lo apaga. */
    attract?: number
}

type Hooks = {
    count: () => number
    /** Índice de la opción elegida ahora. */
    picked: () => number
    /** Se llama al soltar un arrastre sobre otra opción. */
    pick: (index: number) => void
}

export type LiquidMarker = {
    settle: (index: number) => void
    destroy: () => void
}

const pathData = (x0: number, x1: number, cy: number, half: number, r: number) => {
    const f = (n: number) => n.toFixed(2)
    return (
        `M${f(x0 + r)} ${f(cy - half)}H${f(x1 - r)}` +
        `A${f(r)} ${f(r)} 0 0 1 ${f(x1)} ${f(cy - half + r)}V${f(cy + half - r)}` +
        `A${f(r)} ${f(r)} 0 0 1 ${f(x1 - r)} ${f(cy + half)}H${f(x0 + r)}` +
        `A${f(r)} ${f(r)} 0 0 1 ${f(x0)} ${f(cy + half - r)}V${f(cy - half + r)}` +
        `A${f(r)} ${f(r)} 0 0 1 ${f(x0 + r)} ${f(cy - half)}Z`
    )
}

export function liquidMarker(
    control: HTMLElement,
    parts: { path: SVGPathElement; ink: HTMLElement },
    hooks: Hooks,
    options: LiquidMarkerOptions = {},
): LiquidMarker {
    const { lead = 230, follow = 150, stretch = 0.28, attract = 0.25 } = options
    // Sin matchMedia (p. ej. jsdom) se asume movimiento normal.
    const motion =
        typeof window.matchMedia === 'function'
            ? window.matchMedia('(prefers-reduced-motion: reduce)')
            : null
    const still = () => motion?.matches ?? false

    const picked0 = hooks.picked()
    const left: Spring = { x: picked0, v: 0, to: picked0 }
    const right: Spring = { x: picked0 + 1, v: 0, to: picked0 + 1 }
    const tall: Spring = { x: 1, v: 0, to: 1 }
    const springs = [left, right, tall]
    let frame = 0
    let last = 0
    let heading = 0
    let lean = 0
    let start: { x: number; id: number } | null = null
    let dragging = false
    let near = false

    function step(dt: number) {
        const aim = (left.to + right.to) / 2 - (left.x + right.x) / 2
        if (Math.abs(aim) > 0.03) heading = Math.sign(aim)
        lean += (heading - lean) * Math.min(1, dt * 14)
        const length = right.x - left.x
        const pull = 10 * (length - 1) + 4 * (right.v - left.v)
        // Amortiguado casi en el punto en que un resorte deja de rebotar: todo llega suave.
        const force = (edge: Spring, isFront: boolean, inward: number) => {
            const k = heading === 0 ? 160 : isFront ? lead : follow
            return k * (edge.to - edge.x) - 1.85 * Math.sqrt(k) * edge.v + inward
        }
        const fl = force(left, heading < 0, pull)
        const fr = force(right, heading > 0, -pull)
        left.v += fl * dt
        right.v += fr * dt
        left.x += left.v * dt
        right.x += right.v * dt
        tall.v += (-260 * (tall.x - tall.to) - 30 * tall.v) * dt
        tall.x += tall.v * dt
    }

    function metrics() {
        const box = control.getBoundingClientRect()
        const pad = parseFloat(getComputedStyle(control).paddingLeft) || 0
        const count = hooks.count() || 1
        return { box, pad, count, w: (box.width - 2 * pad) / count }
    }

    function draw() {
        const { box, pad, count, w } = metrics()
        if (!box.width) return
        const fullH = box.height - 2 * pad
        const first = control.querySelector('button')
        const cornerRadius = parseFloat(getComputedStyle(first ?? control).borderTopLeftRadius)
        const radius = Math.min(Number.isFinite(cornerRadius) ? cornerRadius : 8, fullH / 2)

        // Las paredes del riel detienen al marcador.
        let x0 = pad + Math.max(0, left.x) * w + 0.5
        let x1 = pad + Math.min(count, right.x) * w - 0.5
        if (x1 - x0 < 2 * radius) {
            const mid = (x0 + x1) / 2
            x0 = mid - radius
            x1 = mid + radius
        }
        // Una sola cápsula: lo que se alarga tiene un techo suave, así nunca se deforma.
        if (!still()) {
            const most = Math.max(0, stretch) * w
            const extra = Math.max(0, x1 - x0 - w)
            const cut = most > 0 ? extra - most * Math.tanh(extra / most) : extra
            const tail = (1 + lean) / 2
            x0 += cut * tail
            x1 -= cut * (1 - tail)
        }
        const half = (fullH * tall.x - 1) / 2
        const cy = pad + fullH / 2
        const d = pathData(x0, x1, cy, half, Math.min(radius, half))
        parts.path.setAttribute('d', d)
        parts.ink.style.clipPath = `path("${d}")`
    }

    function tick(now: number) {
        const dt = Math.min(0.032, Math.max(0.001, (now - last) / 1000 || 0.016))
        last = now
        for (let i = 0; i < 4; i++) step(dt / 4)
        draw()
        const moving = springs.some((s) => Math.abs(s.x - s.to) > 0.002 || Math.abs(s.v) > 0.02)
        frame = moving ? requestAnimationFrame(tick) : 0
        if (!moving) {
            springs.forEach((s) => {
                s.x = s.to
                s.v = 0
            })
            heading = 0
            lean = 0
            draw()
        }
    }

    function go() {
        if (still()) {
            springs.forEach((s) => {
                s.x = s.to
                s.v = 0
            })
            draw()
            return
        }
        if (!frame) {
            last = performance.now()
            frame = requestAnimationFrame(tick)
        }
    }

    function settle(index: number) {
        left.to = index
        right.to = index + 1
        tall.to = 1
        go()
    }

    /** Dónde está el puntero, contado en opciones: 1.5 es el centro de la segunda. */
    function place(event: PointerEvent) {
        const { box, pad, count, w } = metrics()
        const at = (event.clientX - box.left - pad) / w
        return { count, at, index: Math.min(count - 1, Math.max(0, Math.floor(at))) }
    }

    function onDown(event: PointerEvent) {
        if (event.button) return
        near = false
        start = { x: event.clientX, id: event.pointerId }
        tall.to = 0.94 // se hunde un poco
        go()
    }

    function onMove(event: PointerEvent) {
        if (!start || event.pointerId !== start.id) return
        const { count, at } = place(event)
        // Tras moverse un poco se vuelve arrastre, para no confundir un toque con uno.
        if (!dragging) {
            if (Math.abs(event.clientX - start.x) < 6) return
            dragging = true
            control.setPointerCapture(start.id)
            control.setAttribute('data-drag', '')
        }
        const edge = Math.min(count - 1, Math.max(0, at - 0.5))
        left.to = edge
        right.to = edge + 1
        go()
    }

    function onUp(event: PointerEvent) {
        if (!start || event.pointerId !== start.id) return
        const wasDragging = dragging
        start = null
        dragging = false
        control.removeAttribute('data-drag')
        const current = hooks.picked()
        if (!wasDragging) return settle(current)
        const { index } = place(event)
        if (event.type === 'pointerup' && index !== current) {
            settle(index)
            hooks.pick(index)
        } else {
            settle(current)
        }
    }

    // El cursor atrae al marcador: más fuerte encima del control y nada a unas dos alturas.
    function onNear(event: PointerEvent) {
        if (start || !attract || event.pointerType !== 'mouse' || still()) return
        const box = control.getBoundingClientRect()
        if (!box.width) return
        const current = hooks.picked()
        const { count, at } = place(event)
        const dy = event.clientY - (box.top + box.height / 2)
        const above = Math.max(0, Math.abs(dy) / box.height - 0.5)
        const beside = Math.max(0, -at, at - count)
        const strength = Math.max(0, 1 - above / 1.5) * Math.max(0, 1 - beside / 1.5)
        if (!strength) {
            if (near) {
                near = false
                settle(current)
            }
            return
        }
        near = true
        const away = at - (current + 0.5)
        const reach =
            Math.sign(away) * Math.min(attract, Math.max(0, Math.abs(away) - 0.5) * 0.6) * strength
        const drift = Math.max(-0.5, Math.min(0.5, away)) * 0.1 * strength
        left.to = current + drift + (reach < 0 ? reach : reach * 0.12)
        right.to = current + 1 + drift + (reach > 0 ? reach : reach * 0.12)
        go()
    }

    const events = [
        ['pointerdown', onDown],
        ['pointermove', onMove],
        ['pointerup', onUp],
        ['pointercancel', onUp],
    ] as const
    events.forEach(([name, fn]) => control.addEventListener(name, fn))
    window.addEventListener('pointermove', onNear, { passive: true })
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(draw)
    resize?.observe(control)
    control.setAttribute('data-liquid', '')
    draw()

    return {
        settle,
        destroy: () => {
            cancelAnimationFrame(frame)
            window.removeEventListener('pointermove', onNear)
            events.forEach(([name, fn]) => control.removeEventListener(name, fn))
            resize?.disconnect()
            control.removeAttribute('data-liquid')
            control.removeAttribute('data-drag')
        },
    }
}
