import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { MobileCartBar } from '@/app/(protected)/dashboard/features/orders/MobileCartBar'
import { useOrderCart } from '@/app/menu/[slug]/features/public-menu/useOrderCart'
import type { PublicProduct } from '@/app/menu/[slug]/features/public-menu/publicCatalog.types'

const taco: PublicProduct = {
    id: 'taco',
    businessId: 'business-1',
    categoryId: 'category-1',
    name: 'Taco de asada',
    description: null,
    price: 30,
    imageUrl: null,
    sortOrder: 0,
    isAvailable: true,
    optionGroups: [],
}

function setup() {
    const cart = renderHook(() => useOrderCart())
    act(() => cart.result.current.add(taco, [], { quantity: 3 }))
    const onEditLine = vi.fn()
    const view = render(
        <MobileCartBar cart={cart.result.current} onContinue={vi.fn()} onEditLine={onEditLine} />,
    )
    const rerender = () =>
        view.rerender(
            <MobileCartBar
                cart={cart.result.current}
                onContinue={vi.fn()}
                onEditLine={onEditLine}
            />,
        )
    fireEvent.click(screen.getByRole('button', { name: /3 productos/ }))
    return { cart, onEditLine, rerender }
}

describe('mobile cart bar', () => {
    it('opens a line to edit it and closes the list', () => {
        const { cart, onEditLine } = setup()
        fireEvent.click(screen.getByRole('button', { name: 'Editar Taco de asada' }))
        expect(onEditLine).toHaveBeenCalledWith(cart.result.current.lines[0])
        expect(screen.queryByRole('group', { name: 'Productos de la orden' })).toBeNull()
    })

    it('deletes a whole line with the trash button', () => {
        const { cart } = setup()
        fireEvent.click(screen.getByRole('button', { name: 'Eliminar Taco de asada de la orden' }))
        expect(cart.result.current.lines).toHaveLength(0)
    })

    it('still removes the line by lowering the quantity to zero', () => {
        const { cart, rerender } = setup()
        for (let unit = 0; unit < 3; unit += 1) {
            fireEvent.click(
                screen.getByRole('button', { name: 'Quitar una unidad de Taco de asada' }),
            )
            rerender()
        }
        expect(cart.result.current.lines).toHaveLength(0)
    })
})
