import type { ComponentType } from 'react'

/**
 * Los mapas (Leaflet) se descargan aparte junto con su hoja de estilos. Si ese `<link>` falla
 * (sin internet, servidor reiniciado), el navegador rechaza la carga con un `Event` que no es un
 * Error: llegaba como promesa rechazada sin manejar y el panel se caía. Aquí la falla se
 * convierte en un aviso dentro del propio espacio del mapa.
 */
export function MapLoadFailed({ className = 'h-44 sm:h-56' }: { className?: string }) {
    return (
        <div
            role="status"
            className={`grid place-items-center bg-[#F3F6FB] px-4 text-center text-sm text-[#65738A] ${className}`}
        >
            No se pudo cargar el mapa. Revisa tu conexión y vuelve a abrir esta sección.
        </div>
    )
}

export function loadMap<Props extends object>(
    load: () => Promise<ComponentType<Props>>,
    className?: string,
): Promise<ComponentType<Props>> {
    return load().catch((error: unknown) => {
        console.warn('No se pudo cargar el mapa', error instanceof Error ? error : String(error))
        const Fallback = () => <MapLoadFailed className={className} />
        return Fallback as ComponentType<Props>
    })
}
