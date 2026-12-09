import { notFound } from 'next/navigation'
import { ErrorScreensPreview } from './ErrorScreensPreview'

/** Vista previa de las pantallas de error por sección. Solo existe en desarrollo. */
export default function ErrorScreensPage() {
    if (process.env.NODE_ENV === 'production') notFound()
    return <ErrorScreensPreview />
}
