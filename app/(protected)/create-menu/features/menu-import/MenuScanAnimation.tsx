'use client'

import { useEffect, useState } from 'react'
import {
    animate,
    motion,
    useMotionValue,
    useReducedMotion,
    useTransform,
    type MotionValue,
} from 'motion/react'
import { ArrowRight, Check } from 'lucide-react'

/**
 * Animación mientras la IA lee el menú: una hoja de menú impresa pasa por un escáner, cada renglón
 * se marca cuando la línea lo cruza (categorías en azul oscuro, nombres en azul, precios en verde,
 * descripciones en gris) y a la derecha aparece como producto ya ordenado. Cuenta la historia
 * real del proceso: papel → productos con precio.
 *
 * Todo se mueve con un solo `MotionValue` (progreso del barrido, 0 → 1), así que no hay renders
 * de React por cuadro. Con «reducir movimiento» se muestra la hoja ya leída, sin barrido.
 */

const CYCLE_SECONDS = 3.8
/** Parte del ciclo en la que la línea baja; el resto sostiene lo leído y lo desvanece. */
const SWEEP = 0.8
const FADE_START = 0.88

type PaperLine =
    | { kind: 'section'; y: number; width: number }
    | { kind: 'product'; y: number; width: number; description?: number }

// Posiciones relativas a la hoja (0 = arriba, 1 = abajo). Fijas: la animación es idéntica siempre.
const LINES: PaperLine[] = [
    { kind: 'section', y: 0.19, width: 30 },
    { kind: 'product', y: 0.265, width: 44, description: 52 },
    { kind: 'product', y: 0.36, width: 36 },
    { kind: 'product', y: 0.43, width: 50 },
    { kind: 'product', y: 0.5, width: 40 },
    { kind: 'section', y: 0.61, width: 26 },
    { kind: 'product', y: 0.685, width: 38 },
    { kind: 'product', y: 0.755, width: 47, description: 44 },
    { kind: 'product', y: 0.85, width: 33 },
]

const STEPS = [
    { until: 6, label: 'Buscando las secciones del menú' },
    { until: 16, label: 'Leyendo productos y precios' },
    { until: 28, label: 'Revisando descripciones y tamaños' },
    { until: Infinity, label: 'Armando tu borrador para revisar' },
] as const

/** Momento del ciclo en que la línea de escaneo cruza el renglón. */
const reachedAt = (y: number) => y * SWEEP

function useReveal(progress: MotionValue<number>, y: number) {
    const at = reachedAt(y)
    return useTransform(progress, [at - 0.012, at + 0.03, FADE_START, 0.97], [0, 1, 1, 0])
}

export function MenuScanAnimation({
    pages,
    cycleSeconds = CYCLE_SECONDS,
}: {
    pages: number
    /** Duración de una pasada del escáner; la demostración del home la acorta. */
    cycleSeconds?: number
}) {
    const reducedMotion = useReducedMotion()
    const progress = useMotionValue(reducedMotion ? FADE_START - 0.01 : 0)
    const [elapsed, setElapsed] = useState(0)

    useEffect(() => {
        if (reducedMotion) {
            progress.set(FADE_START - 0.01)
            return
        }
        const controls = animate(progress, [0, 1], {
            duration: cycleSeconds,
            ease: 'linear',
            repeat: Infinity,
        })
        return () => controls.stop()
    }, [progress, reducedMotion, cycleSeconds])

    useEffect(() => {
        const startedAt = Date.now()
        const timer = window.setInterval(
            () => setElapsed(Math.floor((Date.now() - startedAt) / 1000)),
            1000,
        )
        return () => window.clearInterval(timer)
    }, [])

    const beamTop = useTransform(progress, [0, SWEEP, 1], ['0%', '100%', '100%'])
    const beamOpacity = useTransform(progress, [0, 0.03, SWEEP - 0.04, SWEEP, 1], [0, 1, 1, 0, 0])
    const currentStep = STEPS.findIndex((step) => elapsed < step.until)
    const minutes = Math.floor(elapsed / 60)
    const seconds = String(elapsed % 60).padStart(2, '0')

    return (
        <div className="mx-auto w-full max-w-[520px]">
            <div
                className="flex items-stretch justify-center gap-3 sm:gap-5"
                aria-hidden="true"
                data-testid="menu-scan-animation"
            >
                {/* Hoja del menú impreso con el escáner encima. */}
                <div className="relative w-[46%] max-w-[210px] shrink-0">
                    {pages > 1 && (
                        <>
                            <div className="absolute inset-0 translate-x-2.5 translate-y-2 rotate-[4deg] rounded-[10px] border border-[#E8E2D2] bg-[#FBF8F0]" />
                            {pages > 2 && (
                                <div className="absolute inset-0 -translate-x-2 translate-y-1.5 -rotate-[3deg] rounded-[10px] border border-[#E8E2D2] bg-[#FBF8F0]" />
                            )}
                        </>
                    )}
                    <div className="relative aspect-[3/4] overflow-hidden rounded-[10px] border border-[#E8E2D2] bg-[#FFFDF7] shadow-[0_18px_40px_-24px_rgba(16,34,74,.45)]">
                        {/* Encabezado del menú: nombre del lugar. */}
                        <div className="absolute left-1/2 top-[6.5%] h-[3.2%] w-[42%] -translate-x-1/2 rounded-full bg-[#3A3326]/70" />
                        <div className="absolute left-1/2 top-[11.5%] h-[1.6%] w-[24%] -translate-x-1/2 rounded-full bg-[#3A3326]/25" />
                        {LINES.map((line) => (
                            <PaperRow key={line.y} line={line} progress={progress} />
                        ))}
                        {/* Línea de escaneo con su estela. */}
                        <motion.div
                            className="pointer-events-none absolute inset-x-0"
                            style={{ top: beamTop, opacity: beamOpacity }}
                        >
                            <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-b from-[#2451C5]/0 to-[#2451C5]/[.13]" />
                            <div className="absolute inset-x-0 -bottom-px h-[2px] bg-[#2451C5] shadow-[0_0_14px_2px_rgba(36,81,197,.55)]" />
                        </motion.div>
                    </div>
                    <ViewfinderCorners />
                </div>

                <ArrowRight className="size-4 shrink-0 self-center text-[#9EB3D8]" />

                {/* Lo que sale del escaneo: productos ya ordenados. */}
                {/* Misma altura que la hoja: lo que no cabe se desvanece hacia abajo, como una lista que sigue. */}
                <div className="relative min-w-0 flex-1 overflow-hidden">
                    <div className="absolute inset-x-0 top-0 space-y-1.5 [mask-image:linear-gradient(to_bottom,black_78%,transparent)] sm:static sm:[mask-image:none]">
                        {LINES.map((line) => (
                            <ExtractedItem key={line.y} line={line} progress={progress} />
                        ))}
                    </div>
                </div>
            </div>

            <div className="mt-7 text-center">
                <h3 className="font-display text-xl tracking-[-.03em] text-[#10224A]">
                    Leyendo {pages === 1 ? 'tu menú' : `${pages} páginas`}…
                </h3>
                <p className="mt-1 text-sm leading-6 text-[#65738A]">
                    {elapsed >= 60
                        ? 'Está tardando un poco más de lo normal. Seguimos leyendo.'
                        : 'Suele tardar entre 15 y 60 segundos. No cierres esta ventana.'}
                </p>
            </div>

            <ol className="mx-auto mt-5 max-w-[340px] space-y-2">
                {STEPS.map((step, index) => {
                    const state =
                        index < currentStep ? 'done' : index === currentStep ? 'current' : 'next'
                    return (
                        <li
                            key={step.label}
                            className={`flex items-center gap-2.5 text-sm transition-colors duration-500 ${state === 'next' ? 'text-[#A3AEBF]' : state === 'current' ? 'font-semibold text-[#10224A]' : 'text-[#65738A]'}`}
                            aria-current={state === 'current' ? 'step' : undefined}
                        >
                            <StepMark state={state} reducedMotion={Boolean(reducedMotion)} />
                            <span className="flex-1">{step.label}</span>
                            {state === 'current' && (
                                <span
                                    className="text-xs font-semibold tabular-nums text-[#8996A9]"
                                    aria-hidden="true"
                                >
                                    {minutes}:{seconds}
                                </span>
                            )}
                        </li>
                    )
                })}
            </ol>
        </div>
    )
}

function PaperRow({ line, progress }: { line: PaperLine; progress: MotionValue<number> }) {
    const reveal = useReveal(progress, line.y)
    const top = `${line.y * 100}%`

    if (line.kind === 'section')
        return (
            <div className="absolute left-[10%] right-[10%]" style={{ top }}>
                <div
                    className="relative h-[7px] rounded-full bg-[#3A3326]/60"
                    style={{ width: `${line.width}%` }}
                >
                    <motion.span
                        className="absolute -inset-x-[5px] -inset-y-[4px] origin-left rounded-[4px] border-[1.5px] border-[#10224A] bg-[#10224A]/[.08]"
                        style={{ opacity: reveal, scaleX: reveal }}
                    />
                </div>
            </div>
        )

    return (
        <div className="absolute left-[10%] right-[10%]" style={{ top }}>
            <div className="flex items-center gap-1">
                <div
                    className="relative h-[5px] shrink-0 rounded-full bg-[#3A3326]/40"
                    style={{ width: `${line.width}%` }}
                >
                    <motion.span
                        className="absolute -inset-x-[4px] -inset-y-[3.5px] origin-left rounded-[3px] border-[1.5px] border-[#2451C5] bg-[#2451C5]/[.12]"
                        style={{ opacity: reveal, scaleX: reveal }}
                    />
                </div>
                <div className="h-0 flex-1 border-b-[1.5px] border-dotted border-[#D6CDB9]" />
                <div className="relative h-[5px] w-[13%] shrink-0 rounded-full bg-[#3A3326]/55">
                    <motion.span
                        className="absolute -inset-x-[4px] -inset-y-[3.5px] origin-right rounded-[3px] border-[1.5px] border-[#23814C] bg-[#23814C]/[.12]"
                        style={{ opacity: reveal, scaleX: reveal }}
                    />
                </div>
            </div>
            {line.description && (
                <div
                    className="relative mt-[5px] h-[3px] rounded-full bg-[#3A3326]/20"
                    style={{ width: `${line.description}%` }}
                >
                    <motion.span
                        className="absolute -inset-x-[3px] -inset-y-[3px] origin-left rounded-[3px] border border-[#8996A9] bg-[#8996A9]/[.1]"
                        style={{ opacity: reveal, scaleX: reveal }}
                    />
                </div>
            )}
        </div>
    )
}

function ExtractedItem({ line, progress }: { line: PaperLine; progress: MotionValue<number> }) {
    const reveal = useReveal(progress, line.y)
    const x = useTransform(reveal, [0, 1], [-10, 0])

    if (line.kind === 'section')
        return (
            <motion.div
                className="flex items-center gap-1.5 pt-1.5 first:pt-0"
                style={{ opacity: reveal, x }}
            >
                <span
                    className="h-[7px] rounded-full bg-[#10224A]/80"
                    style={{ width: `${line.width + 18}%` }}
                />
            </motion.div>
        )

    return (
        <motion.div
            className="flex items-center gap-2 rounded-lg border border-[#DCE5F3] bg-white px-2 py-1.5 shadow-[0_4px_12px_-10px_rgba(16,34,74,.5)]"
            style={{ opacity: reveal, x }}
        >
            <span className="min-w-0 flex-1 space-y-1">
                <span
                    className="block h-[6px] rounded-full bg-[#2451C5]/35"
                    style={{ width: `${line.width + 30}%` }}
                />
                {line.description && (
                    <span
                        className="block h-[4px] rounded-full bg-[#8996A9]/30"
                        style={{ width: `${line.description + 20}%` }}
                    />
                )}
            </span>
            <span className="shrink-0 rounded-md bg-[#E5F4EC] px-1.5 py-0.5 text-[10px] font-bold leading-none text-[#23814C]">
                $ ··
            </span>
        </motion.div>
    )
}

function ViewfinderCorners() {
    const corner = 'absolute size-4 border-[#2451C5]'
    return (
        <>
            <span className={`${corner} -left-2 -top-2 rounded-tl-md border-l-2 border-t-2`} />
            <span className={`${corner} -right-2 -top-2 rounded-tr-md border-r-2 border-t-2`} />
            <span className={`${corner} -bottom-2 -left-2 rounded-bl-md border-b-2 border-l-2`} />
            <span className={`${corner} -bottom-2 -right-2 rounded-br-md border-b-2 border-r-2`} />
        </>
    )
}

function StepMark({
    state,
    reducedMotion,
}: {
    state: 'done' | 'current' | 'next'
    reducedMotion: boolean
}) {
    if (state === 'done')
        return (
            <span className="grid size-5 shrink-0 place-items-center rounded-full bg-[#E5F4EC] text-[#23814C]">
                <Check className="size-3" strokeWidth={3} aria-hidden="true" />
            </span>
        )
    if (state === 'current')
        return (
            <span className="relative grid size-5 shrink-0 place-items-center" aria-hidden="true">
                {!reducedMotion && (
                    <span className="absolute inset-0 animate-ping rounded-full bg-[#2451C5]/25" />
                )}
                <span className="size-2.5 rounded-full bg-[#2451C5]" />
            </span>
        )
    return (
        <span className="grid size-5 shrink-0 place-items-center" aria-hidden="true">
            <span className="size-2 rounded-full border-[1.5px] border-[#C8D1DE]" />
        </span>
    )
}
