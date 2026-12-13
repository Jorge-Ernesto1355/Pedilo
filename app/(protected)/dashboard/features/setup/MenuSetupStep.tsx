'use client'

import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Camera, LoaderCircle, PencilLine } from 'lucide-react'
import { useAuthStore } from '@/store/authStore'
import { friendlyNotificationError, notify } from '@/src/lib/notifications/notify'
import {
    createMenu,
    getMenus,
} from '@/app/(protected)/create-menu/features/category-management/menuApi'
import {
    menuDetailQueryOptions,
    menuQueryKeys,
} from '@/app/(protected)/create-menu/features/category-management/useCategoryManagement'
import type { Menu } from '@/app/(protected)/create-menu/features/category-management/menu.types'
import { primaryButtonClass, secondaryButtonClass, SetupStepLayout } from './SetupStepLayout'

const LazyMenuImportModal = dynamic(
    () =>
        import('@/app/(protected)/create-menu/features/menu-import/MenuImportModal').then(
            (module) => module.MenuImportModal,
        ),
    { ssr: false },
)

/** Nombre del menú que se crea si aún no hay ninguno donde guardar lo escaneado. */
export const DEFAULT_MENU_NAME = 'Menú principal'

/**
 * Paso 2: los productos. Lo protagonista es escanear el menú que ya tiene (el mismo escáner de
 * Negocio: lee, la persona revisa y corrige, y solo entonces se guarda). Si aún no hay un menú
 * donde guardar, se crea uno vacío al empezar.
 */
export function MenuSetupStep({
    productCount,
    onImported,
    onContinue,
}: {
    productCount: number
    onImported: () => void
    onContinue: () => void
}) {
    const businessId = useAuthStore((state) => state.user?.businessId)
    const queryClient = useQueryClient()
    const [importMenu, setImportMenu] = useState<Menu | null>(null)
    const menus = useQuery({
        queryKey: menuQueryKeys.list(businessId ?? 'none'),
        queryFn: getMenus,
        enabled: Boolean(businessId),
    })
    const target = menus.data?.find((menu) => menu.isActive) ?? menus.data?.[0]

    const prepare = useMutation({
        mutationFn: async (): Promise<Menu> => {
            if (target) return queryClient.fetchQuery(menuDetailQueryOptions(target.id))
            if (!businessId) throw new Error('No encontramos tu negocio.')
            const created = await createMenu(businessId, {
                name: DEFAULT_MENU_NAME,
                description: '',
                categories: [],
            })
            void queryClient.invalidateQueries({ queryKey: menuQueryKeys.all })
            return { ...created, categories: created.categories ?? [] }
        },
        onSuccess: setImportMenu,
        onError: (error) =>
            notify.error({
                title: 'No pudimos abrir el escáner',
                description: friendlyNotificationError(error, 'Intenta de nuevo en un momento.'),
            }),
    })

    return (
        <SetupStepLayout
            eyebrow="Paso 2 · Esencial"
            title="Tu menú, sin capturar producto por producto"
            description={
                <p>
                    Si ya tienes tu menú impreso o en una foto, lo leemos por ti: nombres,
                    descripciones y precios. Antes de guardar, revisas y corriges todo. Solo tomamos
                    lo que aparece en tu menú.
                </p>
            }
        >
            {productCount > 0 && (
                <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-[#BFE3CC] bg-[#F1FAF4] p-4 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-sm font-semibold text-[#1E6B45]">
                        Ya tienes {productCount} {productCount === 1 ? 'producto' : 'productos'} en
                        tu menú.
                    </p>
                    <button type="button" onClick={onContinue} className={primaryButtonClass}>
                        Continuar
                        <ArrowRight aria-hidden="true" className="size-4" />
                    </button>
                </div>
            )}

            <div className="grid gap-3 md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
                <div className="flex flex-col rounded-2xl border-2 border-[#1E40AF] bg-[#F4F7FF] p-5">
                    <span
                        aria-hidden="true"
                        className="grid size-11 place-items-center rounded-xl bg-[#1E40AF] text-white"
                    >
                        <Camera className="size-5" />
                    </span>
                    <h3 className="mt-4 text-base font-bold text-[#10224A]">Escanear mi menú</h3>
                    <p className="mt-1.5 flex-1 text-sm leading-6 text-[#4D5D78]">
                        Toma o sube fotos de tu menú. En unos segundos verás los productos que
                        encontramos para revisarlos.
                    </p>
                    <p className="mt-3 text-xs leading-5 text-[#65738A]">
                        {menus.isLoading
                            ? 'Buscando tus menús…'
                            : target
                              ? `Se guardarán en «${target.name}».`
                              : `Se guardarán en un menú nuevo: «${DEFAULT_MENU_NAME}».`}
                    </p>
                    <button
                        type="button"
                        onClick={() => prepare.mutate()}
                        disabled={prepare.isPending || menus.isLoading}
                        className={`${primaryButtonClass} mt-4 w-full`}
                    >
                        {prepare.isPending ? (
                            <LoaderCircle
                                aria-hidden="true"
                                className="size-4 animate-spin motion-reduce:animate-none"
                            />
                        ) : (
                            <Camera aria-hidden="true" className="size-4" />
                        )}
                        {prepare.isPending ? 'Preparando…' : 'Escanear menú'}
                    </button>
                </div>

                <div className="flex flex-col rounded-2xl border border-[#DCE5F3] bg-white p-5">
                    <span
                        aria-hidden="true"
                        className="grid size-11 place-items-center rounded-xl bg-[#EEF3FB] text-[#2451C5]"
                    >
                        <PencilLine className="size-5" />
                    </span>
                    <h3 className="mt-4 text-base font-bold text-[#10224A]">Agregarlos a mano</h3>
                    <p className="mt-1.5 flex-1 text-sm leading-6 text-[#4D5D78]">
                        Crea tus categorías y productos uno por uno, con foto y precio. Te acompaño
                        desde la pantalla de tu menú.
                    </p>
                    <Link
                        href="/create-menu?guia=menu#menus-title"
                        className={`${secondaryButtonClass} mt-4 w-full`}
                    >
                        Ir a mi menú
                    </Link>
                </div>
            </div>

            {importMenu && (
                <LazyMenuImportModal
                    open
                    menu={importMenu}
                    onClose={() => {
                        setImportMenu(null)
                        void queryClient.invalidateQueries({ queryKey: menuQueryKeys.all })
                        onImported()
                    }}
                />
            )}
        </SetupStepLayout>
    )
}
