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
})
