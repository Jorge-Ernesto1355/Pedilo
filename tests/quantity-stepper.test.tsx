import { act, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { QuantityStepper } from '@/app/components/ui/QuantityStepper'

function Harness({
    initial = 1,
    max,
    min,
    hold = true,
}: {
    initial?: number
    max?: number
    min?: number
    hold?: boolean
}) {
    const [value, setValue] = useState(initial)
    return (
        <QuantityStepper
            value={value}
            min={min}
            max={max}
            holdToRepeat={hold}
            onDecrement={() => setValue((v) => v - 1)}
            onIncrement={() => setValue((v) => v + 1)}
            decrementLabel="menos"
            incrementLabel="mas"
            valueTestId="v"
        />
    )
}
const v = () => Number(screen.getByTestId('v').textContent)
const press = (label: string) => fireEvent.pointerDown(screen.getByLabelText(label), { button: 0 })
const release = (label: string) => {
    fireEvent.pointerUp(screen.getByLabelText(label))
    fireEvent.click(screen.getByLabelText(label), { detail: 1 })
}
const tickBy = (ms: number, step = 10) => {
    for (let t = 0; t < ms; t += step)
        act(() => {
            vi.advanceTimersByTime(step)
        })
}

describe('QuantityStepper: mantener presionado', () => {
    beforeEach(() => vi.useFakeTimers())
    afterEach(() => vi.useRealTimers())
    it('un toque suma uno', () => {
        render(<Harness />)
        press('mas')
        tickBy(300)
        release('mas')
        expect(v()).toBe(2)
    })
    it('a los 400ms empieza a repetir y al soltar no suma de más', () => {
        render(<Harness />)
        press('mas')
        tickBy(390)
        expect(v()).toBe(1)
        tickBy(10)
        expect(v()).toBe(2)
        tickBy(1000)
        const held = v()
        expect(held).toBeGreaterThan(5)
        release('mas')
        expect(v()).toBe(held)
        tickBy(1000)
        expect(v()).toBe(held)
        fireEvent.click(screen.getByLabelText('mas'), { detail: 1 })
        expect(v()).toBe(held + 1)
    })
    it('se detiene en el máximo', () => {
        render(<Harness max={5} />)
        press('mas')
        tickBy(5000)
        expect(v()).toBe(5)
    })
    it('se detiene en el máximo aunque el padre no haya vuelto a renderizar', () => {
        render(<Harness max={5} />)
        press('mas')
        act(() => {
            vi.advanceTimersByTime(5000)
        })
        expect(v()).toBe(5)
    })
    it('sin mínimo, restar repitiendo se detiene en 1 y no quita la línea', () => {
        render(<Harness initial={8} />)
        press('menos')
        act(() => {
            vi.advanceTimersByTime(5000)
        })
        expect(v()).toBe(1)
    })
    it('respeta el mínimo al restar', () => {
        render(<Harness initial={8} min={3} />)
        press('menos')
        tickBy(5000)
        expect(v()).toBe(3)
    })
    it('un click de teclado después de mantener presionado sí cuenta', () => {
        render(<Harness />)
        press('mas')
        tickBy(500)
        fireEvent.pointerLeave(screen.getByLabelText('mas'))
        const n = v()
        fireEvent.click(screen.getByLabelText('mas'), { detail: 0 })
        expect(v()).toBe(n + 1)
    })
    it('salir del botón detiene la repetición', () => {
        render(<Harness />)
        press('mas')
        tickBy(500)
        fireEvent.pointerLeave(screen.getByLabelText('mas'))
        const n = v()
        tickBy(1000)
        expect(v()).toBe(n)
    })
    it('con holdToRepeat={false} no repite', () => {
        render(<Harness hold={false} />)
        press('mas')
        tickBy(2000)
        release('mas')
        expect(v()).toBe(2)
    })
})
