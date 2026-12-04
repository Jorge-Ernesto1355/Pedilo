import { describe, expect, it } from 'vitest'
import helpData from '@/app/(protected)/dashboard/features/help/helpArticles.json'
import {
    buildHelpIndex,
    highlightParts,
    normalizeText,
    searchHelp,
    type HelpArticle,
} from '@/app/(protected)/dashboard/features/help/helpSearch'

const articles = helpData.articles as HelpArticle[]
const index = buildHelpIndex(articles, helpData.categories)
const top = (query: string, n = 1) =>
    searchHelp(index, query)
        .results.slice(0, n)
        .map((result) => result.article.id)

describe('help content', () => {
    it('only links to articles and categories that exist', () => {
        const ids = new Set(articles.map((article) => article.id))
        expect(ids.size).toBe(articles.length)
        for (const article of articles) {
            expect(Object.keys(helpData.categories)).toContain(article.category)
            for (const related of article.related ?? []) expect(ids).toContain(related)
            expect(article.steps.length).toBeGreaterThan(0)
        }
    })
})

describe('searchHelp', () => {
    it.each([
        ['como crear un producto', 'crear-producto'],
        ['Cómo agrego un platillo', 'crear-producto'],
        ['quiero subir una bebida nueva', 'crear-producto'],
        ['qr para las mesas', 'mesas-qr'],
        ['cambiar contraseña', 'cambiar-contrasena'],
        ['promo 2x1', 'crear-descuento'],
        ['mandar pedido con repartidor', 'repartidor'],
        ['se me acabó la carne', 'pausar-producto'],
        ['cobrar la mesa', 'cerrar-cuenta'],
        ['cuanto vendi hoy', 'ver-ventas'],
        ['extras para la hamburguesa', 'opciones-extras'],
        ['link de mi menu', 'compartir-menu'],
        ['no suena cuando llega un pedido', 'sonido-pedidos'],
        ['sellos', 'tarjeta-lealtad'],
        ['cancelar pedido', 'cancelar-pedido'],
        ['borrar un producto', 'eliminar-producto'],
        ['cambiar la foto', 'editar-precio'],
        ['descuento', 'crear-descuento'],
    ])('"%s" → %s entre los primeros resultados', (query, expected) => {
        expect(top(query, 3)).toContain(expected)
    })

    it('tolera errores de dedo y palabras a medio escribir', () => {
        expect(top('prodcto nuevo', 3)).toContain('crear-producto')
        expect(top('contrasea', 2)).toContain('cambiar-contrasena')
        expect(top('inventa', 3)).toContain('inventario-ingredientes')
        expect(top('repart', 3)).toContain('repartidor')
    })

    it('ignora acentos, mayúsculas y signos', () => {
        expect(top('¿CÓMO CREO UN PRODUCTO?')).toEqual(top('como creo un producto'))
    })

    it('no devuelve nada para consultas vacías o sin palabras útiles', () => {
        expect(searchHelp(index, '').results).toEqual([])
        expect(searchHelp(index, '¿cómo?').results).toEqual([])
        expect(searchHelp(index, 'xqzw').results).toEqual([])
    })

    it('responde rápido aunque se busque en cada tecla', () => {
        const queries = ['c', 'co', 'com', 'como', 'como c', 'como cr', 'como crear un prod']
        const start = performance.now()
        for (let round = 0; round < 200; round++) {
            for (const query of queries) searchHelp(index, `${query}${round % 3 ? '' : 'o'}`)
        }
        const perQuery = (performance.now() - start) / (200 * queries.length)
        expect(perQuery).toBeLessThan(1)
    })
})

describe('highlightParts', () => {
    it('marca las palabras que coincidieron sin cambiar el texto', () => {
        const { matchedTerms } = searchHelp(index, 'producto')
        const parts = highlightParts('¿Cómo creo un producto?', matchedTerms)
        expect(parts.map((part) => part.text).join('')).toBe('¿Cómo creo un producto?')
        expect(parts.find((part) => part.hit)?.text).toBe('producto?')
        expect(normalizeText('producto?')).toBe('producto')
    })
})
