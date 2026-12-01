import type { ComponentProps, ReactNode } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CustomerStep } from '@/app/(protected)/dashboard/features/orders/NewRestaurantOrderDrawer'
import {
    isInteractiveTarget,
    isPlainEnter,
} from '@/app/(protected)/dashboard/features/orders/keyboard'

// "Datos del cliente" con teclado: Enter crea el pedido (con las mismas reglas que el botón).

function renderStep(overrides: Partial<ComponentProps<typeof CustomerStep>> = {}) {
    const onSubmit = vi.fn()
    const client = new QueryClient()
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
    )
    render(
        <CustomerStep
            customerName=""
            customerPhone=""
            notes=""
            phoneValid
            error={null}
            priceChange={null}
            isSubmitting={false}
            onNameChange={vi.fn()}
            onPhoneChange={vi.fn()}
            onNotesChange={vi.fn()}
            onBack={vi.fn()}
            onSubmit={onSubmit}
            onCancelPriceChange={vi.fn()}
            onContinueAfterPriceChange={vi.fn()}
            {...overrides}
        />,
        { wrapper },
    )
    return onSubmit
}

function pressEnter(target: EventTarget = document.body, init: KeyboardEventInit = {}) {
    act(() => {
        target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, ...init }))
    })
}

afterEach(() => vi.restoreAllMocks())

describe('Datos del cliente: Enter crea el pedido', () => {
    it('Enter (sin un campo enfocado) crea el pedido una sola vez', () => {
        const onSubmit = renderStep()
        pressEnter()
        expect(onSubmit).toHaveBeenCalledTimes(1)
    })

    it('mantener Enter presionado no crea pedidos de más', () => {
        const onSubmit = renderStep()
        pressEnter(document.body, { repeat: true })
        expect(onSubmit).not.toHaveBeenCalled()
    })

    it('en las notas Enter crea el pedido y Shift+Enter agrega una línea', () => {
        const onSubmit = renderStep()
        const notes = screen.getByPlaceholderText('Ej. Sin cebolla')
        fireEvent.keyDown(notes, { key: 'Enter', shiftKey: true })
        expect(onSubmit).not.toHaveBeenCalled()
        fireEvent.keyDown(notes, { key: 'Enter' })
        expect(onSubmit).toHaveBeenCalledTimes(1)
    })

    it('el botón "Crear orden" sigue funcionando', () => {
        const onSubmit = renderStep()
        fireEvent.click(screen.getByRole('button', { name: /crear orden/i }))
        expect(onSubmit).toHaveBeenCalledTimes(1)
    })

    it('no crea el pedido si los datos no son válidos', () => {
        const onSubmit = renderStep({ customerName: 'Juan<script>', phoneValid: false })
        pressEnter()
        expect(onSubmit).not.toHaveBeenCalled()
        expect(screen.getByRole('button', { name: /crear orden/i })).toBeDisabled()
    })

    it('con un cambio de precio pendiente hay que elegir a mano', () => {
        const onSubmit = renderStep({
            priceChange: { expectedSubtotal: 100, currentSubtotal: 120, difference: 20 },
        })
        pressEnter()
        expect(onSubmit).not.toHaveBeenCalled()
    })

    it('mientras se crea no vuelve a enviarse', () => {
        const onSubmit = renderStep({ isSubmitting: true })
        pressEnter()
        expect(onSubmit).not.toHaveBeenCalled()
    })

    it('enfoca el nombre cuando hay teclado', () => {
        renderStep({ autoFocusName: true })
        expect(screen.getByPlaceholderText('Ej. Jorge Pérez')).toHaveFocus()
    })
})

describe('reglas de teclado compartidas', () => {
    it('solo un Enter limpio es atajo', () => {
        const enter = (init: KeyboardEventInit = {}) =>
            new KeyboardEvent('keydown', { key: 'Enter', ...init })
        expect(isPlainEnter(enter())).toBe(true)
        expect(isPlainEnter(enter({ repeat: true }))).toBe(false)
        expect(isPlainEnter(enter({ shiftKey: true }))).toBe(false)
        expect(isPlainEnter(enter({ ctrlKey: true }))).toBe(false)
        expect(isPlainEnter(new KeyboardEvent('keydown', { key: 'a' }))).toBe(false)
    })

    it('los campos y botones conservan su propio Enter', () => {
        for (const tag of ['input', 'textarea', 'select', 'button']) {
            expect(isInteractiveTarget(document.createElement(tag))).toBe(true)
        }
        expect(isInteractiveTarget(document.body)).toBe(false)
        expect(isInteractiveTarget(document.createElement('div'))).toBe(false)
    })
})
