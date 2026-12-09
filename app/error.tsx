'use client'

import posthog from 'posthog-js'
import { useEffect } from 'react'
import { PediloErrorScreen } from './components/PediloErrorScreen'

export default function ErrorBoundary({
    error,
    retry,
}: {
    error: Error & { digest?: string }
    /** Vuelve a pedir los datos y a pintar la página (preferido sobre `reset`). */
    retry: () => void
}) {
    useEffect(() => {
        posthog.captureException(error)
    }, [error])

    return <PediloErrorScreen reset={retry} />
}
