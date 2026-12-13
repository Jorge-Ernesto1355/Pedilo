import { KITCHEN_COLUMNS } from './kitchenRules'

/**
 * Skeletons de la comanda (Cocina). Viven aparte del tablero para que la pantalla de carga de la
 * ruta los use sin descargar todo KitchenBoard.
 */

/** Las tres columnas del tablero mientras llegan los pedidos (en celular, solo la primera). */
export function KitchenBoardSkeleton() {
    return (
        <div
            role="status"
            aria-label="Cargando cocina"
            className="grid gap-3 lg:min-h-0 lg:flex-1 lg:grid-cols-3"
        >
            <span className="sr-only">Cargando cocina…</span>
            {KITCHEN_COLUMNS.map((column, index) => (
                <div
                    key={column}
                    aria-hidden="true"
                    className={`space-y-3 rounded-2xl bg-[#EEF2F7] p-3 ${index > 0 ? 'hidden lg:block' : ''}`}
                >
                    <div className="h-5 w-28 animate-pulse rounded bg-[#DCE5F3]" />
                    {[0, 1].map((item) => (
                        <div key={item} className="space-y-3 rounded-2xl bg-white p-4">
                            <div className="flex justify-between">
                                <div className="h-7 w-20 animate-pulse rounded bg-[#E8EEF8]" />
                                <div className="h-7 w-16 animate-pulse rounded bg-[#E8EEF8]" />
                            </div>
                            <div className="h-4 w-3/4 animate-pulse rounded bg-[#F0F3F8]" />
                            <div className="h-4 w-1/2 animate-pulse rounded bg-[#F0F3F8]" />
                            <div className="h-12 animate-pulse rounded-xl bg-[#EEF3FF]" />
                        </div>
                    ))}
                </div>
            ))}
        </div>
    )
}

/**
 * Pantalla completa de la comanda mientras carga la ruta: el mismo marco que la página (alto de
 * la pantalla bajo la navegación), el encabezado de Cocina y el tablero. Así, al terminar de
 * cargar, solo se rellenan los datos y no se ve primero el skeleton del historial.
 */
export function KitchenPageSkeleton() {
    return (
        <main
            className="bg-[#F3F7FB] lg:h-[calc(100svh-86px)] lg:overflow-hidden"
            aria-busy="true"
            aria-label="Cargando cocina"
        >
            <div className="flex flex-col gap-3 px-3 py-3 sm:px-5 lg:h-full lg:min-h-0">
                <header
                    className="flex flex-wrap items-center justify-between gap-3"
                    aria-hidden="true"
                >
                    <div className="flex items-center gap-3">
                        <span className="size-10 animate-pulse rounded-xl bg-[#E4EDFF]" />
                        <span className="h-8 w-24 animate-pulse rounded-lg bg-[#DCE5F3]" />
                        <span className="h-9 w-44 animate-pulse rounded-full bg-[#E8EEF8]" />
                    </div>
                    <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                        <span className="order-first h-14 w-full animate-pulse rounded-2xl bg-[#D8E5FF] sm:order-none sm:h-11 sm:w-36 sm:rounded-full" />
                        <span className="size-10 animate-pulse rounded-xl bg-[#E8EEF8]" />
                        <span className="size-10 animate-pulse rounded-xl bg-[#E8EEF8]" />
                        <span className="size-10 animate-pulse rounded-xl bg-[#E8EEF8]" />
                    </div>
                </header>
                <KitchenBoardSkeleton />
            </div>
        </main>
    )
}
