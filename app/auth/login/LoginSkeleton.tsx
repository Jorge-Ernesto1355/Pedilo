/**
 * Carga de /auth/login con la misma composición que la página: panel azul de bienvenida y la
 * tarjeta del formulario (en celular, la tarjeta primero). Lo usan la carga de la ruta y el
 * Suspense de la página, para que no aparezca un skeleton genérico antes del login.
 */
export function LoginSkeleton() {
    return (
        <main
            className="grid min-h-[100svh] grid-cols-1 bg-[#F5F7FB] lg:grid-cols-[1fr_1.15fr]"
            aria-busy="true"
            aria-label="Cargando inicio de sesión"
        >
            <section
                aria-hidden="true"
                className="order-2 flex flex-col justify-between gap-10 bg-[#1E40AF] p-8 sm:p-12 lg:order-none lg:min-h-[100svh] lg:p-16"
            >
                <div className="flex items-center gap-2.5">
                    <span className="size-9 rounded-[9px] bg-white" />
                    <span className="h-5 w-20 animate-pulse rounded bg-white/25" />
                </div>
                <div className="space-y-4 lg:max-w-[40ch]">
                    <div className="h-3 w-40 animate-pulse rounded bg-white/20" />
                    <div className="space-y-3">
                        <div className="h-12 w-3/5 animate-pulse rounded-lg bg-white/25 lg:h-16" />
                        <div className="h-12 w-4/5 animate-pulse rounded-lg bg-white/25 lg:h-16" />
                        <div className="h-12 w-1/2 animate-pulse rounded-lg bg-white/25 lg:h-16" />
                    </div>
                    <div className="space-y-2.5 pt-1">
                        <div className="h-4 w-full animate-pulse rounded bg-white/15" />
                        <div className="h-4 w-11/12 animate-pulse rounded bg-white/15" />
                        <div className="h-4 w-2/3 animate-pulse rounded bg-white/15" />
                    </div>
                </div>
                <div className="space-y-4 border-t border-white/20 pt-5 lg:max-w-[40ch]">
                    <div className="h-3.5 w-64 max-w-full animate-pulse rounded bg-white/15" />
                    <div className="h-4 w-56 max-w-full animate-pulse rounded bg-white/25" />
                </div>
            </section>

            <div className="order-1 flex flex-col justify-center bg-white px-6 py-8 sm:px-10 sm:py-14 lg:order-none lg:justify-start lg:px-16 lg:py-18 xl:justify-center">
                <section
                    aria-hidden="true"
                    className="mx-auto w-full max-w-[440px] rounded-[20px] border border-[#EAECF2] bg-white p-7 shadow-[0_24px_60px_-20px_rgba(30,64,175,.16),0_4px_14px_rgba(16,24,40,.05)] sm:p-9 lg:p-11"
                >
                    <div className="space-y-3">
                        <div className="h-9 w-64 max-w-full animate-pulse rounded-lg bg-[#DCE6FB]" />
                        <div className="h-9 w-32 animate-pulse rounded-lg bg-[#DCE6FB]" />
                    </div>
                    <div className="mt-3 h-4 w-52 animate-pulse rounded bg-[#EEF1F6]" />
                    <div className="mt-7 space-y-5">
                        {[0, 1].map((field) => (
                            <div key={field} className="space-y-2">
                                <div className="h-3.5 w-28 animate-pulse rounded bg-[#E6EAF1]" />
                                <div className="h-[52px] animate-pulse rounded-[11px] border-[1.5px] border-[#E6EAF1] bg-[#FBFCFE]" />
                            </div>
                        ))}
                    </div>
                    <div className="mt-5 flex items-center justify-between">
                        <div className="h-4 w-28 animate-pulse rounded bg-[#EEF1F6]" />
                        <div className="h-4 w-36 animate-pulse rounded bg-[#E6EAF1]" />
                    </div>
                    <div className="mt-6 h-14 animate-pulse rounded-[11px] bg-[#1E40AF]/80" />
                    <div className="my-6 h-px bg-[#E6E9F0]" />
                    <div className="h-[52px] animate-pulse rounded-[11px] border-[1.5px] border-[#DCE0EA] bg-white" />
                    <div className="mt-8 border-t border-[#EDEFF4] pt-6">
                        <div className="mx-auto h-4 w-48 animate-pulse rounded bg-[#EEF1F6]" />
                    </div>
                </section>
            </div>
        </main>
    )
}
