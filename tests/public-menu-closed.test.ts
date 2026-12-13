import { createElement } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import PublicMenuPage from '@/app/menu/[slug]/PublicMenuPage'
import { ApiError } from '@/app/auth/lib/client/api-error'
import {
    getPublicOrderingStatus,
    type PublicOrdering,
} from '@/app/menu/[slug]/features/public-menu/publicCatalogApi'
import { formatNextOpening } from '@/app/menu/[slug]/features/public-menu/nextOpening'
import { effectiveOrdering } from '@/app/menu/[slug]/features/public-menu/useOrderingStatus'

const createPublicOrder = vi.hoisted(() => vi.fn())
const getCheckoutCustomerDiscount = vi.hoisted(() => vi.fn())
// Lo que responde GET /public/businesses/:id/ordering en cada consulta.
const server = vi.hoisted(() => ({ ordering: vi.fn() }))

vi.mock('@/src/lib/api/publicClient', () => ({
    publicApiClient: {
        get: (url: string) =>
            url.endsWith('/ordering')
                ? Promise.resolve({ data: { ordering: server.ordering(url) } })
                : Promise.resolve({ data: { program: null } }),
    },
}))
vi.mock('@/src/lib/api/orderApi', () => ({ createPublicOrder }))
vi.mock('@/src/lib/api/customerDiscountApi', () => ({ getCheckoutCustomerDiscount }))
vi.mock('@/app/menu/[slug]/features/public-menu/useBusinessMenu', () => ({
    useBusinessMenu: () => ({
        data: {
            business: {
                id: 'business-1',
                name: 'La Esquina',
                slug: 'la-esquina',
                description: null,
                logoUrl: null,
                logoBlurUrl: null,
                coverUrl: null,
                coverBlurUrl: null,
                ubication: null,
                ubicationMaps: null,
                businessSchedule: null,
                whatsappNumber: '6681234567',
            },
            menus: [
                {
                    id: 'menu-1',
                    businessId: 'business-1',
                    name: 'Menú',
                    description: null,
                    isActive: true,
                    categories: [
                        {
                            id: 'category-1',
                            businessId: 'business-1',
                            menuId: 'menu-1',
                            name: 'Hamburguesas',
                            description: null,
                            sortOrder: 0,
                            isActive: true,
                            products: [
                                {
                                    id: 'product-1',
                                    businessId: 'business-1',
                                    categoryId: 'category-1',
                                    name: 'Clásica',
                                    description: 'Con queso',
                                    price: 129,
                                    imageUrl: null,
                                    sortOrder: 0,
                                    isAvailable: true,
                                    optionGroups: [],
                                },
                            ],
                        },
                    ],
                },
            ],
        },
        isLoading: false,
        isError: false,
        error: null,
    }),
}))

/** Hoy a las `hour`:`minute` del dispositivo, más `days` días (ISO, como lo manda el servidor). */
function localIso(days: number, hour: number, minute = 0) {
    const now = new Date()
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, hour, minute).toISOString()
}

const OPEN: PublicOrdering = {
    acceptingOrders: true,
    open: true,
    reason: 'OPEN',
    message: null,
    closesAt: null,
    ordersUntil: null,
    nextOpenAt: null,
}
const closed = (nextOpenAt: string | null = localIso(1, 18)): PublicOrdering => ({
    acceptingOrders: false,
    open: false,
    reason: 'OUTSIDE_HOURS',
    message: 'Hoy ya cerramos la cocina.',
    closesAt: null,
    ordersUntil: null,
    nextOpenAt,
})

function renderMenu(initialOrdering?: PublicOrdering) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const initialData = initialOrdering
        ? ({ ordering: initialOrdering, fetchedAt: Date.now() } as never)
        : undefined
    render(
        createElement(
            QueryClientProvider,
            { client },
            createElement(PublicMenuPage, { slug: 'la-esquina', initialData }),
        ),
    )
    return client
}

beforeEach(() => {
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
})
afterEach(() => {
    server.ordering.mockReset()
})

describe('ordering status helpers', () => {
    it('asks the public ordering endpoint by business id', async () => {
        server.ordering.mockReturnValue(OPEN)
        await expect(getPublicOrderingStatus('business-1')).resolves.toEqual(OPEN)
        expect(server.ordering).toHaveBeenCalledWith('/public/businesses/business-1/ordering')
    })

    it('says when the restaurant opens next, in the device time', () => {
        expect(formatNextOpening(localIso(0, 18))).toMatch(/^Abrimos hoy a las 6:00\sp\.\s?m\.$/)
        expect(formatNextOpening(localIso(1, 13))).toMatch(/^Abrimos mañana a la 1:00\sp\.\s?m\.$/)
        expect(formatNextOpening(localIso(3, 9, 30))).toMatch(/^Abrimos el \p{L}+ a las 9:30\sa\.\s?m\.$/u)
        expect(formatNextOpening(null)).toBeNull()
        expect(formatNextOpening('not-a-date')).toBeNull()
    })

    it('keeps the "closed" from a rejected order until the server answers again', () => {
        const submit = { message: 'Ya cerramos.', at: 1_000 }
        expect(effectiveOrdering(OPEN, submit, 900)).toMatchObject({
            acceptingOrders: false,
            message: 'Ya cerramos.',
        })
        expect(effectiveOrdering(OPEN, submit, 1_500)).toEqual(OPEN)
        expect(effectiveOrdering(undefined, null, 0)).toBeNull()
    })
})

describe('public menu while the restaurant is closed', () => {
    it('shows the closed screen, then lets the customer browse the menu without a cart', async () => {
        const user = userEvent.setup()
        server.ordering.mockReturnValue(closed())
        renderMenu(closed())

        expect(
            screen.getByRole('heading', { name: 'Por ahora estamos cerrados' }),
        ).toBeInTheDocument()
        // El mensaje del servidor repite título y hora: la pantalla usa uno genérico.
        expect(screen.getByTestId('closed-restaurant-message')).toHaveTextContent(
            'Puedes ver el menú mientras tanto.',
        )
        expect(screen.queryByText('Hoy ya cerramos la cocina.')).not.toBeInTheDocument()
        expect(screen.getByText(/^Abrimos mañana a las 6:00/)).toBeInTheDocument()

        await user.click(screen.getByRole('button', { name: 'Ver el menú' }))

        expect(screen.getByTestId('closed-menu-banner')).toHaveTextContent('Cerrado por ahora')
        expect(screen.getByTestId('menu-header-status')).toHaveTextContent('Cerrado')
        expect(screen.getByText('Clásica')).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: /agregar al carrito/i })).not.toBeInTheDocument()
        expect(screen.queryByRole('button', { name: /ver mi pedido/i })).not.toBeInTheDocument()
    })

    it('tells the customer orders are paused when the owner turns the menu off', async () => {
        const user = userEvent.setup()
        const paused: PublicOrdering = {
            ...OPEN,
            acceptingOrders: false,
            reason: 'MENU_DISABLED',
            message: 'Por ahora no estamos recibiendo pedidos en línea.',
        }
        server.ordering.mockReturnValue(paused)
        renderMenu(paused)

        expect(
            screen.getByRole('heading', { name: 'Por ahora no estamos recibiendo pedidos' }),
        ).toBeInTheDocument()
        // Sin hora de reapertura: depende del dueño.
        expect(screen.queryByText(/^Abrimos/)).not.toBeInTheDocument()

        await user.click(screen.getByRole('button', { name: 'Ver el menú' }))
        expect(screen.getByTestId('closed-menu-banner')).toHaveTextContent(
            'Pedidos en línea en pausa',
        )
        expect(screen.getByTestId('menu-header-status')).toHaveTextContent('Pedidos en pausa')
        expect(screen.queryByRole('button', { name: /agregar al carrito/i })).not.toBeInTheDocument()
    })

    it('shows the closed screen when the order is rejected as closed, and keeps the cart', async () => {
        const user = userEvent.setup()
        server.ordering.mockReturnValue(OPEN)
        getCheckoutCustomerDiscount.mockResolvedValue(null)
        createPublicOrder.mockRejectedValue(
            new ApiError({
                message: 'El restaurante no está recibiendo pedidos.',
                status: 409,
                code: 'RESTAURANT_CLOSED',
            }),
        )
        const client = renderMenu(OPEN)

        await user.click(screen.getByRole('button', { name: /agregar al carrito/i }))
        await user.click(screen.getByRole('button', { name: /ver mi pedido/i }))
        await user.type(screen.getByLabelText('¿A nombre de quién va?'), 'Jorge')
        await user.type(screen.getByLabelText('Teléfono'), '6681234567')
        await user.click(screen.getByRole('radio', { name: 'Para llevar / recoger' }))
        server.ordering.mockReturnValue(closed(localIso(0, 23)))
        await user.click(screen.getByRole('button', { name: /confirmar pedido/i }))

        expect(
            await screen.findByRole('heading', { name: 'Por ahora estamos cerrados' }),
        ).toBeInTheDocument()
        expect(screen.getByText(/lo guardamos aquí/)).toBeInTheDocument()
        expect(createPublicOrder).toHaveBeenCalledTimes(1)
        // La consulta que se dispara al rechazarse trae la hora de apertura.
        expect(await screen.findByText(/^Abrimos hoy a las 11:00/)).toBeInTheDocument()

        // Al volver a abrir, el pedido sigue ahí.
        server.ordering.mockReturnValue(OPEN)
        await client.invalidateQueries()
        await waitFor(() =>
            expect(screen.getByRole('button', { name: /ver mi pedido/i })).toHaveTextContent('1'),
        )
        expect(screen.queryByTestId('closed-menu-banner')).not.toBeInTheDocument()
    })
})
