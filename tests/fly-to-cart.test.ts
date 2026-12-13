import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flyToCart } from '@/app/components/ui/cart/flyToCart'

type FakeAnimation = { onfinish: (() => void) | null; oncancel: (() => void) | null }

function rect(x: number, y: number, size: number) {
    return {
        left: x,
        top: y,
        right: x + size,
        bottom: y + size,
        width: size,
        height: size,
    } as DOMRect
}

describe('flyToCart', () => {
    let flights: Array<{ element: Element; keyframes: Keyframe[]; animation: FakeAnimation }>

    beforeEach(() => {
        flights = []
        vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
            callback(0)
            return 0
        })
        Object.defineProperty(window, 'matchMedia', {
            configurable: true,
            value: () => ({ matches: false }),
        })
        Element.prototype.animate = function (keyframes) {
            const animation: FakeAnimation = { onfinish: null, oncancel: null }
            flights.push({ element: this, keyframes: keyframes as Keyframe[], animation })
            return animation as unknown as Animation
        }
        document.body.innerHTML = `
            <article data-product-id="p1"><div data-product-image><img src="/taco.jpg" alt=""></div></article>
            <button data-cart-bar><span data-cart-target></span></button>`
        const at = (selector: string, value: DOMRect) =>
            vi
                .spyOn(document.querySelector(selector)!, 'getBoundingClientRect')
                .mockReturnValue(value)
        at('[data-product-image]', rect(20, 100, 200))
        at('[data-cart-target]', rect(30, 700, 36))
    })

    afterEach(() => {
        vi.unstubAllGlobals()
        document.body.innerHTML = ''
    })

    it('bounces the product image into the cart and the cart catches it', () => {
        flyToCart({ productId: 'p1' })

        const ghost = document.querySelector('[data-cart-ghost]')!
        expect(ghost.querySelector('img')?.getAttribute('src')).toMatch(/\/taco\.jpg$/)
        const [flight] = flights
        expect(flight!.element).toBe(ghost)
        // Primero sube (rebote) y termina sobre el carrito, chiquito.
        expect(flight!.keyframes[1]!.transform).toContain('translate(0, -16px)')
        const last = flight!.keyframes.at(-1)!.transform as string
        expect(last).toMatch(/translate\(-72px, 518px\) scale\(0\.19/)

        flight!.animation.onfinish?.()
        expect(document.querySelector('[data-cart-ghost]')).toBeNull()
        expect(flights.slice(1).map((item) => item.element)).toEqual([
            document.querySelector('[data-cart-target]'),
            document.querySelector('[data-cart-bar]'),
        ])
    })

    it('does nothing when the person prefers less motion', () => {
        Object.defineProperty(window, 'matchMedia', {
            configurable: true,
            value: () => ({ matches: true }),
        })
        flyToCart({ productId: 'p1' })
        expect(flights).toHaveLength(0)
        expect(document.querySelector('[data-cart-ghost]')).toBeNull()
    })

    it('skips the flight when there is no visible cart', () => {
        document.querySelector('[data-cart-target]')!.remove()
        flyToCart({ productId: 'p1' })
        expect(flights).toHaveLength(0)
    })
})
