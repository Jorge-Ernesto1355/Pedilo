'use client'

import { useEffect, useState } from 'react'

/**
 * `false` cuando la imagen no se puede cargar (p. ej. se borró del almacenamiento y la URL quedó
 * guardada). Mientras carga, o si carga bien, es `true`: así no parpadea el respaldo. Sirve para
 * imágenes que se pintan como `background-image`, donde el navegador no avisa si fallan.
 */
export function useImageAvailable(src: string | null | undefined): boolean {
    const [failedSrc, setFailedSrc] = useState<string | null>(null)

    useEffect(() => {
        if (!src) return
        const probe = new window.Image()
        probe.onerror = () => setFailedSrc(src)
        probe.src = src
        return () => {
            probe.onerror = null
        }
    }, [src])

    return Boolean(src) && failedSrc !== src
}
