'use client'

import dynamic from 'next/dynamic'
import { useState } from 'react'
import { ArrowDown, Camera, CircleCheck, LoaderCircle, Plus, ScanText } from 'lucide-react'
import type { Menu } from '../category-management/menu.types'

const LazyMenuImportModal = dynamic(
    () => import('./MenuImportModal').then((module) => module.MenuImportModal),
    { ssr: false },
)

type MenuScanCalloutProps = {
    /** Menú seleccionado en «Tus menús»: ahí se guardan los productos leídos. */
    menu: Menu | undefined
    hasMenus: boolean
    /** Hay un menú seleccionado pero aún se están cargando sus categorías. */
    isMenuLoading: boolean
    onCreateMenu: () => void
    /** Lleva al usuario a la lista de menús para que elija uno. */
    onChooseMenu: () => void
}

type CalloutState = 'no-menus' | 'choose-menu' | 'loading' | 'ready'

/**
 * Tarjeta del escáner de menús: explica qué hace y qué ahorra, dice qué falta antes de escanear y
 * abre el flujo de fotos. Usa la misma caja que «Comparte tu menú con tus clientes».
 *
 * El botón nunca usa `disabled`: un botón deshabilitado no recibe el mouse, así que no mostraría
 * el tooltip ni podría llevar al usuario a lo que le falta.
 */
export function MenuScanCallout({
    menu,
    hasMenus,
    isMenuLoading,
    onCreateMenu,
    onChooseMenu,
}: MenuScanCalloutProps) {
    const [open, setOpen] = useState(false)
    const state: CalloutState = !hasMenus
        ? 'no-menus'
        : menu
          ? 'ready'
          : isMenuLoading
            ? 'loading'
            : 'choose-menu'

    const blocked = state === 'choose-menu' || state === 'loading'
    const tooltip = {
        'no-menus': 'Primero crea un menú para guardar los productos',
        'choose-menu': 'Primero selecciona un menú',
        loading: 'Cargando el menú…',
        ready: `Los productos se agregan a «${menu?.name ?? ''}»`,
    }[state]

    function handleClick() {
        if (state === 'no-menus') onCreateMenu()
        else if (state === 'choose-menu') onChooseMenu()
        else if (state === 'ready') setOpen(true)
    }

    return (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5 rounded-2xl border border-[#C9D7EA] bg-[#F4F7FF] p-3">
            <span
                className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#1E40AF] text-white"
                aria-hidden="true"
            >
                <ScanText className="size-5" />
            </span>
            <div className="min-w-0 flex-1 basis-48">
                <p className="text-sm font-bold text-[#10224A]">
                    Importa tu menú impreso con una foto
                </p>
                <p className="mt-0.5 text-xs leading-5 text-[#4D5D78]">
                    Sin capturar producto por producto: leemos nombres y precios, tú solo revisas.
                </p>
            </div>
            <button
                type="button"
                onClick={handleClick}
                aria-disabled={blocked || undefined}
                aria-describedby="menu-scan-hint"
                data-tooltip={tooltip}
                className={`inline-flex w-full shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2.5 text-sm font-bold transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#1E40AF]/20 sm:w-auto ${
                    blocked
                        ? `border border-[#C9D7EA] bg-white text-[#8996A9] ${state === 'loading' ? 'cursor-wait' : 'hover:border-[#9EB3D8] hover:text-[#4D5D78]'}`
                        : 'bg-[#1E40AF] text-white shadow-[0_6px_16px_-8px_rgb(30_64_175_/_0.7)] hover:-translate-y-0.5 hover:bg-[#1A3696]'
                }`}
            >
                <Camera className="size-4" />
                {state === 'no-menus' ? 'Crea un menú para empezar' : 'Escanear mi menú'}
            </button>
            <p
                id="menu-scan-hint"
                aria-live="polite"
                className={`flex w-full items-center gap-2 border-t border-[#DCE5F3] px-1 pt-2.5 text-xs leading-5 ${state === 'ready' ? 'text-[#4D5D78]' : 'font-semibold text-[#1E40AF]'}`}
            >
                <HintIcon state={state} />
                <span>
                    {state === 'no-menus' &&
                        'Antes de escanear, crea un menú: ahí guardaremos los productos que leamos.'}
                    {state === 'choose-menu' &&
                        'Antes de escanear, selecciona abajo en «Tus menús» dónde quieres guardar los productos.'}
                    {state === 'loading' && 'Cargando el menú seleccionado…'}
                    {state === 'ready' && (
                        <>
                            Se guardarán en{' '}
                            <strong className="font-bold text-[#10224A]">«{menu?.name}»</strong>.
                            Recomendación: escanéalo primero en modo documento para reconocer mejor
                            productos, precios y descripciones.
                        </>
                    )}
                </span>
            </p>
            {menu && open && (
                <LazyMenuImportModal open menu={menu} onClose={() => setOpen(false)} />
            )}
        </div>
    )
}

function HintIcon({ state }: { state: CalloutState }) {
    if (state === 'ready')
        return <CircleCheck className="size-4 shrink-0 text-[#23814C]" aria-hidden="true" />
    if (state === 'loading')
        return <LoaderCircle className="size-4 shrink-0 animate-spin" aria-hidden="true" />
    if (state === 'no-menus') return <Plus className="size-4 shrink-0" aria-hidden="true" />
    return <ArrowDown className="size-4 shrink-0" aria-hidden="true" />
}
