'use client'

import Link from 'next/link'
import { ArrowRight, ExternalLink, PencilLine } from 'lucide-react'
import { primaryButtonClass, SetupStepLayout, textButtonClass } from './SetupStepLayout'

const linkClass =
    'inline-flex items-center gap-1.5 font-semibold text-[#2451C5] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2451C5]/30'

/** Paso 3 (opcional): ver el menú público tal como lo verán los clientes, antes de compartirlo. */
export function ReviewSetupStep({
    slug,
    productCount,
    isSaving,
    onReviewed,
    onSkip,
}: {
    slug: string
    productCount: number
    isSaving: boolean
    onReviewed: () => void
    onSkip: () => void
}) {
    const path = `/${slug}`

    return (
        <SetupStepLayout
            eyebrow="Paso 3 · Opcional"
            title="Así verán tu menú tus clientes"
            description={
                <p>
                    Revisa que nombres, precios e imágenes se vean bien. Si algo no te gusta,
                    edítalo y vuelve aquí: tu avance se guarda.
                </p>
            }
        >
            <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start">
                <div className="order-2 xl:order-1">
                    {productCount === 0 && (
                        <p className="mb-4 rounded-xl border border-[#F2D7A0] bg-[#FFF8EA] px-3.5 py-3 text-sm leading-6 text-[#7A5A12]">
                            Aún no tienes productos: tu menú se verá vacío hasta que los agregues.
                        </p>
                    )}
                    <ul className="list-disc space-y-1.5 pl-5 text-sm leading-6 text-[#4D5D78] marker:text-[#9EB3D8]">
                        <li>Que los precios sean los correctos.</li>
                        <li>Que cada producto esté en su categoría.</li>
                        <li>Que tu logo, portada y horario se vean bien.</li>
                    </ul>
                    <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:items-center">
                        <button
                            type="button"
                            onClick={onReviewed}
                            disabled={isSaving}
                            className={primaryButtonClass}
                        >
                            Se ve bien, continuar
                            <ArrowRight aria-hidden="true" className="size-4" />
                        </button>
                        <button
                            type="button"
                            onClick={onSkip}
                            disabled={isSaving}
                            className={textButtonClass}
                        >
                            Omitir por ahora
                        </button>
                    </div>
                    <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 border-t border-[#EEF2F8] pt-4 text-sm">
                        <Link href="/create-menu" className={linkClass}>
                            <PencilLine aria-hidden="true" className="size-4" />
                            Editar mi menú
                        </Link>
                        <a href={path} target="_blank" rel="noopener" className={linkClass}>
                            <ExternalLink aria-hidden="true" className="size-4" />
                            Abrir en otra pestaña
                        </a>
                    </div>
                </div>
                <div className="order-1 mx-auto w-full max-w-[360px] overflow-hidden rounded-[28px] border-[6px] border-[#D5DFEE] bg-white shadow-[0_18px_40px_-18px_rgb(18_35_74_/_0.45)] xl:order-2">
                    <iframe
                        src={path}
                        title="Vista previa de tu menú público"
                        loading="lazy"
                        className="block h-[min(62dvh,640px)] w-full"
                    />
                </div>
            </div>
        </SetupStepLayout>
    )
}
