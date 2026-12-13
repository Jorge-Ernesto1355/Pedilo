import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/store/authStore'

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))
vi.mock('@/src/lib/api/client', () => ({ apiClient: api }))

import { CustomerFeedbackCard } from '@/app/(protected)/dashboard/features/customer-feedback/CustomerFeedbackCard'

const summary: Record<string, unknown> = {
    count: 3,
    average: 3.7,
    distribution: [0, 1, 0, 0, 2],
    issues: [{ issue: 'COLD', count: 1 }],
    previous: { count: 2, average: 4.5 },
    needs_attention: 1,
    meta: { timezone: 'America/Mazatlan' },
}
const entry = {
    id: 'fb-1',
    rating: 2,
    issues: ['COLD'],
    comment: 'Llegó tibio',
    created_at: new Date(Date.now() - 30 * 60_000).toISOString(),
    resolved_at: null,
    order: {
        id: 'o-1',
        order_number: 7,
        fulfillment_type: 'DELIVERY',
        total: 180,
        created_at: new Date().toISOString(),
        items: [{ name: 'Tacos al pastor', quantity: 3 }],
    },
    customer: { name: 'Ana', phone: '6691234567' },
}

function respond(list: unknown[], data = summary) {
    api.get.mockImplementation((url: string) =>
        Promise.resolve({ data: { data: url.endsWith('/summary') ? data : list } }),
    )
}

function renderCard() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    return render(
        <QueryClientProvider client={client}>
            <CustomerFeedbackCard period="today" />
        </QueryClientProvider>,
    )
}

describe('CustomerFeedbackCard', () => {
    beforeEach(() => {
        api.get.mockReset()
        api.post.mockReset()
        useAuthStore.setState({ user: { id: 'u-1', businessId: 'b-1' } } as never)
    })

    it('explains the feature when there are no opinions yet', async () => {
        respond([], { ...summary, count: 0, average: null, distribution: [0, 0, 0, 0, 0], issues: [], needs_attention: 0 })
        renderCard()
        expect(await screen.findByText('Sin opiniones hoy')).toBeInTheDocument()
    })

    it('shows the average, top issue and the unhappy customer with a WhatsApp link', async () => {
        respond([entry])
        renderCard()
        expect(await screen.findByText('3.7')).toBeInTheDocument()
        expect(screen.getByText('-0.8 vs. periodo anterior')).toBeInTheDocument()
        const item = screen.getByText('Ana').closest('li')!
        expect(within(item).getByText('Llegó tibio')).toBeInTheDocument()
        expect(within(item).getByText('Pedido #007', { exact: false })).toBeInTheDocument()
        const whatsapp = within(item).getByRole('link', { name: /WhatsApp/ })
        expect(whatsapp.getAttribute('href')).toMatch(/^https:\/\/wa\.me\/52?1?6691234567\?text=/)
    })

    it('removes an opinion from the pending list once it is handled', async () => {
        respond([entry])
        api.post.mockResolvedValue({ data: { data: { id: 'fb-1', resolved_at: new Date().toISOString() } } })
        renderCard()
        const button = await screen.findByRole('button', { name: 'Ya lo atendí' })
        respond([], { ...summary, needs_attention: 0 })
        fireEvent.click(button)
        await waitFor(() => expect(screen.queryByText('Ana')).not.toBeInTheDocument())
        expect(api.post).toHaveBeenCalledWith('/businesses/feedback/fb-1/resolve', undefined, {
            withCredentials: true,
        })
    })
})
