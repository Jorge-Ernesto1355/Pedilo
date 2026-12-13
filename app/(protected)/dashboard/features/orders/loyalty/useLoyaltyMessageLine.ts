'use client'

import { useQuery } from '@tanstack/react-query'
import { loyaltyCardLink, loyaltyProgressLine } from '@/app/components/loyalty/loyaltyMessages'
import { findLoyaltyCardBatched, getLoyaltyCard } from '@/app/components/loyalty/loyaltyOwnerApi'
import { displayedStamps } from '@/app/components/loyalty/loyaltyStorage'
import { useLoyaltyProgram } from '../../customers/loyalty/useCustomerLoyalty'

/**
 * Línea "Llevas 5 de 8 sellos. Tu tarjeta: {link}" para los mensajes que el restaurante
 * ya manda al cliente (p. ej. "En camino"). Solo si el cliente YA tiene tarjeta: no se
 * crean tarjetas por mandar un aviso. No se manda ningún mensaje adicional.
 */
export function useLoyaltyMessageLine(customerId: string | null | undefined) {
    const program = useLoyaltyProgram()
    const query = useQuery({
        queryKey: ['loyalty', 'message-line', customerId],
        queryFn: async () => {
            // Las búsquedas de todas las tarjetas a la vista salen en una sola consulta.
            const { card: found, stampsRequired } = await findLoyaltyCardBatched(customerId!)
            if (!found) return null
            // Si la lista ya trae el token, el progreso sale de ella sin pedir el detalle.
            if (found.cardToken)
                return loyaltyProgressLine(
                    displayedStamps({
                        stampsCount: found.stampsCount,
                        cyclesCompleted: found.cyclesCompleted,
                        stampsRequired,
                        rewardAvailable: found.availableRewards > 0,
                    }),
                    stampsRequired,
                    loyaltyCardLink(found.cardToken),
                )
            const detail = await getLoyaltyCard(customerId!)
            const rewardAvailable = detail.rewards.some((reward) => reward.status === 'AVAILABLE')
            return loyaltyProgressLine(
                displayedStamps({ ...detail.card, rewardAvailable }),
                detail.card.stampsRequired,
                loyaltyCardLink(detail.card.cardToken),
            )
        },
        enabled: program.active && Boolean(customerId),
        staleTime: 30_000,
        retry: false,
    })
    return program.active ? (query.data ?? null) : null
}
