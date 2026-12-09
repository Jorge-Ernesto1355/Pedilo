import { normalizeApiError } from '@/app/auth/lib/client/api-error'
import { apiClient } from '@/src/lib/api/client'

/** Pasos de la configuración inicial, en orden. Los dos últimos son opcionales. */
export type SetupStepId = 'whatsapp' | 'menu' | 'review' | 'share'
export type OptionalSetupStepId = 'review' | 'share'
export type SetupStepStatus = 'done' | 'skipped' | 'pending'

export type BusinessSetup = {
    steps: { id: SetupStepId; status: SetupStepStatus; optional: boolean }[]
    nextStep: SetupStepId | null
    completed: boolean
    productCount: number
}

const credentials = { withCredentials: true }

async function request<T>(callback: () => Promise<{ data: { setup: T } }>): Promise<T> {
    try {
        return (await callback()).data.setup
    } catch (error) {
        throw normalizeApiError(error)
    }
}

export function getBusinessSetup() {
    return request(() =>
        apiClient.get<{ setup: BusinessSetup }>('/businesses/mine/setup', credentials),
    )
}

export function updateBusinessSetupStep(step: OptionalSetupStepId, status: 'done' | 'skipped') {
    return request(() =>
        apiClient.patch<{ setup: BusinessSetup }>(
            '/businesses/mine/setup',
            { step, status },
            credentials,
        ),
    )
}
