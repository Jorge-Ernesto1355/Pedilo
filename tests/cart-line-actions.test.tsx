import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { CartLineActions } from '@/app/(protected)/dashboard/features/orders/CartLineActions'
import type { CartLine } from '@/app/menu/[slug]/features/public-menu/types'

function line(overrides: Partial<CartLine> = {}): CartLine {
    return {
        key: 'taco',
        product: {
            id: 'taco',
            businessId: 'business-1',
            categoryId: 'category-1',
            name: 'Hamburguesa',
            description: null,
            price: 120,
            imageUrl: null,
            sortOrder: 0,
            isAvailable: true,
            optionGroups: [],
        },
        quantity: 1,
        selections: [],
        unitPrice: 120,
        ...overrides,
    }
}

describe('cart line actions', () => {
    it('opens the comment field from its button, focused and limited to 50', () => {
        render(<CartLineActions line={line()} onEdit={vi.fn()} onNoteChange={vi.fn()} />)
        expect(screen.queryByPlaceholderText('Ej. semi dorado, más crudo')).toBeNull()

        fireEvent.click(screen.getByRole('button', { name: 'Agregar comentario a Hamburguesa' }))
        const field = screen.getByRole('textbox', { name: 'Comentario para cocina de Hamburguesa' })
        expect(field).toHaveFocus()
        expect(field).toHaveAttribute('maxLength', '50')
        expect(screen.getByText('0/50')).toBeInTheDocument()
    })

    it('saves the comment on blur and on Enter, once per change', () => {
        const onNoteChange = vi.fn()
        render(<CartLineActions line={line()} onEdit={vi.fn()} onNoteChange={onNoteChange} />)
        fireEvent.click(screen.getByRole('button', { name: 'Agregar comentario a Hamburguesa' }))
        const field = screen.getByRole('textbox', { name: 'Comentario para cocina de Hamburguesa' })

        fireEvent.change(field, { target: { value: ' término  medio ' } })
        fireEvent.keyDown(field, { key: 'Enter' })
        fireEvent.blur(field)
        fireEvent.blur(field)

        expect(onNoteChange).toHaveBeenCalledTimes(1)
        expect(onNoteChange).toHaveBeenCalledWith('término medio')
    })

    it('shows an existing comment and saves it if the field goes away', () => {
        const onNoteChange = vi.fn()
        const view = render(
            <CartLineActions
                line={line({ note: 'semi dorado' })}
                onEdit={vi.fn()}
                onNoteChange={onNoteChange}
            />,
        )
        const field = screen.getByRole('textbox', { name: 'Comentario para cocina de Hamburguesa' })
        expect(field).toHaveValue('semi dorado')
        expect(field).not.toHaveFocus()
        expect(screen.queryByRole('button', { name: /Agregar comentario/ })).toBeNull()

        fireEvent.change(field, { target: { value: 'dorado' } })
        view.unmount()
        expect(onNoteChange).toHaveBeenCalledWith('dorado')
    })

    it('edits the line from its own button', () => {
        const onEdit = vi.fn()
        render(<CartLineActions line={line()} onEdit={onEdit} onNoteChange={vi.fn()} />)
        fireEvent.click(screen.getByRole('button', { name: 'Editar' }))
        expect(onEdit).toHaveBeenCalledTimes(1)
    })
})
