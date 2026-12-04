// Búsqueda de la ayuda, 100% en el navegador. El índice se arma una sola vez (índice invertido
// con pesos por campo e IDF) y cada consulta solo recorre el vocabulario, que son unos cientos
// de palabras: responde en microsegundos aunque se busque en cada tecla.

export type HelpCrumb = { label: string; href?: string }

export type HelpArticle = {
    id: string
    category: string
    popular?: number
    question: string
    keywords: string[]
    summary: string
    path: HelpCrumb[]
    steps: string[]
    tip?: string
    action?: { label: string; href: string }
    related?: string[]
}

export type HelpResult = { article: HelpArticle; score: number }

export type HelpSearchResult = {
    results: HelpResult[]
    /** Palabras del índice que coincidieron, para resaltar el texto. */
    matchedTerms: Set<string>
}

// Palabras que no ayudan a distinguir una pregunta de otra.
const STOPWORDS = new Set(
    (
        'a al algo como con cual cuales cuando de del donde el en es esta este esto hay ' +
        'la las le lo los me mi mis o para pero por puedo puede que se si sin su sus ' +
        'te tengo tu tus un una unas uno unos y ya quiero quisiera necesito hago hacer ' +
        'saber deseo debo forma manera modo favor ayuda pedilo'
    ).split(' '),
)

// Grupos de palabras que el dueño de un negocio usa para lo mismo.
const SYNONYM_GROUPS = [
    'crear agregar anadir nuevo nueva alta subir poner registrar dar meter capturar armar',
    'editar cambiar modificar actualizar corregir',
    'borrar eliminar quitar remover',
    'producto platillo articulo comida bebida item',
    'pedido orden comanda',
    'descuento promocion promo oferta rebaja cupon',
    'precio costo cobrar',
    'menu carta catalogo',
    'enlace link liga url',
    'foto imagen',
    'cliente comensal',
    'repartidor domicilio delivery envio',
    'ventas ganancias ingresos dinero',
    'contrasena password clave',
    'correo email mail',
    'horario horas abrir apertura',
    'agotado acabo acabe stock existencia',
    'pausar desactivar ocultar apagar',
    'sonido alerta notificacion timbre campana',
    'qr codigo',
    'lealtad sellos fidelidad puntos',
    'telefono celular numero whatsapp',
].map((group) => group.split(' '))

export function normalizeText(text: string) {
    return text
        .toLowerCase()
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim()
}

function tokenize(text: string) {
    return normalizeText(text)
        .split(' ')
        .filter((token) => token.length > 1 && !STOPWORDS.has(token))
}

// Cuánto vale una palabra según dónde aparece.
const FIELD_WEIGHTS = {
    question: 3,
    keywords: 2.4,
    category: 1.6,
    summary: 1.2,
    path: 1,
    steps: 0.7,
} as const

type Posting = { doc: number; weight: number }

export type HelpIndex = {
    articles: HelpArticle[]
    vocabulary: string[]
    postings: Map<string, Posting[]>
    idf: Map<string, number>
    normalizedQuestions: string[]
    synonyms: Map<string, string[]>
    /** Caché por palabra de consulta: en una búsqueda tecla a tecla se repiten casi todas. */
    expansions: Map<string, Array<[term: string, similarity: number]>>
}

export function buildHelpIndex(
    articles: HelpArticle[],
    categoryLabels: Record<string, string> = {},
): HelpIndex {
    const postings = new Map<string, Posting[]>()

    articles.forEach((article, doc) => {
        const weights = new Map<string, number>()
        const add = (text: string, weight: number) => {
            for (const token of tokenize(text)) {
                weights.set(token, Math.max(weights.get(token) ?? 0, weight))
            }
        }
        add(article.question, FIELD_WEIGHTS.question)
        add(article.keywords.join(' '), FIELD_WEIGHTS.keywords)
        add(categoryLabels[article.category] ?? article.category, FIELD_WEIGHTS.category)
        add(article.summary, FIELD_WEIGHTS.summary)
        add(article.path.map((crumb) => crumb.label).join(' '), FIELD_WEIGHTS.path)
        add(article.steps.join(' '), FIELD_WEIGHTS.steps)
        for (const [term, weight] of weights) {
            const list = postings.get(term)
            if (list) list.push({ doc, weight })
            else postings.set(term, [{ doc, weight }])
        }
    })

    const idf = new Map<string, number>()
    for (const [term, list] of postings) {
        idf.set(term, Math.log(1 + articles.length / list.length))
    }

    const synonyms = new Map<string, string[]>()
    for (const group of SYNONYM_GROUPS) {
        for (const word of group) {
            synonyms.set(word, [...(synonyms.get(word) ?? []), ...group.filter((w) => w !== word)])
        }
    }

    return {
        articles,
        vocabulary: [...postings.keys()],
        postings,
        idf,
        normalizedQuestions: articles.map((article) => ` ${normalizeText(article.question)} `),
        synonyms,
        expansions: new Map(),
    }
}

/** Distancia de edición con corte temprano: devuelve max + 1 si ya se pasó. */
function editDistance(a: string, b: string, max: number) {
    if (Math.abs(a.length - b.length) > max) return max + 1
    let previous = Array.from({ length: b.length + 1 }, (_, i) => i)
    for (let i = 1; i <= a.length; i++) {
        const current = [i]
        let rowMin = i
        for (let j = 1; j <= b.length; j++) {
            const cost = a[i - 1] === b[j - 1] ? 0 : 1
            const value = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost)
            current.push(value)
            rowMin = Math.min(rowMin, value)
        }
        if (rowMin > max) return max + 1
        previous = current
    }
    return previous[b.length]
}

function commonPrefix(a: string, b: string) {
    const limit = Math.min(a.length, b.length)
    let i = 0
    while (i < limit && a[i] === b[i]) i++
    return i
}

/** Qué tan parecida es una palabra de la consulta a una del índice (0 a 1). */
function similarity(query: string, term: string) {
    if (query === term) return 1
    // Palabra a medio escribir: "produ" → "producto".
    if (term.startsWith(query) && query.length >= 2) {
        return 0.62 + 0.3 * (query.length / term.length)
    }
    // Plurales y terminaciones: "productos" → "producto", "clientes" → "cliente".
    const prefix = commonPrefix(query, term)
    const shorter = Math.min(query.length, term.length)
    if (prefix >= 4 && prefix >= shorter * 0.75) return 0.86
    // Errores de dedo: "prodcto", "contrasea".
    if (query.length >= 4) {
        const maxEdits = query.length >= 7 ? 2 : 1
        const distance = editDistance(query, term, maxEdits)
        if (distance <= maxEdits) return 0.78 - 0.12 * (distance - 1)
    }
    return 0
}

function directMatches(index: HelpIndex, token: string) {
    const matches: Array<[string, number]> = []
    for (const term of index.vocabulary) {
        const value = similarity(token, term)
        if (value > 0) matches.push([term, value])
    }
    return matches
}

function expandToken(index: HelpIndex, token: string) {
    const cached = index.expansions.get(token)
    if (cached) return cached

    const best = new Map<string, number>()
    const keep = (term: string, value: number) => {
        if (value > (best.get(term) ?? 0)) best.set(term, value)
    }
    for (const [term, value] of directMatches(index, token)) keep(term, value)

    // Sinónimos: si la palabra se parece a una del grupo, también busca las demás.
    for (const [word, group] of index.synonyms) {
        const closeness = similarity(token, word)
        if (closeness < 0.78) continue
        for (const synonym of [word, ...group]) {
            if (index.postings.has(synonym)) keep(synonym, Math.min(closeness, 0.85) * 0.9)
        }
    }

    // Si la palabra existe tal cual, las que solo se le parecen por un error de dedo
    // ("pedido" → "perdido") casi nunca son lo que se buscaba.
    if (index.postings.has(token)) {
        for (const [term, value] of best) {
            if (value <= 0.78 && !term.startsWith(token)) best.set(term, value * 0.5)
        }
    }

    const expansion = [...best.entries()]
    if (index.expansions.size > 400) index.expansions.clear()
    index.expansions.set(token, expansion)
    return expansion
}

export function searchHelp(index: HelpIndex, query: string, limit = 8): HelpSearchResult {
    const tokens = [...new Set(tokenize(query))]
    const matchedTerms = new Set<string>()
    if (tokens.length === 0) return { results: [], matchedTerms }

    const scores = new Float64Array(index.articles.length)
    const coverage = new Uint8Array(index.articles.length)

    for (const token of tokens) {
        // Mejor coincidencia de esta palabra en cada artículo.
        const bestPerDoc = new Map<number, number>()
        for (const [term, value] of expandToken(index, token)) {
            const idf = index.idf.get(term) ?? 1
            for (const { doc, weight } of index.postings.get(term) ?? []) {
                const score = value * weight * idf
                if (score > (bestPerDoc.get(doc) ?? 0)) bestPerDoc.set(doc, score)
            }
            matchedTerms.add(term)
        }
        for (const [doc, score] of bestPerDoc) {
            scores[doc] += score
            coverage[doc] += 1
        }
    }

    const phrase = ` ${normalizeText(query)} `
    const minimumCoverage = tokens.length <= 2 ? 1 : Math.ceil(tokens.length * 0.6)
    const results: HelpResult[] = []
    index.articles.forEach((article, doc) => {
        if (coverage[doc] === 0) return
        const covered = coverage[doc] / tokens.length
        // En consultas cortas basta una palabra; la cobertura baja igual pesa mucho menos.
        if (coverage[doc] < minimumCoverage) return
        let score = scores[doc] * (0.35 + 0.65 * covered * covered)
        // La frase completa dentro de la pregunta (palabras enteras) es la señal más fuerte.
        if (phrase.length >= 6 && index.normalizedQuestions[doc].includes(phrase)) score *= 1.5
        // Desempate a favor de las preguntas frecuentes.
        if (article.popular) score *= 1.06
        results.push({ article, score })
    })

    results.sort((a, b) => b.score - a.score)
    // Corta lo que queda muy por debajo del mejor resultado: es ruido, no una respuesta.
    const top = results[0]?.score ?? 0
    return {
        results: results.filter((result) => result.score >= top * 0.18).slice(0, limit),
        matchedTerms,
    }
}

/** Divide un texto en partes para resaltar las palabras que coincidieron con la búsqueda. */
export function highlightParts(text: string, matchedTerms: Set<string>) {
    if (matchedTerms.size === 0) return [{ text, hit: false }]
    return text
        .split(/(\s+)/)
        .filter(Boolean)
        .map((part) => {
            const word = normalizeText(part)
            return { text: part, hit: word.length > 1 && matchedTerms.has(word) }
        })
}
