import type { DinerOrderStatus } from './tableDinerApi'

/** Lo que ve el comensal de cada pedido. */
export const dinerStatusCopy: Record<DinerOrderStatus, { label: string; tone: string }> = {
    PENDING_APPROVAL: {
        label: 'Esperando confirmación',
        tone: 'bg-[#FFF1E3] text-[#9A4A05]',
    },
    PENDING: { label: 'Aceptado', tone: 'bg-[#EEF3FF] text-[#1E40AF]' },
    PREPARING: { label: 'En preparación', tone: 'bg-[#EEF3FF] text-[#1E40AF]' },
    READY: { label: 'Listo', tone: 'bg-[#EAF8EF] text-[#16803D]' },
    REJECTED: { label: 'Rechazado', tone: 'bg-[#FFF3F1] text-[#B42318]' },
    CANCELLED: { label: 'Cancelado', tone: 'bg-[#F1F4F8] text-[#53647D]' },
}

/** Solo los aceptados (y no cancelados) suman a la cuenta. */
export const DINER_ACCEPTED: DinerOrderStatus[] = ['PENDING', 'PREPARING', 'READY']
