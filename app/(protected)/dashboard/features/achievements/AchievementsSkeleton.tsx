export function AchievementsSkeleton() {
    return (
        <main
            className="mx-auto max-w-[1440px] space-y-7 px-5 py-8 sm:px-8 lg:px-10 lg:py-10"
            aria-busy="true"
            aria-label="Cargando logros"
        >
            <header className="border-b border-[#DCE5F3] pb-6">
                <span className="block h-4 w-36 animate-pulse rounded bg-[#E8EEF6]" />
                <span className="mt-3 block h-11 w-48 animate-pulse rounded-lg bg-[#DCE5F3]" />
                <span className="mt-3 block h-4 w-80 max-w-full animate-pulse rounded bg-[#E8EEF6]" />
            </header>
            <div className="grid gap-4 lg:grid-cols-[1.35fr_0.65fr]">
                <div className="h-64 animate-pulse rounded-2xl border border-[#DCE5F3] bg-white" />
                <div className="h-64 animate-pulse rounded-2xl border border-[#DCE5F3] bg-white" />
            </div>
            <div className="space-y-px overflow-hidden rounded-2xl border border-[#DCE5F3] bg-white">
                {Array.from({ length: 3 }, (_, index) => (
                    <div key={index} className="flex gap-4 px-6 py-6">
                        {Array.from({ length: 6 }, (__, seal) => (
                            <span
                                key={seal}
                                className="size-[72px] shrink-0 animate-pulse rounded-full bg-[#EEF2F7]"
                            />
                        ))}
                    </div>
                ))}
            </div>
        </main>
    )
}
