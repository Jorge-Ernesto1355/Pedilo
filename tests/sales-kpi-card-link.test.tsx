import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { SalesKpiCard } from '@/app/(protected)/dashboard/features/dashboard-sales/SalesKpiCard'
import type { SalesData } from '@/app/(protected)/dashboard/features/dashboard-data/dashboardData.types'

const data = { total: 1200, previousTotal: 1000, trend: 20 } as unknown as SalesData

describe('SalesKpiCard "Ver ventas" link', () => {
    it('links to Sales from the overview', () => {
        render(<SalesKpiCard data={data} />)
        expect(screen.getByRole('link', { name: /ver ventas/i })).toHaveAttribute(
            'href',
            '/dashboard/sales',
        )
    })

    it('hides the link inside the Sales page and keeps the header label', () => {
        render(<SalesKpiCard data={data} showSalesLink={false} />)
        expect(screen.queryByRole('link', { name: /ver ventas/i })).toBeNull()
        expect(screen.getByText('Ventas')).toBeInTheDocument()
    })
})
