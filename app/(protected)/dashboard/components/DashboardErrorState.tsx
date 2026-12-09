'use client'

import { ServiceErrorState } from '@/app/components/service-error/ServiceErrorState'

type DashboardErrorStateProps = {
    /** Pantalla de la sección (`orders`, `inventory`…): define la escena y el texto base. */
    screen: string
    title?: string
    description?: string
    onRetry: () => unknown
}

/**
 * Una sección del dashboard que no logró cargar (ya tras sus reintentos automáticos), con la
 * escena animada de esa sección. Sigue intentando sola en segundo plano.
 */
export function DashboardErrorState({ screen, title, description, onRetry }: DashboardErrorStateProps) {
    return (
        <ServiceErrorState
            screen={screen}
            title={title}
            description={description}
            onRetry={onRetry}
            autoRetry
        />
    )
}
