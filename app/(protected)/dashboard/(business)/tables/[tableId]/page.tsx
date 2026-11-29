import { TableDetailPage } from './TableDetailPage'

export default async function TableDetailRoute({
    params,
}: PageProps<'/dashboard/tables/[tableId]'>) {
    const { tableId } = await params
    return <TableDetailPage tableId={tableId} />
}
