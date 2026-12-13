import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import {
    ConnectionStatusIndicator,
    connectionStatusInfo,
} from '@/app/(protected)/dashboard/ConnectionStatusIndicator'
import { useOrderEventsStore } from '@/store/orderEventsStore'

describe('connectionStatusInfo', () => {
    it('tells each state apart instead of calling everything "Conectando"', () => {
        expect(connectionStatusInfo('connected').tone).toBe('green')
        expect(connectionStatusInfo('connecting').label).toBe('Conectando…')
        expect(connectionStatusInfo('reconnecting', { reconnectAttempts: 3 })).toMatchObject({
            tone: 'amber',
            label: 'Reconectando…',
            detail: 'Intento 3',
        })
        expect(connectionStatusInfo('disconnected')).toMatchObject({
            tone: 'gray',
            label: 'Sin tiempo real',
        })
    })

    it('shows the real reason when the connection fails for good', () => {
        const info = connectionStatusInfo('error', {
            lastError: 'No tienes acceso a las actualizaciones de este negocio.',
        })
        expect(info).toMatchObject({ tone: 'red', label: 'Sin conexión', canReload: true })
        expect(info.description).toContain('No tienes acceso')
    })
})

describe('ConnectionStatusIndicator', () => {
    beforeEach(() => {
        act(() =>
            useOrderEventsStore.setState({
                connectionStatus: 'connected',
                lastError: null,
                reconnectAttempts: 0,
                lastConnectedAt: null,
            }),
        )
    })

    it('opens on click (works on touch screens) and closes with Escape', () => {
        render(<ConnectionStatusIndicator />)
        const dot = screen.getByRole('button', { name: 'Conexión en tiempo real: En tiempo real' })
        expect(dot).toHaveAttribute('aria-expanded', 'false')

        fireEvent.click(dot)
        expect(dot).toHaveAttribute('aria-expanded', 'true')
        expect(screen.getByText(/aparecen solos/)).toBeInTheDocument()

        fireEvent.keyDown(document, { key: 'Escape' })
        expect(dot).toHaveAttribute('aria-expanded', 'false')
    })

    it('a click outside closes it', () => {
        render(
            <>
                <ConnectionStatusIndicator />
                <p>fuera</p>
            </>,
        )
        fireEvent.click(screen.getByRole('button', { name: /Conexión en tiempo real/ }))
        fireEvent.pointerDown(screen.getByText('fuera'))
        expect(screen.queryByText(/aparecen solos/)).toBeNull()
    })

    it('offers to reload when the connection is lost', () => {
        act(() => useOrderEventsStore.setState({ connectionStatus: 'error', lastError: null }))
        render(<ConnectionStatusIndicator />)
        fireEvent.click(
            screen.getByRole('button', { name: 'Conexión en tiempo real: Sin conexión' }),
        )
        expect(screen.getByRole('button', { name: 'Recargar' })).toBeInTheDocument()
    })

    it('renders the popup on top of the page, outside the nav bar layer', () => {
        render(
            <header className="relative z-50" data-testid="bar">
                <ConnectionStatusIndicator />
            </header>,
        )
        fireEvent.click(screen.getByRole('button', { name: /Conexión en tiempo real/ }))
        const panel = screen.getByText(/aparecen solos/).closest('[id]')!
        expect(screen.getByTestId('bar').contains(panel)).toBe(false)
        expect(panel.parentElement).toBe(document.body)
        expect(panel).toHaveClass('fixed', 'z-[9999]')

        // Un clic dentro del aviso no lo cierra.
        fireEvent.pointerDown(screen.getByText(/aparecen solos/))
        expect(screen.getByText(/aparecen solos/)).toBeInTheDocument()
    })

    it('stays open while the mouse moves from the dot into the popup', () => {
        render(<ConnectionStatusIndicator />)
        const dot = screen.getByRole('button', { name: /Conexión en tiempo real/ })
        fireEvent.mouseOver(dot)
        const panel = screen.getByText(/aparecen solos/)
        fireEvent.mouseOut(dot, { relatedTarget: panel })
        expect(screen.getByText(/aparecen solos/)).toBeInTheDocument()

        fireEvent.mouseOut(panel, { relatedTarget: document.body })
        expect(screen.queryByText(/aparecen solos/)).toBeNull()
    })
})
