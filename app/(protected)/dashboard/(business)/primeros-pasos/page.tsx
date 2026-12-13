import { SetupGuideScreen } from '@/app/(protected)/dashboard/features/setup/SetupGuideScreen'

type SetupPageProps = {
    searchParams?: Promise<Record<string, string | string[] | undefined>>
}

// Primeros pasos: el negocio ya existe (lo exige el layout de (business)); aquí se deja listo
// para recibir pedidos. `?nuevo=1` llega justo después de crearlo, para darle la bienvenida.
export default async function SetupPage({ searchParams }: SetupPageProps) {
    const params = searchParams ? await searchParams : undefined
    const nuevo = Array.isArray(params?.nuevo) ? params.nuevo[0] : params?.nuevo
    return <SetupGuideScreen isNewBusiness={nuevo === '1'} />
}
