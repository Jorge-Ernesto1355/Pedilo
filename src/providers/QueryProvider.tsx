'use client'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'sileo'
import { useState } from 'react'
import { queryRetryDelay, shouldRetryQuery } from '@/src/lib/retry/retryPolicy'
import { startConnectivity } from '@/src/lib/offline/connectivity'

export default function QueryProvider({ children }: { children: React.ReactNode }) {
    const [queryClient] = useState(() => {
        // Sin internet las consultas se pausan (no gastan sus reintentos) y siguen solas al volver.
        if (typeof window !== 'undefined') startConnectivity()
        return new QueryClient({
            defaultOptions: {
                queries: {
                    staleTime: 5 * 60 * 1000,
                    gcTime: 30 * 60 * 1000,
                    refetchOnWindowFocus: false,
                    // Una falla pasajera se reintenta sola (1 s, 2 s, 4 s, 8 s) antes de mostrar
                    // el error; una que no mejora repitiendo (sesión, 404…) se muestra ya.
                    retry: shouldRetryQuery,
                    retryDelay: queryRetryDelay,
                },
            },
        })
    })

    return (
        <QueryClientProvider client={queryClient}>
            <Toaster
                position="top-right"
                theme="light"
                offset={{ top: '0.75rem', right: '0.75rem' }}
                options={{ fill: '#111827', roundness: 14 }}
            />
            {children}
        </QueryClientProvider>
    )
}
