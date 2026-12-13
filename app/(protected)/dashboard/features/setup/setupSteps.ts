import type { BusinessSetup, SetupStepId } from './setupApi'

export const SETUP_PATH = '/dashboard/primeros-pasos'

export const SETUP_STEP_COPY: Record<
    SetupStepId,
    { label: string; short: string; nextAction: string }
> = {
    whatsapp: {
        label: 'Conecta tu WhatsApp',
        short: 'WhatsApp',
        nextAction: 'Agrega el WhatsApp donde recibirás los pedidos',
    },
    menu: {
        label: 'Arma tu menú',
        short: 'Menú',
        nextAction: 'Agrega tus productos: puedes escanear tu menú con una foto',
    },
    review: {
        label: 'Revisa tu menú público',
        short: 'Revisar',
        nextAction: 'Revisa cómo verán tu menú tus clientes',
    },
    share: {
        label: 'Comparte y recibe pedidos',
        short: 'Compartir',
        nextAction: 'Comparte tu enlace para recibir tu primer pedido',
    },
}

export function countFinishedSteps(setup: BusinessSetup) {
    return setup.steps.filter((step) => step.status !== 'pending').length
}

/** Lo esencial para recibir pedidos: sin esto, compartir el enlace no sirve de mucho. */
export function missingEssentials(setup: BusinessSetup) {
    return setup.steps.filter((step) => !step.optional && step.status === 'pending')
}
