import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
    ProductCustomizeDialog,
    type CustomizeRecipe,
} from '@/app/menu/[slug]/features/public-menu/ProductCustomizeDialog'
import { useOrderCart } from '@/app/menu/[slug]/features/public-menu/useOrderCart'
import { ProductCard } from '@/app/menu/[slug]/features/public-menu/ProductCard'
import { CompactProductCard } from '@/app/(protected)/dashboard/features/orders/CompactProductCard'
import {
    removedIngredientsLabel,
    withoutLabel,
} from '@/app/menu/[slug]/features/public-menu/removedIngredients'
import type { PublicProduct } from '@/app/menu/[slug]/features/public-menu/publicCatalog.types'

function taco(overrides: Partial<PublicProduct> = {}): PublicProduct {
    return {
        id: 'taco',
        businessId: 'business-1',
        categoryId: 'category-1',
        name: 'Taco de asada',
        description: null,
        price: 30,
        imageUrl: null,
        sortOrder: 0,
        isAvailable: true,
        optionGroups: [
            {
                id: 'group-1',
                productId: 'taco',
                name: 'Toppings',
                isRequired: false,
                minSelections: 0,
                maxSelections: 3,
                sortOrder: 0,
                isActive: true,
                options: [
                    {
                        id: 'cheese',
                        optionGroupId: 'group-1',
                        name: 'Queso',
                        price: 10,
                        minSelections: 0,
                        maxSelections: 3,
                        sortOrder: 0,
                        isAvailable: true,
                    },
                ],
            },
        ],
        ...overrides,
    }
}

const recipe: CustomizeRecipe = {
    ingredients: [
        { ingredientId: 'beef', name: 'Carne asada', quantityLabel: '120 g' },
        { ingredientId: 'onion', name: 'Cebolla', quantityLabel: '20 g' },
        { ingredientId: 'cilantro', name: 'Cilantro', quantityLabel: '10 g' },
    ],
    isLoading: false,
    isError: false,
}

function renderRestaurantDialog(props: Partial<Parameters<typeof ProductCustomizeDialog>[0]> = {}) {
    const onAdd = vi.fn()
    const onClose = vi.fn()
    render(
        <ProductCustomizeDialog
            product={taco()}
            onClose={onClose}
            onAdd={onAdd}
            recipe={recipe}
            withQuantity
            {...props}
        />,
    )
    return { onAdd, onClose }
}

describe('restaurant product customization', () => {
    it('lists the recipe with quantities, every ingredient included by default', () => {
        renderRestaurantDialog()
        const section = screen.getByTestId('customize-recipe')

        expect(within(section).getByText('Carne asada')).toBeInTheDocument()
        expect(within(section).getByText('120 g')).toBeInTheDocument()
        expect(within(section).getByText('20 g')).toBeInTheDocument()
        for (const name of ['Carne asada', 'Cebolla', 'Cilantro'])
            expect(screen.getByRole('checkbox', { name: `Incluir ${name}` })).toBeChecked()
        // Los extras van en su propia sección, separada de la receta.
        expect(screen.getByRole('heading', { name: 'Extras' })).toBeInTheDocument()
    })

    it('does not repeat the "Extras" title when the only group is already called Extras', () => {
        const product = taco()
        product.optionGroups[0]!.name = 'Extras'
        renderRestaurantDialog({ product })

        expect(screen.getAllByText('Extras')).toHaveLength(1)
    })

    it('marks an unchecked ingredient as "Sin …" and sends it with the line', () => {
        const { onAdd, onClose } = renderRestaurantDialog()

        fireEvent.click(screen.getByRole('checkbox', { name: 'Incluir Cebolla' }))

        expect(screen.getByRole('checkbox', { name: 'Incluir Cebolla' })).not.toBeChecked()
        expect(screen.getByText('Sin cebolla')).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: /agregar al pedido/i }))
        expect(onAdd).toHaveBeenCalledWith([], {
            quantity: 1,
            removedIngredients: [{ ingredientId: 'onion', name: 'Cebolla' }],
        })
        expect(onClose).toHaveBeenCalled()
    })

    it('re-checking an ingredient includes it again', () => {
        const { onAdd } = renderRestaurantDialog()
        const onion = screen.getByRole('checkbox', { name: 'Incluir Cebolla' })

        fireEvent.click(onion)
        fireEvent.click(onion)

        expect(screen.queryByText('Sin cebolla')).not.toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: /agregar al pedido/i }))
        expect(onAdd.mock.calls[0]?.[1]).toEqual({ quantity: 1, removedIngredients: [] })
    })

    it('updates the total immediately with extras and quantity', () => {
        const { onAdd } = renderRestaurantDialog()
        const total = () => screen.getByTestId('customize-total').textContent

        expect(total()).toBe('$30.00')
        fireEvent.click(screen.getByRole('button', { name: 'Agregar Queso' }))
        expect(total()).toBe('$40.00')
        expect(screen.getByTestId('customize-price-breakdown')).toHaveTextContent(
            'Base $30.00 · Extras +$10.00',
        )
        fireEvent.click(screen.getByRole('button', { name: 'Agregar una unidad' }))
        fireEvent.click(screen.getByRole('button', { name: 'Agregar una unidad' }))
        expect(screen.getByTestId('customize-quantity')).toHaveTextContent('3')
        expect(total()).toBe('$120.00')
        expect(screen.getByTestId('customize-price-breakdown')).toHaveTextContent('3 × $40.00')

        fireEvent.click(screen.getByRole('button', { name: /agregar al pedido/i }))
        expect(onAdd).toHaveBeenCalledWith(
            [expect.objectContaining({ id: 'cheese', price: 10, quantity: 1 })],
            { quantity: 3, removedIngredients: [] },
        )
    })

    it('never goes below one unit', () => {
        renderRestaurantDialog()
        expect(screen.getByRole('button', { name: 'Quitar una unidad' })).toBeDisabled()
    })

    it('focuses "Agregar al pedido" so Enter adds right away, and Escape closes', () => {
        const { onClose } = renderRestaurantDialog()

        expect(screen.getByRole('button', { name: /agregar al pedido/i })).toHaveFocus()
        fireEvent.keyDown(window, { key: 'Escape' })
        expect(onClose).toHaveBeenCalled()
    })

    it('shows a loading state, and the product can still be added', () => {
        const { onAdd } = renderRestaurantDialog({
            recipe: { ingredients: undefined, isLoading: true, isError: false },
        })

        expect(screen.getByRole('status', { name: 'Cargando receta' })).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: /agregar al pedido/i }))
        expect(onAdd).toHaveBeenCalledWith([], { quantity: 1, removedIngredients: [] })
    })

    it('offers a retry when the recipe fails to load', () => {
        const onRetry = vi.fn()
        renderRestaurantDialog({
            recipe: { ingredients: undefined, isLoading: false, isError: true, onRetry },
        })

        expect(screen.getByRole('alert')).toHaveTextContent('No pudimos cargar la receta.')
        fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
        expect(onRetry).toHaveBeenCalled()
    })

    it('hides the recipe section when the product has no recipe', () => {
        renderRestaurantDialog({ recipe: { ingredients: [], isLoading: false, isError: false } })

        expect(screen.queryByTestId('customize-recipe')).not.toBeInTheDocument()
        expect(screen.queryByRole('heading', { name: 'Extras' })).not.toBeInTheDocument()
    })

    it('keeps the public menu dialog without recipe or quantity', () => {
        const onAdd = vi.fn()
        render(<ProductCustomizeDialog product={taco()} onClose={vi.fn()} onAdd={onAdd} />)

        expect(screen.queryByTestId('customize-recipe')).not.toBeInTheDocument()
        expect(screen.queryByRole('button', { name: 'Agregar una unidad' })).not.toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: /agregar al pedido/i }))
        expect(onAdd).toHaveBeenCalledWith([])
    })
})

describe('product with nothing to customize', () => {
    const plain = () => taco({ optionGroups: [] })
    const noRecipe = { ingredients: [], isLoading: false, isError: false }

    it('says there is nothing to customize instead of leaving an empty body', () => {
        const onAdd = vi.fn()
        render(
            <ProductCustomizeDialog
                product={plain()}
                onClose={vi.fn()}
                onAdd={onAdd}
                recipe={noRecipe}
                withQuantity
            />,
        )
        expect(screen.getByTestId('customize-nothing')).toHaveTextContent(
            'Este producto no tiene ingredientes ni extras para personalizar.',
        )
        expect(screen.queryByTestId('customize-recipe')).not.toBeInTheDocument()
        // Sigue siendo rápido: cantidad y agregar.
        fireEvent.click(screen.getByRole('button', { name: 'Agregar una unidad' }))
        expect(screen.getByTestId('customize-total')).toHaveTextContent('$60.00')
        fireEvent.click(screen.getByRole('button', { name: /agregar al pedido/i }))
        expect(onAdd).toHaveBeenCalledWith([], { quantity: 2, removedIngredients: [] })
    })

    it('does not show the note when there are extras or while the recipe is loading', () => {
        const { unmount } = render(
            <ProductCustomizeDialog
                product={taco()}
                onClose={vi.fn()}
                onAdd={vi.fn()}
                recipe={noRecipe}
                withQuantity
            />,
        )
        expect(screen.queryByTestId('customize-nothing')).not.toBeInTheDocument()
        expect(screen.getByText('Queso')).toBeInTheDocument()
        unmount()

        render(
            <ProductCustomizeDialog
                product={plain()}
                onClose={vi.fn()}
                onAdd={vi.fn()}
                recipe={{ ingredients: undefined, isLoading: true, isError: false }}
                withQuantity
            />,
        )
        expect(screen.queryByTestId('customize-nothing')).not.toBeInTheDocument()
        expect(screen.getByRole('status', { name: 'Cargando receta' })).toBeInTheDocument()
    })

    it('leaves the public menu dialog as it was', () => {
        render(<ProductCustomizeDialog product={plain()} onClose={vi.fn()} onAdd={vi.fn()} />)
        expect(screen.queryByTestId('customize-nothing')).not.toBeInTheDocument()
        expect(screen.getByText(/Precio base/)).toBeInTheDocument()
    })
})

describe('cart lines with removed ingredients', () => {
    const onion = { ingredientId: 'onion', name: 'Cebolla' }
    const cilantro = { ingredientId: 'cilantro', name: 'Cilantro' }

    it('adds the chosen quantity on a single line', () => {
        const { result } = renderHook(() => useOrderCart())
        act(() => result.current.add(taco(), [], { quantity: 3 }))

        expect(result.current.lines).toHaveLength(1)
        expect(result.current.lines[0]?.quantity).toBe(3)
        expect(result.current.total).toBe(90)
    })

    it('keeps different modifications of the same product on separate lines', () => {
        const { result } = renderHook(() => useOrderCart())
        act(() => {
            result.current.add(taco(), [], { quantity: 1 })
            result.current.add(taco(), [], { quantity: 2, removedIngredients: [onion] })
            result.current.add(taco(), [], { quantity: 1, removedIngredients: [cilantro] })
        })

        expect(result.current.lines).toHaveLength(3)
        expect(result.current.lines[0]?.removedIngredients).toBeUndefined()
        expect(result.current.lines[1]?.removedIngredients).toEqual([onion])
        expect(result.current.totalItems).toBe(4)
    })

    it('accumulates the quantity when the same modifications are added again', () => {
        const { result } = renderHook(() => useOrderCart())
        act(() => {
            result.current.add(taco(), [], { quantity: 2, removedIngredients: [onion, cilantro] })
            result.current.add(taco(), [], { quantity: 1, removedIngredients: [cilantro, onion] })
        })

        expect(result.current.lines).toHaveLength(1)
        expect(result.current.lines[0]?.quantity).toBe(3)
    })

    it('keeps the removed ingredients when the line extras are edited', () => {
        const { result } = renderHook(() => useOrderCart())
        act(() => result.current.add(taco(), [], { removedIngredients: [onion] }))
        const key = result.current.lines[0]!.key
        act(() =>
            result.current.edit(key, [
                { id: 'cheese', name: 'Extras: Queso', price: 10, quantity: 1 },
            ]),
        )

        expect(result.current.lines).toHaveLength(1)
        expect(result.current.lines[0]?.removedIngredients).toEqual([onion])
        expect(result.current.lines[0]?.unitPrice).toBe(40)
    })
})

describe('opening the customization from the catalog', () => {
    const plain = taco({ optionGroups: [] })

    it('adds a product without options in one tap during order capture', () => {
        for (const Card of [ProductCard, CompactProductCard]) {
            const onSelect = vi.fn()
            const onAdd = vi.fn()
            const { unmount } = render(
                <Card product={plain} onSelect={onSelect} onAdd={onAdd} detailsOnCardClick />,
            )
            fireEvent.click(screen.getByRole('button', { name: `Agregar al carrito: ${plain.name}` }))
            // El clic del botón no llega a la tarjeta: no abre también la personalización.
            expect(onAdd).toHaveBeenCalledTimes(1)
            expect(onSelect).not.toHaveBeenCalled()
            unmount()
        }
    })

    it('opens the options of a product that has them from the button', () => {
        for (const Card of [ProductCard, CompactProductCard]) {
            const product = taco()
            const onSelect = vi.fn()
            const onAdd = vi.fn()
            const { unmount } = render(
                <Card product={product} onSelect={onSelect} onAdd={onAdd} detailsOnCardClick />,
            )
            fireEvent.click(
                screen.getByRole('button', { name: `Seleccionar opciones para ${product.name}` }),
            )
            expect(onSelect).toHaveBeenCalledTimes(1)
            expect(onAdd).not.toHaveBeenCalled()
            unmount()
        }
    })

    it('opens the customization once from the image or the name', () => {
        for (const Card of [ProductCard, CompactProductCard]) {
            for (const product of [plain, taco()]) {
                const onSelect = vi.fn()
                const onAdd = vi.fn()
                const { container, unmount } = render(
                    <Card product={product} onSelect={onSelect} onAdd={onAdd} detailsOnCardClick />,
                )
                fireEvent.click(container.querySelector(`[data-product-image="${product.id}"]`)!)
                fireEvent.click(screen.getByRole('heading', { name: product.name }))
                expect(onSelect).toHaveBeenCalledTimes(2)
                expect(onAdd).not.toHaveBeenCalled()
                unmount()
            }
        }
    })

    it('keeps the quick add of the public menu', () => {
        const onSelect = vi.fn()
        const onAdd = vi.fn()
        render(<ProductCard product={plain} onSelect={onSelect} onAdd={onAdd} />)
        fireEvent.click(screen.getByRole('button', { name: `Agregar al carrito: ${plain.name}` }))
        expect(onAdd).toHaveBeenCalledTimes(1)
        expect(onSelect).not.toHaveBeenCalled()
    })
})

describe('removed ingredients label', () => {
    it('reads like the kitchen ticket', () => {
        expect(withoutLabel('Cebolla')).toBe('Sin cebolla')
        expect(withoutLabel('BBQ')).toBe('Sin BBQ')
        expect(withoutLabel('E2E Cebolla')).toBe('Sin E2E Cebolla')
        expect(withoutLabel('Ájonjolí')).toBe('Sin ájonjolí')
        expect(removedIngredientsLabel([{ name: 'Cebolla' }, { name: 'Cilantro' }])).toBe(
            'Sin cebolla · Sin cilantro',
        )
        expect(removedIngredientsLabel([])).toBeNull()
        expect(removedIngredientsLabel(undefined)).toBeNull()
    })
})
