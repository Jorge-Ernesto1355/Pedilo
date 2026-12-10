import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import PublicMenuPage from '@/app/menu/[slug]/PublicMenuPage'

const createPublicOrder = vi.hoisted(() => vi.fn())
const getCheckoutCustomerDiscount = vi.hoisted(() => vi.fn())
// Seguimiento del cliente: la única llamada pública que importa aquí es la del estado.
const tracking = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock('@/src/lib/api/publicClient', () => ({
    publicApiClient: {
        get: (url: string) =>
            url.includes('/public/orders/track/')
                ? tracking.get(url)
                : Promise.resolve({ data: { program: null } }),
    },
}))

vi.mock('@/src/lib/api/orderApi', () => ({ createPublicOrder }))
// Los reintentos automáticos del envío corren sin esperar en los tests.
vi.mock('@/src/lib/retry/retryPolicy', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@/src/lib/retry/retryPolicy')>()
    return {
        ...actual,
        retryTransient: <T,>(run: () => Promise<T>, options?: Parameters<typeof actual.retryTransient>[1]) =>
            actual.retryTransient(run, { ...options, wait: () => Promise.resolve() }),
    }
})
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

describe('public order flow', () => {
    function renderMenu() {
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
        return Object.assign(
            render(
                <QueryClientProvider client={client}>
                    <PublicMenuPage slug="la-esquina" />
                </QueryClientProvider>,
            ),
            { client },
        )
    }

    it('creates the order before opening WhatsApp and showing success', async () => {
        const user = userEvent.setup()
        const location = { href: '' }
        const open = vi.spyOn(window, 'open').mockImplementation(
            () =>
                ({
                    closed: false,
                    opener: null,
                    close: vi.fn(),
                    location,
                    document: { title: '', body: { innerHTML: '' } },
                }) as unknown as Window,
        )
        createPublicOrder.mockResolvedValue({
            id: 'order-1',
            subtotal: 129,
            discountAmount: 0,
            total: 129,
        })
        getCheckoutCustomerDiscount.mockResolvedValue(null)
        renderMenu()

        await user.click(screen.getByRole('button', { name: /agregar al carrito/i }))
        await user.click(screen.getByRole('button', { name: /ver mi pedido/i }))
        await user.type(screen.getByLabelText('¿A nombre de quién va?'), 'Jorge')
        await user.type(screen.getByLabelText('Teléfono'), '6681234567')
        await user.click(screen.getByRole('radio', { name: 'Para llevar / recoger' }))
        await user.click(screen.getByRole('button', { name: /confirmar pedido/i }))

        await waitFor(() =>
            expect(createPublicOrder).toHaveBeenCalledWith(
                'business-1',
                {
                    customer: { name: 'Jorge', phone: '6681234567' },
                    fulfillmentType: 'PICKUP',
                    // Lo que el cliente vio: el servidor avisa si el precio cambió mientras pedía.
                    expectedSubtotal: 129,
                    items: [
                        {
                            productId: 'product-1',
                            quantity: 1,
                            optionIds: [],
                            expectedUnitPrice: 129,
                        },
                    ],
                },
                // Llave de idempotencia: reintentar el envío no duplica el pedido.
                expect.any(String),
            ),
        )
        expect(open).toHaveBeenCalledWith('about:blank', '_blank')
        expect(location.href).toContain('https://wa.me/526681234567?text=')
        const whatsappMessage = decodeURIComponent(location.href.split('?text=')[1] ?? '')
        expect(whatsappMessage).toContain('Modalidad: Para llevar / recoger')
        expect(
            await screen.findByRole('heading', { name: '¡Tu pedido está listo!' }),
        ).toBeInTheDocument()

        open.mockRestore()
    })

    it('previews a personal discount and uses the server total in the WhatsApp message', async () => {
        const user = userEvent.setup()
        const location = { href: '' }
        const open = vi.spyOn(window, 'open').mockImplementation(
            () =>
                ({
                    closed: false,
                    opener: null,
                    close: vi.fn(),
                    location,
                    document: { title: '', body: { innerHTML: '' } },
                }) as unknown as Window,
        )
        getCheckoutCustomerDiscount.mockResolvedValue({
            id: 'discount-1',
            type: 'PERCENTAGE',
            value: 10,
            status: 'AVAILABLE',
            expiresAt: '2026-11-30T00:00:00.000Z',
            createdAt: '2026-10-31T00:00:00.000Z',
            usedAt: null,
        })
        createPublicOrder.mockResolvedValue({
            id: 'order-2',
            subtotal: 129,
            discountAmount: 12.9,
            total: 116.1,
        })
        renderMenu()

        await user.click(screen.getByRole('button', { name: /agregar al carrito/i }))
        await user.click(screen.getByRole('button', { name: /ver mi pedido/i }))
        await user.type(screen.getByLabelText('¿A nombre de quién va?'), 'Jorge')
        await user.type(screen.getByLabelText('Teléfono'), '6681234567')

        expect(await screen.findByText('¡Tienes un descuento!')).toBeInTheDocument()
        expect(screen.getByText('−$12.90')).toBeInTheDocument()
        const submit = screen.getByRole('button', { name: /confirmar pedido/i })
        expect(submit).toHaveTextContent('$116.10')
        await user.click(submit)

        await waitFor(() => expect(createPublicOrder).toHaveBeenCalled())
        const message = decodeURIComponent(location.href.split('?text=')[1] ?? '')
        expect(message).toContain('Descuento personal: −$12.90')
        expect(message).toContain('Total: $116.10')
        open.mockRestore()
    })

    it('does not show success when order creation fails', async () => {
        const user = userEvent.setup()
        const open = vi.spyOn(window, 'open').mockImplementation(() => null)
        createPublicOrder.mockRejectedValue(new Error('backend unavailable'))
        getCheckoutCustomerDiscount.mockResolvedValue(null)
        renderMenu()

        await user.click(screen.getByRole('button', { name: /agregar al carrito/i }))
        await user.click(screen.getByRole('button', { name: /ver mi pedido/i }))
        await user.type(screen.getByLabelText('¿A nombre de quién va?'), 'Jorge')
        await user.type(screen.getByLabelText('Teléfono'), '6681234567')
        await user.click(screen.getByRole('button', { name: /confirmar pedido/i }))

        expect(await screen.findByRole('alert')).toHaveTextContent(
            /lo intentamos varias veces y no logramos enviar tu pedido/i,
        )
        expect(
            screen.queryByRole('heading', { name: '¡Tu pedido está listo!' }),
        ).not.toBeInTheDocument()
        // Sin respuesta: 1 envío + 4 reintentos, todos con la misma llave (nunca se duplica).
        expect(createPublicOrder).toHaveBeenCalledTimes(5)
        const keys = new Set(createPublicOrder.mock.calls.map((call) => call[2]))
        expect(keys.size).toBe(1)
        expect([...keys][0]).toMatch(/^[0-9a-f]{32}$/)
        fireEvent.click(screen.getByRole('button', { name: /cerrar pedido/i }))
        open.mockRestore()
    })

    it('shows the request under review, then the restaurant decision, without claiming any message was sent', async () => {
        const user = userEvent.setup()
        const location = { href: '' }
        const open = vi.spyOn(window, 'open').mockImplementation(
            () =>
                ({
                    closed: false,
                    opener: null,
                    close: vi.fn(),
                    location,
                    document: { title: '', body: { innerHTML: '' } },
                }) as unknown as Window,
        )
        const token = 'T'.repeat(43)
        const base = {
            orderNumber: 1247,
            status: 'PENDING_APPROVAL',
            fulfillmentType: 'PICKUP',
            businessName: 'La Esquina',
            createdAt: '2026-12-04T18:00:00.000Z',
            decidedAt: null,
            reason: null,
        }
        tracking.get.mockResolvedValue({ data: { tracking: { ...base, state: 'REVIEWING' } } })
        createPublicOrder.mockResolvedValue({
            id: 'order-9',
            orderNumber: 1247,
            subtotal: 129,
            discountAmount: 0,
            total: 129,
            trackingToken: token,
        })
        getCheckoutCustomerDiscount.mockResolvedValue(null)
        window.localStorage.clear()
        const view = renderMenu()

        await user.click(screen.getByRole('button', { name: /agregar al carrito/i }))
        await user.click(screen.getByRole('button', { name: /ver mi pedido/i }))
        await user.type(screen.getByLabelText('¿A nombre de quién va?'), 'Jorge')
        await user.type(screen.getByLabelText('Teléfono'), '6681234567')
        await user.click(screen.getByRole('radio', { name: 'Para llevar / recoger' }))
        await user.click(screen.getByRole('button', { name: /confirmar pedido/i }))

        expect(
            await screen.findByRole('heading', { name: 'Estamos revisando tu pedido' }),
        ).toBeInTheDocument()
        expect(screen.getByText(/Pedido #1247/)).toBeInTheDocument()
        expect(screen.queryByText(/preparando/i)).not.toBeInTheDocument()
        expect(tracking.get).toHaveBeenCalledWith(`/public/orders/track/${token}`)
        // La llave queda en el dispositivo para volver a ver el estado al recargar.
        expect(window.localStorage.getItem('pedilo:order-tracking:la-esquina')).toContain(token)

        // El restaurante la rechaza: el cliente ve el motivo.
        tracking.get.mockResolvedValue({
            data: {
                tracking: {
                    ...base,
                    status: 'REJECTED',
                    state: 'REJECTED',
                    decidedAt: '2026-12-04T18:03:00.000Z',
                    reason: 'Negocio temporalmente saturado',
                },
            },
        })
        await view.client.invalidateQueries({ queryKey: ['order-tracking'] })
        expect(
            await screen.findByRole('heading', { name: 'Tu pedido no pudo ser aceptado' }),
        ).toBeInTheDocument()
        expect(screen.getByText('Motivo: Negocio temporalmente saturado')).toBeInTheDocument()
        expect(screen.queryByText(/te enviamos|te avisamos por/i)).not.toBeInTheDocument()

        // Cerrar la confirmación deja el seguimiento a un toque.
        await user.click(screen.getByRole('button', { name: 'Seguir viendo el menú' }))
        expect(await screen.findByText('Pedido #1247 · No aceptado')).toBeInTheDocument()
        open.mockRestore()
    })

    it('shows the accepted state once the restaurant accepts', async () => {
        const token = 'A'.repeat(43)
        window.localStorage.setItem(
            'pedilo:order-tracking:la-esquina',
            JSON.stringify({
                token,
                orderNumber: 88,
                total: 129,
                deliveryFee: null,
                paymentMethod: 'CASH',
                transferCard: null,
                customerName: 'Ana',
                savedAt: Date.now(),
            }),
        )
        tracking.get.mockResolvedValue({
            data: {
                tracking: {
                    orderNumber: 88,
                    status: 'PENDING',
                    state: 'ACCEPTED',
                    fulfillmentType: 'PICKUP',
                    businessName: 'La Esquina',
                    createdAt: '2026-12-04T18:00:00.000Z',
                    decidedAt: '2026-12-04T18:02:00.000Z',
                    reason: null,
                },
            },
        })
        const user = userEvent.setup()
        renderMenu()

        await user.click(await screen.findByText('Pedido #088 · Aceptado'))
        expect(
            await screen.findByRole('heading', { name: '¡Tu pedido fue aceptado!' }),
        ).toBeInTheDocument()
        window.localStorage.clear()
    })
})
