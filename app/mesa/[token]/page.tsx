import type { Metadata } from 'next'
import { TableMenuScreen } from './TableMenuScreen'

// Página que abre el QR impreso de una mesa. Sin registro: el comensal pide con una sesión
// anónima de su navegador. noindex, no-store y no-referrer también van como cabeceras HTTP
// en next.config.ts. Siempre al momento: nunca prerenderizada ni cacheada.
export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
    title: 'Pide desde tu mesa | Pedilo',
    robots: { index: false, follow: false },
    referrer: 'no-referrer',
}

export default async function TableMenuRoute({ params, searchParams }: PageProps<'/mesa/[token]'>) {
    const { token } = await params
    const { cambio, aprobado } = await searchParams
    // Llega aquí después de cambiarse de mesa: se le confirma en la mesa nueva.
    const movedTo = typeof cambio === 'string' && /^\d{1,3}$/.test(cambio) ? cambio : null
    const movedNotice = movedTo
        ? aprobado === '1'
            ? `El mesero aprobó tu cambio. Ahora estás en la mesa ${movedTo}.`
            : `Listo. Ahora estás en la mesa ${movedTo}; tus pedidos y tu cuenta vienen contigo.`
        : undefined
    return <TableMenuScreen token={token} movedNotice={movedNotice} />
}
