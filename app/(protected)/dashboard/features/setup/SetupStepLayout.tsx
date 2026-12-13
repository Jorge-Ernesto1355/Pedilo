import type { ReactNode } from 'react'

/** Encabezado común de cada paso de la guía: título, explicación y el contenido del paso. */
export function SetupStepLayout({
    eyebrow,
    title,
    description,
    children,
}: {
    eyebrow: string
    title: string
    description: ReactNode
    children: ReactNode
}) {
    return (
        <div>
            <p className="text-xs font-bold uppercase tracking-[.14em] text-[#2451C5]">{eyebrow}</p>
            <h2 className="mt-2 font-display text-2xl leading-tight tracking-[-.04em] text-[#10224A] sm:text-3xl">
                {title}
            </h2>
            <div className="mt-2 max-w-[60ch] text-sm leading-6 text-[#52627B]">{description}</div>
            <div className="mt-6">{children}</div>
        </div>
    )
}

export const primaryButtonClass =
    'inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#1E40AF] px-4 text-sm font-bold text-white shadow-[0_10px_22px_rgb(30_64_175_/_0.18)] transition hover:bg-[#183991] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#1E40AF]/20 disabled:cursor-wait disabled:opacity-60'

export const secondaryButtonClass =
    'inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-[#C9D7EA] bg-white px-4 text-sm font-bold text-[#243556] transition hover:border-[#9EB3D8] hover:text-[#1E40AF] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#1E40AF]/15'

export const textButtonClass =
    'inline-flex h-11 items-center justify-center whitespace-nowrap rounded-xl px-3 text-sm font-semibold text-[#65738A] transition hover:text-[#243556] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#1E40AF]/15'
