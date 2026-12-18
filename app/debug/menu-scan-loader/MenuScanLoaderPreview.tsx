'use client'

import { useEffect, useMemo, useState } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MenuImportModal } from '@/app/(protected)/create-menu/features/menu-import/MenuImportModal'
import { MenuImportServiceContext } from '@/app/(protected)/create-menu/features/menu-import/menuImportService'
import { MenuScanSuccess } from '@/app/(protected)/create-menu/features/menu-import/MenuScanSuccess'
import { MenuSaveTimeline } from '@/app/(protected)/create-menu/features/menu-import/MenuSaveTimeline'
import type { MenuImportResult } from '@/app/(protected)/create-menu/features/menu-import/menuImport.types'
import {
    createDemoMenuImportService,
    demoImportResult,
    DEMO_DRAFT,
    DEMO_PAYLOAD,
    DEMO_MENU,
    type DemoOutcome,
} from './demoMenuImportService'
import { MenuScanAnimation } from '@/app/(protected)/create-menu/features/menu-import/MenuScanAnimation'
import {
    MenuPhotoPicker,
    type PickerPhoto,
} from '@/app/(protected)/create-menu/features/menu-import/MenuPhotoPicker'
import { prepareMenuPhoto } from '@/app/(protected)/create-menu/features/menu-import/prepareMenuPhoto'

const MAX_PHOTOS = 4

/** La zona de fotos real, con estado local: aquí nada se envía al servidor. */
function PhotoPickerPreview() {
    const [photos, setPhotos] = useState<PickerPhoto[]>([])
    const [preparingCount, setPreparingCount] = useState(0)

    async function addFiles(files: File[]) {
        const accepted = files
            .filter((file) => file.type.startsWith('image/'))
            .slice(0, Math.max(0, MAX_PHOTOS - photos.length - preparingCount))
        setPreparingCount((count) => count + accepted.length)
        for (const file of accepted) {
            try {
                const { previewUrl } = await prepareMenuPhoto(file)
                setPhotos((current) => [...current, { id: crypto.randomUUID(), previewUrl }])
            } catch {
                // En la vista previa basta con ignorar la foto que no abre.
            } finally {
                setPreparingCount((count) => Math.max(0, count - 1))
            }
        }
    }

    return (
        <MenuPhotoPicker
            photos={photos}
            preparingCount={preparingCount}
            maxPhotos={MAX_PHOTOS}
            onAddFiles={(files) => void addFiles(files)}
            onRemove={(id) =>
                setPhotos((current) => {
                    const photo = current.find((item) => item.id === id)
                    if (photo) URL.revokeObjectURL(photo.previewUrl)
                    return current.filter((item) => item.id !== id)
                })
            }
        />
    )
}

const PAGE_OPTIONS = [1, 2, 3, 4] as const
const READING_OPTIONS = [
    { ms: 5_000, label: '5 s' },
    { ms: 15_000, label: '15 s' },
    { ms: 40_000, label: '40 s' },
    { ms: 70_000, label: '70 s' },
] as const
const OUTCOME_OPTIONS: Array<{ value: DemoOutcome; label: string }> = [
    { value: 'success', label: 'Lee el menú' },
    { value: 'nothing-found', label: 'No encuentra productos' },
    { value: 'failed', label: 'Falla la lectura' },
    { value: 'save-failed', label: 'Falla al guardar' },
    { value: 'save-item-failed', label: 'Falla un producto' },
]
const VIEWS = [
    { value: 'flow', label: 'Proceso completo' },
    { value: 'photos', label: 'Elegir fotos' },
    { value: 'reading', label: 'Lectura' },
    { value: 'done', label: 'Terminado' },
    { value: 'saving', label: 'Guardado' },
] as const
type View = (typeof VIEWS)[number]['value']

/** El menú de ejemplo con sus ingredientes detectados (el home no los muestra). */
const SAVING_PAYLOAD = {
    ...DEMO_PAYLOAD,
    ingredients: (DEMO_DRAFT.ingredients ?? []).map(({ name, unit }) => ({ name, unit })),
    recipes: [
        {
            name: 'Base de Tacos',
            existingTemplateId: null,
            lines: [
                { ingredient: 'Cebolla', quantity: 15 },
                { ingredient: 'Cilantro', quantity: 5 },
            ],
            products: [0, 1, 2].map((productIndex) => ({ categoryIndex: 0, productIndex })),
        },
    ],
}

/** La línea de tiempo del guardado sola: el «servidor» responde en 900 ms. */
function SavingPreview() {
    const [result, setResult] = useState<MenuImportResult | null>(null)
    const [done, setDone] = useState(false)
    useEffect(() => {
        const timer = window.setTimeout(() => setResult(demoImportResult(SAVING_PAYLOAD)), 900)
        return () => window.clearTimeout(timer)
    }, [])
    return (
        <div className="space-y-3">
            <MenuSaveTimeline
                menuName={DEMO_MENU.name}
                payload={SAVING_PAYLOAD}
                result={result}
                failure={null}
                skip={false}
                onFinished={() => setDone(true)}
            />
            <p className="text-center text-xs text-[#8996A9]">
                {done ? 'Terminó: en el escáner aparece el botón «Listo».' : 'Reproduciendo…'}
            </p>
        </div>
    )
}

const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } })

function Toggle({
    active,
    onClick,
    children,
}: {
    active: boolean
    onClick: () => void
    children: React.ReactNode
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            className={`rounded-lg border px-3 py-1.5 text-sm font-bold transition ${active ? 'border-[#1E40AF] bg-[#1E40AF] text-white' : 'border-[#C9D7EA] bg-white text-[#243556] hover:border-[#9EB3D8]'}`}
        >
            {children}
        </button>
    )
}

/** El escáner real (modal, pasos y revisión) con una API simulada: no llama a la IA. */
function FullFlowPreview() {
    const [readingMs, setReadingMs] = useState<number>(READING_OPTIONS[0].ms)
    const [outcome, setOutcome] = useState<DemoOutcome>('success')
    const [open, setOpen] = useState(false)
    const [session, setSession] = useState(0)
    const service = useMemo(
        () => createDemoMenuImportService({ readingMs, outcome }),
        [readingMs, outcome],
    )

    return (
        <div className="space-y-5">
            <div>
                <p className="text-xs font-bold uppercase tracking-[.13em] text-[#8996A9]">
                    Tiempo que tarda la lectura
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                    {READING_OPTIONS.map((option) => (
                        <Toggle
                            key={option.ms}
                            active={readingMs === option.ms}
                            onClick={() => setReadingMs(option.ms)}
                        >
                            {option.label}
                        </Toggle>
                    ))}
                </div>
            </div>
            <div>
                <p className="text-xs font-bold uppercase tracking-[.13em] text-[#8996A9]">
                    Resultado
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                    {OUTCOME_OPTIONS.map((option) => (
                        <Toggle
                            key={option.value}
                            active={outcome === option.value}
                            onClick={() => setOutcome(option.value)}
                        >
                            {option.label}
                        </Toggle>
                    ))}
                </div>
            </div>
            <div className="rounded-xl bg-[#F4F7FF] p-3.5 text-sm leading-6 text-[#4D5D78]">
                Abre el escáner, agrega cualquier imagen de tu equipo y toca «Leer menú». En vez de
                la IA responde un menú de ejemplo de taquería (4 categorías, 12 productos, uno sin
                precio) con dos combos por confirmar. «Tacos» ya existe en el menú de ejemplo, para
                ver cómo se reutiliza.
            </div>
            <button
                type="button"
                onClick={() => {
                    setSession((current) => current + 1)
                    setOpen(true)
                }}
                className="w-full rounded-xl bg-[#1E40AF] px-4 py-3 text-sm font-bold text-white transition hover:bg-[#183991] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#1E40AF]/20"
            >
                Abrir escáner
            </button>
            <MenuImportServiceContext.Provider value={service}>
                <MenuImportModal
                    key={session}
                    open={open}
                    menu={DEMO_MENU}
                    onClose={() => setOpen(false)}
                />
            </MenuImportServiceContext.Provider>
        </div>
    )
}

export function MenuScanLoaderPreview() {
    const [view, setView] = useState<View>('flow')
    const [pages, setPages] = useState<number>(1)
    // Cambiar la key vuelve a montar la pantalla: animaciones y cronómetro empiezan de cero.
    const [run, setRun] = useState(0)

    return (
        <QueryClientProvider client={queryClient}>
            <main className="min-h-screen bg-[#F6F8FC] px-4 py-8 sm:py-12">
                <div className="mx-auto max-w-2xl">
                    <p className="mb-3 text-xs font-bold uppercase tracking-[.15em] text-[#8996A9]">
                        Vista previa · escáner de menús
                    </p>
                    <div className="mb-4 flex flex-wrap items-center gap-2">
                        {VIEWS.map((option) => (
                            <Toggle
                                key={option.value}
                                active={view === option.value}
                                onClick={() => setView(option.value)}
                            >
                                {option.label}
                            </Toggle>
                        ))}
                        {view !== 'flow' && (
                            <button
                                type="button"
                                onClick={() => setRun((current) => current + 1)}
                                className="ml-auto rounded-lg px-3 py-1.5 text-sm font-bold text-[#2451C5] transition hover:bg-[#EEF3FF]"
                            >
                                Repetir
                            </button>
                        )}
                    </div>
                    {view === 'reading' && (
                        <div className="mb-4 flex flex-wrap items-center gap-2">
                            <span className="text-xs font-semibold text-[#65738A]">Fotos:</span>
                            {PAGE_OPTIONS.map((option) => (
                                <button
                                    key={option}
                                    type="button"
                                    onClick={() => {
                                        setPages(option)
                                        setRun((current) => current + 1)
                                    }}
                                    className={`grid size-8 place-items-center rounded-lg border text-sm font-bold transition ${pages === option ? 'border-[#1E40AF] bg-[#1E40AF] text-white' : 'border-[#C9D7EA] bg-white text-[#243556] hover:border-[#9EB3D8]'}`}
                                >
                                    {option}
                                </button>
                            ))}
                        </div>
                    )}

                    {/* Mismo marco y ancho que el modal real (size="lg"). */}
                    <div className="overflow-hidden rounded-[24px] border border-[#DCE5F3] bg-white shadow-[0_28px_90px_-34px_rgba(13,36,87,.4)]">
                        <div className="border-b border-[#E8EEF6] px-5 py-4 sm:px-6">
                            <h1 className="font-display text-xl tracking-[-.03em] text-[#10224A]">
                                {view === 'flow'
                                    ? 'Recorrido completo'
                                    : 'Importar menú desde fotos'}
                            </h1>
                        </div>
                        <div className="px-5 py-5 sm:px-6">
                            {view === 'flow' && <FullFlowPreview />}
                            {view === 'photos' && <PhotoPickerPreview key={run} />}
                            {view === 'reading' && (
                                <div role="status" aria-live="polite" className="py-2">
                                    <MenuScanAnimation key={run} pages={pages} />
                                </div>
                            )}
                            {view === 'saving' && <SavingPreview key={run} />}
                            {view === 'done' && (
                                <MenuScanSuccess
                                    key={run}
                                    products={12}
                                    missingPrices={1}
                                    categories={DEMO_DRAFT.categories.map((category) => ({
                                        name: category.name,
                                        products: category.products.length,
                                    }))}
                                    ingredients={{
                                        names: (DEMO_DRAFT.ingredients ?? []).map(
                                            (ingredient) => ingredient.name,
                                        ),
                                        existing: (DEMO_DRAFT.ingredients ?? []).filter(
                                            (ingredient) => ingredient.existingIngredientId,
                                        ).length,
                                    }}
                                    recipes={(DEMO_DRAFT.recipes ?? []).map(
                                        (recipe) => recipe.name,
                                    )}
                                    combos={(DEMO_DRAFT.combos ?? []).map(
                                        (combo) =>
                                            DEMO_DRAFT.categories[combo.product.categoryIndex]!
                                                .products[combo.product.productIndex]!.name,
                                    )}
                                    autoContinueMs={null}
                                    onContinue={() => undefined}
                                />
                            )}
                        </div>
                    </div>
                    <p className="mt-3 text-center text-xs text-[#8996A9]">
                        Aquí nada se envía al servidor ni a la IA. Para ver la versión sin
                        movimiento, activa «Reducir movimiento» en tu sistema.
                    </p>
                </div>
            </main>
        </QueryClientProvider>
    )
}
