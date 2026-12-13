'use client'

import { useEffect, useState } from 'react'
import { friendlyNotificationError, notify } from '@/src/lib/notifications/notify'
import { normalizePhoneInput } from '@/src/lib/validation/phone'
import { useBusinessSettings } from './useBusinessSettings'

/**
 * Número de WhatsApp del negocio (donde llegan los pedidos): lo lee de la configuración y lo
 * guarda creando la configuración si aún no existe. Lo usan el panel de Negocio y la guía de
 * primeros pasos, así ambos validan y guardan igual.
 */
export function useWhatsappNumber(enabled: boolean) {
    const { settings, create, update } = useBusinessSettings(enabled)
    const [savedNumber, setSavedNumber] = useState<string | null>(null)

    useEffect(() => {
        if (!settings.data) return
        const persisted = settings.data.whatsapp
        const normalized = persisted ? normalizePhoneInput(persisted) : ''
        // Keep the editor in sync with the persisted settings query.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setSavedNumber(normalized ? `+52${normalized}` : null)
    }, [settings.data])

    async function saveWhatsapp(e164: string) {
        try {
            const whatsapp = normalizePhoneInput(e164)
            const mutation = settings.data ? update : create
            const result = await mutation.mutateAsync(
                settings.data
                    ? { whatsapp }
                    : {
                          currency: 'MXN',
                          phone: null,
                          whatsapp,
                          timezone: 'America/Mazatlan',
                      },
            )
            const number = result.whatsapp ? `+52${normalizePhoneInput(result.whatsapp)}` : e164
            setSavedNumber(number)
            notify.success({
                title: 'WhatsApp guardado',
                description: 'El número del negocio se actualizó correctamente.',
            })
        } catch (error) {
            const message = friendlyNotificationError(
                error,
                'No pudimos guardar el número. Intenta de nuevo.',
            )
            notify.error({ title: 'No se pudo guardar WhatsApp', description: message })
            throw error
        }
    }

    return { settings, savedNumber, saveWhatsapp }
}
