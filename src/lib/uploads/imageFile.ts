import { ApiError } from '@/app/auth/lib/client/api-error'

/**
 * Revisión de imágenes antes de subirlas, con mensajes que dicen qué pasó y cómo arreglarlo.
 * El servidor repite estas reglas (no confía en el navegador); aquí solo se ahorra una subida
 * fallida y se explica mejor.
 */

/** Límites del servidor por tipo de imagen. */
export const PRODUCT_IMAGE_MAX_MB = 5
export const BUSINESS_IMAGE_MAX_MB = 10

/** Lo que el servidor acepta: JPG, PNG y WebP (GIF también, pero no se ofrece). */
export const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp'

export type ImageFileProblem = {
    title: string
    description: string
}

const MB = 1024 * 1024

function extensionOf(name: string) {
    const dot = name.lastIndexOf('.')
    return dot >= 0 ? name.slice(dot + 1).toLowerCase() : ''
}

function formatMb(bytes: number) {
    const mb = bytes / MB
    return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`
}

type DetectedFormat = 'jpeg' | 'png' | 'webp' | 'gif' | 'heic' | 'other'

/** Primeros bytes del archivo (con FileReader si el navegador no tiene Blob.arrayBuffer). */
async function readHead(file: Blob, length: number): Promise<Uint8Array> {
    const slice = file.slice(0, length)
    if (typeof slice.arrayBuffer === 'function') return new Uint8Array(await slice.arrayBuffer())
    return new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer))
        reader.onerror = () => reject(reader.error)
        reader.readAsArrayBuffer(slice)
    })
}

/** Lee la firma del archivo (sus primeros bytes): dice qué es en realidad, no lo que aparenta. */
async function detectFormat(file: Blob): Promise<DetectedFormat> {
    const head = await readHead(file, 16)
    const ascii = (from: number, to: number) => String.fromCharCode(...head.slice(from, to))
    if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'jpeg'
    if (
        [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every(
            (byte, index) => head[index] === byte,
        )
    )
        return 'png'
    if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp'
    if (ascii(0, 4) === 'GIF8') return 'gif'
    if (ascii(4, 8) === 'ftyp' && /^(heic|heix|hevc|heim|heis|mif1|msf1)$/.test(ascii(8, 12)))
        return 'heic'
    return 'other'
}

const heicProblem: ImageFileProblem = {
    title: 'Foto de iPhone en formato HEIC',
    description:
        'Ese formato no se puede subir. En tu iPhone abre Ajustes › Cámara › Formatos y elige «Más compatible», o envíate la foto por WhatsApp y descárgala de nuevo: llega como JPG.',
}

function notAnImage(file: File): ImageFileProblem {
    const extension = extensionOf(file.name)
    if (extension === 'svg' || file.type === 'image/svg+xml')
        return {
            title: 'Los SVG no se pueden subir',
            description:
                'Por seguridad solo aceptamos fotos. Exporta tu diseño como PNG o JPG e inténtalo de nuevo.',
        }
    if (extension === 'pdf' || file.type === 'application/pdf')
        return {
            title: 'Elegiste un PDF',
            description:
                'Necesitamos una foto. Tómale una captura de pantalla al PDF o expórtalo como imagen JPG o PNG.',
        }
    if (file.type.startsWith('video/'))
        return {
            title: 'Elegiste un video',
            description: 'Solo se pueden subir fotos. Elige una imagen JPG, PNG o WebP.',
        }
    return {
        title: 'Ese archivo no es una imagen',
        description: `«${file.name}» no es una foto. Elige una imagen JPG, PNG o WebP.`,
    }
}

/** Intenta abrir la imagen: una foto cortada o dañada no se puede dibujar. */
async function canDecode(file: Blob): Promise<boolean> {
    if (typeof createImageBitmap !== 'function') return true
    try {
        const bitmap = await createImageBitmap(file)
        const ok = bitmap.width > 0 && bitmap.height > 0
        bitmap.close()
        return ok
    } catch {
        return false
    }
}

/**
 * Revisa una imagen antes de subirla. Devuelve `null` si está bien, o qué pasó y cómo arreglarlo.
 */
export async function checkImageFile(
    file: File,
    { maxMb }: { maxMb: number },
): Promise<ImageFileProblem | null> {
    if (file.size === 0)
        return {
            title: 'El archivo está vacío',
            description:
                'La imagen no tiene contenido (0 bytes). Puede que no terminó de descargarse; elige otra o vuelve a descargarla.',
        }

    const extension = extensionOf(file.name)
    const declaredHeic =
        /^image\/hei[cf]/.test(file.type) || extension === 'heic' || extension === 'heif'
    const format = await detectFormat(file)
    if (format === 'heic' || (declaredHeic && format === 'other')) return heicProblem

    const looksLikeImage = file.type.startsWith('image/') && file.type !== 'image/svg+xml'
    if (format === 'other')
        return looksLikeImage
            ? {
                  title: 'La imagen está dañada o no es una foto real',
                  description:
                      'El archivo tiene nombre de imagen pero su contenido no lo es, o se dañó al copiarlo. Ábrelo para revisar que se vea bien, o elige otra foto.',
              }
            : notAnImage(file)

    if (file.size > maxMb * MB)
        return {
            title: 'La imagen pesa demasiado',
            description: `Pesa ${formatMb(file.size)} y el máximo es ${maxMb} MB. Una captura de pantalla de la foto o enviarla por WhatsApp la hace más ligera.`,
        }

    if (!(await canDecode(file)))
        return {
            title: 'La imagen está dañada o incompleta',
            description:
                'No pudimos abrirla. Puede que se cortó al descargarla; ábrela para revisar que se vea completa, o elige otra foto.',
        }

    return null
}

/**
 * Traduce el rechazo del servidor a un mensaje claro. Devuelve `null` si el error no es del
 * archivo (para que la pantalla use su mensaje de siempre).
 */
export function imageUploadProblem(
    error: unknown,
    { maxMb }: { maxMb: number },
): ImageFileProblem | null {
    if (!(error instanceof ApiError)) return null
    if (error.code === 'FILE_TOO_LARGE' || error.status === 413)
        return {
            title: 'La imagen pesa demasiado',
            description: `El máximo es ${maxMb} MB. Una captura de pantalla de la foto o enviarla por WhatsApp la hace más ligera.`,
        }
    if (error.code === 'INVALID_IMAGE')
        return {
            title: 'La imagen está dañada o incompleta',
            description:
                'No pudimos procesarla. Ábrela para revisar que se vea completa, o elige otra foto.',
        }
    if (error.code === 'UNSUPPORTED_IMAGE')
        return {
            title: 'Ese archivo no es una imagen válida',
            description: 'Solo se pueden subir fotos JPG, PNG o WebP.',
        }
    if (error.code === 'INVALID_UPLOAD')
        return {
            title: 'No se pudo subir la imagen',
            description: 'Sube una sola imagen a la vez e inténtalo de nuevo.',
        }
    return null
}
