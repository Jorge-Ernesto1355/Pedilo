import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ProductCard } from '@/app/menu/[slug]/features/public-menu/ProductCard'
import { ProductCustomizeDialog } from '@/app/menu/[slug]/features/public-menu/ProductCustomizeDialog'
import { useOrderCart } from '@/app/menu/[slug]/features/public-menu/useOrderCart'
import {
    publicRecipe,
    removedIngredientIds,
} from '@/app/menu/[slug]/features/public-menu/publicRecipe'
import type { PublicProduct } from '@/app/menu/[slug]/features/public-menu/publicCatalog.types'

function product(overrides: Partial<PublicProduct> = {}): PublicProduct {
    return {
        id: 'product-1',
        businessId: 'business-1',
        categoryId: 'category-1',
        name: 'Taco especial',
        description: null,
        price: 100,
        imageUrl: null,
        sortOrder: 0,
        isAvailable: true,
        optionGroups: [
            {
                id: 'group-1',
                productId: 'product-1',
                name: 'Extras',
                isRequired: false,
                minSelections: 0,
                maxSelections: 2,
                sortOrder: 0,
                isActive: true,
                options: [
                    {
                        id: 'option-1',
                        optionGroupId: 'group-1',
                        name: 'Aguacate',
                        price: 25,
                        sortOrder: 0,
                        isAvailable: true,
                    },
                ],
            },
        ],
        ...overrides,
    }
}

describe('public menu product options', () => {
    it('adds directly from the button when the extras are optional', () => {
        const onSelect = vi.fn()
        const onAdd = vi.fn()
        render(<ProductCard product={product()} onSelect={onSelect} onAdd={onAdd} />)

        expect(screen.getByText('Personalizable')).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: /agregar al carrito/i }))

        expect(onAdd).toHaveBeenCalledTimes(1)
        expect(onSelect).not.toHaveBeenCalled()
        expect(screen.getByRole('button', { name: /agregar al carrito/i })).toHaveTextContent(
            'Agregado',
        )
    })

    it('opens the detail when the rest of the card is clicked', () => {
        const onSelect = vi.fn()
        const onAdd = vi.fn()
        render(<ProductCard product={product()} onSelect={onSelect} onAdd={onAdd} />)

        fireEvent.click(screen.getByText('Taco especial'))
        fireEvent.click(screen.getByRole('button', { name: /ver detalle de taco especial/i }))

        expect(onSelect).toHaveBeenCalledTimes(2)
        expect(onAdd).not.toHaveBeenCalled()
    })

    it('opens the detail from the button when there is a required choice', () => {
        const onSelect = vi.fn()
        const onAdd = vi.fn()
        const requiredProduct = product({
            optionGroups: [
                { ...product().optionGroups[0]!, isRequired: true, minSelections: 1 },
            ],
        })
        render(<ProductCard product={requiredProduct} onSelect={onSelect} onAdd={onAdd} />)

        fireEvent.click(screen.getByRole('button', { name: /seleccionar opciones para/i }))

        expect(onSelect).toHaveBeenCalledTimes(1)
        expect(onAdd).not.toHaveBeenCalled()
    })

    it('does nothing on card click when read only', () => {
        const onSelect = vi.fn()
        render(<ProductCard product={product()} onSelect={onSelect} onAdd={vi.fn()} readOnly />)

        fireEvent.click(screen.getByText('Taco especial'))

        expect(onSelect).not.toHaveBeenCalled()
    })

    it('confirms a direct add on the button and never shows quantity controls', () => {
        const onAdd = vi.fn()
        render(
            <ProductCard
                product={product({ optionGroups: [] })}
                onSelect={vi.fn()}
                onAdd={onAdd}
            />,
        )
        fireEvent.click(screen.getByRole('button', { name: /agregar al carrito/i }))
        expect(onAdd).toHaveBeenCalledTimes(1)
        expect(screen.getByRole('button', { name: /agregar al carrito/i })).toHaveTextContent(
            'Agregado',
        )
        expect(screen.queryByRole('button', { name: /aumentar|disminuir|^\+$|^-$/i })).toBeNull()
    })

    it('allows an optional product to continue without selecting extras', () => {
        const onAdd = vi.fn()
        render(<ProductCustomizeDialog product={product()} onClose={vi.fn()} onAdd={onAdd} />)

        expect(screen.getByRole('button', { name: /agregar al pedido/i })).not.toBeDisabled()
        fireEvent.click(screen.getByRole('button', { name: /agregar al pedido/i }))

        expect(onAdd).toHaveBeenCalledWith([])
    })

    it('requires the minimum selection for mandatory groups', () => {
        const requiredProduct = product({
            optionGroups: [
                {
                    ...product().optionGroups[0]!,
                    isRequired: true,
                    minSelections: 1,
                },
            ],
        })
        render(
            <ProductCustomizeDialog product={requiredProduct} onClose={vi.fn()} onAdd={vi.fn()} />,
        )

        expect(screen.getByRole('button', { name: /agregar al pedido/i })).toBeDisabled()
    })

    function comboProduct(overrides: Partial<PublicProduct> = {}): PublicProduct {
        return product({
            type: 'COMBO',
            optionGroups: [],
            includedProducts: [
                {
                    id: 'included-link',
                    productId: 'burger',
                    sortOrder: 0,
                    product: {
                        id: 'burger',
                        name: 'Hamburguesa',
                        description: null,
                        price: 0,
                        imageUrl: null,
                        categoryId: 'category-1',
                        isAvailable: true,
                    },
                },
            ],
            comboOptionGroups: [
                {
                    id: 'side-group',
                    comboProductId: 'product-1',
                    name: 'Acompañamiento',
                    minSelections: 1,
                    maxSelections: 1,
                    sortOrder: 0,
                    products: ['Papas gajo', 'Alitas'].map((name, index) => ({
                        id: `choice-${index}`,
                        productId: `product-${index}`,
                        sortOrder: index,
                        product: {
                            id: `product-${index}`,
                            name,
                            description: null,
                            price: 0,
                            imageUrl: null,
                            categoryId: 'category-1',
                            isAvailable: true,
                        },
                    })),
                },
            ],
            ...overrides,
        })
    }

    it('shows products included in the combo', () => {
        render(
            <ProductCustomizeDialog product={comboProduct()} onClose={vi.fn()} onAdd={vi.fn()} />,
        )

        expect(screen.getByText('Hamburguesa')).toBeInTheDocument()
    })

    it('disables the add button when a required combo group has no selection', () => {
        render(
            <ProductCustomizeDialog product={comboProduct()} onClose={vi.fn()} onAdd={vi.fn()} />,
        )

        expect(screen.getByRole('button', { name: /agregar al pedido/i })).toBeDisabled()
    })

    it('enables the add button after selecting a valid combo choice', () => {
        render(
            <ProductCustomizeDialog product={comboProduct()} onClose={vi.fn()} onAdd={vi.fn()} />,
        )

        fireEvent.click(screen.getByRole('radio', { name: 'Papas gajo' }))
        expect(screen.getByRole('button', { name: /agregar al pedido/i })).not.toBeDisabled()
    })

    it('emits the selected combo choice with its group and product identifiers', () => {
        const onAdd = vi.fn()
        render(<ProductCustomizeDialog product={comboProduct()} onClose={vi.fn()} onAdd={onAdd} />)

        fireEvent.click(screen.getByRole('radio', { name: 'Papas gajo' }))
        fireEvent.click(screen.getByRole('button', { name: /agregar al pedido/i }))
        expect(onAdd).toHaveBeenCalledWith([
            expect.objectContaining({
                id: 'choice-0',
                productId: 'product-0',
                groupId: 'side-group',
                kind: 'combo-choice',
                name: 'Acompañamiento: Papas gajo',
                quantity: 1,
            }),
        ])
    })

    it('does not render unavailable combo choices', () => {
        const combo = comboProduct({
            comboOptionGroups: [
                {
                    ...comboProduct().comboOptionGroups![0]!,
                    products: comboProduct().comboOptionGroups![0]!.products.map(
                        (choice, index) => ({
                            ...choice,
                            product: { ...choice.product, isAvailable: index === 0 },
                        }),
                    ),
                },
            ],
        })
        render(<ProductCustomizeDialog product={combo} onClose={vi.fn()} onAdd={vi.fn()} />)

        expect(screen.getByRole('radio', { name: 'Papas gajo' })).toBeInTheDocument()
        expect(screen.queryByRole('radio', { name: 'Alitas' })).not.toBeInTheDocument()
    })

    it('edits selections without duplicating the line and recalculates its price', () => {
        const { result } = renderHook(() => useOrderCart())
        act(() => {
            result.current.add(product(), [
                { id: 'option-1', name: 'Extras: Aguacate', price: 25, quantity: 1 },
            ])
        })
        const key = result.current.lines[0]!.key

        act(() => {
            result.current.edit(key, [])
        })

        expect(result.current.lines).toHaveLength(1)
        expect(result.current.lines[0]).toMatchObject({
            selections: [],
            unitPrice: 100,
            quantity: 1,
        })
        expect(result.current.total).toBe(100)
    })

    it('with separate lines, adding the same product twice keeps two lines', () => {
        const { result } = renderHook(() => useOrderCart(undefined, { separateLines: true }))
        act(() => result.current.add(product({ optionGroups: [] })))
        act(() => result.current.add(product({ optionGroups: [] })))

        expect(result.current.lines).toHaveLength(2)
        expect(result.current.lines.map((line) => line.quantity)).toEqual([1, 1])
        expect(result.current.totalItems).toBe(2)

        // La cantidad solo sube con el selector, y solo en esa línea.
        act(() => result.current.changeQuantity(result.current.lines[0]!.key, 1))
        expect(result.current.lines.map((line) => line.quantity)).toEqual([2, 1])
    })

    it('editing a line with the same options does not merge it into another', () => {
        const { result } = renderHook(() => useOrderCart(undefined, { separateLines: true }))
        act(() => result.current.add(product({ optionGroups: [] })))
        act(() => result.current.add(product({ optionGroups: [] }), [], { quantity: 2 }))
        act(() => result.current.edit(result.current.lines[1]!.key, [], { quantity: 4 }))

        expect(result.current.lines.map((line) => line.quantity)).toEqual([1, 4])
    })

    it('the product detail lets the customer pick how many units to add', () => {
        const onAdd = vi.fn()
        render(
            <ProductCustomizeDialog
                product={product({ optionGroups: [] })}
                onClose={() => {}}
                onAdd={onAdd}
                withQuantity
            />,
        )
        fireEvent.click(screen.getByRole('button', { name: 'Agregar una unidad' }))
        fireEvent.click(screen.getByRole('button', { name: 'Agregar una unidad' }))
        expect(screen.getByTestId('customize-quantity')).toHaveTextContent('3')

        fireEvent.click(screen.getByRole('button', { name: /^agregar al pedido/i }))
        expect(onAdd).toHaveBeenCalledWith([], expect.objectContaining({ quantity: 3 }))
    })

    it('shows the product ingredients and lets the customer remove one', () => {
        const onAdd = vi.fn()
        const withRecipe = product({
            optionGroups: [],
            ingredients: [
                { ingredientId: 'i-onion', name: 'Cebolla' },
                { ingredientId: 'i-cheese', name: 'Queso' },
            ],
        })
        render(
            <ProductCustomizeDialog
                product={withRecipe}
                onClose={() => {}}
                onAdd={onAdd}
                withQuantity
                recipe={publicRecipe(withRecipe)}
            />,
        )
        expect(screen.getByRole('heading', { name: 'Ingredientes' })).toBeInTheDocument()
        fireEvent.click(screen.getByRole('checkbox', { name: 'Incluir Cebolla' }))
        expect(screen.getByText('Sin cebolla')).toBeInTheDocument()

        fireEvent.click(screen.getByRole('button', { name: /^agregar al pedido/i }))
        expect(onAdd).toHaveBeenCalledWith(
            [],
            expect.objectContaining({
                removedIngredients: [{ ingredientId: 'i-onion', name: 'Cebolla' }],
            }),
        )
    })

    it('has no ingredients section for products without recipe', () => {
        expect(publicRecipe(product({ ingredients: [] }))).toBeUndefined()
        expect(publicRecipe(null)).toBeUndefined()
    })

    it('sends the removed ingredients with the order line', () => {
        const { result } = renderHook(() => useOrderCart(undefined, { separateLines: true }))
        act(() =>
            result.current.add(product({ optionGroups: [] }), [], {
                removedIngredients: [{ ingredientId: 'i-onion', name: 'Cebolla' }],
            }),
        )
        expect(removedIngredientIds(result.current.lines[0]!)).toEqual({
            removedIngredientIds: ['i-onion'],
        })
        act(() => result.current.add(product({ optionGroups: [] })))
        expect(removedIngredientIds(result.current.lines[1]!)).toEqual({})
    })
})
