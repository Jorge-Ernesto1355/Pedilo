import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({
    getMenus: vi.fn(),
    getMenu: vi.fn(),
    createMenu: vi.fn(),
}))

vi.mock('@/store/authStore', () => ({
    useAuthStore: (select: (state: unknown) => unknown) =>
        select({ user: { businessId: 'biz-1' } }),
}))
vi.mock('@/app/(protected)/create-menu/features/category-management/menuApi', () => api)
vi.mock('next/dynamic', () => ({
    default: () => (props: { menu: { name: string }; onClose: () => void }) => (
        <div role="dialog" aria-label="Escáner">
            Escaneando en «{props.menu.name}»<button onClick={props.onClose}>cerrar</button>
        </div>
    ),
}))

import { MenuSetupStep } from '@/app/(protected)/dashboard/features/setup/MenuSetupStep'

function renderStep(productCount = 0) {
    const onImported = vi.fn()
    const onContinue = vi.fn()
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
        <QueryClientProvider client={client}>
            <MenuSetupStep
                productCount={productCount}
                onImported={onImported}
                onContinue={onContinue}
            />
        </QueryClientProvider>,
    )
    return { onImported, onContinue }
}

describe('paso del menú', () => {
    beforeEach(() => {
        Object.values(api).forEach((mock) => mock.mockReset())
    })

    it('sin menús: crea «Menú principal» al escanear y abre el escáner ahí', async () => {
        api.getMenus.mockResolvedValue([])
        api.createMenu.mockResolvedValue({
            id: 'm-1',
            name: 'Menú principal',
            isActive: true,
            categories: [],
        })
        const { onImported } = renderStep()
        expect(await screen.findByText(/menú nuevo: «Menú principal»/)).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: /Escanear menú/ }))
        expect(await screen.findByRole('dialog')).toHaveTextContent(
            'Escaneando en «Menú principal»',
        )
        expect(api.createMenu).toHaveBeenCalledWith('biz-1', {
            name: 'Menú principal',
            description: '',
            categories: [],
        })
        fireEvent.click(screen.getByText('cerrar'))
        expect(onImported).toHaveBeenCalled()
    })

    it('con un menú: escanea en ese menú sin crear otro', async () => {
        api.getMenus.mockResolvedValue([
            { id: 'm-9', name: 'Comida', isActive: true, categories: [] },
        ])
        api.getMenu.mockResolvedValue({ id: 'm-9', name: 'Comida', isActive: true, categories: [] })
        renderStep()
        expect(await screen.findByText('Se guardarán en «Comida».')).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: /Escanear menú/ }))
        await waitFor(() => expect(screen.getByRole('dialog')).toHaveTextContent('«Comida»'))
        expect(api.createMenu).not.toHaveBeenCalled()
    })

    it('con productos ya guardados deja continuar', async () => {
        api.getMenus.mockResolvedValue([])
        const { onContinue } = renderStep(3)
        expect(screen.getByText('Ya tienes 3 productos en tu menú.')).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: /Continuar/ }))
        expect(onContinue).toHaveBeenCalled()
    })

    it('también ofrece agregarlos a mano', () => {
        api.getMenus.mockResolvedValue([])
        renderStep()
        expect(screen.getByRole('link', { name: 'Ir a mi menú' })).toHaveAttribute(
            'href',
            '/create-menu?guia=menu#menus-title',
        )
    })
})
