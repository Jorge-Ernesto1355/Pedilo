import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { growFromProduct } from '@/app/menu/[slug]/features/public-menu/growFromProduct'

function rect(left: number, top: number, width: number, height: number) {
    return { left, top, width, height, right: left + width, bottom: top + height } as DOMRect
}

describe('growFromProduct', () => {
    let animations: Array<{ element: Element; keyframes: Keyframe[] }>

    beforeEach(() => {
        animations = []
        Object.defineProperty(window, 'matchMedia', {
            configurable: true,
            value: () => ({ matches: false }),
        })
        Element.prototype.animate = function (keyframes) {
            animations.push({ element: this, keyframes: keyframes as Keyframe[] })
            return {} as Animation
        }
        document.body.innerHTML = `
            <article data-product-id="p1"></article>
            <div id="backdrop"><section id="dialog"></section></div>`
        vi.spyOn(document.querySelector('article')!, 'getBoundingClientRect').mockReturnValue(
            rect(40, 300, 200, 250),
        )
        vi.spyOn(document.querySelector('#dialog')!, 'getBoundingClientRect').mockReturnValue(
            rect(140, 100, 500, 500),
        )
    })

    afterEach(() => {
        document.body.innerHTML = ''
    })

    const dialog = () => document.querySelector<HTMLElement>('#dialog')!
    const backdrop = () => document.querySelector<HTMLElement>('#backdrop')

    it('starts the dialog on top of the product card and grows to its place', () => {
        growFromProduct(dialog(), backdrop(), 'p1')

        const [grow, fade] = animations
        expect(grow!.element).toBe(dialog())
        expect(grow!.keyframes[0]!.transform).toBe('translate(-100px, 200px) scale(0.4, 0.5)')
        expect(grow!.keyframes.at(-1)!.transform).toBe('none')
        expect(fade!.element).toBe(backdrop())
    })

    it('does not animate without a visible card', () => {
        growFromProduct(dialog(), backdrop(), 'otro')
        expect(animations).toHaveLength(0)
    })

    it('does not animate when the person prefers less motion', () => {
        Object.defineProperty(window, 'matchMedia', {
            configurable: true,
            value: () => ({ matches: true }),
        })
        growFromProduct(dialog(), backdrop(), 'p1')
        expect(animations).toHaveLength(0)
    })
})
