import { createElement } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
    PublicMenuPausedHint,
    PublicMenuSwitch,
} from '@/app/(protected)/create-menu/features/business-sharing/PublicMenuSwitch'

const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }))
vi.mock('@/src/lib/api/client', () => ({ apiClient: api, isAxiosError: () => false }))

function hours(publicMenuEnabled?: boolean) {
    return {
        data: {
            hours: {
                timezone: 'America/Mazatlan',
                week: null,
                lastOrderMinutes: 0,
                manualClosed: false,
                closedUntil: null,
                status: {
                    open: true,
                    acceptingOrders: true,
                    reason: 'NO_SCHEDULE',
                    closesAt: null,
                    ordersUntil: null,
                    nextOpenAt: null,
                },
                message: null,
                ...(publicMenuEnabled === undefined ? {} : { publicMenuEnabled }),
            },
        },
    }
}

function renderSwitch() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
        createElement(
            QueryClientProvider,
            { client },
            createElement(PublicMenuSwitch),
            createElement(PublicMenuPausedHint),
        ),
    )
}

describe('public menu switch', () => {
    it('pauses the public menu and explains what customers see', async () => {
        const user = userEvent.setup()
        api.get.mockResolvedValue(hours(true))
        api.put.mockResolvedValue(hours(false))
        renderSwitch()

        const toggle = await screen.findByRole('switch', { name: 'Menú activo' })
        await waitFor(() => expect(toggle).toBeEnabled())
        expect(toggle).toHaveAttribute('aria-checked', 'true')

        await user.click(toggle)

        expect(api.put).toHaveBeenCalledWith('/businesses/ordering-hours/public-menu', {
            enabled: false,
        })
        expect(await screen.findByRole('switch', { name: 'Menú en pausa' })).toHaveAttribute(
            'aria-checked',
            'false',
        )
        expect(
            screen.getByText(/pueden ver el menú, pero no hacer pedidos/),
        ).toBeInTheDocument()
    })

    it('treats a server without the field as an active menu', async () => {
        api.get.mockResolvedValue(hours(undefined))
        renderSwitch()
        const toggle = await screen.findByRole('switch', { name: 'Menú activo' })
        await waitFor(() => expect(toggle).toBeEnabled())
        expect(toggle).toHaveAttribute('aria-checked', 'true')
    })
})
