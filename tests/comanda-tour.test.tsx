import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }))
vi.mock('@/src/lib/api/client', () => ({ apiClient: api }))
vi.mock('@/src/lib/offline/useConnectivity', () => ({
    useConnectivity: () => ({ online: true, offlineSince: null }),
}))

import {
    COMANDA_TOUR_STEPS,
    ComandaTourDialog,
} from '@/app/(protected)/dashboard/features/orders/comanda-tour/ComandaTour'
import {
    resetComandaTourSession,
    useComandaTour,
} from '@/app/(protected)/dashboard/features/orders/comanda-tour/useComandaTour'
import { COMANDA_TOUR_VERSION } from '@/app/(protected)/dashboard/features/orders/comanda-tour/comandaTourApi'
import { useAuthStore } from '@/store/authStore'

describe('ComandaTourDialog', () => {
    it('Enter sobre Siguiente avanza y Atrás regresa', async () => {
        const user = userEvent.setup()
        render(<ComandaTourDialog onFinish={vi.fn()} />)
        const next = screen.getByRole('button', { name: /Siguiente/ })
        await waitFor(() => expect(next).toHaveFocus())

        await user.keyboard('{Enter}')
        // El paso nuevo entra cuando termina de salir el anterior.
        expect(await screen.findByText(`2 de ${COMANDA_TOUR_STEPS.length}`)).toBeInTheDocument()

        await user.click(screen.getByRole('button', { name: /Atrás/ }))
        expect(await screen.findByText(`1 de ${COMANDA_TOUR_STEPS.length}`)).toBeInTheDocument()
    })

    it('Escape termina el recorrido (como Saltar todo)', async () => {
        const user = userEvent.setup()
        const onFinish = vi.fn()
        render(<ComandaTourDialog onFinish={onFinish} />)
        await user.keyboard('{Escape}')
        expect(onFinish).toHaveBeenCalledTimes(1)
    })

    it('Tab no sale del diálogo', async () => {
        const user = userEvent.setup()
        render(
            <>
                <button type="button">Fuera</button>
                <ComandaTourDialog onFinish={vi.fn()} />
            </>,
        )
        const dialog = screen.getByRole('dialog')
        for (let press = 0; press < 10; press += 1) {
            await user.tab()
            expect(dialog).toContainElement(document.activeElement as HTMLElement)
        }
        for (let press = 0; press < 10; press += 1) {
            await user.tab({ shift: true })
            expect(dialog).toContainElement(document.activeElement as HTMLElement)
        }
    })

    it('el último paso dice Empezar y lo termina', async () => {
        const user = userEvent.setup()
        const onFinish = vi.fn()
        render(<ComandaTourDialog onFinish={onFinish} />)
        for (let step = 1; step < COMANDA_TOUR_STEPS.length; step += 1)
            await user.click(screen.getByRole('button', { name: /Siguiente/ }))
        expect(screen.queryByRole('button', { name: 'Saltar paso' })).toBeNull()
        await user.click(screen.getByRole('button', { name: 'Empezar' }))
        expect(onFinish).toHaveBeenCalledTimes(1)
    })

    it('tiene role dialog con su título', () => {
        render(<ComandaTourDialog onFinish={vi.fn()} />)
        expect(screen.getByRole('dialog', { name: COMANDA_TOUR_STEPS[0].title })).toHaveAttribute(
            'aria-modal',
            'true',
        )
    })
})

function Probe() {
    const { open, finish } = useComandaTour()
    return open ? (
        <button type="button" onClick={finish}>
            terminar
        </button>
    ) : (
        <p>cerrado</p>
    )
}

function renderProbe() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const wrapper = function Wrapper({ children }: { children: ReactNode }) {
        return <QueryClientProvider client={client}>{children}</QueryClientProvider>
    }
    return render(<Probe />, { wrapper })
}

describe('useComandaTour', () => {
    beforeEach(() => {
        resetComandaTourSession()
        useAuthStore.setState({
            user: { id: 'user-1', businessId: 'b-1' } as never,
        })
    })
    afterEach(() => {
        vi.useRealTimers()
    })

    it('se abre una sola vez por sesión aunque se monte dos veces', async () => {
        api.get.mockResolvedValue({ data: { data: { tours: { comanda: null } } } })
        const first = renderProbe()
        await screen.findByRole('button', { name: 'terminar' })
        first.unmount()
        renderProbe()
        await act(() => new Promise((resolve) => setTimeout(resolve, 900)))
        expect(screen.queryByRole('button', { name: 'terminar' })).toBeNull()
    })

    it('no se abre con la versión actual guardada', async () => {
        api.get.mockResolvedValue({ data: { data: { tours: { comanda: COMANDA_TOUR_VERSION } } } })
        renderProbe()
        await act(() => new Promise((resolve) => setTimeout(resolve, 900)))
        expect(screen.getByText('cerrado')).toBeInTheDocument()
    })

    it('guarda la versión actual al terminar', async () => {
        api.get.mockResolvedValue({ data: { data: { tours: { comanda: null } } } })
        api.put.mockResolvedValue({ data: {} })
        renderProbe()
        await userEvent.click(await screen.findByRole('button', { name: 'terminar' }))
        expect(screen.getByText('cerrado')).toBeInTheDocument()
        expect(api.put).toHaveBeenCalledWith(
            '/account/tours/comanda',
            { version: COMANDA_TOUR_VERSION },
            { withCredentials: true },
        )
    })

    it('si el guardado falla reintenta y, sin éxito, vuelve en la siguiente visita', async () => {
        api.get.mockResolvedValue({ data: { data: { tours: { comanda: null } } } })
        api.put.mockRejectedValue(new Error('network'))
        const first = renderProbe()
        await userEvent.click(await screen.findByRole('button', { name: 'terminar' }))
        // Primer intento + reintentos a 1.5 s y 5 s.
        await waitFor(() => expect(api.put).toHaveBeenCalledTimes(3), { timeout: 8_000 })
        // En esta visita sigue cerrado.
        await act(() => new Promise((resolve) => setTimeout(resolve, 900)))
        expect(screen.getByText('cerrado')).toBeInTheDocument()
        first.unmount()
        // Siguiente visita: vuelve a aparecer.
        renderProbe()
        await screen.findByRole('button', { name: 'terminar' }, { timeout: 2_000 })
    }, 15_000)
})
