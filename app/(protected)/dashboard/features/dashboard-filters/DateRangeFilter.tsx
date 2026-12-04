'use client'

import { Segmented } from '@/app/components/ui/segmented/Segmented'
import type { DateRange } from '../dashboard-data/dashboardData.types'

const options: { value: DateRange; label: string }[] = [
    { value: 'today', label: 'Hoy' },
    { value: '7d', label: '7 días' },
    { value: '30d', label: '30 días' },
    { value: 'thisMonth', label: 'Este mes' },
]

type DateRangeFilterProps = {
    value: DateRange
    onChange: (value: DateRange) => void
    label?: string
}

export function DateRangeFilter({
    value,
    onChange,
    label = 'Periodo de ventas',
}: DateRangeFilterProps) {
    return (
        <Segmented
            label={label}
            options={options}
            value={value}
            onChange={onChange}
            block="mobile"
        />
    )
}
