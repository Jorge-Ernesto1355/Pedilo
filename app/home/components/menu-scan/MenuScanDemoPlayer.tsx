'use client'

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import { useReducedMotion } from 'motion/react'
import { MenuPhotoPicker } from '@/app/(protected)/create-menu/features/menu-import/MenuPhotoPicker'
import { MenuScanAnimation } from '@/app/(protected)/create-menu/features/menu-import/MenuScanAnimation'
import { MenuScanSuccess } from '@/app/(protected)/create-menu/features/menu-import/MenuScanSuccess'
import { MenuDraftReview } from '@/app/(protected)/create-menu/features/menu-import/MenuDraftReview'
import { MenuSaveTimeline } from '@/app/(protected)/create-menu/features/menu-import/MenuSaveTimeline'
import { toEditableDraft } from '@/app/(protected)/create-menu/features/menu-import/menuImportDraft'
import {
    DEMO_DRAFT,
    DEMO_MENU,
    DEMO_PAYLOAD,
    demoImportResult,
} from '@/app/(protected)/create-menu/features/menu-import/demoMenu'
import { DEMO_MENU_PAGES } from './demoMenuPages'

/**
 * El escáner real de Pedilo reproduciéndose solo, con el menú de ejemplo: las mismas pantallas
 * que ve el dueño, pero sin servidor ni IA. Todo se deriva de (etapa, tiempo transcurrido), así
 * pausar es simplemente dejar de avanzar el reloj.
 */

type Stage = 'photos' | 'reading' | 'done' | 'review' | 'saving'

const STAGES: Array<{ id: Stage; ms: number }> = [
    { id: 'photos', ms: 2_100 },
    { id: 'reading', ms: 1_500 },
    { id: 'done', ms: 1_400 },
    { id: 'review', ms: 2_900 },
    { id: 'saving', ms: 5_200 },
]

/** Pasos visibles: «Leemos tu menú» agrupa la lectura y el resumen. */
const STEPS: Array<{ label: string; stages: Stage[]; caption: string }> = [
    {
        label: 'Subes fotos',
        stages: ['photos'],
        caption: 'Tomas una foto de cada página de tu menú impreso, hasta 4 por lectura.',
    },
    {
        label: 'Leemos tu menú',
        stages: ['reading', 'done'],
        caption: 'Pedilo lee nombres, precios y descripciones, y los agrupa por categoría.',
    },
    {
        label: 'Revisas',
        stages: ['review'],
        caption:
            'Corriges lo que quieras. Si un precio no se leyó, te lo marcamos para escribirlo.',
    },
    {
        label: 'Se guarda',
        stages: ['saving'],
        caption: 'Se crean las categorías y se agregan los productos a tu menú.',
    },
]

const TICK_MS = 100
const PHOTO_TIMES = [500, 1_100]
const PRESS_BEFORE_END_MS = 500
const REVIEW_SCROLL_AT = 800
const REVIEW_TYPING = [
    { at: 1_600, value: '3' },
    { at: 1_850, value: '38' },
]
const SAVE_RESPONSE_AT = 400
/**
 * Pasada del escáner en la demostración: el barrido termina a 1.36 s y la etapa (1.5 s) acaba
 * justo cuando los productos leídos empezarían a desvanecerse, así se ven completos al cambiar.
 */
const READING_CYCLE_SECONDS = 1.7
/** El resumen de la lectura termina de contar en menos de 1 s. */
const SUCCESS_SPEED = 2
/** La línea de tiempo del guardado va al doble: el menú de ejemplo se guarda en unos 3 s. */
const SAVE_SPEED = 2

const noop = () => undefined

export default function MenuScanDemoPlayer() {
    const reducedMotion = Boolean(useReducedMotion())
    const rootRef = useRef<HTMLDivElement>(null)
    const bodyRef = useRef<HTMLDivElement>(null)
    const [{ stageIndex, elapsed, cycle }, dispatch] = useReducer(clockReducer, {
        stageIndex: 0,
        elapsed: 0,
        cycle: 0,
    })
    const [userPaused, setUserPaused] = useState<boolean | null>(null)
    const [visible, setVisible] = useState(false)
    // Guarda en qué vuelta terminó el guardado: al cambiar de etapa deja de contar solo.
    const [finishedRun, setFinishedRun] = useState<string | null>(null)
    const run = `${stageIndex}-${cycle}`
    const saveFinished = finishedRun === run
    const finishSave = useCallback(() => setFinishedRun(run), [run])

    // Con «Reducir movimiento» no arranca sola: se recorre con los pasos.
    const paused = userPaused ?? reducedMotion
    const playing = visible && !paused
    const stage = STAGES[stageIndex]!
    const stepIndex = STEPS.findIndex((step) => step.stages.includes(stage.id))

    useEffect(() => {
        const node = rootRef.current
        if (!node || typeof IntersectionObserver === 'undefined') {
            setVisible(true)
            return
        }
        const observer = new IntersectionObserver(([entry]) => setVisible(entry!.isIntersecting), {
            threshold: 0.35,
        })
        observer.observe(node)
        return () => observer.disconnect()
    }, [])

    useEffect(() => {
        if (!playing) return
        const timer = window.setInterval(() => dispatch({ type: 'tick' }), TICK_MS)
        return () => window.clearInterval(timer)
    }, [playing])

    // En la revisión, baja hasta el producto sin precio antes de "escribirlo".
    const scrolledToPrice = stage.id === 'review' && elapsed >= REVIEW_SCROLL_AT
    useEffect(() => {
        const body = bodyRef.current
        if (!body) return
        if (!scrolledToPrice) {
            body.scrollTo({ top: 0 })
            return
        }
        const input = body.querySelector<HTMLElement>('[aria-label="Precio de Gringa de pastor"]')
        if (!input) return
        const top =
            input.getBoundingClientRect().top -
            body.getBoundingClientRect().top +
            body.scrollTop -
            body.clientHeight / 2
        body.scrollTo({ top: Math.max(0, top), behavior: reducedMotion ? 'auto' : 'smooth' })
    }, [scrolledToPrice, reducedMotion])

    function goToStep(index: number) {
        const step = STEPS[index]!
        const target = STAGES.findIndex((item) => item.id === step.stages[0])
        // En pausa se muestra la etapa ya resuelta; reproduciendo, empieza desde el inicio.
        dispatch({
            type: 'jump',
            stageIndex: target,
            elapsed: paused ? STAGES[target]!.ms - PRESS_BEFORE_END_MS - TICK_MS : 0,
        })
    }

    const pressing = elapsed >= stage.ms - PRESS_BEFORE_END_MS

    // Sin movimiento, la primera etapa se muestra ya resuelta (con las dos fotos puestas).
    const photoClock = reducedMotion && paused ? Infinity : elapsed
    const photos = DEMO_MENU_PAGES.filter((_, index) => photoClock >= PHOTO_TIMES[index]!)
    const typedPrice = REVIEW_TYPING.filter((step) => elapsed >= step.at).at(-1)?.value ?? ''
    const reviewCategories = useMemo(() => {
        const categories = toEditableDraft(DEMO_DRAFT)
        return categories.map((category) => ({
            ...category,
            products: category.products.map((product) =>
                product.name === 'Gringa de pastor' ? { ...product, price: typedPrice } : product,
            ),
        }))
    }, [typedPrice])
    const responded = stage.id === 'saving' && elapsed >= SAVE_RESPONSE_AT
    const saveResult = useMemo(
        () => (responded ? demoImportResult(DEMO_PAYLOAD) : null),
        [responded],
    )

    const frame = frameCopy(stage.id, photos.length, saveFinished)

    return (
        <div ref={rootRef} className="min-w-0">
            {/* Pasos: dicen dónde va la demostración y permiten saltar a cualquiera. */}
            <div className="flex items-center gap-2">
                <ol
                    className="grid min-w-0 flex-1 grid-cols-4 gap-1.5"
                    aria-label="Pasos del escáner"
                >
                    {STEPS.map((step, index) => {
                        const active = index === stepIndex
                        const stepStages = STAGES.filter((item) => step.stages.includes(item.id))
                        const stepTotal = stepStages.reduce((sum, item) => sum + item.ms, 0)
                        const before = stepStages
                            .slice(
                                0,
                                stepStages.findIndex((item) => item.id === stage.id),
                            )
                            .reduce((sum, item) => sum + item.ms, 0)
                        const fill = active
                            ? Math.min(1, (before + elapsed) / stepTotal)
                            : index < stepIndex
                              ? 1
                              : 0
                        return (
                            <li key={step.label} className="min-w-0">
                                <button
                                    type="button"
                                    onClick={() => goToStep(index)}
                                    aria-current={active ? 'step' : undefined}
                                    className="group block w-full rounded-lg pb-1 pt-1.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2451c5]"
                                >
                                    <span className="block h-1 overflow-hidden rounded-full bg-[#dce5f3]">
                                        <span
                                            className="block h-full origin-left rounded-full bg-[#2451c5]"
                                            style={{
                                                transform: `scaleX(${fill})`,
                                                transition:
                                                    active && playing
                                                        ? `transform ${TICK_MS}ms linear`
                                                        : 'none',
                                            }}
                                        />
                                    </span>
                                    <span
                                        className={`mt-2 block truncate text-xs font-bold sm:text-sm ${active ? 'text-[#12234a]' : 'text-[#65738a] group-hover:text-[#12234a]'}`}
                                    >
                                        <span className="tabular-nums">{index + 1}.</span>{' '}
                                        {step.label}
                                    </span>
                                </button>
                            </li>
                        )
                    })}
                </ol>
                <button
                    type="button"
                    onClick={() => setUserPaused(!paused)}
                    aria-label={paused ? 'Reproducir demostración' : 'Pausar demostración'}
                    className="grid size-10 shrink-0 place-items-center rounded-xl border border-[#dce5f3] bg-white text-[#12234a] transition-colors hover:border-[#9eb3d8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2451c5]"
                >
                    {paused ? (
                        <Play className="size-4" aria-hidden="true" />
                    ) : (
                        <Pause className="size-4" aria-hidden="true" />
                    )}
                </button>
            </div>
            <p className="mt-2 min-h-12 text-sm leading-6 text-[#4a5878]" aria-live="polite">
                {STEPS[stepIndex]!.caption}
            </p>

            {/* El escáner, tal cual. Es una reproducción: no recibe foco ni clics. */}
            <div
                inert
                aria-hidden="true"
                className="mt-4 overflow-hidden rounded-[24px] border border-[#dce5f3] bg-white shadow-[0_28px_80px_-40px_rgba(13,36,87,.45)]"
            >
                <div className="border-b border-[#e8eef6] px-5 py-4 sm:px-6">
                    <p className="font-display text-lg font-semibold tracking-[-0.03em] text-[#12234a] sm:text-xl">
                        {frame.title}
                    </p>
                    <p className="mt-1 truncate text-xs text-[#65738a] sm:text-sm">
                        {frame.description}
                    </p>
                </div>
                <div
                    ref={bodyRef}
                    className="h-[430px] overflow-hidden px-4 py-5 sm:h-[470px] sm:px-6"
                >
                    <div key={`${stage.id}-${cycle}`}>
                        {stage.id === 'photos' && (
                            <MenuPhotoPicker
                                photos={photos}
                                preparingCount={0}
                                maxPhotos={4}
                                onAddFiles={noop}
                                onRemove={noop}
                            />
                        )}
                        {stage.id === 'reading' && (
                            <MenuScanAnimation pages={2} cycleSeconds={READING_CYCLE_SECONDS} />
                        )}
                        {stage.id === 'done' && (
                            <MenuScanSuccess
                                products={10}
                                missingPrices={1}
                                categories={DEMO_DRAFT.categories.map((category) => ({
                                    name: category.name,
                                    products: category.products.length,
                                }))}
                                autoContinueMs={null}
                                onContinue={noop}
                                speed={SUCCESS_SPEED}
                            />
                        )}
                        {stage.id === 'review' && (
                            <MenuDraftReview
                                categories={reviewCategories}
                                existingCategories={DEMO_MENU.categories}
                                errors={{}}
                                warnings={[]}
                                onCategoryChange={noop}
                                onProductChange={noop}
                            />
                        )}
                        {stage.id === 'saving' && (
                            <MenuSaveTimeline
                                menuName={DEMO_MENU.name}
                                payload={DEMO_PAYLOAD}
                                result={saveResult}
                                failure={null}
                                skip={false}
                                speed={SAVE_SPEED}
                                onFinished={finishSave}
                            />
                        )}
                    </div>
                </div>
                <div className="flex justify-end border-t border-[#e8eef6] px-5 py-3.5 sm:px-6">
                    <span
                        className={`inline-flex min-h-10 items-center rounded-xl px-4 text-sm font-bold transition duration-150 ${
                            frame.primary
                                ? `bg-[#1e40af] text-white ${pressing && frame.press ? 'scale-95 bg-[#183991]' : ''} ${frame.disabled ? 'opacity-50' : ''}`
                                : 'text-[#65738a]'
                        }`}
                    >
                        {frame.action}
                    </span>
                </div>
            </div>
            <p className="mt-3 text-xs text-[#65738a]">
                Demostración acelerada con un menú de ejemplo. Con tus fotos, la lectura suele
                tardar más.
            </p>
        </div>
    )
}

type Clock = { stageIndex: number; elapsed: number; cycle: number }
type ClockAction = { type: 'tick' } | { type: 'jump'; stageIndex: number; elapsed: number }

/** Avanza el reloj; al terminar una etapa pasa a la siguiente y, tras la última, vuelve a empezar. */
function clockReducer(clock: Clock, action: ClockAction): Clock {
    if (action.type === 'jump')
        return { stageIndex: action.stageIndex, elapsed: action.elapsed, cycle: clock.cycle + 1 }
    const elapsed = clock.elapsed + TICK_MS
    if (elapsed < STAGES[clock.stageIndex]!.ms) return { ...clock, elapsed }
    const stageIndex = (clock.stageIndex + 1) % STAGES.length
    return { stageIndex, elapsed: 0, cycle: stageIndex === 0 ? clock.cycle + 1 : clock.cycle }
}

function frameCopy(stage: Stage, photos: number, saveFinished: boolean) {
    switch (stage) {
        case 'photos':
            return {
                title: 'Importar menú desde fotos',
                description: 'Toma una foto de cada página de tu menú impreso.',
                action: photos > 1 ? `Leer ${photos} fotos` : 'Leer menú',
                primary: true,
                press: true,
                disabled: photos === 0,
            }
        case 'reading':
            return {
                title: 'Importar menú desde fotos',
                description: 'Leyendo tus 2 fotos…',
                action: 'Cancelar lectura',
                primary: false,
                press: false,
                disabled: false,
            }
        case 'done':
            return {
                title: 'Importar menú desde fotos',
                description: 'Todavía no se guarda nada.',
                action: 'Revisar productos',
                primary: true,
                press: true,
                disabled: false,
            }
        case 'review':
            return {
                title: 'Revisa lo que leímos',
                description: 'Corrige nombres y precios antes de agregarlos.',
                action: 'Agregar 10 productos',
                primary: true,
                press: true,
                disabled: false,
            }
        case 'saving':
            return {
                title: saveFinished ? 'Menú actualizado' : 'Guardando tu menú',
                description: `Creamos cada categoría y le agregamos sus productos en “${DEMO_MENU.name}”.`,
                action: saveFinished ? 'Listo' : 'Guardando…',
                primary: saveFinished,
                press: false,
                disabled: false,
            }
    }
}
