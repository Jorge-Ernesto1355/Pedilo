import { fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ComponentProps } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
    SAVED_CUSTOMER_KEY,
    SAVED_CUSTOMER_TTL_MS,
    clearCheckoutCustomer,
    loadCheckoutCustomer,
    saveCheckoutCustomer,
} from '@/app/menu/[slug]/features/public-menu/savedCheckoutCustomer'
import { OrderDrawer } from '@/app/menu/[slug]/features/public-menu/OrderDrawer'

// Checkout: nombre y teléfono del último pedido quedan en este navegador y se cargan solos.

vi.mock('@/src/lib/api/customerDiscountApi', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@/src/lib/api/customerDiscountApi')>()),
    getCheckoutCustomerDiscount: vi.fn().mockResolvedValue(null),
}))

beforeEach(() => window.localStorage.clear())

describe('datos guardados del checkout', () => {
    it('guarda y recupera nombre y teléfono', () => {
        saveCheckoutCustomer('  Ana López ', '6691234567')
        expect(loadCheckoutCustomer()).toEqual({ name: 'Ana López', phone: '6691234567' })
        clearCheckoutCustomer()
        expect(loadCheckoutCustomer()).toBeNull()
    })

    it('no guarda datos incompletos y descarta los viejos o dañados', () => {
        saveCheckoutCustomer('Ana', '669123')
        expect(window.localStorage.getItem(SAVED_CUSTOMER_KEY)).toBeNull()

        saveCheckoutCustomer('Ana', '6691234567', 0)
        expect(loadCheckoutCustomer(SAVED_CUSTOMER_TTL_MS + 1)).toBeNull()
        expect(window.localStorage.getItem(SAVED_CUSTOMER_KEY)).toBeNull()

        window.localStorage.setItem(SAVED_CUSTOMER_KEY, '{no es json')
        expect(loadCheckoutCustomer()).toBeNull()
    })
})

function renderDrawer(open: boolean) {
    const props: ComponentProps<typeof OrderDrawer> = {
        lines: [],
        totalItems: 1,
        total: 100,
        open,
        businessName: 'Fonda',
        businessId: 'b1',
        onChangeQuantity: vi.fn(),
        onEditLine: vi.fn(),
        onOpen: vi.fn(),
        onClose: vi.fn(),
        onCheckout: vi.fn(),
    }
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const view = render(
        <QueryClientProvider client={client}>
            <OrderDrawer {...props} />
        </QueryClientProvider>,
    )
    return {
        reopen: () =>
            view.rerender(
                <QueryClientProvider client={client}>
                    <OrderDrawer {...props} open />
                </QueryClientProvider>,
            ),
    }
}

describe('checkout con datos guardados', () => {
    it('al abrirlo llena nombre y teléfono y permite borrarlos', () => {
        saveCheckoutCustomer('Ana López', '6691234567')
        const drawer = renderDrawer(false)
        drawer.reopen()

        expect(screen.getByLabelText('¿A nombre de quién va?')).toHaveValue('Ana López')
        expect(screen.getByLabelText('Teléfono')).toHaveValue('6691234567')
        expect(screen.getByTestId('saved-customer-note')).toHaveTextContent(
            'Usamos tus datos del pedido anterior.',
        )

        fireEvent.click(screen.getByTestId('saved-customer-clear'))
        expect(screen.getByLabelText('¿A nombre de quién va?')).toHaveValue('')
        expect(screen.getByLabelText('Teléfono')).toHaveValue('')
        expect(loadCheckoutCustomer()).toBeNull()
    })

    it('sin datos guardados los campos empiezan vacíos y sin aviso', () => {
        renderDrawer(true)
        expect(screen.getByLabelText('¿A nombre de quién va?')).toHaveValue('')
        expect(screen.queryByTestId('saved-customer-note')).toBeNull()
    })
})
