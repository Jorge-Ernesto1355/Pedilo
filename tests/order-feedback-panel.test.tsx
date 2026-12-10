import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { OrderTracking } from '@/app/menu/[slug]/features/public-menu/orderTracking'

const post = vi.hoisted(() => vi.fn())
vi.mock('@/src/lib/api/publicClient', () => ({ publicApiClient: { post } }))

import { OrderFeedbackPanel } from '@/app/menu/[slug]/features/public-menu/OrderFeedbackPanel'

const token = 'a'.repeat(43)
const base = {
    businessName: 'Tacos Lupita',
    fulfillmentType: 'PICKUP',
    status: 'READY',
    feedback: null,
    canRate: true,
    googleReviewUrl: 'https://api.pedilo.test/r/abc',
} as unknown as OrderTracking

function renderPanel(tracking: OrderTracking) {
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
    client.setQueryData(['order-tracking', token], tracking)
    function Live() {
        return <OrderFeedbackPanel token={token} tracking={client.getQueryData(['order-tracking', token])!} />
    }
    const view = render(
        <QueryClientProvider client={client}>
            <Live />
        </QueryClientProvider>,
    )
    client.getQueryCache().subscribe(() =>
        view.rerender(
            <QueryClientProvider client={client}>
                <Live />
            </QueryClientProvider>,
        ),
    )
    return view
}

describe('OrderFeedbackPanel', () => {
    it('stays hidden while the order cannot be rated', () => {
        const { container } = renderPanel({ ...base, canRate: false })
        expect(container).toBeEmptyDOMElement()
    })

    it('asks for stars before sending', () => {
        renderPanel(base)
        fireEvent.click(screen.getByRole('button', { name: 'Enviar opinión' }))
        expect(screen.getByRole('alert')).toHaveTextContent('Elige de 1 a 5 estrellas.')
        expect(post).not.toHaveBeenCalled()
    })

    it('sends a low rating with its issues and then offers the Google review to everyone', async () => {
        post.mockResolvedValueOnce({ data: { feedback: { rating: 2 } } })
        renderPanel(base)
        fireEvent.click(screen.getByRole('button', { name: /2 estrellas/ }))
        fireEvent.click(screen.getByRole('button', { name: 'Llegó frío' }))
        fireEvent.change(screen.getByLabelText(/Cuéntale qué pasó/), {
            target: { value: '  Tardó y llegó frío ' },
        })
        fireEvent.click(screen.getByRole('button', { name: 'Enviar opinión' }))

        await waitFor(() =>
            expect(post).toHaveBeenCalledWith(`/public/orders/track/${token}/feedback`, {
                rating: 2,
                issues: ['COLD'],
                comment: 'Tardó y llegó frío',
            }),
        )
        expect(await screen.findByText('¡Gracias por tu opinión!')).toBeInTheDocument()
        expect(screen.getByRole('link', { name: /Dejar reseña en Google/ })).toHaveAttribute(
            'href',
            'https://api.pedilo.test/r/abc',
        )
    })

    it('hides issue chips for five stars and packaging for dine-in orders', () => {
        renderPanel({ ...base, fulfillmentType: 'DINE_IN' } as OrderTracking)
        fireEvent.click(screen.getByRole('button', { name: /4 estrellas/ }))
        expect(screen.queryByRole('button', { name: 'El empaque' })).not.toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: /5 estrellas/ }))
        expect(screen.queryByRole('button', { name: 'Llegó frío' })).not.toBeInTheDocument()
    })

    it('shows the thanks without a Google button when the business has no review link', () => {
        renderPanel({ ...base, feedback: { rating: 5 }, canRate: false, googleReviewUrl: null })
        expect(screen.getByText('¡Gracias por tu opinión!')).toBeInTheDocument()
        expect(screen.queryByRole('link')).not.toBeInTheDocument()
    })
})
