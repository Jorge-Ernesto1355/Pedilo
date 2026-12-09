import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { FormProvider } from 'react-hook-form'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useBusinessProfileForm } from '@/app/(protected)/create-menu/features/business-profile/useBusinessProfileForm'
import {
    CreateBusinessGuide,
    formatHours,
} from '@/app/(protected)/create-menu/features/onboarding/CreateBusinessGuide'

vi.mock('next/dynamic', () => ({
    default: () => () => <span data-testid="bot-avatar" />,
}))

function setup(overrides: Partial<Parameters<typeof CreateBusinessGuide>[0]> = {}) {
    const { result } = renderHook(() => useBusinessProfileForm())
    const props = {
        onCreate: vi.fn(),
        isCreating: false,
        createdName: null,
        onContinue: vi.fn(),
        ...overrides,
    }
    const view = render(
        <FormProvider {...result.current}>
            <CreateBusinessGuide {...props} />
        </FormProvider>,
    )
    return { form: result.current, props, view }
}

async function flush(ms = 0) {
    await act(async () => {
        vi.advanceTimersByTime(ms)
        // La validación del formulario (zod) se resuelve en varias vueltas de promesas.
        for (let tick = 0; tick < 10; tick += 1) await Promise.resolve()
    })
}

describe('guía para crear el negocio', () => {
    beforeEach(() => {
        vi.useFakeTimers()
        vi.stubGlobal(
            'matchMedia',
            vi.fn().mockReturnValue({
                matches: false,
                addEventListener: vi.fn(),
                removeEventListener: vi.fn(),
            }),
        )
    })
    afterEach(() => {
        vi.useRealTimers()
        vi.unstubAllGlobals()
    })

    it('da la bienvenida y explica qué datos pedirá', async () => {
        setup()
        await flush(600)
        expect(
            screen.getByRole('complementary', { name: 'Guía para crear tu negocio' }),
        ).toBeInTheDocument()
        expect(screen.getByText(/Soy tu guía en Pedilo/)).toBeInTheDocument()
        expect(
            screen.getByText(/nombre, enlace, ubicación \(opcional\) y horario/),
        ).toBeInTheDocument()
    })

    it('pregunta el nombre, lo escribe en el formulario y sugiere el enlace', async () => {
        const { form } = setup()
        await flush(600)
        fireEvent.click(screen.getByRole('button', { name: /Empezar/ }))
        fireEvent.change(screen.getByLabelText('Nombre del negocio'), {
            target: { value: 'Taquería El Güero' },
        })
        expect(form.getValues('businessName')).toBe('Taquería El Güero')
        expect(form.getValues('slug')).toBe('taqueria-el-guero')
        fireEvent.click(screen.getByRole('button', { name: /Siguiente/ }))
        await flush()
        expect(screen.getByText('Este será el enlace de tu menú')).toBeInTheDocument()
        expect(screen.getByLabelText('Enlace del negocio')).toHaveValue('taqueria-el-guero')
    })

    it('no avanza con un nombre inválido y muestra por qué', async () => {
        setup()
        await flush(600)
        fireEvent.click(screen.getByRole('button', { name: /Empezar/ }))
        fireEvent.change(screen.getByLabelText('Nombre del negocio'), { target: { value: 'Taco' } })
        fireEvent.click(screen.getByRole('button', { name: /Siguiente/ }))
        await flush()
        expect(screen.getByRole('alert')).toHaveTextContent('Usa al menos 5 caracteres.')
        expect(screen.getByLabelText('Nombre del negocio')).toBeInTheDocument()
    })

    it('no vuelve a preguntar lo que ya está en el formulario (un enlace propio incluido)', async () => {
        const { form } = setup()
        await flush(600)
        act(() => {
            form.setValue('businessName', 'Tacos Don Pepe', { shouldValidate: true })
            form.setValue('slug', 'pepe-tacos', { shouldValidate: true })
        })
        await flush()
        fireEvent.click(screen.getByRole('button', { name: /Empezar/ }))
        expect(screen.getByText('¿Dónde está tu negocio?')).toBeInTheDocument()
    })

    it('resume los datos, deja corregirlos y crea con el mismo formulario', async () => {
        const { form, props } = setup()
        await flush(600)
        act(() => {
            form.setValue('businessName', 'Tacos Don Pepe', { shouldValidate: true })
            form.setValue('slug', 'pepe-tacos', { shouldValidate: true })
        })
        await flush()
        fireEvent.click(screen.getByRole('button', { name: /Empezar/ }))
        fireEvent.click(screen.getByRole('button', { name: 'Omitir' }))
        fireEvent.click(screen.getByRole('button', { name: /Sí, es correcto/ }))
        await flush()
        expect(screen.getByText('Revisa que todo esté bien')).toBeInTheDocument()
        expect(screen.getByText('/pepe-tacos')).toBeInTheDocument()
        expect(screen.getByText('Sin agregar (opcional)')).toBeInTheDocument()

        fireEvent.click(screen.getByRole('button', { name: 'Corregir nombre' }))
        fireEvent.change(screen.getByLabelText('Nombre del negocio'), {
            target: { value: 'Tacos Don Pepe Centro' },
        })
        fireEvent.click(screen.getByRole('button', { name: /Siguiente/ }))
        await flush()
        expect(screen.getByText('Tacos Don Pepe Centro')).toBeInTheDocument()

        fireEvent.click(screen.getByRole('button', { name: /Crear mi negocio/ }))
        expect(props.onCreate).toHaveBeenCalledOnce()
    })

    it('si el servidor rechaza el enlace, vuelve a esa pregunta con el motivo', async () => {
        const { form, view, props } = setup()
        await flush(600)
        act(() => {
            form.setValue('businessName', 'Tacos Don Pepe', { shouldValidate: true })
            form.setValue('slug', 'tacos-don-pepe', { shouldValidate: true })
        })
        await act(async () => {
            await form.handleSubmit(() => undefined)()
        })
        act(() =>
            form.setError('slug', { type: 'server', message: 'Esa URL ya la usa otro negocio.' }),
        )
        view.rerender(
            <FormProvider {...form}>
                <CreateBusinessGuide {...props} />
            </FormProvider>,
        )
        await flush()
        expect(screen.getByText('Este será el enlace de tu menú')).toBeInTheDocument()
        expect(screen.getByRole('alert')).toHaveTextContent('Esa URL ya la usa otro negocio.')
    })

    it('confirma la creación y pasa sola a los primeros pasos', async () => {
        const { props } = setup({ createdName: 'Tacos Don Pepe' })
        await flush(600)
        expect(screen.getByRole('status')).toHaveTextContent('«Tacos Don Pepe» ya está en Pedilo')
        expect(props.onContinue).not.toHaveBeenCalled()
        await flush(3500)
        expect(props.onContinue).toHaveBeenCalledOnce()
    })
})

describe('formatHours', () => {
    const day = (key: string, label: string, enabled = true) => ({ key, label, enabled }) as never
    it('resume días seguidos y sueltos', () => {
        const base = { openTime: '09:00', closeTime: '19:00' }
        expect(
            formatHours({
                ...base,
                days: [
                    day('mon', 'Lun'),
                    day('tue', 'Mar'),
                    day('wed', 'Mié'),
                    day('sun', 'Dom', false),
                ],
            }),
        ).toBe('Lun a Mié, de 09:00 a 19:00')
        expect(formatHours({ ...base, days: [day('mon', 'Lun'), day('fri', 'Vie')] })).toBe(
            'Lun, Vie, de 09:00 a 19:00',
        )
    })
})
