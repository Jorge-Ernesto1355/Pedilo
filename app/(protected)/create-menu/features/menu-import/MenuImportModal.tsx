'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { FileScan, LoaderCircle, ScanText } from 'lucide-react'
import { useReducedMotion } from 'motion/react'
import { Modal } from '@/app/components/ui/Modal'
import { ApiError } from '@/app/auth/lib/client/api-error'
import { friendlyNotificationError } from '@/src/lib/notifications/notify'
import type { Menu } from '../category-management/menu.types'
import {
    draftSummary,
    toEditableDraft,
    toEditableIngredients,
    toEditableRecipes,
    toImportPayload,
    validateDraft,
    validateIngredients,
    validateProductIngredients,
    validateRecipes,
    type DraftErrors,
    type EditableCategory,
    type EditableIngredient,
    type EditableProduct,
    type EditableRecipe,
} from './menuImportDraft'
import type { MenuImportPayload, MenuImportResult, ScannedMenuDraft } from './menuImport.types'
import { prepareMenuPhoto, UnreadablePhotoError } from './prepareMenuPhoto'
import { useMenuImport } from './useMenuImport'
import { MenuScanAnimation } from './MenuScanAnimation'
import { MenuPhotoPicker } from './MenuPhotoPicker'
import { MenuScanSuccess } from './MenuScanSuccess'
import { MenuDraftReview } from './MenuDraftReview'
import { MenuSaveTimeline } from './MenuSaveTimeline'
import { describeSaveFailure, payloadKeys, type SaveFailure } from './saveFailure'
import {
    extraGroupsPayload,
    toEditableExtraGroups,
    validateExtraGroups,
    type EditableExtraGroup,
} from './extraGroupsDraft'
import { combosPayload, toEditableCombos, validateCombos, type EditableCombo } from './combosDraft'

const MAX_PHOTOS = 7

type Photo = { id: string; blob: Blob; previewUrl: string }
type Step = 'photos' | 'reading' | 'done' | 'review' | 'saving'

const primaryButtonClass =
    'inline-flex items-center justify-center gap-2 rounded-xl bg-[#1E40AF] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#183991] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#1E40AF]/20'

/** Tiempo que se muestra el resumen de la lectura antes de pasar solo a la revisión. */
const DONE_AUTO_CONTINUE_MS = 4_200

function scanErrorMessage(error: unknown): string {
    if (!(error instanceof ApiError)) return 'No pudimos leer las fotos. Inténtalo de nuevo.'
    if (error.status === 429)
        return 'Llegaste al límite de lecturas por hora. Espera un poco antes de intentarlo otra vez.'
    const messages: Record<string, string> = {
        MENU_IMPORT_NOTHING_FOUND:
            'No encontramos productos con precio en estas fotos. Revisa que se vea el menú completo y con buena luz.',
        MENU_IMPORT_EXTRACTION_FAILED:
            'No pudimos leer el menú esta vez. Intenta con fotos más nítidas o con menos páginas por lectura.',
        MENU_IMPORT_PROVIDER_BUSY:
            'El servicio de lectura está saturado en este momento. Inténtalo de nuevo en un minuto.',
        MENU_IMPORT_NOT_CONFIGURED: 'La lectura de menús no está disponible por ahora.',
        MENU_IMPORT_IMAGE_TOO_LARGE:
            'Una de las fotos es demasiado pesada. Usa fotos de 8 MB o menos.',
        MENU_IMPORT_TOO_MANY_IMAGES: `Puedes subir hasta ${MAX_PHOTOS} fotos por lectura.`,
        MENU_IMPORT_UNSUPPORTED_IMAGE: 'Usa fotos en formato JPG, PNG o WEBP.',
        BUSINESS_ACCESS_DENIED: 'No tienes permiso para administrar este negocio.',
        MENU_NOT_FOUND: 'Este menú ya no existe. Actualiza la página.',
        NOT_AUTHENTICATED: 'Tu sesión expiró. Vuelve a iniciar sesión.',
    }
    if (error.code && messages[error.code]) return messages[error.code]
    if (!error.status)
        return 'La lectura tardó demasiado o se perdió la conexión. Revisa tu internet e inténtalo de nuevo.'
    return friendlyNotificationError(error, 'No pudimos leer las fotos. Inténtalo de nuevo.')
}

function saveErrorMessage(error: unknown): string {
    if (error instanceof ApiError && error.code === 'MENU_IMPORT_CATEGORY_NOT_FOUND')
        return 'Una de las categorías elegidas ya no existe en este menú. Elige otra o crea una nueva.'
    return friendlyNotificationError(error, 'No pudimos guardar los productos. Inténtalo de nuevo.')
}

export function MenuImportModal({
    open,
    menu,
    onClose,
}: {
    open: boolean
    menu: Menu
    onClose: () => void
}) {
    const { scan, save } = useMenuImport(menu.id)
    const reducedMotion = useReducedMotion()
    const [step, setStep] = useState<Step>('photos')
    const [photos, setPhotos] = useState<Photo[]>([])
    const [preparingCount, setPreparingCount] = useState(0)
    const [photoError, setPhotoError] = useState<string | null>(null)
    const [categories, setCategories] = useState<EditableCategory[]>([])
    const [ingredients, setIngredients] = useState<EditableIngredient[]>([])
    const [recipes, setRecipes] = useState<EditableRecipe[]>([])
    const [extraGroups, setExtraGroups] = useState<EditableExtraGroup[]>([])
    const [combos, setCombos] = useState<EditableCombo[]>([])
    const [warnings, setWarnings] = useState<ScannedMenuDraft['warnings']>([])
    const [showErrors, setShowErrors] = useState(false)
    const [saveError, setSaveError] = useState<string | null>(null)
    // Lo que el servidor rechazó al guardar: se marca en la revisión hasta que se corrige.
    const [serverErrors, setServerErrors] = useState<DraftErrors>({})
    const abortRef = useRef<AbortController | null>(null)
    const photosRef = useRef<Photo[]>([])
    const reviewTop = useRef<HTMLDivElement>(null)
    const existingCategories = [...(menu.categories ?? [])].sort(
        (a, b) => a.sortOrder - b.sortOrder,
    )

    useEffect(() => {
        photosRef.current = photos
    }, [photos])

    // Al cerrar se libera memoria: cada vista previa es un blob: que ocupa la foto completa.
    useEffect(() => {
        if (open) return
        abortRef.current?.abort()
        photosRef.current.forEach((photo) => URL.revokeObjectURL(photo.previewUrl))
        photosRef.current = []
        const timer = window.setTimeout(() => {
            setStep('photos')
            setPhotos([])
            setCategories([])
            setIngredients([])
            setRecipes([])
            setExtraGroups([])
            setCombos([])
            setWarnings([])
            setPhotoError(null)
            setShowErrors(false)
            setServerErrors({})
            setSaveError(null)
        }, 0)
        return () => window.clearTimeout(timer)
    }, [open])

    useEffect(
        () => () => {
            abortRef.current?.abort()
            photosRef.current.forEach((photo) => URL.revokeObjectURL(photo.previewUrl))
        },
        [],
    )

    async function addFiles(incoming: File[]) {
        // Al soltar archivos puede venir cualquier cosa (un PDF, por ejemplo): solo se aceptan imágenes.
        const files = incoming.filter(
            (file) => file.type.startsWith('image/') || /\.(heic|heif)$/i.test(file.name),
        )
        const rejected = incoming.length - files.length
        setPhotoError(
            rejected > 0
                ? 'Solo aceptamos imágenes (JPG, PNG o WEBP). Si tienes el menú en PDF, toma una captura de cada página.'
                : null,
        )
        if (files.length === 0) return
        const room = MAX_PHOTOS - photos.length - preparingCount
        if (files.length > room)
            setPhotoError(
                room > 0
                    ? `Puedes subir hasta ${MAX_PHOTOS} fotos por lectura; tomamos las primeras.`
                    : `Ya tienes ${MAX_PHOTOS} fotos. Quita una para agregar otra.`,
            )
        const accepted = files.slice(0, Math.max(0, room))
        setPreparingCount((count) => count + accepted.length)
        let unreadable = 0
        // Una por una: cada foto aparece en cuanto está lista.
        for (const file of accepted) {
            try {
                const { blob, previewUrl } = await prepareMenuPhoto(file)
                setPhotos((current) =>
                    [...current, { id: crypto.randomUUID(), blob, previewUrl }].slice(
                        0,
                        MAX_PHOTOS,
                    ),
                )
            } catch (error) {
                // Cualquier falla al abrir la foto se reporta igual: no se puede leer.
                if (!(error instanceof UnreadablePhotoError))
                    console.warn('[menu-import] could not prepare photo', error)
                unreadable += 1
            } finally {
                setPreparingCount((count) => Math.max(0, count - 1))
            }
        }
        if (unreadable > 0)
            setPhotoError(
                unreadable === 1
                    ? 'No pudimos abrir una de las fotos. Si es HEIC de iPhone, compártela como JPG o toma la foto desde aquí.'
                    : `No pudimos abrir ${unreadable} fotos. Si son HEIC de iPhone, compártelas como JPG o tómalas desde aquí.`,
            )
    }

    function removePhoto(id: string) {
        setPhotos((current) => {
            const photo = current.find((item) => item.id === id)
            if (photo) URL.revokeObjectURL(photo.previewUrl)
            return current.filter((item) => item.id !== id)
        })
        setPhotoError(null)
    }

    function readMenu() {
        if (photos.length === 0 || scan.isPending) return
        const controller = new AbortController()
        abortRef.current = controller
        setPhotoError(null)
        setStep('reading')
        scan.mutate(
            { photos: photos.map((photo) => photo.blob), signal: controller.signal },
            {
                onSuccess: (draft) => {
                    setCategories(toEditableDraft(draft))
                    setIngredients(toEditableIngredients(draft))
                    setRecipes(toEditableRecipes(draft))
                    setExtraGroups(toEditableExtraGroups(draft))
                    setCombos(toEditableCombos(draft))
                    setWarnings(draft.warnings)
                    setShowErrors(false)
                    setServerErrors({})
                    setSaveError(null)
                    setStep('done')
                },
                onError: (error) => {
                    setStep('photos')
                    if (error instanceof DOMException && error.name === 'AbortError') return
                    setPhotoError(scanErrorMessage(error))
                },
            },
        )
    }

    const goToReview = useCallback(
        () => setStep((current) => (current === 'done' ? 'review' : current)),
        [],
    )

    function cancelReading() {
        abortRef.current?.abort()
        setStep('photos')
    }

    function requestClose() {
        if (save.isPending) return
        // Ya se guardó: cerrar en cualquier momento de la reproducción no pierde nada.
        if (step === 'saving' && !saveFailure) {
            onClose()
            return
        }
        if (
            (step === 'review' || step === 'done' || step === 'saving') &&
            !window.confirm('¿Cerrar sin guardar? Se perderá lo que leímos del menú.')
        )
            return
        onClose()
    }

    const updateCategory = useCallback((key: string, patch: Partial<EditableCategory>) => {
        setServerErrors((current) => withoutKeys(current, (errorKey) => errorKey === key))
        setCategories((current) =>
            current.map((category) =>
                category.key === key ? { ...category, ...patch } : category,
            ),
        )
    }, [])

    const updateIngredient = useCallback((key: string, patch: Partial<EditableIngredient>) => {
        setIngredients((current) =>
            current.map((ingredient) =>
                ingredient.key === key ? { ...ingredient, ...patch } : ingredient,
            ),
        )
    }, [])

    const updateRecipe = useCallback((key: string, patch: Partial<EditableRecipe>) => {
        setRecipes((current) =>
            current.map((recipe) => (recipe.key === key ? { ...recipe, ...patch } : recipe)),
        )
    }, [])

    const updateExtraGroup = useCallback((key: string, patch: Partial<EditableExtraGroup>) => {
        setExtraGroups((current) =>
            current.map((group) => (group.key === key ? { ...group, ...patch } : group)),
        )
    }, [])

    const updateCombo = useCallback((key: string, patch: Partial<EditableCombo>) => {
        setCombos((current) =>
            current.map((combo) => (combo.key === key ? { ...combo, ...patch } : combo)),
        )
    }, [])

    const updateProduct = useCallback(
        (categoryKey: string, productKey: string, patch: Partial<EditableProduct>) => {
            setServerErrors((current) =>
                withoutKeys(current, (errorKey) => errorKey.startsWith(`${productKey}:`)),
            )
            setCategories((current) =>
                current.map((category) =>
                    category.key !== categoryKey
                        ? category
                        : {
                              ...category,
                              products: category.products.map((product) =>
                                  product.key === productKey ? { ...product, ...patch } : product,
                              ),
                          },
                ),
            )
        },
        [],
    )

    const [savingPayload, setSavingPayload] = useState<MenuImportPayload | null>(null)
    const [saveResult, setSaveResult] = useState<MenuImportResult | null>(null)
    const [saveFailure, setSaveFailure] = useState<SaveFailure | null>(null)
    const [skipPlayback, setSkipPlayback] = useState(false)
    const [playbackDone, setPlaybackDone] = useState(false)
    const finishPlayback = useCallback(() => setPlaybackDone(true), [])

    function backToReview() {
        if (saveFailure) {
            const marked = Object.keys(saveFailure.fieldErrors).length > 0
            setServerErrors(saveFailure.fieldErrors)
            setSaveError(
                marked
                    ? 'Corrige lo marcado y vuelve a intentarlo.'
                    : saveFailure.lines.length > 0
                      ? saveFailure.lines.join(' ')
                      : saveFailure.message,
            )
        }
        setStep('review')
        // Espera a que la revisión esté montada para llevar al primer campo marcado.
        window.requestAnimationFrame(() => window.requestAnimationFrame(focusFirstInvalid))
    }

    function focusFirstInvalid() {
        const firstInvalid = reviewTop.current?.querySelector<HTMLElement>(
            '[aria-invalid="true"], [data-invalid]',
        )
        if (!firstInvalid) return
        firstInvalid.focus({ preventScroll: true })
        // Solo se desplaza el cuerpo del modal: scrollIntoView también movería la capa
        // del fondo y en celular la hoja quedaba despegada de la parte inferior.
        const scroller = firstInvalid.closest<HTMLElement>('.overflow-y-auto')
        if (!scroller) return
        const offset =
            firstInvalid.getBoundingClientRect().top -
            scroller.getBoundingClientRect().top +
            scroller.scrollTop -
            scroller.clientHeight / 2
        scroller.scrollTo?.({
            top: Math.max(0, offset),
            behavior: reducedMotion ? 'auto' : 'smooth',
        })
    }

    const summary = draftSummary(categories)
    const errors: DraftErrors = {
        ...serverErrors,
        ...(showErrors
            ? {
                  ...validateDraft(categories),
                  ...validateIngredients(ingredients),
                  ...validateRecipes(recipes, ingredients, categories),
                  ...validateProductIngredients(categories, ingredients, recipes),
                  ...validateExtraGroups(extraGroups),
                  ...validateCombos(combos, categories),
              }
            : {}),
    }
    const errorCount = Object.keys(errors).length

    function saveDraft() {
        if (save.isPending) return
        const currentErrors = {
            ...validateDraft(categories),
            ...validateIngredients(ingredients),
            ...validateRecipes(recipes, ingredients, categories),
            ...validateProductIngredients(categories, ingredients, recipes),
            ...validateExtraGroups(extraGroups),
            ...validateCombos(combos, categories),
        }
        if (Object.keys(currentErrors).length > 0 || summary.products === 0) {
            setShowErrors(true)
            // Lleva al primer campo con error (en un menú largo puede estar muy abajo).
            window.requestAnimationFrame(focusFirstInvalid)
            return
        }
        setSaveError(null)
        const extras = extraGroupsPayload(extraGroups, categories)
        const comboList = combosPayload(combos, categories)
        const payload: MenuImportPayload = {
            ...toImportPayload(
                categories.map((category) => {
                    const existing = existingCategories.find(
                        (item) => item.id === category.existingCategoryId,
                    )
                    return existing ? { ...category, name: existing.name } : category
                }),
                ingredients,
                recipes,
            ),
            ...(extras.length > 0 ? { extraGroups: extras } : {}),
            ...(comboList.length > 0 ? { combos: comboList } : {}),
        }
        const keys = payloadKeys(categories)
        setSavingPayload(payload)
        setSaveResult(null)
        setSaveFailure(null)
        setSkipPlayback(false)
        setPlaybackDone(false)
        setStep('saving')
        save.mutate(payload, {
            onSuccess: setSaveResult,
            onError: (error) => {
                const failure = describeSaveFailure(error, payload, keys)
                setSaveFailure(
                    failure.lines.length > 0
                        ? failure
                        : { ...failure, message: saveErrorMessage(error) },
                )
            },
        })
    }

    const footer =
        step === 'saving' ? (
            <div className="flex justify-end">
                {saveFailure ? (
                    <button type="button" onClick={backToReview} className={primaryButtonClass}>
                        Volver a la revisión
                    </button>
                ) : playbackDone ? (
                    <button type="button" onClick={onClose} className={primaryButtonClass}>
                        Listo
                    </button>
                ) : (
                    <button
                        type="button"
                        onClick={() => setSkipPlayback(true)}
                        disabled={!saveResult}
                        className="rounded-xl px-4 py-2.5 text-sm font-semibold text-[#65738A] transition hover:bg-[#F2F5FA] disabled:cursor-wait disabled:opacity-50"
                    >
                        {saveResult ? 'Ver resumen' : 'Guardando…'}
                    </button>
                )}
            </div>
        ) : step === 'photos' ? (
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                    type="button"
                    onClick={requestClose}
                    className="rounded-xl px-4 py-2.5 text-sm font-semibold text-[#65738A] transition hover:bg-[#F2F5FA]"
                >
                    Cancelar
                </button>
                <button
                    type="button"
                    onClick={readMenu}
                    disabled={photos.length === 0 || preparingCount > 0}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#1E40AF] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#183991] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#1E40AF]/20 disabled:cursor-not-allowed disabled:opacity-50"
                >
                    <ScanText className="size-4" aria-hidden="true" />
                    {photos.length > 1 ? `Leer ${photos.length} fotos` : 'Leer menú'}
                </button>
            </div>
        ) : step === 'done' ? (
            <div className="flex justify-end">
                <button
                    type="button"
                    onClick={goToReview}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#1E40AF] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#183991] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#1E40AF]/20"
                >
                    Revisar productos
                </button>
            </div>
        ) : step === 'reading' ? (
            <div className="flex justify-end">
                <button
                    type="button"
                    onClick={cancelReading}
                    className="rounded-xl px-4 py-2.5 text-sm font-semibold text-[#65738A] transition hover:bg-[#F2F5FA]"
                >
                    Cancelar lectura
                </button>
            </div>
        ) : (
            <div className="space-y-3">
                {(saveError || (showErrors && (errorCount > 0 || summary.products === 0))) && (
                    <p
                        role="alert"
                        className="rounded-xl bg-[#FDECEC] px-3.5 py-2.5 text-xs leading-5 text-[#B42318]"
                    >
                        {saveError ??
                            (summary.products === 0
                                ? 'Marca al menos un producto para agregarlo.'
                                : `Corrige ${errorCount === 1 ? 'el campo marcado' : `los ${errorCount} campos marcados`} antes de guardar.`)}
                    </p>
                )}
                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <button
                        type="button"
                        onClick={() => setStep('photos')}
                        disabled={save.isPending}
                        className="rounded-xl px-4 py-2.5 text-sm font-semibold text-[#65738A] transition hover:bg-[#F2F5FA] disabled:opacity-50"
                    >
                        Volver a las fotos
                    </button>
                    <button
                        type="button"
                        onClick={saveDraft}
                        disabled={save.isPending}
                        className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#1E40AF] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#183991] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#1E40AF]/20 disabled:cursor-wait disabled:opacity-60"
                    >
                        {save.isPending && (
                            <LoaderCircle
                                className={`size-4 ${reducedMotion ? '' : 'animate-spin'}`}
                                aria-hidden="true"
                            />
                        )}
                        {save.isPending
                            ? 'Guardando…'
                            : `Agregar ${summary.products} ${summary.products === 1 ? 'producto' : 'productos'}`}
                    </button>
                </div>
            </div>
        )

    return (
        <Modal
            open={open}
            onClose={requestClose}
            closeDisabled={save.isPending}
            size={step === 'review' ? 'xl' : 'lg'}
            title={
                step === 'review'
                    ? 'Revisa lo que leímos'
                    : step === 'saving'
                      ? saveFailure
                          ? 'No se pudo guardar'
                          : playbackDone
                            ? 'Menú actualizado'
                            : 'Guardando tu menú'
                      : 'Importar menú desde fotos'
            }
            description={
                step === 'saving'
                    ? saveFailure
                        ? `No se agregó nada a “${menu.name}”.`
                        : `Creamos cada categoría y le agregamos sus productos en “${menu.name}”.`
                    : step === 'review'
                      ? `Corrige nombres y precios antes de agregarlos a “${menu.name}”. Nada se guarda hasta que confirmes.`
                      : `Toma una foto de cada página de tu menú impreso. Leemos nombres y precios, y tú revisas todo antes de guardarlo en “${menu.name}”.`
            }
            footer={footer}
            testId="menu-import-modal"
        >
            {step === 'photos' && (
                <div className="space-y-5">
                    {photos.length === 0 && preparingCount === 0 && <ScanFirstTip />}

                    <MenuPhotoPicker
                        photos={photos}
                        preparingCount={preparingCount}
                        maxPhotos={MAX_PHOTOS}
                        onAddFiles={(files) => void addFiles(files)}
                        onRemove={removePhoto}
                    />

                    {photoError && (
                        <p
                            role="alert"
                            className="rounded-xl bg-[#FDECEC] px-3.5 py-3 text-xs leading-5 text-[#B42318]"
                        >
                            {photoError}
                        </p>
                    )}

                    <div className="border-t border-[#E8EEF6] pt-4">
                        <p className="text-xs font-bold uppercase tracking-[.13em] text-[#8996A9]">
                            Para una buena lectura
                        </p>
                        <ul className="mt-2 space-y-1.5 text-sm leading-6 text-[#65738A]">
                            <li>Una foto por página, de frente y con buena luz.</li>
                            <li>Que se vean completos los nombres y los precios, sin reflejos.</li>
                            <li>Si el menú es muy largo, impórtalo en varias tandas.</li>
                        </ul>
                    </div>
                </div>
            )}

            {step === 'reading' && (
                <div role="status" aria-live="polite" className="py-2">
                    <MenuScanAnimation pages={photos.length} />
                </div>
            )}

            {step === 'done' && (
                <div role="status" aria-live="polite">
                    <MenuScanSuccess
                        products={summary.products}
                        missingPrices={summary.missingPrices}
                        categories={categories.map((category) => ({
                            name: category.name,
                            products: category.products.length,
                        }))}
                        ingredients={{
                            names: ingredients.map((ingredient) => ingredient.name),
                            existing: ingredients.filter(
                                (ingredient) => ingredient.existingIngredientId,
                            ).length,
                        }}
                        recipes={recipes.map((recipe) => recipe.name)}
                        extras={extraGroups.flatMap((group) =>
                            group.options.map((option) => option.name),
                        )}
                        combos={combos.flatMap((combo) => {
                            const product = categories
                                .flatMap((category) => category.products)
                                .find((item) => item.key === combo.productKey)
                            return product ? [product.name] : []
                        })}
                        autoContinueMs={DONE_AUTO_CONTINUE_MS}
                        onContinue={goToReview}
                    />
                </div>
            )}

            {step === 'saving' && savingPayload && (
                <MenuSaveTimeline
                    menuName={menu.name}
                    payload={savingPayload}
                    result={saveResult}
                    failure={saveFailure}
                    skip={skipPlayback}
                    onFinished={finishPlayback}
                />
            )}

            {step === 'review' && (
                <div ref={reviewTop}>
                    <MenuDraftReview
                        categories={categories}
                        existingCategories={existingCategories}
                        errors={errors}
                        warnings={warnings}
                        onCategoryChange={updateCategory}
                        onProductChange={updateProduct}
                        ingredients={ingredients}
                        onIngredientChange={updateIngredient}
                        recipes={recipes}
                        onRecipeChange={updateRecipe}
                        extraGroups={extraGroups}
                        onExtraGroupChange={updateExtraGroup}
                        combos={combos}
                        onComboChange={updateCombo}
                    />
                </div>
            )}
        </Modal>
    )
}

/** Recomendación antes de subir: una hoja escaneada se lee mucho mejor que una foto suelta. */
function ScanFirstTip() {
    return (
        <div className="flex gap-3 rounded-xl border border-[#C9D7EA] bg-[#F4F7FF] p-3.5">
            <span
                className="grid size-9 shrink-0 place-items-center rounded-lg bg-[#1E40AF] text-white"
                aria-hidden="true"
            >
                <FileScan className="size-[18px]" />
            </span>
            <div className="min-w-0">
                <p className="text-sm font-bold text-[#10224A]">
                    Recomendado: escanea primero tu menú
                </p>
                <p className="mt-1 text-xs leading-5 text-[#4D5D78]">
                    Usa «Escanear documento» de tu celular: la hoja sale plana y sin sombras, y
                    reconocemos mejor productos, precios y descripciones. Si te la guarda en PDF,
                    toma una captura de cada página.
                </p>
            </div>
        </div>
    )
}

function withoutKeys(errors: DraftErrors, drop: (key: string) => boolean): DraftErrors {
    const keys = Object.keys(errors)
    if (!keys.some(drop)) return errors
    return Object.fromEntries(Object.entries(errors).filter(([key]) => !drop(key)))
}
