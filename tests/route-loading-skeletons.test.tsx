import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const nav = vi.hoisted(() => ({ pathname: '/', search: '' }))
const connectivity = vi.hoisted(() => ({ online: true }))

vi.mock('next/navigation', () => ({
    usePathname: () => nav.pathname,
    useSearchParams: () => new URLSearchParams(nav.search),
}))
vi.mock('@/src/lib/offline/useConnectivity', () => ({
    useConnectivity: () => ({ online: connectivity.online, offlineSince: null }),
}))

import AppRouteLoading from '@/app/AppRouteLoading'
import { DashboardRouteLoading } from '@/app/(protected)/dashboard/components/DashboardRouteLoading'

/** Etiquetas de los skeletons de página visibles (el de la barra de navegación no cuenta). */
function pageSkeleton() {
    return screen
        .getAllByRole('main', { busy: true })
        .map((element) => element.getAttribute('aria-label'))
}

function go(pathname: string, search = '') {
    nav.pathname = pathname
    nav.search = search
}

beforeEach(() => {
    go('/')
    connectivity.online = true
})

describe('DashboardRouteLoading', () => {
    it.each([
        ['/dashboard/inventory', 'Cargando inventario'],
        ['/dashboard/tables', 'Cargando mesas'],
        ['/dashboard/tables/mesa-1', 'Cargando mesa'],
        ['/dashboard', 'Cargando el resumen del negocio'],
    ])('%s muestra su propio skeleton', (pathname, label) => {
        go(pathname)
        render(<DashboardRouteLoading />)
        expect(pageSkeleton()).toEqual([label])
    })

    it('Pedidos sin vista abre el de la comanda, no el del historial', () => {
        go('/dashboard/orders')
        render(<DashboardRouteLoading />)
        expect(pageSkeleton()).toEqual(['Cargando cocina'])
    })

    it('Pedidos con ?vista=historial abre el del historial', () => {
        go('/dashboard/orders', 'vista=historial')
        render(<DashboardRouteLoading />)
        expect(pageSkeleton()).toEqual(['Cargando pedidos'])
    })

    it('sin conexión, el historial cae en la comanda (igual que la página)', () => {
        go('/dashboard/orders', 'vista=historial')
        connectivity.online = false
        render(<DashboardRouteLoading />)
        expect(pageSkeleton()).toEqual(['Cargando cocina'])
    })
})

describe('AppRouteLoading', () => {
    it('el login muestra el skeleton del login', () => {
        go('/auth/login')
        render(<AppRouteLoading />)
        expect(pageSkeleton()).toEqual(['Cargando inicio de sesión'])
    })

    it('el resto de /auth sigue con el de autenticación', () => {
        go('/auth/forgot-password')
        render(<AppRouteLoading />)
        expect(pageSkeleton()).toEqual(['Cargando autenticación'])
    })
})
