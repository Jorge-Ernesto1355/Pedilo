import { notFound } from 'next/navigation'
import { CardErrorsPreview } from './CardErrorsPreview'

/** Vista previa temporal de los errores por submódulo. Solo existe en desarrollo. */
export default function CardErrorsPage() {
    if (process.env.NODE_ENV === 'production') notFound()
    return <CardErrorsPreview />
}
