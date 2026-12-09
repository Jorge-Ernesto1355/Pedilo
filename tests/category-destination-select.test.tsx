import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { CategoryDestinationSelect } from '@/app/(protected)/create-menu/features/menu-import/CategoryDestinationSelect'

function Harness() {
    const [value, setValue] = useState<string | null>(null)
    return (
        <>
            <CategoryDestinationSelect
                label="Dónde guardar Bebidas"
                value={value}
                options={[
                    { id: 'tacos', name: 'Tacos', productCount: 3 },
                    { id: 'tortas', name: 'Tortas', productCount: 0 },
                ]}
                scannedName="Bebidas"
                onChange={setValue}
            />
            <output>{value ?? 'nueva'}</output>
        </>
    )
}

describe('CategoryDestinationSelect', () => {
    it('chooses an existing category with the keyboard', () => {
        render(<Harness />)
        fireEvent.keyDown(screen.getByRole('button', { name: /Dónde guardar Bebidas/ }), {
            key: 'ArrowDown',
        })
        const list = screen.getByRole('listbox')
        fireEvent.keyDown(list, { key: 'ArrowDown' })
        fireEvent.keyDown(list, { key: 'Enter' })
        expect(screen.getByText('tacos')).toBeInTheDocument()
    })

    it('chooses with the pointer and closes', () => {
        render(<Harness />)
        fireEvent.click(screen.getByRole('button', { name: /Dónde guardar Bebidas/ }))
        fireEvent.click(screen.getByRole('option', { name: /Tortas/ }))
        expect(screen.getByText('tortas')).toBeInTheDocument()
        expect(
            screen.getByRole('button', { name: /Dónde guardar Bebidas: Tortas/ }),
        ).toHaveAttribute('aria-expanded', 'false')
    })
})
