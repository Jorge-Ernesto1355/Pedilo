/**
 * Reglas de la URL del negocio (pedilo.app/:slug), iguales a las del servidor
 * (pediloBackend: src/modules/Business/domain/businessSlug.ts y reservedSlugs.ts). El servidor
 * es quien decide; aquí se repiten para avisar antes de enviar. Si cambian allá, cámbialas aquí.
 */
export const BUSINESS_SLUG_MIN_LENGTH = 5
export const BUSINESS_SLUG_MAX_LENGTH = 40
/** Veces que un negocio puede cambiar su URL (cada anterior queda apartada para sus QR). */
export const MAX_SLUG_CHANGES = 3
export const BUSINESS_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

const RESERVED_BUSINESS_SLUGS = new Set([
    'e',
    'entrega',
    'tarjeta',
    'menu',
    'mesa',
    'api',
    'arco',
    'auth',
    'debug',
    'home',
    'legal',
    'marketing',
    'privacidad',
    'productos-y-contenido',
    'propiedad-intelectual',
    'reset-password',
    'terminos',
    'terminos-restaurantes',
    'verify-email',
    'create-menu',
    'dashboard',
    'admin',
    'administrador',
    'administracion',
    'soporte',
    'support',
    'ayuda',
    'help',
    'login',
    'logout',
    'registro',
    'signup',
    'sign-in',
    'sign-up',
    'cuenta',
    'account',
    'perfil',
    'settings',
    'ajustes',
    'seguridad',
    'security',
    'oficial',
    'official',
    'contacto',
    'contact',
    'pagos',
    'payments',
    'facturacion',
    'billing',
    'status',
    'blog',
    'www',
    'app',
    'static',
    'assets',
])

export function isReservedBusinessSlug(slug: string) {
    return RESERVED_BUSINESS_SLUGS.has(slug) || slug.startsWith('pedilo')
}

/**
 * Mientras se escribe: "Tacos Don_Pepé" → "tacos-don-pepe". Deja un guion al final (se está
 * escribiendo la siguiente palabra); la validación lo marca si se queda así.
 */
export function normalizeSlugInput(value: string) {
    return value
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/[\s_.]+/g, '-')
        .replace(/[^a-z0-9-]/g, '')
        .replace(/-{2,}/g, '-')
        .replace(/^-+/, '')
        .slice(0, BUSINESS_SLUG_MAX_LENGTH)
}

/** URL sugerida a partir del nombre: "Taquería El Güero" → "taqueria-el-guero". */
export function suggestSlug(name: string) {
    return normalizeSlugInput(name).replace(/-+$/, '')
}

/** Caracteres invisibles o de control (permite U+200D, que une emojis como 👨‍🍳). */
export const HIDDEN_CHARACTERS = /(?!‍)[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u
export const HIDDEN_CHARACTERS_EXCEPT_NEWLINE = /(?![\n\r‍])[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u
