'use client'
/* eslint-disable @next/next/no-img-element -- vistas previas blob: locales; next/image no aplica */

import { useRef, useState, type DragEvent } from 'react'
import { AnimatePresence, motion, useReducedMotion, type Transition } from 'motion/react'
import { Camera, ImagePlus, Images, Plus, X } from 'lucide-react'

export type PickerPhoto = { id: string; previewUrl: string }

type MenuPhotoPickerProps = {
    photos: PickerPhoto[]
    /** Fotos que se están preparando (reducir y convertir) en este momento. */
    preparingCount: number
    maxPhotos: number
    onAddFiles: (files: File[]) => void
    onRemove: (id: string) => void
}

const SPRING: Transition = { type: 'spring', stiffness: 420, damping: 30, mass: 0.8 }
// Cada foto cae con una inclinación distinta, como hojas sobre la mesa, y se endereza al aterrizar.
const LANDING_TILT = [-5, 4, -3, 5]

/**
 * Zona para agregar las fotos del menú: se pueden arrastrar y soltar (computadora), tomar con la
 * cámara o elegir de la galería (celular). Las fotos entran con una pequeña caída y se reacomodan
 * solas al quitar una.
 */
export function MenuPhotoPicker({
    photos,
    preparingCount,
    maxPhotos,
    onAddFiles,
    onRemove,
}: MenuPhotoPickerProps) {
    const reducedMotion = Boolean(useReducedMotion())
    const [dragging, setDragging] = useState(false)
    const dragDepth = useRef(0)
    const cameraInput = useRef<HTMLInputElement>(null)
    const galleryInput = useRef<HTMLInputElement>(null)
    const busy = preparingCount > 0
    const hasRoom = photos.length + preparingCount < maxPhotos
    const isEmpty = photos.length === 0 && preparingCount === 0

    // dragenter/dragleave se disparan también al pasar sobre los hijos: se cuenta la profundidad
    // para no parpadear.
    const dropHandlers = {
        onDragEnter: (event: DragEvent) => {
            if (!event.dataTransfer.types.includes('Files')) return
            event.preventDefault()
            dragDepth.current += 1
            setDragging(true)
        },
        onDragOver: (event: DragEvent) => {
            if (!event.dataTransfer.types.includes('Files')) return
            event.preventDefault()
            event.dataTransfer.dropEffect = hasRoom ? 'copy' : 'none'
        },
        onDragLeave: () => {
            dragDepth.current = Math.max(0, dragDepth.current - 1)
            if (dragDepth.current === 0) setDragging(false)
        },
        onDrop: (event: DragEvent) => {
            event.preventDefault()
            dragDepth.current = 0
            setDragging(false)
            const files = Array.from(event.dataTransfer.files)
            if (files.length > 0) onAddFiles(files)
        },
    }

    const fileInputs = (
        <>
            <input
                ref={cameraInput}
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
                onChange={(event) => {
                    onAddFiles(Array.from(event.target.files ?? []))
                    event.target.value = ''
                }}
            />
            <input
                ref={galleryInput}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
                multiple
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
                data-testid="menu-import-file-input"
                onChange={(event) => {
                    onAddFiles(Array.from(event.target.files ?? []))
                    event.target.value = ''
                }}
            />
        </>
    )

    if (isEmpty)
        return (
            <motion.div
                {...dropHandlers}
                animate={reducedMotion ? undefined : { scale: dragging ? 1.015 : 1 }}
                transition={SPRING}
                className={`relative flex flex-col items-center overflow-hidden rounded-2xl border-2 border-dashed px-5 pb-6 pt-7 text-center transition-colors duration-200 ${dragging ? 'border-[#2451C5] bg-[#EEF3FF] ring-4 ring-[#2451C5]/10' : 'border-[#C9D7EA] bg-[#FBFCFE]'}`}
                data-testid="menu-photo-dropzone"
            >
                <StackIllustration active={dragging} reducedMotion={reducedMotion} />
                <p className="mt-5 text-base font-bold text-[#10224A]">
                    <span className="sm:hidden">Agrega las fotos de tu menú</span>
                    <span className="hidden sm:inline">
                        {dragging ? 'Suelta para agregarlas' : 'Arrastra aquí las fotos de tu menú'}
                    </span>
                </p>
                <p className="mt-1 text-xs leading-5 text-[#65738A]">
                    <span className="sm:hidden">Una foto por página · hasta {maxPhotos} fotos</span>
                    <span className="hidden sm:inline">
                        o elígelas desde tu equipo · hasta {maxPhotos} fotos · JPG, PNG o WEBP
                    </span>
                </p>
                <div className="mt-5 flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
                    <button
                        type="button"
                        onClick={() => cameraInput.current?.click()}
                        className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#1E40AF] px-4 py-2.5 text-sm font-bold text-white shadow-[0_6px_16px_-8px_rgb(30_64_175_/_0.7)] transition hover:bg-[#1A3696] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#1E40AF]/20 sm:hidden"
                    >
                        <Camera className="size-4" aria-hidden="true" />
                        Tomar foto
                    </button>
                    <button
                        type="button"
                        onClick={() => galleryInput.current?.click()}
                        className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#C9D7EA] bg-white px-4 py-2.5 text-sm font-bold text-[#243556] transition hover:-translate-y-0.5 hover:border-[#9EB3D8] hover:text-[#1E40AF] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#1E40AF]/15"
                    >
                        <ImagePlus className="size-4 text-[#2451C5]" aria-hidden="true" />
                        <span className="sm:hidden">Elegir de la galería</span>
                        <span className="hidden sm:inline">Elegir fotos</span>
                    </button>
                </div>
                {fileInputs}
            </motion.div>
        )

    return (
        <div {...dropHandlers} className="relative">
            <motion.ul layout={!reducedMotion} className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {/* Sin `initial={false}`: la primera foto llega cuando la cuadrícula se monta y debe
                    caer con la misma animación que las demás. */}
                <AnimatePresence mode="popLayout">
                    {photos.map((photo, index) => (
                        <motion.li
                            key={photo.id}
                            layout={!reducedMotion}
                            initial={
                                reducedMotion
                                    ? { opacity: 0 }
                                    : {
                                          opacity: 0,
                                          y: -18,
                                          scale: 0.88,
                                          rotate: LANDING_TILT[index % LANDING_TILT.length],
                                      }
                            }
                            animate={{ opacity: 1, y: 0, scale: 1, rotate: 0 }}
                            exit={
                                reducedMotion
                                    ? { opacity: 0 }
                                    : { opacity: 0, scale: 0.8, transition: { duration: 0.18 } }
                            }
                            transition={SPRING}
                            className="relative aspect-[3/4] overflow-hidden rounded-xl border border-[#DCE5F3] bg-[#F5F8FC] shadow-[0_10px_24px_-18px_rgba(16,34,74,.55)]"
                        >
                            <img
                                src={photo.previewUrl}
                                alt={`Página ${index + 1} del menú`}
                                className="size-full object-cover"
                                draggable={false}
                            />
                            <motion.span
                                key={index}
                                initial={reducedMotion ? false : { scale: 0.6, opacity: 0 }}
                                animate={{ scale: 1, opacity: 1 }}
                                transition={{ ...SPRING, delay: reducedMotion ? 0 : 0.12 }}
                                className="absolute bottom-1.5 left-1.5 rounded-md bg-[#10224A]/80 px-2 py-1 text-[11px] font-semibold leading-none text-white"
                            >
                                Página {index + 1}
                            </motion.span>
                            <button
                                type="button"
                                onClick={() => onRemove(photo.id)}
                                aria-label={`Quitar la foto de la página ${index + 1}`}
                                data-tooltip="Quita esta foto"
                                className="absolute right-1.5 top-1.5 grid size-8 place-items-center rounded-lg bg-white/95 text-[#65738A] shadow-sm transition hover:bg-[#FDECEC] hover:text-[#B42318]"
                            >
                                <X className="size-4" />
                            </button>
                        </motion.li>
                    ))}
                    {Array.from({ length: preparingCount }, (_, index) => (
                        <motion.li
                            key={`preparing-${index}`}
                            layout={!reducedMotion}
                            initial={{ opacity: 0, scale: 0.92 }}
                            animate={{ opacity: 1, scale: 1 }}
                            // La foto lista ocupa este lugar en el mismo cuadro: sin salida animada
                            // para que no se encimen.
                            exit={{ opacity: 0, transition: { duration: 0 } }}
                            transition={SPRING}
                            className="relative grid aspect-[3/4] place-items-center overflow-hidden rounded-xl border border-[#DCE5F3] bg-[#EEF3FB]"
                            aria-label="Preparando foto"
                        >
                            {!reducedMotion && (
                                <motion.span
                                    className="absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/70 to-transparent"
                                    initial={{ x: '-100%' }}
                                    animate={{ x: '250%' }}
                                    transition={{
                                        duration: 1.1,
                                        repeat: Infinity,
                                        ease: 'easeInOut',
                                    }}
                                />
                            )}
                            <span className="relative text-xs font-semibold text-[#65738A]">
                                Preparando…
                            </span>
                        </motion.li>
                    ))}
                    {hasRoom && (
                        <motion.li
                            key="add"
                            layout={!reducedMotion}
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={SPRING}
                            className="flex aspect-[3/4] flex-col gap-2 rounded-xl border-2 border-dashed border-[#C9D7EA] bg-[#FBFCFE] p-2"
                        >
                            <button
                                type="button"
                                onClick={() => galleryInput.current?.click()}
                                disabled={busy}
                                className="group flex flex-1 flex-col items-center justify-center gap-2 rounded-lg text-[#2451C5] transition hover:bg-[#F4F7FF] disabled:opacity-50"
                            >
                                <span className="grid size-10 place-items-center rounded-full bg-[#EAF0FF] transition group-hover:scale-110">
                                    <Plus className="size-5" aria-hidden="true" />
                                </span>
                                <span className="text-xs font-bold">Agregar página</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => cameraInput.current?.click()}
                                disabled={busy}
                                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#EAF0FF] py-2 text-xs font-bold text-[#1E40AF] disabled:opacity-50 sm:hidden"
                            >
                                <Camera className="size-3.5" aria-hidden="true" />
                                Tomar foto
                            </button>
                        </motion.li>
                    )}
                </AnimatePresence>
            </motion.ul>

            <AnimatePresence>
                {dragging && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.15 }}
                        className="pointer-events-none absolute -inset-2 grid place-items-center rounded-2xl border-2 border-dashed border-[#2451C5] bg-[#EEF3FF]/90"
                    >
                        <span className="inline-flex items-center gap-2 text-sm font-bold text-[#1E40AF]">
                            <Images className="size-4" aria-hidden="true" />
                            {hasRoom
                                ? 'Suelta para agregarlas'
                                : `Ya tienes ${maxPhotos} fotos: quita una para agregar otra`}
                        </span>
                    </motion.div>
                )}
            </AnimatePresence>
            {fileInputs}
        </div>
    )
}

/** Tres fotos de menú en abanico; se abren y suben cuando arrastras archivos encima. */
function StackIllustration({ active, reducedMotion }: { active: boolean; reducedMotion: boolean }) {
    const cards = [
        { rest: { rotate: -9, x: -26, y: 6 }, open: { rotate: -16, x: -46, y: -2 } },
        { rest: { rotate: 8, x: 26, y: 6 }, open: { rotate: 15, x: 46, y: -2 } },
        { rest: { rotate: 0, x: 0, y: 0 }, open: { rotate: 0, x: 0, y: -10 } },
    ]
    return (
        <div className="relative h-[104px] w-[150px]" aria-hidden="true">
            {cards.map((card, index) => (
                <motion.div
                    key={index}
                    initial={false}
                    animate={reducedMotion ? card.rest : active ? card.open : card.rest}
                    transition={SPRING}
                    className={`absolute left-1/2 top-0 -ml-[37px] h-[100px] w-[74px] rounded-lg border bg-[#FFFDF7] p-2.5 shadow-[0_12px_24px_-16px_rgba(16,34,74,.5)] ${index === 2 ? 'border-[#C9D7EA]' : 'border-[#E8E2D2]'}`}
                >
                    <span className="mx-auto block h-[4px] w-1/2 rounded-full bg-[#3A3326]/55" />
                    <span className="mt-2.5 block h-[3px] w-2/5 rounded-full bg-[#3A3326]/45" />
                    {[70, 55, 64, 48].map((width) => (
                        <span key={width} className="mt-[7px] flex items-center gap-1">
                            <span
                                className="h-[3px] rounded-full bg-[#3A3326]/25"
                                style={{ width: `${width}%` }}
                            />
                            <span className="ml-auto h-[3px] w-[16%] rounded-full bg-[#3A3326]/40" />
                        </span>
                    ))}
                    {index === 2 && (
                        <motion.span
                            animate={
                                reducedMotion
                                    ? undefined
                                    : active
                                      ? { y: [0, -4, 0], scale: 1.08 }
                                      : { y: 0, scale: 1 }
                            }
                            transition={
                                active
                                    ? { duration: 0.9, repeat: Infinity, ease: 'easeInOut' }
                                    : SPRING
                            }
                            className="absolute -bottom-3 -right-3 grid size-9 place-items-center rounded-full bg-[#1E40AF] text-white shadow-[0_8px_18px_-8px_rgb(30_64_175_/_0.8)] ring-4 ring-[#FBFCFE]"
                        >
                            <Plus className="size-4" strokeWidth={2.75} />
                        </motion.span>
                    )}
                </motion.div>
            ))}
        </div>
    )
}
