'use client'

import Link from 'next/link'
import { ArrowRight, Check } from 'lucide-react'
import { countFinishedSteps, SETUP_PATH, SETUP_STEP_COPY } from './setupSteps'
import { useBusinessSetup } from './useBusinessSetup'

/**
 * En el resumen del dashboard, mientras falten pasos para vender: qué falta y un acceso directo
 * para seguir. Al terminar desaparece (lo demás se administra desde «Negocio»).
 */
export function SetupProgressCard() {
    const setup = useBusinessSetup()
    const data = setup.data
    if (!data || data.completed || !data.nextStep) return null
    const finished = countFinishedSteps(data)

    return (
        <section
            aria-labelledby="setup-progress-title"
            className="rounded-[24px] border border-[#C9D7EA] bg-white p-5 shadow-[0_8px_30px_rgba(30,50,120,0.06)] sm:p-6"
        >
            <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                <div className="min-w-0">
                    <p className="text-xs font-bold uppercase tracking-[.14em] text-[#2451C5]">
                        Configura tu negocio · {finished} de {data.steps.length}
                    </p>
                    <h2
                        id="setup-progress-title"
                        className="mt-1.5 text-lg font-bold leading-snug text-[#10224A]"
                    >
                        {SETUP_STEP_COPY[data.nextStep].nextAction}
                    </h2>
                    <ol className="mt-3 flex flex-wrap gap-x-5 gap-y-2" aria-label="Pasos">
                        {data.steps.map((step) => {
                            const done = step.status !== 'pending'
                            return (
                                <li
                                    key={step.id}
                                    className={`flex items-center gap-1.5 text-sm ${done ? 'text-[#65738A]' : step.id === data.nextStep ? 'font-semibold text-[#10224A]' : 'text-[#4D5D78]'}`}
                                >
                                    <span
                                        aria-hidden="true"
                                        className={`grid size-4 place-items-center rounded-full ${done ? 'bg-[#2E9B62] text-white' : 'border border-[#9EB3D8]'}`}
                                    >
                                        {done && <Check className="size-2.5" strokeWidth={3} />}
                                    </span>
                                    {SETUP_STEP_COPY[step.id].label}
                                    <span className="sr-only">
                                        {done ? ' (listo)' : ' (pendiente)'}
                                    </span>
                                </li>
                            )
                        })}
                    </ol>
                </div>
                <Link
                    href={SETUP_PATH}
                    className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#1E40AF] px-5 text-sm font-bold text-white shadow-[0_10px_22px_rgb(30_64_175_/_0.18)] transition hover:bg-[#183991] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#1E40AF]/20"
                >
                    Continuar
                    <ArrowRight aria-hidden="true" className="size-4" />
                </Link>
            </div>
        </section>
    )
}
