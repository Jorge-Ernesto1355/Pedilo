import { fireEvent, render, screen } from '@testing-library/react'
import { FormProvider } from 'react-hook-form'
import { describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { BusinessProfileForm } from '@/app/(protected)/create-menu/features/business-profile/BusinessProfileForm'
import { useBusinessProfileForm } from '@/app/(protected)/create-menu/features/business-profile/useBusinessProfileForm'

vi.mock('@/app/(protected)/create-menu/features/business-location/useNominatimSearch', () => ({
    useNominatimSearch: () => ({ setQuery: vi.fn(), results: [], status: 'idle' }),
}))

function renderForm(isCreating: boolean, slug = '', slugChangesLeft?: number) {
    const { result } = renderHook(() => useBusinessProfileForm())
    if (slug)
        result.current.reset({
            ...result.current.getValues(),
            businessName: 'Tacos Don Pepe',
            slug,
        })
    render(
        <FormProvider {...result.current}>
            <BusinessProfileForm
                logoPreview={null}
                logoBlurPreview={null}
                coverPreview={null}
                coverBlurPreview={null}
                coordinates={null}
                onLogoSelect={vi.fn()}
                onCoverSelect={vi.fn()}
                onOpenLocationPicker={vi.fn()}
                onLocationSelect={vi.fn()}
                onSubmit={vi.fn()}
                isSaving={false}
                isCreating={isCreating}
                isLoading={false}
                savedSlug={slug || undefined}
                slugChangesLeft={slugChangesLeft}
                saveState="idle"
            />
        </FormProvider>,
    )
    return {
        name: screen.getByLabelText(/nombre/i) as HTMLInputElement,
        slug: document.getElementById('slug') as HTMLInputElement,
    }
}

describe('URL sugerida al crear el negocio', () => {
    it('sigue al nombre mientras la persona no la escribe', () => {
        const { name, slug } = renderForm(true)
        expect(slug.value).toBe('')
        fireEvent.change(name, { target: { value: 'Taquería El Güero' } })
        expect(slug.value).toBe('taqueria-el-guero')
    })

    it('deja de seguirlo cuando la persona escribe su propia URL', () => {
        const { name, slug } = renderForm(true)
        fireEvent.change(slug, { target: { value: 'El Guero MX' } })
        expect(slug.value).toBe('el-guero-mx')
        fireEvent.change(name, { target: { value: 'Otro nombre' } })
        expect(slug.value).toBe('el-guero-mx')
    })

    it('al editar un negocio, cambiar el nombre no cambia su URL', () => {
        const { name, slug } = renderForm(false, 'tacos-don-pepe')
        fireEvent.change(name, { target: { value: 'Tacos Don Pepe Centro' } })
        expect(slug.value).toBe('tacos-don-pepe')
    })
})

describe('cambios de URL restantes', () => {
    it('dice cuántos cambios quedan y avisa al gastar uno', () => {
        const { slug } = renderForm(false, 'tacos-don-pepe', 2)
        expect(screen.getByText('Puedes cambiarla 2 veces más.')).toBeTruthy()
        fireEvent.change(slug, { target: { value: 'tacos-pepe' } })
        expect(screen.getByText(/Al guardar usarás 1 de tus 2 cambios restantes/)).toBeTruthy()
    })

    it('avisa que el último cambio es definitivo', () => {
        const { slug } = renderForm(false, 'tacos-don-pepe', 1)
        fireEvent.change(slug, { target: { value: 'tacos-pepe' } })
        expect(screen.getByText(/después ya no podrás cambiarla/)).toBeTruthy()
    })

    it('sin cambios restantes, la URL queda bloqueada', () => {
        const { slug } = renderForm(false, 'tacos-don-pepe', 0)
        expect(slug.readOnly).toBe(true)
        expect(screen.getByText(/Ya usaste tus 3 cambios de URL/)).toBeTruthy()
    })

    it('al crear el negocio no se habla de cambios', () => {
        renderForm(true, '', 3)
        expect(screen.queryByText(/veces más/)).toBeNull()
    })
})
