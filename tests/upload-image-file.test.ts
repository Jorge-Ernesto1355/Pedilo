import { describe, expect, it } from 'vitest'

import { ApiError } from '@/app/auth/lib/client/api-error'
import { getUserFriendlyError } from '@/src/lib/errors/user-friendly-error'
import { checkImageFile, imageUploadProblem } from '@/src/lib/uploads/imageFile'

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]
const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0, 0x10]

function file(bytes: number[] | string, name: string, type: string, padTo = 0) {
    const head = typeof bytes === 'string' ? new TextEncoder().encode(bytes) : new Uint8Array(bytes)
    const body = new Uint8Array(Math.max(head.length, padTo))
    body.set(head)
    return new File([body], name, { type })
}

const opts = { maxMb: 5 }

describe('checkImageFile', () => {
    it('accepts real JPG and PNG photos', async () => {
        expect(await checkImageFile(file(JPEG, 'foto.jpg', 'image/jpeg', 64), opts)).toBeNull()
        expect(await checkImageFile(file(PNG, 'foto.png', 'image/png', 64), opts)).toBeNull()
    })

    it('explains how to fix iPhone HEIC photos', async () => {
        const heic = file('\0\0\0\x18ftypheic', 'IMG_0001.HEIC', 'image/heic', 64)
        const problem = await checkImageFile(heic, opts)
        expect(problem?.title).toMatch(/HEIC/)
        expect(problem?.description).toMatch(/Más compatible/)
    })

    it('rejects SVG with a security reason', async () => {
        const svg = file('<svg onload="alert(1)"/>', 'logo.svg', 'image/svg+xml')
        expect((await checkImageFile(svg, opts))?.title).toBe('Los SVG no se pueden subir')
    })

    it('tells the user to capture a PDF as an image', async () => {
        const pdf = file('%PDF-1.7', 'menu.pdf', 'application/pdf')
        expect((await checkImageFile(pdf, opts))?.description).toMatch(/captura de pantalla/)
    })

    it('names a non-image file such as a script', async () => {
        const script = file('import os', 'hack.py', 'text/x-python')
        expect((await checkImageFile(script, opts))?.description).toContain('«hack.py»')
    })

    it('detects a file renamed to look like an image', async () => {
        const fake = file('<?php system($_GET["c"]); ?>', 'foto.png', 'image/png')
        expect((await checkImageFile(fake, opts))?.title).toMatch(/dañada o no es una foto real/)
    })

    it('rejects empty files', async () => {
        expect((await checkImageFile(file([], 'vacia.png', 'image/png'), opts))?.title).toBe(
            'El archivo está vacío',
        )
    })

    it('says how much the image weighs and the limit', async () => {
        const heavy = file(JPEG, 'grande.jpg', 'image/jpeg', 6 * 1024 * 1024)
        const problem = await checkImageFile(heavy, opts)
        expect(problem?.title).toBe('La imagen pesa demasiado')
        expect(problem?.description).toContain('6.0 MB')
        expect(problem?.description).toContain('5 MB')
    })
})

describe('imageUploadProblem', () => {
    it('maps the server file errors to clear messages', () => {
        const error = (code: string, status = 400) => new ApiError({ message: 'x', code, status })
        expect(imageUploadProblem(error('INVALID_IMAGE'), opts)?.title).toMatch(/dañada/)
        expect(imageUploadProblem(error('UNSUPPORTED_IMAGE'), opts)?.description).toMatch(/JPG/)
        expect(imageUploadProblem(error('FILE_TOO_LARGE', 413), opts)?.description).toContain(
            '5 MB',
        )
        expect(imageUploadProblem(error('PRODUCT_NOT_FOUND', 404), opts)).toBeNull()
    })

    it('is also translated by the shared friendly error', () => {
        const tooLarge = new ApiError({ message: 'x', status: 413, code: 'FILE_TOO_LARGE' })
        expect(getUserFriendlyError(tooLarge).title).toBe('La imagen pesa demasiado')
        const proxyTooLarge = new ApiError({ message: '', status: 413 })
        expect(getUserFriendlyError(proxyTooLarge).title).toBe('La imagen pesa demasiado')
        const invalid = new ApiError({ message: 'x', status: 400, code: 'INVALID_IMAGE' })
        expect(getUserFriendlyError(invalid).title).toBe('La imagen está dañada o incompleta')
    })
})
