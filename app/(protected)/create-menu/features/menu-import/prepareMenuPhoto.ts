/**
 * Prepara una foto del menú antes de subirla: la endereza según la orientación de la cámara, la
 * reduce a lo que el modelo lee sin achicarla otra vez (2400 px por lado y ~3.6 MP: el límite de
 * Claude es 2576 px y 4784 bloques de 28×28 px) y la convierte a JPEG. Una foto de celular de
 * 4-8 MB queda en unos cientos de KB: sube rápido con datos móviles y cuesta menos leerla.
 */

const MAX_EDGE = 2400
const MAX_PIXELS = 3_600_000
const JPEG_QUALITY = 0.85

export class UnreadablePhotoError extends Error {
    constructor() {
        super('No pudimos abrir esta foto.')
        this.name = 'UnreadablePhotoError'
    }
}

export type PreparedMenuPhoto = { blob: Blob; previewUrl: string }

export async function prepareMenuPhoto(file: File): Promise<PreparedMenuPhoto> {
    const source = await decode(file)
    try {
        const scale = Math.min(
            1,
            MAX_EDGE / Math.max(source.width, source.height),
            Math.sqrt(MAX_PIXELS / (source.width * source.height)),
        )
        const width = Math.max(1, Math.round(source.width * scale))
        const height = Math.max(1, Math.round(source.height * scale))
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const context = canvas.getContext('2d')
        if (!context) throw new UnreadablePhotoError()
        // Fondo blanco: un PNG con transparencia no debe quedar negro al pasar a JPEG.
        context.fillStyle = '#ffffff'
        context.fillRect(0, 0, width, height)
        context.drawImage(source.image, 0, 0, width, height)
        const blob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY),
        )
        if (!blob) throw new UnreadablePhotoError()
        return { blob, previewUrl: URL.createObjectURL(blob) }
    } finally {
        source.release()
    }
}

type DecodedImage = {
    image: CanvasImageSource
    width: number
    height: number
    release: () => void
}

async function decode(file: File): Promise<DecodedImage> {
    if ('createImageBitmap' in window) {
        try {
            const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
            return {
                image: bitmap,
                width: bitmap.width,
                height: bitmap.height,
                release: () => bitmap.close(),
            }
        } catch {
            // Algunos navegadores no decodifican ciertos formatos aquí: se intenta con <img>.
        }
    }
    const url = URL.createObjectURL(file)
    try {
        const image = new Image()
        image.decoding = 'async'
        image.src = url
        await image.decode()
        return {
            image,
            width: image.naturalWidth,
            height: image.naturalHeight,
            release: () => URL.revokeObjectURL(url),
        }
    } catch {
        URL.revokeObjectURL(url)
        // Típico de fotos HEIC de iPhone abiertas fuera de Safari.
        throw new UnreadablePhotoError()
    }
}
