import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type {
    BusinessSetup,
    SetupStepStatus,
} from '@/app/(protected)/dashboard/features/setup/setupApi'

const state = vi.hoisted(() => ({
    setup: undefined as unknown,
    mutateAsync: vi.fn(),
    push: vi.fn(),
    refresh: vi.fn(),
}))

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: state.push }) }))
vi.mock('next/dynamic', () => ({ default: () => () => <span data-testid="bot-avatar" /> }))
vi.mock('@/app/(protected)/dashboard/features/setup/useBusinessSetup', () => ({
    useBusinessSetup: () => ({ data: state.setup, isError: false, refetch: vi.fn() }),
    useRefreshBusinessSetup: () => state.refresh,
    useUpdateSetupStep: () => ({ mutateAsync: state.mutateAsync, isPending: false }),
}))
vi.mock('@/app/(protected)/create-menu/features/business-profile/useCurrentBusiness', () => ({
    useCurrentBusiness: () => ({
        data: { id: 'biz-1', name: 'Tacos Don Pepe', slug: 'tacos-don-pepe', qrCodeToken: 'qr' },
        isError: false,
        refetch: vi.fn(),
    }),
}))
// Cada paso se prueba por lo que la pantalla decide (cuál mostrar y qué pasa al terminarlo).
vi.mock('@/app/(protected)/dashboard/features/setup/WhatsappSetupStep', () => ({
    WhatsappSetupStep: ({ onSaved, onContinue }: { onSaved: () => void; onContinue: () => void }) => (
        <>
            <button onClick={onSaved}>guardar-whatsapp</button>
            <button onClick={onContinue}>paso-whatsapp</button>
        </>
    ),
}))
vi.mock('@/app/(protected)/dashboard/features/setup/MenuSetupStep', () => ({
    MenuSetupStep: ({ onContinue }: { onContinue: () => void }) => (
        <button onClick={onContinue}>paso-menu</button>
    ),
}))
vi.mock('@/app/(protected)/dashboard/features/setup/ReviewSetupStep', () => ({
    ReviewSetupStep: ({ onReviewed, onSkip }: { onReviewed: () => void; onSkip: () => void }) => (
        <>
            <button onClick={onReviewed}>revisado</button>
            <button onClick={onSkip}>omitir-revision</button>
        </>
    ),
}))
vi.mock('@/app/(protected)/dashboard/features/setup/ShareSetupStep', () => ({
    ShareSetupStep: ({ onFinish }: { onFinish: () => void }) => (
        <button onClick={onFinish}>paso-compartir</button>
    ),
}))

import {
    SetupGuideScreen,
    stepAfter,
} from '@/app/(protected)/dashboard/features/setup/SetupGuideScreen'
import { SetupProgressCard } from '@/app/(protected)/dashboard/features/setup/SetupProgressCard'

function setupWith(
    statuses: [SetupStepStatus, SetupStepStatus, SetupStepStatus, SetupStepStatus],
    productCount = 0,
): BusinessSetup {
    const ids = ['whatsapp', 'menu', 'review', 'share'] as const
    const steps = ids.map((id, index) => ({ id, status: statuses[index]!, optional: index > 1 }))
    const nextStep = steps.find((step) => step.status === 'pending')?.id ?? null
    return { steps, nextStep, completed: nextStep === null, productCount }
}

describe('primeros pasos', () => {
    beforeEach(() => {
        state.mutateAsync.mockReset().mockResolvedValue(undefined)
        state.push.mockReset()
    })

    it('negocio recién creado: da la bienvenida y empieza por WhatsApp', () => {
        state.setup = setupWith(['pending', 'pending', 'pending', 'pending'])
        render(<SetupGuideScreen isNewBusiness />)
        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
            '¡«Tacos Don Pepe» ya está en Pedilo!',
        )
        expect(screen.getByText('paso-whatsapp')).toBeInTheDocument()
        expect(screen.getByText(/0 de 4/)).toBeInTheDocument()
    })

    it('con WhatsApp listo continúa con el menú; con menú, con la revisión', () => {
        state.setup = setupWith(['done', 'pending', 'pending', 'pending'])
        const { unmount } = render(<SetupGuideScreen isNewBusiness={false} />)
        expect(screen.getByText('paso-menu')).toBeInTheDocument()
        unmount()
        state.setup = setupWith(['done', 'done', 'pending', 'pending'], 3)
        render(<SetupGuideScreen isNewBusiness={false} />)
        expect(screen.getByText('revisado')).toBeInTheDocument()
    })

    it('al terminar un paso pasa al siguiente pendiente sin esperar al servidor', () => {
        state.setup = setupWith(['pending', 'pending', 'pending', 'pending'])
        render(<SetupGuideScreen isNewBusiness={false} />)
        fireEvent.click(screen.getByText('paso-whatsapp'))
        expect(screen.getByText('paso-menu')).toBeInTheDocument()
    })

    it('al guardar el WhatsApp se queda en el paso hasta que pasa solo al siguiente', () => {
        state.setup = setupWith(['pending', 'done', 'pending', 'pending'], 3)
        const { rerender } = render(<SetupGuideScreen isNewBusiness={false} />)
        fireEvent.click(screen.getByText('guardar-whatsapp'))
        expect(state.refresh).toHaveBeenCalled()
        // El avance llega del servidor con WhatsApp listo: no salta sin mostrar la confirmación.
        state.setup = setupWith(['done', 'done', 'pending', 'pending'], 3)
        rerender(<SetupGuideScreen isNewBusiness={false} />)
        expect(screen.getByText('paso-whatsapp')).toBeInTheDocument()
        fireEvent.click(screen.getByText('paso-whatsapp'))
        expect(screen.getByText('revisado')).toBeInTheDocument()
    })

    it('se puede omitir la revisión (opcional) y se guarda', async () => {
        state.setup = setupWith(['done', 'done', 'pending', 'pending'], 2)
        render(<SetupGuideScreen isNewBusiness={false} />)
        fireEvent.click(screen.getByText('omitir-revision'))
        await waitFor(() => expect(screen.getByText('paso-compartir')).toBeInTheDocument())
        expect(state.mutateAsync).toHaveBeenCalledWith({ step: 'review', status: 'skipped' })
    })

    it('al compartir se marca como hecho y lleva al panel', async () => {
        state.setup = setupWith(['done', 'done', 'done', 'pending'], 2)
        render(<SetupGuideScreen isNewBusiness={false} />)
        fireEvent.click(screen.getByText('paso-compartir'))
        await waitFor(() => expect(state.push).toHaveBeenCalledWith('/dashboard'))
        expect(state.mutateAsync).toHaveBeenCalledWith({ step: 'share', status: 'done' })
    })

    it('se puede ir a cualquier paso desde la lista', () => {
        state.setup = setupWith(['done', 'pending', 'pending', 'pending'])
        render(<SetupGuideScreen isNewBusiness={false} />)
        fireEvent.click(screen.getByRole('button', { name: /Conecta tu WhatsApp/ }))
        expect(screen.getByText('paso-whatsapp')).toBeInTheDocument()
    })

    it('todo listo: lo dice y deja el enlace a la mano', () => {
        state.setup = setupWith(['done', 'done', 'skipped', 'done'], 5)
        render(<SetupGuideScreen isNewBusiness={false} />)
        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
            'Tu negocio está listo para vender',
        )
        expect(screen.getByText('paso-compartir')).toBeInTheDocument()
        expect(screen.queryByText('Hacer esto después')).toBeNull()
    })

    it('stepAfter salta lo ya hecho y vuelve a lo que quedó pendiente antes', () => {
        expect(stepAfter(setupWith(['pending', 'done', 'pending', 'pending']), 'whatsapp')).toBe(
            'review',
        )
        expect(stepAfter(setupWith(['pending', 'done', 'done', 'done']), 'share')).toBe('whatsapp')
        expect(stepAfter(setupWith(['done', 'done', 'done', 'done']), 'share')).toBe('share')
    })
})

describe('tarjeta de configuración en el dashboard', () => {
    it('dice qué falta y lleva a la guía', () => {
        state.setup = setupWith(['done', 'pending', 'pending', 'pending'])
        render(<SetupProgressCard />)
        expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(
            'Agrega tus productos: puedes escanear tu menú con una foto',
        )
        expect(screen.getByText(/1 de 4/)).toBeInTheDocument()
        expect(screen.getByRole('link', { name: /Continuar/ })).toHaveAttribute(
            'href',
            '/dashboard/primeros-pasos',
        )
    })

    it('desaparece cuando ya terminó', () => {
        state.setup = setupWith(['done', 'done', 'skipped', 'done'])
        const { container } = render(<SetupProgressCard />)
        expect(container).toBeEmptyDOMElement()
    })
})
