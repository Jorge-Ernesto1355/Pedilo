export function ProgressBar({
    value,
    label,
    className = '',
}: {
    /** 0–1. */
    value: number
    label: string
    className?: string
}) {
    const percent = Math.round(Math.min(1, Math.max(0, value)) * 100)
    return (
        <div
            role="progressbar"
            aria-label={label}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            className={`h-2 overflow-hidden rounded-full bg-[#E8EEF6] ${className}`}
        >
            <div
                className="h-full rounded-full bg-[#2451C5] transition-[width] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                style={{ width: `${Math.max(percent, percent > 0 ? 3 : 0)}%` }}
            />
        </div>
    )
}
