'use client'

import { formatSealLabel, formatUnlockDate } from './achievementFormat'
import type { Achievement, AchievementUnit } from './achievementsApi'

// Imagen vertical (9:16) para el estado de WhatsApp. Se dibuja en el navegador con datos del
// propio negocio; no pasa por ningún servidor.
const WIDTH = 1080
const HEIGHT = 1920

const INK = '#12234A'
const BLUE = '#2451C5'
const MUTED = '#65738A'
const BODY = '#4A5878'
const SUBTLE = '#8996A9'
const LINE = '#DCE5F3'
const PAPER = '#F5F8FC'

type ShareInput = {
    achievement: Achievement & { unlockedAt: string }
    unit: AchievementUnit | null
    businessName: string
    timezone?: string
    /** Ícono del sello (solo en los "momentos"), tomado del sello que ya se ve en pantalla. */
    glyphSvg?: SVGSVGElement | null
}

function fontFamily(variable: string, fallback: string) {
    const value = getComputedStyle(document.documentElement).getPropertyValue(variable).trim()
    return value ? `${value}, ${fallback}` : fallback
}

function loadImage(src: string) {
    return new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image()
        image.onload = () => resolve(image)
        image.onerror = () => reject(new Error('No se pudo cargar la imagen'))
        image.src = src
    })
}

function wrapLines(
    ctx: CanvasRenderingContext2D,
    text: string,
    maxWidth: number,
    maxLines: number,
) {
    const words = text.split(/\s+/)
    const lines: string[] = []
    let line = ''
    for (const word of words) {
        const candidate = line ? `${line} ${word}` : word
        if (ctx.measureText(candidate).width <= maxWidth || !line) {
            line = candidate
            continue
        }
        lines.push(line)
        line = word
        if (lines.length === maxLines) break
    }
    if (lines.length < maxLines && line) lines.push(line)
    if (lines.length === maxLines && words.join(' ') !== lines.join(' ')) {
        let last = lines[maxLines - 1] ?? ''
        while (last && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1)
        lines[maxLines - 1] = `${last.trimEnd()}…`
    }
    return lines
}

function setTracking(ctx: CanvasRenderingContext2D, value: string) {
    if ('letterSpacing' in ctx)
        (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = value
}

async function glyphImage(svg: SVGSVGElement) {
    const clone = svg.cloneNode(true) as SVGSVGElement
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    clone.setAttribute('width', '256')
    clone.setAttribute('height', '256')
    clone.removeAttribute('x')
    clone.removeAttribute('y')
    clone.setAttribute('stroke', '#FFFFFF')
    const markup = new XMLSerializer()
        .serializeToString(clone)
        .replaceAll('currentColor', '#FFFFFF')
    const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml' }))
    try {
        return await loadImage(url)
    } finally {
        URL.revokeObjectURL(url)
    }
}

export async function renderAchievementImage(input: ShareInput): Promise<Blob> {
    const sora = fontFamily('--font-sora', 'Arial, sans-serif')
    const inter = fontFamily('--font-inter-tight', 'Arial, sans-serif')
    const mono = fontFamily('--font-ibm-plex-mono', 'monospace')
    await Promise.all([
        document.fonts.load(`600 84px ${sora}`),
        document.fonts.load(`700 52px ${sora}`),
        document.fonts.load(`400 40px ${inter}`),
        document.fonts.load(`600 34px ${inter}`),
        document.fonts.load(`600 150px ${mono}`),
    ]).catch(() => undefined)

    const canvas = document.createElement('canvas')
    canvas.width = WIDTH
    canvas.height = HEIGHT
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas no disponible')

    // Papel con la retícula de 40 px de la app.
    ctx.fillStyle = PAPER
    ctx.fillRect(0, 0, WIDTH, HEIGHT)
    ctx.strokeStyle = 'rgb(36 81 197 / 0.06)'
    ctx.lineWidth = 2
    for (let x = 0; x <= WIDTH; x += 40) {
        ctx.beginPath()
        ctx.moveTo(x, 0)
        ctx.lineTo(x, HEIGHT)
        ctx.stroke()
    }
    for (let y = 0; y <= HEIGHT; y += 40) {
        ctx.beginPath()
        ctx.moveTo(0, y)
        ctx.lineTo(WIDTH, y)
        ctx.stroke()
    }

    // Tarjeta blanca.
    ctx.fillStyle = '#FFFFFF'
    ctx.strokeStyle = LINE
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.roundRect(90, 220, WIDTH - 180, 1440, 56)
    ctx.fill()
    ctx.stroke()

    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    ctx.fillStyle = BLUE
    ctx.font = `600 34px ${inter}`
    ctx.fillText('Logro desbloqueado', WIDTH / 2, 340)
    ctx.fillStyle = INK
    ctx.font = `600 46px ${sora}`
    setTracking(ctx, '-1px')
    const [businessLine] = wrapLines(ctx, input.businessName, 780, 1)
    ctx.fillText(businessLine ?? input.businessName, WIDTH / 2, 408)

    // Sello ganado, un poco girado como si se hubiera estampado.
    const centerX = WIDTH / 2
    const centerY = 760
    ctx.save()
    ctx.translate(centerX, centerY)
    ctx.rotate((-4 * Math.PI) / 180)
    ctx.strokeStyle = BLUE
    ctx.lineWidth = 15
    ctx.lineCap = 'round'
    ctx.setLineDash([12, 17])
    ctx.beginPath()
    ctx.arc(0, 0, 254, 0, Math.PI * 2)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.fillStyle = BLUE
    ctx.beginPath()
    ctx.arc(0, 0, 222, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = 'rgb(255 255 255 / 0.45)'
    ctx.lineWidth = 6
    ctx.beginPath()
    ctx.arc(0, 0, 190, 0, Math.PI * 2)
    ctx.stroke()
    if (input.glyphSvg) {
        const image = await glyphImage(input.glyphSvg).catch(() => null)
        if (image) ctx.drawImage(image, -110, -110, 220, 220)
    } else {
        const label = formatSealLabel(input.achievement.threshold, input.unit?.kind)
        const size =
            label.length <= 2 ? 170 : label.length === 3 ? 140 : label.length === 4 ? 116 : 96
        ctx.fillStyle = '#FFFFFF'
        ctx.font = `600 ${size}px ${mono}`
        ctx.textBaseline = 'middle'
        setTracking(ctx, `${-size * 0.04}px`)
        ctx.fillText(label, 0, 8)
        ctx.textBaseline = 'alphabetic'
    }
    ctx.restore()

    // Nombre y descripción del logro.
    ctx.fillStyle = INK
    ctx.font = `600 84px ${sora}`
    setTracking(ctx, '-3px')
    const titleLines = wrapLines(ctx, input.achievement.title, 820, 2)
    let y = 1150
    for (const line of titleLines) {
        ctx.fillText(line, WIDTH / 2, y)
        y += 92
    }
    ctx.fillStyle = BODY
    ctx.font = `400 40px ${inter}`
    setTracking(ctx, '0px')
    y += 6
    for (const line of wrapLines(ctx, input.achievement.description, 780, 4)) {
        ctx.fillText(line, WIDTH / 2, y)
        y += 58
    }

    // Línea de corte de ticket antes de la fecha.
    ctx.strokeStyle = LINE
    ctx.lineWidth = 3
    ctx.setLineDash([14, 12])
    ctx.beginPath()
    ctx.moveTo(170, 1520)
    ctx.lineTo(WIDTH - 170, 1520)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.fillStyle = SUBTLE
    ctx.font = `500 32px ${mono}`
    ctx.fillText(
        formatUnlockDate(input.achievement.unlockedAt, input.timezone, 'long'),
        WIDTH / 2,
        1592,
    )

    // Firma: logo y marca.
    const logo = await loadImage('/logoPediloSinfondo.png').catch(() => null)
    ctx.font = `700 52px ${sora}`
    setTracking(ctx, '-2px')
    const wordmarkWidth = ctx.measureText('pedilo').width
    const logoSize = 72
    const startX = (WIDTH - (logoSize + 14 + wordmarkWidth)) / 2
    if (logo) ctx.drawImage(logo, startX, 1738, logoSize, logoSize)
    ctx.fillStyle = INK
    ctx.textAlign = 'left'
    ctx.fillText('pedilo', startX + (logo ? logoSize + 14 : 0), 1792)
    ctx.textAlign = 'center'
    ctx.fillStyle = MUTED
    ctx.font = `400 30px ${inter}`
    setTracking(ctx, '0px')
    ctx.fillText('Pedidos claros, directo en WhatsApp', WIDTH / 2, 1856)

    return new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
            (blob) => (blob ? resolve(blob) : reject(new Error('No se pudo crear la imagen'))),
            'image/png',
        ),
    )
}

function fileName(achievement: Achievement) {
    return `logro-${achievement.key.replace(/[^a-z0-9]+/gi, '-')}.png`
}

export type ShareOutcome = 'shared' | 'downloaded' | 'cancelled'

/**
 * En el celular abre el menú de compartir (WhatsApp → Mi estado). En computadora, donde no se
 * pueden compartir archivos, descarga la imagen para subirla desde WhatsApp.
 */
export async function shareAchievementImage(
    input: ShareInput & { menuUrl?: string },
): Promise<ShareOutcome> {
    const blob = await renderAchievementImage(input)
    const file = new File([blob], fileName(input.achievement), { type: 'image/png' })
    const text = input.menuUrl
        ? `${input.achievement.title}. Gracias a todos los que nos piden. Haz tu pedido aquí: ${input.menuUrl}`
        : `${input.achievement.title}. Gracias a todos los que nos piden.`

    if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        try {
            await navigator.share({ files: [file], text })
            return 'shared'
        } catch (error) {
            if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled'
            // Si el navegador rechaza el archivo, se descarga como en computadora.
        }
    }

    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = file.name
    document.body.append(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    return 'downloaded'
}
