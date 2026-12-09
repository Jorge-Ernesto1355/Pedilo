/**
 * ¿La consulta sigue en error? TanStack borra el error en cuanto empieza un nuevo intento, así
 * que una tarjeta en error volvería por unos segundos al esqueleto (o a cifras de otro periodo)
 * en cada reintento. Mientras el último resultado fue un error y hay un intento en curso, el
 * error se sigue mostrando, en modo «Reintentando…».
 */
type QueryOutcome = {
    isError: boolean
    isFetching: boolean
    errorUpdatedAt: number
    dataUpdatedAt: number
}

export function isFailing(query: QueryOutcome): boolean {
    return query.isError || (query.isFetching && query.errorUpdatedAt > query.dataUpdatedAt)
}
