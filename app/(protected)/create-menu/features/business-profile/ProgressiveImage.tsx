/* eslint-disable @next/next/no-img-element -- The blur placeholder is a tiny image that must not go through the optimizer. */

'use client'

import Image from 'next/image'
import { useCallback, useState, type ReactNode } from 'react'
import { cloudinaryLoader } from '@/lib/images/cloudinaryLoader'
import { isOptimizableImage } from '@/lib/images/optimizable'

type ProgressiveImageProps = {
    src: string
    placeholderSrc?: string | null
    alt: string
    className?: string
    priority?: boolean
    sizes?: string
    width?: number
    height?: number
    /**
     * Qué mostrar si la imagen no carga (p. ej. se borró del almacenamiento y la URL ya no
     * existe): lo mismo que se ve cuando no hay imagen. Sin esto, la imagen rota se oculta en
     * vez de mostrar el ícono roto y el texto alternativo del navegador.
     */
    fallback?: ReactNode
}

export function ProgressiveImage({
    src,
    placeholderSrc,
    alt,
    className = '',
    priority = false,
    sizes = '100vw',
    width = 1200,
    height = 800,
    fallback = null,
}: ProgressiveImageProps) {
    const hasPlaceholder = Boolean(placeholderSrc && placeholderSrc !== src)
    const imageKey = `${src}|${placeholderSrc ?? ''}`
    const [loadedImageKey, setLoadedImageKey] = useState<string | null>(null)
    const [failedImageKey, setFailedImageKey] = useState<string | null>(null)
    const isLoaded = loadedImageKey === imageKey

    // With server-rendered HTML the image can finish loading before hydration,
    // so onLoad never fires: check img.complete when the element mounts.
    // Si cargó o falló antes de hidratar, onLoad/onError ya no llegan: se revisa al montar.
    const mainImageRef = useCallback(
        (image: HTMLImageElement | null) => {
            if (!image?.complete) return
            if (image.naturalWidth > 0) {
                setLoadedImageKey(imageKey)
                return
            }
            // Ancho 0 también puede ser un SVG sin tamaño propio: decode() lo distingue.
            if (!image.currentSrc || typeof image.decode !== 'function') return
            image.decode().then(
                () => setLoadedImageKey(imageKey),
                () => setFailedImageKey(imageKey),
            )
        },
        [imageKey],
    )

    // Cambiar la URL (p. ej. subir otra) vuelve a intentar: la falla es solo de esa URL.
    if (failedImageKey === imageKey) return <>{fallback}</>

    return (
        <>
            {!hasPlaceholder && !isLoaded && (
                <span
                    aria-hidden="true"
                    className="absolute inset-0 animate-pulse bg-[#E4EBF5] motion-reduce:animate-none"
                />
            )}
            {hasPlaceholder && (
                <img
                    width={width}
                    height={height}
                    src={placeholderSrc ?? undefined}
                    alt=""
                    aria-hidden="true"
                    className={`absolute inset-0 h-full w-full scale-110 object-cover blur-xl transition-opacity duration-300 motion-reduce:transition-none ${isLoaded ? 'opacity-0' : 'opacity-100'}`}
                />
            )}
            <Image
                ref={mainImageRef}
                width={width}
                height={height}
                src={src}
                alt={alt}
                sizes={sizes}
                loader={cloudinaryLoader}
                unoptimized={!isOptimizableImage(src)}
                loading={priority ? 'eager' : undefined}
                fetchPriority={priority ? 'high' : undefined}
                decoding={priority ? undefined : 'async'}
                onLoad={() => setLoadedImageKey(imageKey)}
                onError={() => setFailedImageKey(imageKey)}
                className={`${className} transition-opacity duration-300 motion-reduce:transition-none ${isLoaded ? 'opacity-100' : 'opacity-0'}`}
            />
        </>
    )
}
