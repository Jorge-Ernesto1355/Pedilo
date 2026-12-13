'use client'

import type { CSSProperties } from 'react'
import { ArrowRight, Clock, ShoppingBag, Utensils } from 'lucide-react'
import { ProgressiveImage } from '@/app/(protected)/create-menu/features/business-profile/ProgressiveImage'
import { ClosedScene, type ClosedSceneName } from './ClosedScenes'
import { formatNextOpening } from './nextOpening'
import type { PublicBusiness } from './publicCatalog.types'
import type { PublicOrdering } from './publicCatalogApi'

type Delay = CSSProperties & { '--cr-delay': string }

/**
 * Textos según el motivo. El mensaje del servidor no se usa: lo arma él mismo ("Cerrado.
 * Abrimos…") y repetiría el título y la hora de apertura.
 */
export function closedCopy(ordering: PublicOrdering | null) {
    if (ordering?.reason === 'MENU_DISABLED')
        return {
            scene: 'paused' as ClosedSceneName,
            eyebrow: 'Pedidos en línea',
            title: 'Por ahora no estamos recibiendo pedidos',
            message: 'Puedes ver el menú mientras tanto.',
            status: 'Pedidos en pausa',
            banner: 'Pedidos en línea en pausa',
            bannerHint: 'Puedes ver el menú, pero por ahora no se pueden hacer pedidos.',
        }
    const lastOrderPassed = Boolean(ordering?.open)
    return {
        scene: 'closed' as ClosedSceneName,
        eyebrow: lastOrderPassed ? 'Último pedido' : 'Horario',
        title: lastOrderPassed ? 'Ya no estamos tomando pedidos' : 'Por ahora estamos cerrados',
        message: 'Puedes ver el menú mientras tanto. Los pedidos se activan en cuanto abramos.',
        status: 'Cerrado',
        banner: lastOrderPassed ? 'Ya no tomamos pedidos' : 'Cerrado por ahora',
        bannerHint: 'Puedes ver el menú; los pedidos se activan al abrir.',
    }
}

type ClosedRestaurantScreenProps = {
    business: Pick<PublicBusiness, 'name' | 'logoUrl' | 'logoBlurUrl'>
    /** Escena animada: cerrado por horario o pedidos en pausa. */
    scene?: ClosedSceneName
    /** Línea pequeña sobre el título (p. ej. "Horario"). */
    eyebrow?: string
    /** Genéricos a propósito: sirven para "cerrado" y para otros motivos de no tomar pedidos. */
    title: string
    message?: string | null
    nextOpenAt?: string | null
    /** Aclaración opcional bajo la hora (p. ej. que su pedido sigue guardado). */
    note?: string | null
    browseLabel?: string
    onBrowse: () => void
}

/** Pantalla completa cuando el restaurante no recibe pedidos: se puede seguir viendo el menú. */
export function ClosedRestaurantScreen({
    business,
    scene = 'closed',
    eyebrow,
    title,
    message,
    nextOpenAt,
    note,
    browseLabel = 'Ver el menú',
    onBrowse,
}: ClosedRestaurantScreenProps) {
    const opening = formatNextOpening(nextOpenAt)

    return (
        <main className="grid min-h-svh place-items-center bg-[#F5F8FC] px-4 py-6 text-[#12234A] sm:px-6 sm:py-10">
            <section
                aria-labelledby="closed-restaurant-title"
                data-testid="closed-restaurant"
                className="w-full max-w-[880px]"
            >
                <div className="cr-enter flex items-center gap-3 px-1">
                    <span className="relative grid size-11 shrink-0 place-items-center overflow-hidden rounded-full border-2 border-white bg-[#E8EEFF] text-[#2451C5] shadow-sm">
                        {business.logoUrl ? (
                            <ProgressiveImage
                                src={business.logoUrl}
                                placeholderSrc={business.logoBlurUrl}
                                alt=""
                                fallback={<Utensils className="size-5" />}
                                sizes="44px"
                                className="h-full w-full object-cover"
                            />
                        ) : (
                            <Utensils aria-hidden="true" className="size-5" />
                        )}
                    </span>
                    <p className="min-w-0 truncate font-display text-lg tracking-[-.04em] text-[#10224A]">
                        {business.name}
                    </p>
                </div>

                <div
                    className="cr-enter @container mt-4 overflow-hidden rounded-[24px] border border-[#DCE5F3] bg-white shadow-[0_26px_70px_-48px_rgba(19,49,117,.42)]"
                    style={{ '--cr-delay': '70ms' } as Delay}
                >
                    <div className="grid items-stretch @2xl:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
                        <div className="grid place-items-center border-b border-[#E8EEF6] bg-[#F5F8FC] px-6 pb-3 pt-7 @2xl:border-b-0 @2xl:border-r @2xl:px-8 @2xl:py-10">
                            <ClosedScene scene={scene} className="w-full max-w-[320px]" />
                        </div>
                        <div className="flex flex-col justify-center px-6 py-7 @md:px-9 @2xl:py-10">
                            {eyebrow && (
                                <p className="text-xs font-bold uppercase tracking-[.16em] text-[#A2560A]">
                                    {eyebrow}
                                </p>
                            )}
                            <h1
                                id="closed-restaurant-title"
                                className="mt-2 font-display text-[clamp(1.6rem,5.4vw,2.1rem)] leading-[1.08] tracking-[-.045em] text-[#10224A] [text-wrap:balance]"
                            >
                                {title}
                            </h1>
                            {message && (
                                <p
                                    data-testid="closed-restaurant-message"
                                    className="mt-3 max-w-md text-[15px] leading-6 text-[#52627B]"
                                >
                                    {message}
                                </p>
                            )}
                            {opening && (
                                <p
                                    className="cr-enter mt-5 flex items-center gap-3 rounded-xl border border-[#F1D9B5] bg-[#FFF9F0] px-3.5 py-3 text-sm font-bold text-[#7A3E06]"
                                    style={{ '--cr-delay': '180ms' } as Delay}
                                >
                                    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#FFEBD0] text-[#A2560A]">
                                        <Clock aria-hidden="true" className="size-4" />
                                    </span>
                                    {opening}
                                </p>
                            )}
                            {note && (
                                <p className="mt-4 flex items-start gap-2.5 text-sm leading-6 text-[#52627B]">
                                    <ShoppingBag
                                        aria-hidden="true"
                                        className="mt-1 size-4 shrink-0 text-[#2451C5]"
                                    />
                                    {note}
                                </p>
                            )}
                            <button
                                type="button"
                                onClick={onBrowse}
                                className="group mt-6 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#1E40AF] px-5 text-sm font-bold text-white shadow-[0_10px_22px_-14px_rgba(30,64,175,.9)] transition hover:bg-[#17358F] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#1E40AF]/20 @2xl:w-auto @2xl:self-start"
                            >
                                {browseLabel}
                                <ArrowRight
                                    aria-hidden="true"
                                    className="size-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none"
                                />
                            </button>
                        </div>
                    </div>
                </div>
            </section>
        </main>
    )
}

/** Aviso pequeño mientras se navega el menú sin poder pedir. */
export function ClosedMenuBanner({
    title,
    hint,
    nextOpenAt,
}: {
    title: string
    hint: string
    nextOpenAt?: string | null
}) {
    const opening = formatNextOpening(nextOpenAt)
    return (
        <div
            role="status"
            data-testid="closed-menu-banner"
            className="cr-enter mt-4 flex items-start gap-3 rounded-2xl border border-[#F1D9B5] bg-[#FFF9F0] px-4 py-3 text-sm text-[#7A3E06]"
        >
            <span aria-hidden="true" className="mt-[5px] grid size-3 shrink-0 place-items-center">
                <span className="cr-dot size-2.5 rounded-full bg-[#C46A11]" />
            </span>
            <p className="leading-5">
                <span className="font-bold">{title}.</span>{' '}
                {opening ? `${opening}. ` : ''}
                <span className="text-[#8A5A1F]">{hint}</span>
            </p>
        </div>
    )
}
