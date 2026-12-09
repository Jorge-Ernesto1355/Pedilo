'use client'

import posthog from 'posthog-js'
import { useEffect } from 'react'
import { PediloErrorScreen } from '@/app/components/PediloErrorScreen'

/**
 * Error inesperado en una página del dashboard: la barra de navegación sigue a la vista y la
 * pantalla muestra la escena de la sección que se quería abrir.
 */
export default function DashboardError({
    error,
    retry,
}: {
    error: Error & { digest?: string }
    retry: () => void
}) {
    useEffect(() => {
        posthog.captureException(error)
    }, [error])

    return <PediloErrorScreen reset={retry} />
}
