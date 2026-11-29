/** Dirección que abre el comensal al escanear el QR de la mesa. */
export function tableQrUrl(qrToken: string, origin = window.location.origin) {
    return new URL(`/mesa/${encodeURIComponent(qrToken)}`, origin).toString()
}

const QR_OPTIONS = { errorCorrectionLevel: 'M', margin: 2 } as const

/**
 * Tarjeta imprimible: el QR con "Mesa N" debajo, para que el número quede impreso junto al
 * código y el mesero no confunda los QR al pegarlos.
 */
export async function renderTableQrCard(url: string, tableNumber: number) {
    const QRCode = await import('qrcode')
    const size = 720
    const qrDataUrl = await QRCode.toDataURL(url, { ...QR_OPTIONS, width: size })
    const svgMarkup = await QRCode.toString(url, { ...QR_OPTIONS, type: 'svg', width: size })

    const image = new Image()
    image.src = qrDataUrl
    await image.decode()

    const canvas = document.createElement('canvas')
    const footer = 150
    canvas.width = size
    canvas.height = size + footer
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas not available')
    context.fillStyle = '#FFFFFF'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, size, size)
    context.fillStyle = '#10224A'
    context.textAlign = 'center'
    context.font = '800 72px system-ui, -apple-system, "Segoe UI", sans-serif'
    context.fillText(`Mesa ${tableNumber}`, size / 2, size + 62)
    context.fillStyle = '#65738A'
    context.font = '500 30px system-ui, -apple-system, "Segoe UI", sans-serif'
    context.fillText('Escanea para ver el menú y pedir', size / 2, size + 112)

    return { qrDataUrl, cardDataUrl: canvas.toDataURL('image/png'), svgMarkup }
}

export function downloadDataUrl(dataUrl: string, filename: string) {
    const link = document.createElement('a')
    link.href = dataUrl
    link.download = filename
    link.click()
}

export function downloadSvg(svgMarkup: string, filename: string) {
    const url = URL.createObjectURL(new Blob([svgMarkup], { type: 'image/svg+xml' }))
    downloadDataUrl(url, filename)
    URL.revokeObjectURL(url)
}
