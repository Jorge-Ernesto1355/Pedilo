'use client'

import { useState, type RefObject } from 'react'
import { LoaderCircle, Share2 } from 'lucide-react'
import posthog from 'posthog-js'
import { notify } from '@/src/lib/notifications/notify'
import { useCurrentBusiness } from '@/app/(protected)/create-menu/features/business-profile/useCurrentBusiness'
import type { Achievement, AchievementUnit } from './achievementsApi'
import { shareAchievementImage } from './shareAchievementImage'

export function ShareAchievementButton({
    achievement,
    unit,
    businessName,
    timezone,
    sealRef,
}: {
    achievement: Achievement & { unlockedAt: string }
    unit: AchievementUnit | null
    businessName: string
    timezone?: string
    /** Sello en pantalla: de ahí se toma el ícono de los "momentos". */
    sealRef?: RefObject<SVGSVGElement | null>
}) {
    const business = useCurrentBusiness()
    const [busy, setBusy] = useState(false)
    const slug = business.data?.slug

    async function share() {
        if (busy) return
        setBusy(true)
        try {
            const outcome = await shareAchievementImage({
                achievement,
                unit,
                businessName,
                timezone,
                glyphSvg: sealRef?.current?.querySelector('svg') ?? null,
                menuUrl: slug ? new URL(`/${slug}`, window.location.origin).toString() : undefined,
            })
            posthog.capture('achievement_shared', { achievement: achievement.key, outcome })
            if (outcome === 'downloaded') {
                notify.success({
                    title: 'Imagen descargada',
                    description:
                        'Súbela a tu estado desde WhatsApp: Estados, Mi estado y elige la imagen.',
                })
            }
        } catch {
            notify.error({
                title: 'No pudimos crear la imagen',
                description: 'Inténtalo de nuevo en unos segundos.',
            })
        } finally {
            setBusy(false)
        }
    }

    return (
        <div>
            <button
                type="button"
                onClick={() => void share()}
                disabled={busy}
                className="inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#2451C5] px-5 text-sm font-bold text-white transition-colors hover:bg-[#1E40AF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2451C5] disabled:cursor-wait disabled:opacity-60"
            >
                {busy ? (
                    <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                    <Share2 className="size-4" aria-hidden="true" />
                )}
                {busy ? 'Preparando imagen…' : 'Compartir en mi estado de WhatsApp'}
            </button>
            <p className="mt-2 text-center text-xs leading-5 text-[#8996A9]">
                En el celular se abre para compartir; en computadora se descarga la imagen.
            </p>
        </div>
    )
}
