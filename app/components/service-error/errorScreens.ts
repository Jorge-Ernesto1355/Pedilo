import {
    BookOpen,
    Lightbulb,
    Store,
    UserRound,
    type LucideIcon,
} from 'lucide-react'
import type { ErrorSceneName } from './ErrorScenes'

/** Lo que ve el dueño cuando una sección no logra cargar: escena, etiqueta y texto propios. */
export type ErrorScreenContent = {
    id: string
    scene: ErrorSceneName
    /** Solo la escena general: el ícono de la sección. */
    icon?: LucideIcon
    /** Nombre corto de la sección, arriba del título. */
    label: string
    title: string
    description: string
    /** Ruta del dashboard a la que corresponde (la más específica gana). */
    path: string
}

// Las secciones de la barra (Resumen, Mesas, Pedidos, Inventario) y del menú «Más» (Productos,
// Ventas, Clientes, Descuentos, Logros) tienen escena propia; las demás usan la general.
export const errorScreens: ErrorScreenContent[] = [
    {
        id: 'overview',
        scene: 'overview',
        label: 'Resumen',
        title: 'Tu resumen se quedó sin datos por ahora',
        description:
            'No pudimos calcular tus ventas ni la actividad del negocio. Tus números siguen guardados; vuelve a intentarlo en un momento.',
        path: '/dashboard',
    },
    {
        id: 'tables',
        scene: 'tables',
        label: 'Mesas',
        title: 'Tus mesas no responden por ahora',
        description:
            'No pudimos consultar el estado de tus mesas. Las cuentas abiertas siguen guardadas; reintenta para verlas de nuevo.',
        path: '/dashboard/tables',
    },
    {
        id: 'orders',
        scene: 'orders',
        label: 'Pedidos',
        title: 'Los pedidos están en pausa',
        description:
            'No pudimos traer los pedidos de tu negocio. Los que ya recibiste siguen guardados y aparecerán aquí en cuanto vuelva la conexión.',
        path: '/dashboard/orders',
    },
    {
        id: 'inventory',
        scene: 'inventory',
        label: 'Inventario',
        title: 'No pudimos contar tu inventario',
        description:
            'Tus existencias siguen guardadas, pero ahora no logramos consultarlas. Reintenta en un momento.',
        path: '/dashboard/inventory',
    },
    {
        id: 'products',
        scene: 'products',
        label: 'Productos',
        title: 'Tu catálogo no cargó',
        description:
            'No logramos traer tus productos y precios. Tu menú no cambió; reintenta para seguir administrándolo.',
        path: '/dashboard/products',
    },
    {
        id: 'sales',
        scene: 'sales',
        label: 'Ventas',
        title: 'Tus ventas no cargaron',
        description:
            'No pudimos consultar lo que vendiste en este periodo. Tus registros siguen guardados; reintenta en un momento.',
        path: '/dashboard/sales',
    },
    {
        id: 'customers',
        scene: 'customers',
        label: 'Clientes',
        title: 'No logramos encontrar a tus clientes',
        description:
            'Tu lista de clientes sigue guardada, pero ahora no pudimos consultarla. Reintenta en un momento.',
        path: '/dashboard/customers',
    },
    {
        id: 'discounts',
        scene: 'discounts',
        label: 'Descuentos',
        title: 'Tus descuentos no cargaron',
        description:
            'No pudimos consultar tus promociones. Las que ya tenías siguen igual; reintenta para administrarlas.',
        path: '/dashboard/discounts',
    },
    {
        id: 'achievements',
        scene: 'achievements',
        label: 'Logros',
        title: 'No pudimos abrir tu libreta',
        description:
            'Tus logros y sellos están guardados; solo no logramos consultarlos ahora. Inténtalo de nuevo.',
        path: '/dashboard/achievements',
    },
    {
        id: 'account',
        scene: 'generic',
        icon: UserRound,
        label: 'Cuenta',
        title: 'No pudimos cargar tu cuenta',
        description:
            'La información de tu cuenta no está disponible en este momento. Inténtalo nuevamente.',
        path: '/dashboard/account',
    },
    {
        id: 'insights',
        scene: 'generic',
        icon: Lightbulb,
        label: 'Insights',
        title: 'No pudimos preparar tus insights',
        description:
            'No logramos preparar las recomendaciones para este periodo. Inténtalo nuevamente.',
        path: '/dashboard/insights',
    },
    {
        id: 'menu',
        scene: 'generic',
        icon: BookOpen,
        label: 'Menú',
        title: 'Tu menú no cargó',
        description:
            'No logramos abrir el editor de tu menú. Nada de lo que guardaste se perdió; reintenta en un momento.',
        path: '/create-menu',
    },
]

export const genericErrorScreen: ErrorScreenContent = {
    id: 'generic',
    scene: 'generic',
    icon: Store,
    label: 'Pedilo',
    title: 'Algo no salió como esperábamos',
    description:
        'No pudimos mostrar esta sección por un problema inesperado. Tus datos no se han perdido; puedes intentarlo otra vez.',
    path: '/',
}

/**
 * El error boundary general: algo falló al pintar la página (no un servidor caído) en una ruta
 * sin escena propia, o se cayó la app completa.
 */
export const unexpectedErrorScreen: ErrorScreenContent = {
    id: 'unexpected',
    scene: 'unexpected',
    label: 'Pedilo',
    title: 'Algo no salió como esperábamos',
    description:
        'Se nos rompió algo al mostrar esta página. Tus datos no se han perdido; intenta de nuevo o vuelve al inicio.',
    path: '/',
}

export function errorScreen(id: string): ErrorScreenContent {
    if (id === unexpectedErrorScreen.id) return unexpectedErrorScreen
    return errorScreens.find((screen) => screen.id === id) ?? genericErrorScreen
}

/**
 * La pantalla de la sección que se quería abrir: la ruta más específica que coincida. Fuera de
 * las secciones conocidas, la del error inesperado.
 */
export function errorScreenForPath(pathname: string | null): ErrorScreenContent {
    if (!pathname) return unexpectedErrorScreen
    const match = errorScreens
        .filter((screen) =>
            screen.path === '/dashboard'
                ? pathname === '/dashboard' || pathname === '/dashboard/'
                : pathname === screen.path || pathname.startsWith(`${screen.path}/`),
        )
        .sort((a, b) => b.path.length - a.path.length)[0]
    return match ?? unexpectedErrorScreen
}
