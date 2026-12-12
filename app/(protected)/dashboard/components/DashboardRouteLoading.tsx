'use client'

import { usePathname } from 'next/navigation'
import { AccountSkeleton } from '../account/AccountSkeleton'
import {
    CustomersSkeleton,
    InsightsSkeleton,
    InventorySkeleton,
    OverviewSkeleton,
    ProductsSkeleton,
    SalesSkeleton,
    TableDetailSkeleton,
    TablesSkeleton,
} from './DashboardSkeletons'
import { DiscountsPageSkeleton } from './DashboardSkeletons'
import { OrdersRouteSkeleton } from './OrdersRouteSkeleton'
import { AchievementsSkeleton } from '../features/achievements/AchievementsSkeleton'

export function DashboardRouteLoading() {
    const pathname = usePathname()

    if (pathname === '/dashboard' || pathname === '/dashboard/') return <OverviewSkeleton />
    if (pathname.startsWith('/dashboard/sales')) return <SalesSkeleton />
    if (pathname.startsWith('/dashboard/orders')) return <OrdersRouteSkeleton />
    if (pathname.startsWith('/dashboard/customers')) return <CustomersSkeleton />
    if (pathname.startsWith('/dashboard/products')) return <ProductsSkeleton />
    if (pathname.startsWith('/dashboard/discounts')) return <DiscountsPageSkeleton />
    if (pathname.startsWith('/dashboard/insights')) return <InsightsSkeleton />
    if (pathname.startsWith('/dashboard/account')) return <AccountSkeleton />
    if (pathname.startsWith('/dashboard/achievements')) return <AchievementsSkeleton />
    if (pathname.startsWith('/dashboard/inventory')) return <InventorySkeleton />
    // /dashboard/tables/<id> es el detalle de una mesa; /dashboard/tables, la lista.
    if (/^\/dashboard\/tables\/[^/]+/.test(pathname)) return <TableDetailSkeleton />
    if (pathname.startsWith('/dashboard/tables')) return <TablesSkeleton />

    return <OverviewSkeleton />
}
