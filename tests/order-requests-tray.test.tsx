import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/app/auth/lib/client/api-error'
import type { Order } from '@/src/lib/api/order-types'
import { useAuthStore } from '@/store/authStore'
import { RequestsTray } from '@/app/(protected)/dashboard/features/orders/requests/RequestsTray'
import { KITCHEN_ORDERS_PARAMS } from '@/app/(protected)/dashboard/features/orders/useOrders'

// Bandeja de solicitudes de clientes en cocina: aceptar, rechazar con motivo y los casos
// en que otra persona respondió primero o falla la red.

const T0 = new Date('2026-12-04T18:00:00.000Z').getTime()
const at = (minutes: number) => new Date(T0 + minutes * 60_000).toISOString()

const api = vi.hoisted(() => ({
    pending: [] as Order[],
    getOrders: vi.fn(),
    approveTableOrder: vi.fn(),
    rejectTableOrder: vi.fn(),
    getOrder: vi.fn(),
    success: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
}))
vi.mock('@/src/lib/api/orderApi', () => ({
    getOrders: api.getOrders,
    approveTableOrder: api.approveTableOrder,
    rejectTableOrder: api.rejectTableOrder,
    getOrder: api.getOrder,
    handOverOrder: vi.fn(),
    updateOrder: vi.fn(),
    updateOrderStatus: vi.fn(),
}))
vi.mock('@/app/(protected)/dashboard/features/orders/orderCatalog', () => ({
    orderCatalogQueryOptions: () => ({
        queryKey: ['restaurant-order-catalog', 'b1'],
        queryFn: async () => ({
            menus: [
                {
                    categories: [
                        { products: [{ id: 'p-taco', imageUrl: 'https://img.test/taco.jpg' }] },
                    ],
                },
            ],
        }),
    }),
}))
vi.mock('@/src/lib/notifications/notify', () => ({
    notify: { success: api.success, warning: api.warning, error: api.error, info: vi.fn() },
    friendlyNotificationError: (_error: unknown, fallback: string) => fallback,
}))

function request(id: string, number: number, minute: number, extra: Partial<Order> = {}): Order {
    return {
        id,
        orderNumber: number,
        status: 'PENDING_APPROVAL',
        source: 'PUBLIC',
        customerId: null,
        subtotal: 150,
        total: 150,
        customerName: `Cliente ${number}`,
        customerPhone: '6681234567',
        notes: null,
        fulfillmentType: 'PICKUP',
        paymentMethod: 'CASH',
        createdAt: at(minute),
        updatedAt: at(minute),
        statusHistory: [{ status: 'PENDING_APPROVAL', createdAt: at(minute) }],
        items: [
            { productId: 'p-taco', productName: 'Taco al pastor', quantity: 3, subtotal: 90 },
            { productId: 'p-agua', productName: 'Agua de horchata', quantity: 1, subtotal: 60 },
        ],
        ...extra,
    }
}

beforeAll(() => {
    window.matchMedia = ((query: string) => ({
        matches: query.includes('reduce'),
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        addListener: () => undefined,
        removeListener: () => undefined,
        onchange: null,
        dispatchEvent: () => false,
    })) as typeof window.matchMedia
})

beforeEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({
        user: { id: 'u1', name: 'Dueña', email: 'd@pedilo.test', businessId: 'b1' },
    })
    api.getOrders.mockImplementation(async () => ({
        orders: api.pending,
        page: 1,
        limit: 100,
        total: api.pending.length,
    }))
})

function renderTray(onSentToKitchen = vi.fn(), readOnly = false) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
    )
    const view = render(
        <RequestsTray
            now={T0 + 7 * 60_000}
            timezone="America/Mexico_City"
            currency="MXN"
            readOnly={readOnly}
            onSentToKitchen={onSentToKitchen}
        />,
        { wrapper },
    )
    return { ...view, client, onSentToKitchen }
}

/** Entrando en caché, como la tiene el tablero de cocina. */
function seedKitchen(client: QueryClient) {
    client.setQueryData(['orders', 'b1', KITCHEN_ORDERS_PARAMS], {
        orders: [],
        page: 1,
        limit: 100,
        total: 0,
    })
}
const kitchenIds = (client: QueryClient) =>
    (
        client.getQueryData(['orders', 'b1', KITCHEN_ORDERS_PARAMS]) as
            { orders: Order[] } | undefined
    )?.orders.map((order) => order.id)

const cards = () => screen.queryAllByRole('button', { name: /^Pedido #/ })
const pendingAlert = () => screen.findByRole('button', { name: /pendientes? por aceptar/ })
/** La bandeja arranca plegada: solo el aviso. Las tarjetas se ven al abrirlo. */
async function openRequests() {
    await userEvent.setup().click(await pendingAlert())
}

describe('requests tray', () => {
    it('stays visible when empty: «Todo al día»', async () => {
        api.pending = []
        renderTray()
        expect(await screen.findByText('Todo al día.')).toBeInTheDocument()
        expect(
            screen.getByText(/No tienes solicitudes pendientes del menú público/),
        ).toBeInTheDocument()
        expect(screen.getByRole('heading', { name: 'Pedidos de Menú Público' })).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: /por aceptar/ })).toBeNull()
        expect(screen.getByRole('button', { name: 'Historial de solicitudes' })).toBeInTheDocument()
    })

    it('starts folded: only a visible alert until someone asks to see the requests', async () => {
        api.pending = [request('r2', 1248, 5), request('r1', 1247, 0)]
        renderTray()
        const alert = await pendingAlert()
        expect(alert).toHaveTextContent('Tienes 2 pedidos pendientes por aceptar')
        expect(alert).toHaveTextContent('el más antiguo espera 7 min')
        expect(alert).toHaveAttribute('aria-expanded', 'false')
        expect(cards()).toHaveLength(0)

        const user = userEvent.setup()
        await user.click(alert)
        expect(alert).toHaveAttribute('aria-expanded', 'true')
        await waitFor(() => expect(cards()).toHaveLength(2))

        await user.click(alert)
        await waitFor(() => expect(cards()).toHaveLength(0))
        expect(alert).toHaveTextContent('Tienes 2 pedidos pendientes por aceptar')
    })

    it('says it in singular with a single request', async () => {
        api.pending = [request('r1', 1247, 0)]
        renderTray()
        expect(await pendingAlert()).toHaveTextContent('Tienes 1 pedido pendiente por aceptar')
    })

    it('lists many requests oldest first with summary, live waiting time and origin', async () => {
        api.pending = [
            request('r2', 1248, 5),
            request('r1', 1247, 0, { table: { id: 't4', number: 4 } }),
            request('r3', 1249, 6),
        ]
        renderTray()
        await openRequests()
        await waitFor(() => expect(cards()).toHaveLength(3))
        expect(cards().map((card) => within(card).getByText(/^#\d+$/).textContent)).toEqual([
            '#1247',
            '#1248',
            '#1249',
        ])
        const first = cards()[0]!
        expect(within(first).getByText('7 min')).toBeInTheDocument()
        expect(within(first).getByText('Cliente 1247')).toBeInTheDocument()
        expect(within(first).getByText(/4 productos/)).toBeInTheDocument()
        expect(within(first).getByText('Mesa 4')).toBeInTheDocument()
        expect(within(cards()[1]!).getByText('Menú público')).toBeInTheDocument()
        expect(within(first).getByText('Pendiente')).toBeInTheDocument()
        expect(await pendingAlert()).toHaveTextContent('Tienes 3 pedidos pendientes por aceptar')
    })

    it('shows a retry when the requests cannot be loaded', async () => {
        api.getOrders.mockRejectedValueOnce(new Error('down'))
        api.pending = [request('r1', 1247, 0)]
        renderTray()
        expect(await screen.findByText(/No pudimos cargar las solicitudes/)).toBeInTheDocument()
        await userEvent.setup().click(screen.getByRole('button', { name: 'Reintentar' }))
        await openRequests()
        await waitFor(() => expect(cards()).toHaveLength(1))
    })

    it('opens the detail with real data and accepts in one click, sending it to the kitchen', async () => {
        const user = userEvent.setup()
        api.pending = [request('r1', 1247, 0, { notes: 'Sin cebolla en todo' })]
        api.approveTableOrder.mockImplementation(async () => {
            api.pending = []
            return {
                id: 'r1',
                orderNumber: 1247,
                status: 'PENDING',
                updatedAt: at(7),
                statusRevision: 2,
            }
        })
        const { onSentToKitchen } = renderTray()
        await openRequests()
        await waitFor(() => expect(cards()).toHaveLength(1))

        await user.click(cards()[0]!)
        const panel = await screen.findByRole('dialog', { name: 'Pedido #1247' })
        expect(within(panel).getByText('Taco al pastor')).toBeInTheDocument()
        expect(within(panel).getByText('Sin cebolla en todo')).toBeInTheDocument()
        expect(within(panel).getByText('Para llevar / recoger')).toBeInTheDocument()
        expect(within(panel).getByText('Pendiente de cobro')).toBeInTheDocument()

        await user.click(within(panel).getByRole('button', { name: 'Aceptar y enviar a cocina' }))

        await waitFor(() => expect(api.approveTableOrder).toHaveBeenCalledTimes(1))
        expect(api.approveTableOrder).toHaveBeenCalledWith('r1')
        // Sin aviso de éxito: la tarjeta que vuela a Entrando lo dice.
        expect(api.success).not.toHaveBeenCalled()
        expect(onSentToKitchen).toHaveBeenCalledWith(
            expect.objectContaining({ id: 'r1', status: 'PENDING' }),
            expect.any(HTMLElement),
        )
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
        await waitFor(() => expect(cards()).toHaveLength(0))
        expect(await screen.findByText('Todo al día.')).toBeInTheDocument()
    })

    it('accepts straight from the card, without opening the detail', async () => {
        const user = userEvent.setup()
        api.pending = [
            request('r1', 1247, 0, {
                items: [
                    {
                        productId: 'p-taco',
                        productName: 'Taco al pastor',
                        quantity: 3,
                        subtotal: 90,
                    },
                    {
                        productId: 'p-agua',
                        productName: 'Agua de horchata',
                        quantity: 1,
                        subtotal: 30,
                    },
                    { productId: 'p-gringa', productName: 'Gringa', quantity: 1, subtotal: 50 },
                    { productId: 'p-flan', productName: 'Flan', quantity: 2, subtotal: 60 },
                ],
            }),
        ]
        api.approveTableOrder.mockImplementation(async () => {
            api.pending = []
            return {
                id: 'r1',
                orderNumber: 1247,
                status: 'PENDING',
                updatedAt: at(7),
                statusRevision: 2,
            }
        })
        const { onSentToKitchen } = renderTray()
        await openRequests()
        await waitFor(() => expect(cards()).toHaveLength(1))
        const card = cards()[0]!.closest('article')!
        expect(within(card).getByText('Taco al pastor')).toBeInTheDocument()
        expect(within(card).getByText('+ 1 producto más')).toBeInTheDocument()

        await user.click(
            within(card).getByRole('button', { name: 'Aceptar pedido #1247 y enviarlo a cocina' }),
        )

        expect(api.approveTableOrder).toHaveBeenCalledWith('r1')
        expect(screen.queryByRole('dialog')).toBeNull()
        await waitFor(() => expect(onSentToKitchen).toHaveBeenCalledTimes(1))
        expect(onSentToKitchen.mock.calls[0]![1]).toBe(card)
        expect(api.success).not.toHaveBeenCalled()
    })

    describe('keyboard', () => {
        const acceptButton = (number: number) =>
            screen.getByRole('button', { name: new RegExp(`^Aceptar pedido #${number}`) })
        // Enter casi juntos se toman como uno: entre pedidos se deja pasar un momento.
        const pause = () => act(() => new Promise((resolve) => setTimeout(resolve, 320)))

        beforeEach(() => {
            api.approveTableOrder.mockImplementation(async (id: string) => {
                api.pending = api.pending.filter((order) => order.id !== id)
                return {
                    id,
                    orderNumber: 0,
                    status: 'PENDING',
                    updatedAt: at(7),
                    statusRevision: 2,
                }
            })
        })

        it('P opens the list on the oldest; Enter accepts one after another', async () => {
            const user = userEvent.setup()
            api.pending = [request('r2', 1248, 5), request('r1', 1247, 0), request('r3', 1249, 6)]
            const { client, onSentToKitchen } = renderTray()
            seedKitchen(client)
            const alert = await pendingAlert()
            expect(alert).toHaveAttribute('aria-keyshortcuts', 'P')

            await user.keyboard('p')
            await waitFor(() => expect(acceptButton(1247)).toHaveFocus())

            await user.keyboard('{Enter}')
            await waitFor(() => expect(acceptButton(1248)).toHaveFocus())
            expect(kitchenIds(client)).toEqual(['r1'])
            await pause()
            await user.keyboard('{Enter}')
            await waitFor(() => expect(acceptButton(1249)).toHaveFocus())
            await pause()
            await user.keyboard('{Enter}')

            await waitFor(() =>
                expect(document.querySelector('[data-cy="requests-empty"]')).toHaveFocus(),
            )
            expect(kitchenIds(client)).toEqual(['r1', 'r2', 'r3'])
            expect(onSentToKitchen).toHaveBeenCalledTimes(3)
            expect(api.approveTableOrder.mock.calls.map(([id]) => id)).toEqual(['r1', 'r2', 'r3'])
            expect(api.success).not.toHaveBeenCalled()

            // Con todo aceptado, otro Enter ahí no hace nada.
            await pause()
            await user.keyboard('{Enter}')
            expect(api.approveTableOrder).toHaveBeenCalledTimes(3)
        })

        it('two Enter presses almost together accept only one order', async () => {
            const user = userEvent.setup()
            api.pending = [request('r1', 1247, 0), request('r2', 1248, 5)]
            renderTray()
            await pendingAlert()
            await user.keyboard('p')
            await waitFor(() => expect(acceptButton(1247)).toHaveFocus())
            await user.keyboard('{Enter}{Enter}')
            await waitFor(() => expect(acceptButton(1248)).toHaveFocus())
            expect(api.approveTableOrder).toHaveBeenCalledTimes(1)
        })

        it('arrows change the order, Escape and P close the list', async () => {
            const user = userEvent.setup()
            api.pending = [request('r1', 1247, 0), request('r2', 1248, 5)]
            renderTray()
            const alert = await pendingAlert()
            await user.keyboard('p')
            await waitFor(() => expect(acceptButton(1247)).toHaveFocus())
            await user.keyboard('{ArrowRight}')
            expect(acceptButton(1248)).toHaveFocus()
            await user.keyboard('{ArrowLeft}')
            expect(acceptButton(1247)).toHaveFocus()

            await user.keyboard('{Escape}')
            await waitFor(() => expect(cards()).toHaveLength(0))
            expect(alert).toHaveFocus()

            await user.keyboard('p')
            await waitFor(() => expect(acceptButton(1247)).toHaveFocus())
            await user.keyboard('p')
            await waitFor(() => expect(cards()).toHaveLength(0))
            expect(api.approveTableOrder).not.toHaveBeenCalled()
        })

        it('Tab from «Aceptar» goes to «Ver pedido» of the same order; Enter opens it', async () => {
            const user = userEvent.setup()
            api.pending = [request('r1', 1247, 0), request('r2', 1248, 5)]
            renderTray()
            await pendingAlert()
            await user.keyboard('p')
            await waitFor(() => expect(acceptButton(1247)).toHaveFocus())

            await user.tab()
            expect(cards()[0]).toHaveFocus()
            await user.tab()
            expect(acceptButton(1248)).toHaveFocus()
            await user.tab({ shift: true })
            expect(cards()[0]).toHaveFocus()

            await user.keyboard('{Enter}')
            expect(await screen.findByRole('dialog', { name: 'Pedido #1247' })).toBeInTheDocument()
            expect(api.approveTableOrder).not.toHaveBeenCalled()
        })

        it('P is just a letter while typing in a field', async () => {
            const user = userEvent.setup()
            api.pending = [request('r1', 1247, 0)]
            renderTray()
            await pendingAlert()
            const field = document.createElement('input')
            document.body.append(field)
            field.focus()
            await user.keyboard('p')
            expect(field).toHaveValue('p')
            expect(cards()).toHaveLength(0)
            field.remove()
        })
    })

    it('closing the panel changes nothing', async () => {
        const user = userEvent.setup()
        api.pending = [request('r1', 1247, 0)]
        renderTray()
        await openRequests()
        await waitFor(() => expect(cards()).toHaveLength(1))
        await user.click(cards()[0]!)
        await user.click(await screen.findByRole('button', { name: 'Cerrar detalle' }))
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
        expect(cards()).toHaveLength(1)
        expect(api.approveTableOrder).not.toHaveBeenCalled()
        expect(api.rejectTableOrder).not.toHaveBeenCalled()
    })

    it('rejects with a reason; «Otro motivo» needs a message', async () => {
        const user = userEvent.setup()
        api.pending = [request('r1', 1247, 0)]
        api.rejectTableOrder.mockImplementation(async () => {
            api.pending = []
            return {
                id: 'r1',
                orderNumber: 1247,
                status: 'REJECTED',
                updatedAt: at(7),
                statusRevision: 2,
            }
        })
        renderTray()
        await openRequests()
        await waitFor(() => expect(cards()).toHaveLength(1))
        await user.click(cards()[0]!)
        await user.click(await screen.findByRole('button', { name: 'Rechazar' }))
        await waitFor(() =>
            expect(document.querySelector('[data-cy="request-reject-dialog"]')).not.toBeNull(),
        )
        const reject = document.querySelector<HTMLElement>('[data-cy="request-reject-dialog"]')!
        const confirm = within(reject).getByRole('button', { name: 'Confirmar rechazo' })

        await user.click(confirm)
        expect(
            await within(reject).findByText('Elige un motivo para rechazar.'),
        ).toBeInTheDocument()

        await user.click(within(reject).getByLabelText('Otro motivo'))
        await user.click(confirm)
        expect(within(reject).getByText('Escribe el mensaje para el cliente.')).toBeInTheDocument()
        expect(api.rejectTableOrder).not.toHaveBeenCalled()

        await user.click(within(reject).getByLabelText('Productos no disponibles'))
        await user.type(within(reject).getByRole('textbox'), 'Se acabó el pastor')
        await user.click(confirm)

        await waitFor(() =>
            expect(api.rejectTableOrder).toHaveBeenCalledWith(
                'r1',
                'Productos no disponibles. Se acabó el pastor',
            ),
        )
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
        expect(api.success).toHaveBeenCalledWith(
            expect.objectContaining({ title: 'Pedido #1247 rechazado' }),
        )
    })

    it('tells clearly when another person already answered (only one decision wins)', async () => {
        const user = userEvent.setup()
        api.pending = [request('r1', 1247, 0)]
        api.approveTableOrder.mockImplementation(async () => {
            api.pending = []
            throw new ApiError({
                message: 'conflict',
                status: 409,
                code: 'ORDER_INVALID_STATUS_TRANSITION',
            })
        })
        api.getOrder.mockResolvedValue({ ...request('r1', 1247, 0), status: 'REJECTED' })
        const { client } = renderTray()
        seedKitchen(client)
        await openRequests()
        await waitFor(() => expect(cards()).toHaveLength(1))
        await user.click(cards()[0]!)
        await user.click(await screen.findByRole('button', { name: 'Aceptar y enviar a cocina' }))

        await waitFor(() =>
            expect(api.warning).toHaveBeenCalledWith({
                title: 'El pedido #1247 ya fue respondido',
                description:
                    'Otra persona ya rechazó este pedido. Solo cuenta la primera respuesta.',
            }),
        )
        expect(api.approveTableOrder).toHaveBeenCalledTimes(1)
        // Salió de Entrando y tampoco vuelve a ofrecerse para responder.
        expect(kitchenIds(client)).toEqual([])
        expect(cards()).toHaveLength(0)
        expect(screen.queryByRole('button', { name: 'Aceptar y enviar a cocina' })).toBeNull()
    })

    it('is optimistic: goes to Entrando at once and comes back if the server fails', async () => {
        const user = userEvent.setup()
        api.pending = [request('r1', 1247, 0)]
        let failServer: (error: Error) => void = () => undefined
        api.approveTableOrder.mockImplementationOnce(
            () => new Promise((_, reject) => (failServer = reject)),
        )
        const { client, onSentToKitchen } = renderTray()
        seedKitchen(client)
        await openRequests()
        await waitFor(() => expect(cards()).toHaveLength(1))
        await user.click(screen.getByRole('button', { name: /^Aceptar pedido #1247/ }))

        // Sin esperar al servidor: ya está al final de Entrando y la tarjeta voló.
        expect(cards()).toHaveLength(0)
        expect(kitchenIds(client)).toEqual(['r1'])
        expect(onSentToKitchen).toHaveBeenCalledTimes(1)
        expect(api.success).not.toHaveBeenCalled()

        await act(async () => failServer(new Error('Network Error')))

        // Regresa: fuera de Entrando, de vuelta en la bandeja (abierta) con el error.
        await waitFor(() => expect(cards()).toHaveLength(1))
        expect(kitchenIds(client)).toEqual([])
        expect(api.error).toHaveBeenCalledWith({
            title: 'No se pudo aceptar el pedido #1247',
            description: 'Regresó a solicitudes. Revisa tu conexión y reintenta.',
        })
        expect(within(cards()[0]!).getByText('No se pudo enviar')).toBeInTheDocument()
        expect(
            screen.getByText(/No se pudo aceptar\. La solicitud sigue esperando/),
        ).toBeInTheDocument()

        api.approveTableOrder.mockImplementation(async () => {
            api.pending = []
            return {
                id: 'r1',
                orderNumber: 1247,
                status: 'PENDING',
                updatedAt: at(7),
                statusRevision: 2,
            }
        })
        const retry = screen.getByRole('button', { name: /^Aceptar pedido #1247/ })
        expect(retry).toHaveTextContent('Reintentar aceptar')
        await user.click(retry)
        await waitFor(() => expect(api.approveTableOrder).toHaveBeenCalledTimes(2))
        expect(cards()).toHaveLength(0)
        expect(kitchenIds(client)).toEqual(['r1'])
    })

    it('a request answered on another screen while open is reported, not left actionable', async () => {
        const user = userEvent.setup()
        api.pending = [request('r1', 1247, 0)]
        api.getOrder.mockResolvedValue({ ...request('r1', 1247, 0), status: 'PENDING' })
        const { client } = renderTray()
        await openRequests()
        await waitFor(() => expect(cards()).toHaveLength(1))
        await user.click(cards()[0]!)
        await screen.findByRole('dialog', { name: 'Pedido #1247' })

        api.pending = []
        await act(() => client.invalidateQueries({ queryKey: ['orders', 'b1'] }))

        expect(
            await screen.findByText('Otra persona ya aceptó este pedido y está en cocina.'),
        ).toBeInTheDocument()
        expect(api.approveTableOrder).not.toHaveBeenCalled()
    })

    it('without connection the request can be reviewed but not answered', async () => {
        const user = userEvent.setup()
        api.pending = [request('r1', 1247, 0)]
        renderTray(vi.fn(), true)
        await openRequests()
        await waitFor(() => expect(cards()).toHaveLength(1))
        expect(screen.getByRole('button', { name: /^Aceptar pedido #1247/ })).toBeDisabled()
        await user.click(cards()[0]!)
        expect(
            await screen.findByRole('button', { name: 'Aceptar y enviar a cocina' }),
        ).toBeDisabled()
        expect(screen.getByRole('button', { name: 'Rechazar' })).toBeDisabled()
    })
})
