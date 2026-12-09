import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ProgressiveImage } from '@/app/(protected)/create-menu/features/business-profile/ProgressiveImage'
import { useImageAvailable } from '@/app/components/ui/useImageAvailable'

describe('imagen que ya no existe', () => {
    afterEach(() => vi.unstubAllGlobals())

    it('ProgressiveImage muestra el respaldo en vez del texto alternativo', () => {
        render(
            <ProgressiveImage
                src="https://cdn.example.com/borrada.png"
                alt="Logo de Koi Ni"
                fallback={<span>sin logo</span>}
            />,
        )
        fireEvent.error(screen.getByAltText('Logo de Koi Ni'))
        expect(screen.queryByAltText('Logo de Koi Ni')).toBeNull()
        expect(screen.getByText('sin logo')).toBeTruthy()
    })

    it('al cambiar a otra URL lo vuelve a intentar', () => {
        const { rerender } = render(
            <ProgressiveImage src="https://cdn.example.com/a.png" alt="Logo" fallback="sin logo" />,
        )
        fireEvent.error(screen.getByAltText('Logo'))
        rerender(
            <ProgressiveImage src="https://cdn.example.com/b.png" alt="Logo" fallback="sin logo" />,
        )
        expect(screen.getByAltText('Logo')).toBeTruthy()
    })

    it('useImageAvailable se vuelve false cuando la imagen falla', () => {
        const probes: Array<{ onerror: (() => void) | null; src: string }> = []
        vi.stubGlobal(
            'Image',
            class {
                onerror: (() => void) | null = null
                src = ''
                constructor() {
                    probes.push(this)
                }
            },
        )
        const { result } = renderHook(() => useImageAvailable('https://cdn.example.com/x.png'))
        expect(result.current).toBe(true)
        act(() => probes[0]!.onerror?.())
        expect(result.current).toBe(false)
    })

    it('useImageAvailable es false sin URL', () => {
        const { result } = renderHook(() => useImageAvailable(null))
        expect(result.current).toBe(false)
    })
})
