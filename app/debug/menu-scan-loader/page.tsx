import { notFound } from 'next/navigation'
import { MenuScanLoaderPreview } from './MenuScanLoaderPreview'

/** Vista previa de la animación de lectura del escáner de menús. Solo existe en desarrollo. */
export default function MenuScanLoaderPage() {
    if (process.env.NODE_ENV === 'production') notFound()
    return <MenuScanLoaderPreview />
}
