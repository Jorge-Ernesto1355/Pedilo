import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { loadMap } from '@/app/(protected)/create-menu/features/maps/loadMap'

describe('loadMap', () => {
    it('devuelve el mapa cuando la descarga funciona', async () => {
        const Map = () => <p>mapa</p>
        const Loaded = await loadMap(async () => Map)
        expect(Loaded).toBe(Map)
    })

    it('si la descarga falla (incluso con un Event, no un Error), muestra el aviso en su lugar', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
        const Loaded = await loadMap(() => Promise.reject(new Event('error')), 'h-[360px]')
        render(<Loaded />)

        const notice = screen.getByRole('status')
        expect(notice).toHaveTextContent('No se pudo cargar el mapa')
        expect(notice.className).toContain('h-[360px]')
        expect(warn).toHaveBeenCalled()
    })
})
