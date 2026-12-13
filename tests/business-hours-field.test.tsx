import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FormProvider, useForm } from 'react-hook-form'
import { describe, expect, it } from 'vitest'
import { BusinessHoursField } from '@/app/(protected)/create-menu/features/business-profile/BusinessHoursField'
import { defaultBusinessProfileValues } from '@/app/(protected)/create-menu/features/business-profile/useBusinessProfileForm'
import type { BusinessProfileValues } from '@/app/(protected)/create-menu/features/business-profile/businessProfile.schema'

function Harness() {
    const form = useForm<BusinessProfileValues>({ defaultValues: defaultBusinessProfileValues })
    return (
        <FormProvider {...form}>
            <BusinessHoursField />
        </FormProvider>
    )
}

describe('BusinessHoursField', () => {
    it('muestra los días como chips con su estado', () => {
        render(<Harness />)
        expect(screen.getByRole('group', { name: 'Días abiertos' })).toBeInTheDocument()
        const days = screen.getAllByRole('checkbox')
        expect(days.map((day) => day.textContent)).toEqual([
            'Lun',
            'Mar',
            'Mié',
            'Jue',
            'Vie',
            'Sáb',
            'Dom',
        ])
        expect(days.map((day) => day.getAttribute('aria-checked'))).toEqual([
            'true',
            'true',
            'true',
            'true',
            'true',
            'true',
            'false',
        ])
    })

    it('mantiene al menos un día elegido', async () => {
        const user = userEvent.setup()
        render(<Harness />)
        const days = screen.getAllByRole('checkbox')
        for (const day of days.slice(2, 6)) await user.click(day)

        await user.click(days[0])
        expect(days[0]).toHaveAttribute('aria-checked', 'false')
        expect(screen.queryByText('Selecciona al menos un día.')).not.toBeInTheDocument()

        await user.click(days[1])
        expect(days[1]).toHaveAttribute('aria-checked', 'true')
        expect(screen.getByRole('alert')).toHaveTextContent('Selecciona al menos un día.')

        await user.click(days[6])
        expect(days[6]).toHaveAttribute('aria-checked', 'true')
        expect(screen.queryByText('Selecciona al menos un día.')).not.toBeInTheDocument()
    })

    it('muestra apertura y cierre en formato de 12 horas', () => {
        render(<Harness />)
        const open = document.getElementById('open-time')!
        const close = document.getElementById('close-time')!
        for (const card of [open, close]) {
            const value = card.getAttribute('data-value')!
            const [hour, minute] = value.split(':').map(Number)
            const suffix = hour < 12 ? 'a. m.' : 'p. m.'
            expect(card).toHaveTextContent(
                `${hour % 12 || 12}:${String(minute).padStart(2, '0')}${suffix}`,
            )
        }
    })

    it('cambia la hora con el teclado en las ruedas', async () => {
        const user = userEvent.setup()
        render(<Harness />)
        await user.click(document.getElementById('close-time')!)
        const close = document.getElementById('close-time')!
        const before = close.getAttribute('data-value')!
        const [hour] = before.split(':').map(Number)

        const period = screen.getByRole('spinbutton', { name: 'Cierra: a. m. o p. m.' })
        period.focus()
        await user.keyboard(hour < 12 ? '{End}' : '{Home}')
        const flipped = (hour + 12) % 24
        expect(close).toHaveAttribute(
            'data-value',
            `${String(flipped).padStart(2, '0')}:${before.split(':')[1]}`,
        )

        const minutes = screen.getByRole('spinbutton', { name: 'Cierra: minutos' })
        minutes.focus()
        await user.keyboard('{Home}{ArrowDown}{ArrowDown}{ArrowDown}')
        expect(close.getAttribute('data-value')).toMatch(/:15$/)
    })

    it('los atajos llenan las dos horas', async () => {
        const user = userEvent.setup()
        render(<Harness />)
        await user.click(screen.getByRole('button', { name: 'Día · 9 a 6' }))
        expect(document.getElementById('open-time')).toHaveAttribute('data-value', '09:00')
        expect(document.getElementById('close-time')).toHaveAttribute('data-value', '18:00')
        expect(screen.getByText(/Abierto de/)).toHaveTextContent(
            'Abierto de 9:00 a. m. a 6:00 p. m. (9 horas)',
        )
    })
})
