'use client'

import { useState, type ComponentProps } from 'react'
import Link from 'next/link'

// Prefetch por intención: sin precargar al entrar en el viewport; al pasar el
// cursor, enfocar o tocar, la ruta vuelve al prefetch por defecto (hasta su loading.tsx).
export function IntentLink({
    onMouseEnter,
    onFocus,
    onTouchStart,
    ...props
}: Omit<ComponentProps<typeof Link>, 'prefetch'>) {
    const [intent, setIntent] = useState(false)

    return (
        <Link
            {...props}
            prefetch={intent ? null : false}
            onMouseEnter={(event) => {
                setIntent(true)
                onMouseEnter?.(event)
            }}
            onFocus={(event) => {
                setIntent(true)
                onFocus?.(event)
            }}
            onTouchStart={(event) => {
                setIntent(true)
                onTouchStart?.(event)
            }}
        />
    )
}
