'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ServiceErrorState } from './service-error/ServiceErrorState'
import { errorScreenForPath, unexpectedErrorScreen } from './service-error/errorScreens'

/**
 * Error boundary: muestra la escena de la sección que se quería abrir (pedidos, mesas,
 * inventario…) y, fuera de ellas o si se cayó toda la app, la del error inesperado.
 */
export function PediloErrorScreen({
    reset,
    fullPage = false,
}: {
    reset: () => void
    fullPage?: boolean
}) {
    const pathname = usePathname()
    // Pantalla completa = se cayó la app entera: siempre el error inesperado.
    const screen = fullPage ? unexpectedErrorScreen : errorScreenForPath(pathname)
    return (
        <main
            className={`grid place-items-center bg-[#F5F8FC] px-5 py-10 text-[#12234A] ${fullPage ? 'min-h-screen' : 'min-h-[70vh]'}`}
        >
            <ServiceErrorState
                screen={screen}
                headingLevel="h1"
                onRetry={reset}
                className="w-full max-w-4xl"
                secondaryAction={
                    <Link
                        href={pathname?.startsWith('/dashboard') ? '/dashboard' : '/'}
                        className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[#D7E1EF] px-4 py-2.5 text-sm font-bold text-[#2451C5] transition hover:border-[#B8C8E5] hover:bg-[#F5F8FC] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#1E40AF]/15"
                    >
                        {pathname?.startsWith('/dashboard') ? 'Ir al resumen' : 'Ir al inicio'}
                    </Link>
                }
            />
        </main>
    )
}
