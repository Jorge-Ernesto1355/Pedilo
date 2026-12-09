import axios, { AxiosError } from 'axios'
import { getApiBaseUrl } from '@/lib/auth/config'
import { reportNetworkFailure, reportServerResponse } from '@/src/lib/offline/connectivity'

export const apiClient = axios.create({
    baseURL: getApiBaseUrl(),
    headers: {
        Accept: 'application/json',
    },
    timeout: 15_000,
    withCredentials: true,
})

// Cada respuesta (aunque sea un error del servidor) confirma que hay internet; una petición sin
// respuesta hace que se pruebe la conexión (ver connectivity.ts).
apiClient.interceptors.response.use(
    (response) => {
        reportServerResponse()
        return response
    },
    (error: unknown) => {
        if (axios.isAxiosError(error)) {
            if (error.response) reportServerResponse()
            else if (error.code !== AxiosError.ERR_CANCELED) reportNetworkFailure()
        }
        return Promise.reject(error)
    },
)

export function isAxiosError(error: unknown): error is AxiosError {
    return axios.isAxiosError(error)
}
