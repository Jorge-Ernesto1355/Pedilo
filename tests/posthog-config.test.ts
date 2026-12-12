import { describe, expect, it } from 'vitest'
import { resolvePostHogConfig } from '@/src/lib/posthogConfig'

const configured = { key: 'phc_test', host: 'https://us.i.posthog.com' }

describe('resolvePostHogConfig', () => {
    it('en local queda apagado aunque haya clave y host', () => {
        expect(
            resolvePostHogConfig({ ...configured, environment: 'local', nodeEnv: 'development' }),
        ).toBeNull()
    })

    it('en local no exige variables', () => {
        expect(() =>
            resolvePostHogConfig({
                key: undefined,
                host: undefined,
                environment: 'local',
                nodeEnv: 'development',
            }),
        ).not.toThrow()
    })

    it.each(['development', 'production'])('en %s se activa con clave y host', (environment) => {
        expect(resolvePostHogConfig({ ...configured, environment, nodeEnv: 'production' })).toEqual(
            configured,
        )
    })

    it('fuera de local y de producción avisa si falta la clave', () => {
        expect(() =>
            resolvePostHogConfig({
                key: undefined,
                host: configured.host,
                environment: 'development',
                nodeEnv: 'development',
            }),
        ).toThrow(/POSTHOG_KEY/)
    })

    it('en un build de producción sin variables no rompe: solo queda apagado', () => {
        expect(
            resolvePostHogConfig({
                key: undefined,
                host: undefined,
                environment: 'production',
                nodeEnv: 'production',
            }),
        ).toBeNull()
    })
})
