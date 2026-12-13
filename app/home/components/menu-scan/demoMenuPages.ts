import { DEMO_DRAFT } from '@/app/(protected)/create-menu/features/menu-import/demoMenu'

/**
 * Las dos "fotos" del menú impreso de la demostración, dibujadas como SVG a partir del mismo menú
 * de ejemplo que luego se lee: así lo que se ve en la foto coincide con los productos que salen.
 */

type Section = (typeof DEMO_DRAFT.categories)[number]

const PAPER = '#FBF6EA'
const INK = '#2B2118'
const MUTED = '#7A6A58'

function escape(text: string) {
    return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function sectionSvg(section: Section, top: number) {
    let y = top
    const parts = [
        `<text x="60" y="${y}" font-size="30" font-weight="700" letter-spacing="4" fill="${INK}">${escape(section.name.toUpperCase())}</text>`,
        `<line x1="60" y1="${y + 14}" x2="540" y2="${y + 14}" stroke="${INK}" stroke-width="2"/>`,
    ]
    y += 62
    for (const product of section.products) {
        const price = product.price === null ? '' : `$${product.price}`
        parts.push(
            `<text x="60" y="${y}" font-size="24" font-weight="600" fill="${INK}">${escape(product.name)}</text>`,
            `<text x="540" y="${y}" font-size="24" font-weight="700" text-anchor="end" fill="${INK}">${price}</text>`,
        )
        if (product.description) {
            parts.push(
                `<text x="60" y="${y + 28}" font-size="18" font-style="italic" fill="${MUTED}">${escape(product.description)}</text>`,
            )
            y += 28
        }
        y += 52
    }
    return { svg: parts.join(''), bottom: y }
}

function pageSvg(sections: Section[], pageNumber: number) {
    let y = 170
    const body = sections
        .map((section) => {
            const result = sectionSvg(section, y)
            y = result.bottom + 34
            return result.svg
        })
        .join('')
    // La hoja va un poco girada y con sombra suave, como una foto tomada sobre la mesa.
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 800" font-family="Georgia, 'Times New Roman', serif">
<rect width="600" height="800" fill="#D9CDB8"/>
<g transform="rotate(-1.2 300 400)">
<rect x="22" y="26" width="556" height="752" rx="6" fill="#00000022"/>
<rect x="18" y="18" width="556" height="752" rx="6" fill="${PAPER}"/>
<text x="300" y="92" font-size="40" font-weight="700" text-anchor="middle" letter-spacing="6" fill="${INK}">MENÚ</text>
<text x="300" y="126" font-size="18" text-anchor="middle" fill="${MUTED}">Página ${pageNumber}</text>
${body}
</g>
</svg>`
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

const [tacos, drinks, desserts] = DEMO_DRAFT.categories

export const DEMO_MENU_PAGES = [
    { id: 'demo-page-1', previewUrl: pageSvg([tacos!], 1) },
    { id: 'demo-page-2', previewUrl: pageSvg([drinks!, desserts!], 2) },
]
