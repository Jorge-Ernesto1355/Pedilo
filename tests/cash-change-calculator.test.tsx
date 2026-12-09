import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
    CASH_CHANGE_DEBOUNCE_MS,
    CashChangeCalculator,
    sanitizeCashInput,
} from '@/app/(protected)/dashboard/features/tables/CashChangeCalculator'

// Cerrar cuenta: "Dinero recibido" calcula el cambio solo al dejar de escribir o con "Calcular".

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

const input = () => screen.getByLabelText('Dinero recibido')
const button = () => screen.getByTestId('cash-calculate')
const result = () => screen.queryByTestId('cash-change-result')

describe('dinero recibido', () => {
    it('solo acepta números con hasta 2 decimales', () => {
        expect(sanitizeCashInput('$1,2a0.555')).toBe('1.20')
        expect(sanitizeCashInput('500')).toBe('500')
        expect(sanitizeCashInput('12.3.4')).toBe('12.34')
        expect(sanitizeCashInput('abc')).toBe('')
    })

    it('calcula el cambio solo tras la pausa y el botón hace su animación', () => {
        render(<CashChangeCalculator total={235.5} />)
        fireEvent.change(input(), { target: { value: '5' } })
        fireEvent.change(input(), { target: { value: '50x0' } })
        expect(input()).toHaveValue('500')

        act(() => vi.advanceTimersByTime(CASH_CHANGE_DEBOUNCE_MS - 1))
        expect(result()).toBeNull()
        expect(button()).toHaveAttribute('data-pulse', '0')

        act(() => vi.advanceTimersByTime(1))
        expect(result()).toHaveAttribute('data-kind', 'change')
        expect(result()).toHaveTextContent('Cambio a entregar$264.50')
        expect(button()).toHaveAttribute('data-pulse', '1')
        expect(button()).toHaveClass('pedilo-calc-pulse')
    })

    it('"Calcular" da el resultado al momento, sin animación ni segundo cálculo', () => {
        render(<CashChangeCalculator total={100} />)
        expect(button()).toBeDisabled()
        fireEvent.change(input(), { target: { value: '80' } })
        fireEvent.click(button())

        expect(result()).toHaveAttribute('data-kind', 'missing')
        expect(result()).toHaveTextContent('Faltan$20.00')
        act(() => vi.advanceTimersByTime(CASH_CHANGE_DEBOUNCE_MS * 2))
        expect(button()).toHaveAttribute('data-pulse', '0')
    })

    it('al volver a escribir oculta el resultado viejo; Enter calcula y el pago exacto lo dice', () => {
        render(<CashChangeCalculator total={100} />)
        fireEvent.change(input(), { target: { value: '200' } })
        fireEvent.click(button())
        expect(result()).toBeInTheDocument()

        fireEvent.change(input(), { target: { value: '100' } })
        expect(result()).toBeNull()
        fireEvent.keyDown(input(), { key: 'Enter' })
        expect(result()).toHaveTextContent('Pago exacto, sin cambio$0.00')
    })
})
