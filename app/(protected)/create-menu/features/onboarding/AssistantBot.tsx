'use client'

import dynamic from 'next/dynamic'
import { useEffect, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'

/** El avatar del asistente (también lo usa la guía de primeros pasos). */
export const BotAvatarCanvas = dynamic(
    () => import('bot-avatars').then((module) => module.BotAvatar),
    {
        ssr: false,
    },
)

type AssistantBotProps = {
    /** Nombre accesible del asistente (p. ej. «Guía para crear tu negocio»). */
    label: string
    open: boolean
    onOpenChange: (open: boolean) => void
    /** Sube el asistente sobre el botón flotante «Nueva orden», que usa la misma esquina. */
    raised?: boolean
    children: ReactNode
}

/**
 * El asistente de Pedilo: el avatar en la esquina y su globo de conversación. Lo usan la guía
 * para crear el negocio y el recordatorio de los primeros pasos; el contenido lo pone cada uno.
 * En móvil el globo ocupa el ancho de la pantalla sobre el avatar; en escritorio va a su lado.
 */
export function AssistantBot({
    label,
    open,
    onOpenChange,
    raised = false,
    children,
}: AssistantBotProps) {
    const [visible, setVisible] = useState(false)
    const [isMobile, setIsMobile] = useState(false)

    useEffect(() => {
        const media = window.matchMedia('(max-width: 639px)')
        const updateSize = () => setIsMobile(media.matches)
        updateSize()
        media.addEventListener('change', updateSize)
        return () => media.removeEventListener('change', updateSize)
    }, [])

    // Entra un momento después de la página, para que se note que llega a ayudar.
    useEffect(() => {
        const timer = window.setTimeout(() => setVisible(true), 600)
        return () => window.clearTimeout(timer)
    }, [])

    if (!visible) return null

    return (
        <aside
            aria-label={label}
            className={`pointer-events-none fixed inset-x-4 z-50 flex flex-col items-end gap-3 animate-[onboarding-bot-in_300ms_ease-out] motion-reduce:animate-none sm:inset-x-auto sm:right-6 sm:flex-row sm:items-end ${raised ? 'bottom-[calc(var(--mobile-nav-h)+4.75rem)] sm:bottom-[calc(var(--mobile-nav-h)+5.25rem)]' : 'bottom-[calc(var(--mobile-nav-h)+1rem)] sm:bottom-[calc(var(--mobile-nav-h)+1.5rem)]'}`}
        >
            {open && (
                <div className="pointer-events-auto relative w-full origin-bottom-right animate-[onboarding-bubble-in_200ms_ease-out] rounded-[22px] border border-[#E6EAF5] bg-white text-[#3B4560] shadow-[0_8px_30px_rgba(30,50,120,0.14)] motion-reduce:animate-none sm:w-[360px]">
                    <svg
                        aria-hidden="true"
                        viewBox="0 0 16 22"
                        className="absolute -right-[14px] bottom-4 hidden h-[22px] w-4 overflow-visible sm:block"
                    >
                        <path
                            d="M0.5 0.5C1.8 8 6 15.7 15 20.5L0.5 21.5V0.5Z"
                            fill="white"
                            stroke="#E6EAF5"
                            strokeLinejoin="round"
                        />
                        <path d="M0.5 1V21" stroke="white" strokeWidth="1.5" />
                    </svg>
                    <button
                        type="button"
                        onClick={() => onOpenChange(false)}
                        aria-label="Minimizar asistente"
                        className="absolute right-2.5 top-2.5 z-10 grid size-7 place-items-center rounded-md text-[#9AA3B5] transition hover:bg-slate-50 hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
                    >
                        <X aria-hidden="true" className="size-4" />
                    </button>
                    <div className="max-h-[min(60dvh,520px)] overflow-y-auto p-4 pr-11">
                        {children}
                    </div>
                </div>
            )}
            <button
                type="button"
                aria-label={open ? 'Minimizar asistente' : 'Abrir asistente'}
                aria-expanded={open}
                onClick={() => onOpenChange(!open)}
                className="pointer-events-auto grid shrink-0 place-items-center rounded-full focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-300"
            >
                <BotAvatarCanvas type="clover" state="default" size={isMobile ? 56 : 72} />
            </button>
        </aside>
    )
}
