import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import StampDemo from '@/app/home/components/StampDemo'

describe('Homepage order-and-stamp demo', () => {
    it('adds the delivery fee to the total only for home delivery', async () => {
        const user = userEvent.setup()
        render(<StampDemo />)

        // Empieza con 1 × BBQ Bacon ($159) a domicilio ($35).
        expect(screen.getByRole('button', { name: /Enviar pedido/ })).toHaveTextContent('$194')

        await user.click(screen.getByRole('radio', { name: 'Paso a recoger' }))
        expect(screen.getByRole('button', { name: /Enviar pedido/ })).toHaveTextContent('$159')

        await user.click(screen.getByRole('button', { name: 'Agregar Papas' }))
        expect(screen.getByRole('button', { name: /Enviar pedido/ })).toHaveTextContent('$208')
    })

    it('stamps the loyalty card when the order is sent and empties the cart', async () => {
        const user = userEvent.setup()
        render(<StampDemo />)

        expect(screen.getByText(/Ana lleva 6 de 8 sellos/)).toBeInTheDocument()
        await user.click(screen.getByRole('button', { name: /Enviar pedido/ }))

        expect(screen.getByText(/\+1 sello: 7 de 8/)).toBeInTheDocument()
        expect(screen.getByRole('button', { name: /Agrega algo del menú/ })).toBeDisabled()
    })

    it('completes the card on the eighth stamp and can start over', async () => {
        const user = userEvent.setup()
        render(<StampDemo />)

        await user.click(screen.getByRole('button', { name: /Enviar pedido/ }))
        await user.click(screen.getByRole('button', { name: 'Agregar Clásica' }))
        await user.click(screen.getByRole('button', { name: /Enviar pedido/ }))

        expect(screen.getByText(/Tarjeta completa\. En su siguiente pedido/)).toBeInTheDocument()
        expect(screen.getByRole('button', { name: /Tarjeta completa/ })).toBeDisabled()

        await user.click(screen.getByRole('button', { name: 'Empezar de nuevo' }))
        expect(screen.getByText(/Ana lleva 6 de 8 sellos/)).toBeInTheDocument()
    })

    it('filters menu categories and switches card templates', async () => {
        const user = userEvent.setup()
        render(<StampDemo />)

        await user.click(screen.getByRole('button', { name: 'Wings' }))
        expect(screen.getByText('6 Wings')).toBeInTheDocument()
        expect(
            screen.queryByText('Carne, queso, lechuga, tomate y aderezo.'),
        ).not.toBeInTheDocument()

        const oscura = screen.getByRole('button', { name: 'Oscura' })
        await user.click(oscura)
        expect(oscura).toHaveAttribute('aria-pressed', 'true')
        expect(screen.getByRole('button', { name: 'Clásica' })).toHaveAttribute(
            'aria-pressed',
            'false',
        )
    })
})
