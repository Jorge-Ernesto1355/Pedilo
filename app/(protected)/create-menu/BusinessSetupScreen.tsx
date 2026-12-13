'use client'

import { FormProvider, useWatch } from 'react-hook-form'
import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { useRouter } from 'next/navigation'
import posthog from 'posthog-js'
import { Store } from 'lucide-react'
import { BusinessProfileForm } from './features/business-profile/BusinessProfileForm'
import { useBusinessProfileForm } from './features/business-profile/useBusinessProfileForm'
import { BusinessPreviewCard } from './features/business-preview/BusinessPreviewCard'
import { AddCategoryModal } from './features/category-management/AddCategoryModal'
import { useCategoryManagement } from './features/category-management/useCategoryManagement'
import { MenuManagementPanel } from './features/category-management/MenuManagementPanel'
import { MenuScanCallout } from './features/menu-import/MenuScanCallout'
import type { BusinessProfileValues } from './features/business-profile/businessProfile.schema'
import { useSaveBusinessProfile } from './features/business-profile/useSaveBusinessProfile'
import { useBusinessShareLink } from './features/business-sharing/useBusinessShareLink'
import { ShareLinkButton } from './features/business-sharing/ShareLinkButton'
import { QrCodeButton } from './features/business-sharing/QrCodeButton'
import {
    PublicMenuPausedHint,
    PublicMenuSwitch,
} from './features/business-sharing/PublicMenuSwitch'
import { LocationPickerModal } from './features/business-location/LocationPickerModal'
import { useBusinessLocation } from './features/business-location/useBusinessLocation'
import type { LocationCoordinates } from './features/business-location/location.schema'
import { ApiError } from '@/app/auth/lib/client/api-error'
import { checkImageFile, BUSINESS_IMAGE_MAX_MB } from '@/src/lib/uploads/imageFile'
import { notify } from '@/src/lib/notifications/notify'
import {
    getUserFriendlyError,
    getUserFriendlyFieldError,
} from '@/src/lib/errors/user-friendly-error'
import { locationCoordinatesSchema } from './features/business-location/location.schema'
import { BusinessSettingsModal } from './features/business-settings/BusinessSettingsModal'
import { BusinessActionsPanel } from './features/business-settings/BusinessActionsPanel'
import { GoogleReviewsModalSkeleton } from './features/google-reviews/GoogleReviewsModalSkeleton'
import { BusinessPreviewSkeleton, CreateMenuPageSkeleton } from './components/CreateMenuStates'
import Link from 'next/link'
import { CreateMenuErrorState } from './components/CreateMenuStates'
import { DeferredPaymentCard } from './features/payment-card/DeferredPaymentCard'
import { DeferredDeliverySettings } from './features/delivery-settings/DeferredDeliverySettings'
import { DeferredLoyaltySettings } from './features/loyalty/DeferredLoyaltySettings'
import { OrderingHoursPanel } from './features/ordering-hours/OrderingHoursPanel'
import { useQueryClient } from '@tanstack/react-query'
import { DiscountsPanel } from './features/discounts/DiscountsPanel'
import { GlobalOptionGroupsPanel } from './features/option-management/GlobalOptionGroupsPanel'
import {
    useCurrentBusiness,
    type CurrentBusiness,
} from './features/business-profile/useCurrentBusiness'
import { CreateBusinessGuide } from './features/onboarding/CreateBusinessGuide'
import { SetupNudge } from './features/onboarding/SetupNudge'
import { SETUP_PATH } from '@/app/(protected)/dashboard/features/setup/setupSteps'

const LazyGoogleReviewsModal = dynamic(
    () =>
        import('./features/google-reviews/GoogleReviewsModal').then(
            (module) => module.GoogleReviewsModal,
        ),
    { loading: () => <GoogleReviewsModalSkeleton /> },
)

const apiDayKeys: Record<string, BusinessProfileValues['businessHours']['days'][number]['key']> = {
    mon: 'mon',
    monday: 'mon',
    tue: 'tue',
    tuesday: 'tue',
    wed: 'wed',
    wednesday: 'wed',
    thu: 'thu',
    thursday: 'thu',
    fri: 'fri',
    friday: 'fri',
    sat: 'sat',
    saturday: 'sat',
    sun: 'sun',
    sunday: 'sun',
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null
}

function businessValuesFromResponse(
    business: CurrentBusiness,
    current: BusinessProfileValues,
): BusinessProfileValues {
    const schedule = isRecord(business.businessSchedule)
        ? business.businessSchedule
        : isRecord(business.schedule)
          ? business.schedule
          : undefined
    const rawDays = Array.isArray(business.businessSchedule)
        ? business.businessSchedule
        : schedule?.days
    const days = Array.isArray(rawDays)
        ? rawDays.flatMap((day) => {
              if (!isRecord(day)) return []
              const key =
                  typeof day.key === 'string' ? apiDayKeys[day.key.toLowerCase()] : undefined
              if (!key) return []
              return [
                  {
                      key,
                      label:
                          typeof day.label === 'string'
                              ? day.label
                              : (current.businessHours.days.find((item) => item.key === key)
                                    ?.label ?? key),
                      enabled: typeof day.enabled === 'boolean' ? day.enabled : false,
                  },
              ]
          })
        : []
    const coordinatesResult = locationCoordinatesSchema.safeParse(business.ubicationMaps)
    const openTime =
        typeof schedule?.openTime === 'string' ? schedule.openTime : current.businessHours.openTime
    const closeTime =
        typeof schedule?.closeTime === 'string'
            ? schedule.closeTime
            : current.businessHours.closeTime

    return {
        ...current,
        businessName: typeof business.name === 'string' ? business.name : current.businessName,
        slug: typeof business.slug === 'string' ? business.slug : current.slug,
        location: typeof business.ubication === 'string' ? business.ubication : current.location,
        description:
            typeof business.description === 'string' ? business.description : current.description,
        coordinates: coordinatesResult.success ? coordinatesResult.data : current.coordinates,
        businessHours: {
            days: days.length > 0 ? days : current.businessHours.days,
            openTime,
            closeTime,
        },
    }
}

export default function BusinessSetupScreen({
    businessRequiredNotice = false,
}: {
    businessRequiredNotice?: boolean
}) {
    const router = useRouter()
    const form = useBusinessProfileForm()
    const profile = useWatch({
        control: form.control,
        defaultValue: form.getValues(),
    }) as BusinessProfileValues
    const categories = useCategoryManagement()
    const saveProfile = useSaveBusinessProfile()
    const location = useBusinessLocation(profile.coordinates ?? null)
    const businessQuery = useCurrentBusiness()
    const queryClient = useQueryClient()
    const businessConfirmed = businessQuery.isSuccess && !businessQuery.isFetching
    const hydratedBusinessId = useRef<string | null>(null)
    const { getValues, reset } = form
    const { saveLocation } = location
    const sharing = useBusinessShareLink(profile.slug, businessQuery.data?.qrCodeToken)
    const [logoPreview, setLogoPreview] = useState<string | null>(null)
    const [logoBlurPreview, setLogoBlurPreview] = useState<string | null>(null)
    const [coverPreview, setCoverPreview] = useState<string | null>(null)
    const [coverBlurPreview, setCoverBlurPreview] = useState<string | null>(null)
    const [logoFile, setLogoFile] = useState<File | null>(null)
    const [coverFile, setCoverFile] = useState<File | null>(null)
    // Logo y portada se revisan (se abren) antes de quedar listos para enviarse: mientras tanto
    // no se puede guardar, o el negocio se crearía sin ellos.
    const [pendingImageChecks, setPendingImageChecks] = useState(0)
    const isPreparingImages = pendingImageChecks > 0
    const [businessSettingsOpen, setBusinessSettingsOpen] = useState(false)
    const [googleReviewsOpen, setGoogleReviewsOpen] = useState(false)
    // Nombre del negocio recién creado: la guía lo confirma y pasa a los primeros pasos.
    const [createdBusinessName, setCreatedBusinessName] = useState<string | null>(null)
    const hasBusiness = Boolean(businessQuery.data)

    // Llegó desde el dashboard sin negocio: la guía le da la bienvenida (sin aviso de error);
    // solo se limpia la URL.
    useEffect(() => {
        if (businessRequiredNotice) router.replace('/create-menu', { scroll: false })
    }, [businessRequiredNotice, router])

    const continueToSetup = useCallback(() => {
        router.push(`${SETUP_PATH}?nuevo=1`)
    }, [router])

    useEffect(() => {
        if (!businessConfirmed || !businessQuery.data) return
        if (hydratedBusinessId.current === businessQuery.data.id) return

        hydratedBusinessId.current = businessQuery.data.id
        const values = businessValuesFromResponse(businessQuery.data, getValues())
        reset(values)
        if (values.coordinates) saveLocation(values.coordinates)
        setLogoPreview(
            typeof businessQuery.data.logoUrl === 'string' ? businessQuery.data.logoUrl : null,
        )
        setLogoBlurPreview(
            typeof businessQuery.data.logoBlurUrl === 'string'
                ? businessQuery.data.logoBlurUrl
                : null,
        )
        setCoverPreview(
            typeof businessQuery.data.coverUrl === 'string' ? businessQuery.data.coverUrl : null,
        )
        setCoverBlurPreview(
            typeof businessQuery.data.coverBlurUrl === 'string'
                ? businessQuery.data.coverBlurUrl
                : null,
        )
    }, [businessConfirmed, businessQuery.data, getValues, reset, saveLocation])

    useEffect(
        () => () => {
            if (logoPreview) URL.revokeObjectURL(logoPreview)
        },
        [logoPreview],
    )

    useEffect(
        () => () => {
            if (coverPreview) URL.revokeObjectURL(coverPreview)
        },
        [coverPreview],
    )

    async function checkBusinessImage(file: File) {
        setPendingImageChecks((count) => count + 1)
        try {
            return await checkImageFile(file, { maxMb: BUSINESS_IMAGE_MAX_MB })
        } finally {
            setPendingImageChecks((count) => count - 1)
        }
    }

    async function selectLogo(file: File | undefined) {
        if (!file) return
        const problem = await checkBusinessImage(file)
        if (problem) return notify.error({ ...problem, dedupeKey: 'business-logo-file' })
        if (logoPreview) URL.revokeObjectURL(logoPreview)
        setLogoFile(file)
        setLogoBlurPreview(null)
        setLogoPreview(URL.createObjectURL(file))
    }

    async function selectCover(file: File | undefined) {
        if (!file) return
        const problem = await checkBusinessImage(file)
        if (problem) return notify.error({ ...problem, dedupeKey: 'business-cover-file' })
        if (coverPreview) URL.revokeObjectURL(coverPreview)
        setCoverFile(file)
        setCoverBlurPreview(null)
        setCoverPreview(URL.createObjectURL(file))
    }

    function handleLocationSave(coordinates: LocationCoordinates) {
        form.setValue('coordinates', coordinates, { shouldDirty: true, shouldValidate: true })
        location.saveLocation(coordinates)
    }

    // "Envío a domicilio" guarda la misma ubicación del negocio: se sincroniza el perfil
    // (sin marcarlo como modificado) para que un guardado posterior no la sobrescriba.
    function handleDeliveryOriginSaved(coordinates: LocationCoordinates) {
        form.setValue('coordinates', coordinates)
        location.saveLocation(coordinates)
        void queryClient.invalidateQueries({ queryKey: ['business', 'mine'] })
    }

    function handleLocationSelect(locationText: string, coordinates: LocationCoordinates) {
        form.setValue('location', locationText, { shouldDirty: true, shouldValidate: true })
        handleLocationSave(coordinates)
    }

    function handleProfileSubmit(values: BusinessProfileValues) {
        if (isPreparingImages) return
        const isNewBusiness = !businessQuery.data

        saveProfile.mutate(
            { values, logoFile, coverFile, businessId: businessQuery.data?.id ?? null },
            {
                onSuccess: (response) => {
                    const business = response.business
                    if (!business) return
                    if (isNewBusiness) setCreatedBusinessName(business.name ?? values.businessName)

                    posthog.capture('business_profile_saved', {
                        is_new_business: isNewBusiness,
                    })

                    form.reset({
                        ...form.getValues(),
                        ...(business.name !== undefined ? { businessName: business.name } : {}),
                        ...(business.slug !== undefined ? { slug: business.slug } : {}),
                        ...(business.description !== undefined
                            ? { description: business.description }
                            : {}),
                    })
                    router.refresh()
                },
                onError: (error) => {
                    if (!(error instanceof ApiError)) return

                    // La URL ya es de otro negocio (actual o anterior) o es de Pedilo: se marca
                    // en el campo en vez de un aviso genérico.
                    if (error.code === 'BUSINESS_SLUG_ALREADY_EXISTS') {
                        form.setError('slug', {
                            type: 'server',
                            message:
                                'Esa URL ya la usa otro negocio o está reservada. Prueba con otra.',
                        })
                        return
                    }
                    if (error.code === 'BUSINESS_SLUG_CHANGE_LIMIT') {
                        form.setError('slug', {
                            type: 'server',
                            message: 'Ya usaste tus 3 cambios de URL. Esta ya no se puede cambiar.',
                        })
                        return
                    }
                    if (error.code === 'BUSINESS_SLUG_INVALID') {
                        form.setError('slug', {
                            type: 'server',
                            message:
                                'Usa solo minúsculas, números y guiones (de 5 a 40 caracteres).',
                        })
                        return
                    }

                    const fieldNames: Record<string, keyof BusinessProfileValues> = {
                        name: 'businessName',
                        businessName: 'businessName',
                        ubication: 'location',
                        location: 'location',
                    }

                    Object.entries(error.fieldErrors).forEach(([field]) => {
                        const fieldName = fieldNames[field] ?? field
                        form.setError(fieldName, {
                            type: 'server',
                            message: getUserFriendlyFieldError(
                                error,
                                field,
                                'Revisa este campo e inténtalo nuevamente.',
                            ),
                        })
                    })
                },
            },
        )
    }

    if (businessQuery.isError) {
        return (
            <main className="mx-auto min-h-[calc(100vh-72px)] max-w-3xl px-5 py-12 sm:px-8">
                <CreateMenuErrorState
                    title="No pudimos verificar tu negocio"
                    description="No mostraremos el formulario de creación hasta confirmar si ya tienes un negocio. Inténtalo de nuevo."
                    onRetry={async () => {
                        await businessQuery.refetch()
                    }}
                />
            </main>
        )
    }

    // Solo el negocio decide si se puede mostrar el formulario (crear o editar). Los
    // menús ya no bloquean la página: MenuManagementPanel muestra su propio skeleton
    // mientras llegan, y el perfil y la vista previa se pueden usar desde el inicio.
    if (businessQuery.isLoading) {
        return <CreateMenuPageSkeleton />
    }

    return (
        <FormProvider {...form}>
            <main className="min-h-[calc(100dvh-72px)] bg-[#F5F8FC] text-[#12234A]">
                <div className="mx-auto grid min-h-[calc(100dvh-72px)] max-w-[1440px] lg:grid-cols-[minmax(360px,480px)_minmax(0,1fr)]">
                    <div className="border-b border-[#DCE5F3] bg-white px-5 py-10 sm:px-8 lg:border-b-0 lg:border-r lg:px-12 lg:py-16">
                        <div className="mx-auto max-w-[430px] lg:sticky lg:top-10">
                            <BusinessProfileForm
                                logoPreview={logoPreview}
                                logoBlurPreview={logoBlurPreview}
                                coverPreview={coverPreview}
                                coverBlurPreview={coverBlurPreview}
                                coordinates={location.coordinates}
                                onLogoSelect={selectLogo}
                                onCoverSelect={selectCover}
                                onOpenLocationPicker={location.open}
                                onLocationSelect={handleLocationSelect}
                                onSubmit={form.handleSubmit(handleProfileSubmit)}
                                isSaving={saveProfile.isPending}
                                isPreparingImages={isPreparingImages}
                                isCreating={businessConfirmed && !businessQuery.data}
                                isLoading={!businessConfirmed}
                                savedSlug={businessQuery.data?.slug}
                                slugChangesLeft={businessQuery.data?.slugChangesLeft}
                                saveState={
                                    saveProfile.isSuccess
                                        ? 'success'
                                        : saveProfile.isError
                                          ? 'error'
                                          : 'idle'
                                }
                                errorMessage={
                                    saveProfile.error
                                        ? getUserFriendlyError(saveProfile.error).description
                                        : undefined
                                }
                            />
                            <p className="mt-3 max-w-md text-xs leading-5 text-[#65738A]">
                                Al configurar tu negocio aplican los{' '}
                                <Link
                                    href="/terminos-restaurantes"
                                    className="font-semibold text-[#2451C5] underline underline-offset-2"
                                >
                                    Términos para Restaurantes
                                </Link>{' '}
                                y el{' '}
                                <Link
                                    href="/privacidad"
                                    className="font-semibold text-[#2451C5] underline underline-offset-2"
                                >
                                    Aviso de Privacidad
                                </Link>
                                . Consulta también las políticas de{' '}
                                <Link
                                    href="/productos-y-contenido"
                                    className="font-semibold text-[#2451C5] underline underline-offset-2"
                                >
                                    productos y contenido
                                </Link>{' '}
                                y{' '}
                                <Link
                                    href="/propiedad-intelectual"
                                    className="font-semibold text-[#2451C5] underline underline-offset-2"
                                >
                                    propiedad intelectual
                                </Link>{' '}
                                y{' '}
                                <Link
                                    href="/marketing"
                                    className="font-semibold text-[#2451C5] underline underline-offset-2"
                                >
                                    Marketing
                                </Link>
                                . Cualquier consentimiento comercial es independiente de los
                                términos.
                            </p>
                            <div className="mt-8 flex items-center gap-3 rounded-xl border border-[#DCE5F3] bg-[#F8FAFE] px-3.5 py-3 text-xs leading-5 text-[#65738A]">
                                <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-[#EAF0FF] text-[#2451C5]">
                                    <Store className="size-3.5" />
                                </span>
                                <span>Los cambios se reflejan al instante en la vista previa.</span>
                            </div>
                        </div>
                    </div>

                    <div className="px-5 py-10 sm:px-8 lg:px-12 lg:py-16">
                        <div className="mx-auto max-w-[760px] space-y-5">
                            <div className="mb-8 flex items-end justify-between gap-5">
                                <div>
                                    <p className="mb-2 text-xs font-bold uppercase tracking-[.16em] text-[#2451C5]">
                                        Tu menú online
                                    </p>
                                    <h2 className="font-display text-3xl tracking-[-.055em] text-[#10224A] sm:text-4xl">
                                        Dale forma a tu escaparate.
                                    </h2>
                                </div>
                                <div
                                    className={`flex items-center gap-2 ${hasBusiness ? '' : 'hidden'}`}
                                >
                                    <button
                                        type="button"
                                        onClick={categories.open}
                                        className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-[#C9D7EA] bg-white px-3.5 py-2.5 text-sm font-bold text-[#243556] shadow-[0_5px_14px_rgb(20_48_105_/_0.04)] transition hover:-translate-y-0.5 hover:border-[#9EB3D8] hover:text-[#1E40AF] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#1E40AF]/15"
                                    >
                                        <span className="text-lg leading-none text-[#2451C5]">
                                            +
                                        </span>
                                        <span>Crear menú</span>
                                    </button>
                                </div>
                            </div>
                            {!businessConfirmed ? (
                                <BusinessPreviewSkeleton />
                            ) : (
                                <BusinessPreviewCard
                                    {...profile}
                                    logoPreview={logoPreview}
                                    logoBlurPreview={logoBlurPreview}
                                    coverPreview={coverPreview}
                                    coverBlurPreview={coverBlurPreview}
                                />
                            )}
                            {businessConfirmed && !hasBusiness ? (
                                // Sin negocio, lo demás aún no se puede usar: se explica qué viene
                                // en vez de mostrar paneles bloqueados.
                                <p className="rounded-2xl border border-dashed border-[#C9D7EA] px-4 py-3.5 text-sm leading-6 text-[#4D5D78]">
                                    Cuando registres tu negocio, aquí armarás tu menú (también
                                    escaneándolo con una foto), conectarás tu WhatsApp y obtendrás
                                    el enlace para compartirlo con tus clientes.
                                </p>
                            ) : (
                                <>
                                    <div className="flex flex-wrap items-center gap-x-2 gap-y-2.5 rounded-2xl border border-[#DCE5F3] bg-[#FBFCFE] p-3">
                                        <p className="min-w-0 flex-1 px-1 text-xs font-semibold text-[#8996A9] sm:mr-auto sm:flex-none">
                                            Comparte tu menú con tus clientes
                                        </p>
                                        {/* En móvil va junto al texto; desde sm, junto a "Copiar enlace". */}
                                        <PublicMenuSwitch className="shrink-0 sm:pr-1.5" />
                                        <div className="flex w-full min-w-0 gap-2 sm:w-auto">
                                            <ShareLinkButton
                                                shareUrl={sharing.shareUrl}
                                                copied={sharing.copied}
                                                onCopy={sharing.copyLink}
                                                className="flex-1 sm:flex-none"
                                            />
                                            <QrCodeButton
                                                shareUrl={sharing.qrShareUrl}
                                                className="flex-1 sm:flex-none"
                                            />
                                        </div>
                                        <PublicMenuPausedHint />
                                    </div>
                                    <MenuScanCallout
                                        menu={categories.selectedMenu}
                                        hasMenus={categories.menus.length > 0}
                                        isMenuLoading={
                                            Boolean(categories.selectedMenuId) &&
                                            categories.menuQuery.isLoading
                                        }
                                        onCreateMenu={categories.open}
                                        onChooseMenu={() =>
                                            document
                                                .getElementById('menus-title')
                                                ?.scrollIntoView({
                                                    behavior: 'smooth',
                                                    block: 'start',
                                                })
                                        }
                                    />
                                    <MenuManagementPanel management={categories} />
                                    <GlobalOptionGroupsPanel businessId={businessQuery.data?.id} />
                                    <BusinessActionsPanel
                                        onOpenSettings={() => setBusinessSettingsOpen(true)}
                                        onOpenGoogleReviews={() => setGoogleReviewsOpen(true)}
                                        hasBusiness={Boolean(businessQuery.data)}
                                        isBusinessReady={businessConfirmed}
                                    />
                                </>
                            )}
                            {businessQuery.data && (
                                <>
                                    <DeferredPaymentCard business={businessQuery.data} />
                                    <DeferredLoyaltySettings business={businessQuery.data} />
                                    <DeferredDeliverySettings
                                        locationText={profile.location}
                                        onOriginSaved={handleDeliveryOriginSaved}
                                    />
                                    <div id="horario-pedidos">
                                        <OrderingHoursPanel />
                                    </div>
                                    <DiscountsPanel
                                        businessId={businessQuery.data.id}
                                        menus={categories.menus}
                                        menusLoading={categories.menusQuery.isLoading}
                                        menusError={categories.menusQuery.isError}
                                        onRetryMenus={() => void categories.menusQuery.refetch()}
                                    />
                                </>
                            )}
                        </div>
                    </div>
                </div>

                <AddCategoryModal
                    open={categories.isOpen}
                    isSaving={categories.createMenu.isPending}
                    errorMessage={
                        categories.createMenu.error
                            ? getUserFriendlyError(categories.createMenu.error).description
                            : undefined
                    }
                    onClose={categories.close}
                    onSave={(menu) => categories.createMenu.mutate(menu)}
                />
                <LocationPickerModal
                    open={location.isOpen}
                    locationText={profile.location}
                    coordinates={location.coordinates}
                    onClose={location.close}
                    onSave={handleLocationSave}
                />
                {businessConfirmed &&
                    (!hasBusiness || createdBusinessName ? (
                        <CreateBusinessGuide
                            onCreate={() => void form.handleSubmit(handleProfileSubmit)()}
                            isCreating={saveProfile.isPending}
                            isPreparingImages={isPreparingImages}
                            createdName={createdBusinessName}
                            onContinue={continueToSetup}
                        />
                    ) : (
                        <Suspense fallback={null}>
                            <SetupNudge />
                        </Suspense>
                    ))}
                <BusinessSettingsModal
                    open={businessSettingsOpen}
                    onClose={() => setBusinessSettingsOpen(false)}
                />
                <LazyGoogleReviewsModal
                    open={googleReviewsOpen}
                    onClose={() => setGoogleReviewsOpen(false)}
                />
            </main>
        </FormProvider>
    )
}
