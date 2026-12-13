/**
 * Desechables: los pedidos para llevar y a domicilio cobran el desechable de cada producto
 * (lo calcula y lo valida el servidor; aquí solo se muestra). En mesa nunca se cobra.
 */

type Fulfillment = 'DINE_IN' | 'PICKUP' | 'DELIVERY'

export function packagingAppliesTo(fulfillmentType: Fulfillment | undefined) {
    return fulfillmentType === 'PICKUP' || fulfillmentType === 'DELIVERY'
}

/** Lo que se cobraría de desechables: pieza × cantidad de cada renglón. */
export function packagingTotal(
    lines: readonly { packagingPrice?: number | null; quantity: number }[],
) {
    const total = lines.reduce(
        (sum, line) => sum + Math.max(0, Number(line.packagingPrice ?? 0)) * line.quantity,
        0,
    )
    return Math.round(total * 100) / 100
}

/** Piezas de un pedido que llevan desechable: cuántos empacar. */
export function packagingCount(
    items: readonly { packagingUnitPrice?: number | null; quantity: number }[],
) {
    return items.reduce(
        (sum, item) => sum + (Number(item.packagingUnitPrice ?? 0) > 0 ? item.quantity : 0),
        0,
    )
}
