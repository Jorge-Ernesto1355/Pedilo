export const ORDER_STATUSES = [
    'PENDING',
    'PREPARING',
    'READY',
    'OUT_FOR_DELIVERY',
    'DELIVERED',
    'CANCELLED',
    /** Pedido por QR de mesa esperando que el mesero lo acepte (todavía no va a cocina). */
    'PENDING_APPROVAL',
    /** Pedido por QR de mesa que el mesero rechazó (no suma a la cuenta). */
    'REJECTED',
] as const
export type OrderStatus = (typeof ORDER_STATUSES)[number]
export type OrderSource = 'PUBLIC' | 'RESTAURANT'
/** Bandeja de solicitudes de clientes en cocina: por aceptar o ya respondidas. */
export type OrderRequestsView = 'pending' | 'approved' | 'rejected'
export type OrderFulfillmentType = 'DINE_IN' | 'PICKUP' | 'DELIVERY'
/** El pedido manual del restaurante y la edición no manejan domicilio. */
export type RestaurantFulfillmentType = Exclude<OrderFulfillmentType, 'DELIVERY'>
/** Snapshot de entrega de un pedido a domicilio (distancia y envío calculados por el servidor). */
export type OrderDeliverySnapshot = {
    /** Null si el cliente solo marcó el pin en el mapa. */
    address: string | null
    /** Null si el cliente no la escribió (o en pedidos anteriores al campo). */
    neighborhood: string | null
    reference: string | null
    latitude: number
    longitude: number
    distanceKm: number
}
export type OrderPaymentMethod = 'CASH' | 'TRANSFER'
export type DeliveryDispatchStatus =
    'PENDING' | 'ACCEPTED' | 'PICKED_UP' | 'DELIVERED' | 'FAILED' | 'CANCELLED'
export type DeliveryFailureReason =
    'CUSTOMER_UNREACHABLE' | 'WRONG_ADDRESS' | 'CUSTOMER_REJECTED' | 'OTHER'
/** Entrega con repartidor. El restaurante solo ve al repartidor de SUS entregas. */
export type OrderDispatch = {
    status: DeliveryDispatchStatus
    /** Cuándo se publicó la oferta vigente (aviso de "sin tomar" en la comanda). */
    offerCreatedAt: string
    offerExpiresAt: string
    acceptedAt: string | null
    handedOffAt: string | null
    deliveredAt: string | null
    failedAt: string | null
    cancelledAt: string | null
    failureReason: DeliveryFailureReason | null
    foodTotal: number
    deliveryFee: number
    paymentMethod: OrderPaymentMethod
    /** Lo que el repartidor le paga al restaurante al recoger. */
    amountCourierAdvances: number
    amountCourierCollects: number
    courier: { name: string; phone: string } | null
}
export type TransferCardSnapshot = {
    clabe: string
    beneficiaryName: string
    bankCode: string
    bankName: string
    restaurantName: string
}
export type CustomerDiscountType = 'PERCENTAGE' | 'FIXED_AMOUNT'
export type CustomerDiscountStatus = 'AVAILABLE' | 'RESERVED' | 'USED' | 'EXPIRED' | 'CANCELLED'
export type CustomerDiscount = {
    id: string
    type: CustomerDiscountType
    value: number
    status: CustomerDiscountStatus
    expiresAt: string | null
    createdAt: string
    usedAt: string | null
    usedOrder?: { id: string; orderNumber: number } | null
}
export const ORDER_PERIODS = ['today', '7d', '30d', 'lastMonth'] as const
export type OrderPeriod = (typeof ORDER_PERIODS)[number]
export type OrderItem = {
    id?: string
    productId: string
    productName?: string
    name?: string
    quantity: number
    unitPrice?: number
    unitPriceOriginal?: number
    unitPriceFinal?: number
    discountAmount?: number
    discountId?: string | null
    discountLabel?: string | null
    subtotal?: number
    options?: Array<{
        id?: string
        optionId?: string
        groupName?: string | null
        name?: string
        price?: number
    }>
    /** "Sin cebolla": ingredientes de la receta que se quitaron en este renglón. */
    removedIngredients?: OrderItemRemovedIngredient[]
    /** Comentario de cocina del renglón ("semi dorado"). */
    notes?: string | null
    /** Desechable por pieza que aplicaba al pedirse (0 en mesa o sin cobro). */
    packagingUnitPrice?: number
}
export type OrderItemRemovedIngredient = { ingredientId: string; name: string }
export type OrderStatusHistory = { id?: string; status: OrderStatus; createdAt: string }
export type Order = {
    id: string
    businessId?: string
    orderNumber: number
    status: OrderStatus
    source?: OrderSource
    customerId: string | null
    subtotal: number
    discountAmount?: number
    total: number
    customerName: string | null
    customerPhone: string | null
    notes: string | null
    fulfillmentType: OrderFulfillmentType
    paymentMethod?: OrderPaymentMethod
    transferCard?: TransferCardSnapshot
    /** Envío (solo a domicilio). `total` es la comida más desechables, sin envío. */
    deliveryFee?: number
    /** Desechables cobrados (para llevar / domicilio). Ya van incluidos en `total`. */
    packagingFee?: number
    /** El personal quitó el cobro de desechables; la cocina igual los empaca. */
    packagingWaived?: boolean
    delivery?: OrderDeliverySnapshot | null
    /** Solo transferencias: cuándo el restaurante marcó el pago como recibido. */
    transferConfirmedAt?: string | null
    /** Entrega con repartidor (null mientras no se busca repartidor). */
    dispatch?: OrderDispatch | null
    items: OrderItem[]
    statusHistory: OrderStatusHistory[]
    /** Monotonic version of persisted status changes; older events are ignored. */
    statusRevision?: number
    /** Client-only marker used to distinguish a pending optimistic write from server confirmation. */
    statusOptimistic?: boolean
    /** Client-only state for a restaurant order while the create request is unresolved. */
    creationState?: 'pending' | 'uncertain'
    /**
     * Client-only: número temporal ("T-3") de una orden que espera conexión para enviarse. El
     * número oficial lo pone el servidor al recibirla.
     */
    provisionalNumber?: number
    /** Client-only: la cocina lo movió sin internet y el cambio aún no se envía. */
    syncPending?: boolean
    /** Client-only: viene de la copia del tablero guardada en el dispositivo (sin montos). */
    deviceCopy?: boolean
    createdAt?: string
    updatedAt?: string
    version?: number
    /** Descuento del premio de lealtad canjeado (línea aparte de discountAmount). */
    loyaltyDiscountAmount?: number
    /** Premio de lealtad aplicado (copia histórica; active=false si se devolvió al cancelar). */
    loyaltyReward?: OrderLoyaltyReward | null
    /** Sello vigente que dio este pedido. */
    loyaltyStamp?: OrderLoyaltyStamp | null
    /** Solo al crear un pedido público que creó un cliente NUEVO: llave de su tarjeta. */
    loyaltyCardToken?: string
    /**
     * Solo al crear un pedido del menú público (link): llave con la que el cliente sigue su
     * solicitud (en revisión, aceptada o rechazada). El personal nunca la recibe.
     */
    trackingToken?: string
    /** Servicio en mesa: mesa donde se sirve (null en pedidos normales). */
    table?: { id: string; number: number } | null
    tableSessionId?: string | null
    /** Comensal anónimo que lo pidió por QR (agrupa pedidos al mover parte de una cuenta). */
    dinerSessionId?: string | null
    approvedAt?: string | null
    rejectedAt?: string | null
    /** Motivo que dio el restaurante al rechazar (lo ve el cliente). */
    rejectedReason?: string | null
    cancelledAt?: string | null
    /** Motivo opcional que dio el personal al cancelar (p. ej. al quitarlo de la cuenta). */
    cancelledReason?: string | null
    /**
     * Tablero de cocina: cuándo se entregó al cliente. El pedido sigue READY (ventas, lealtad
     * y cuentas de mesa no cambian); solo sale de la vista activa de cocina.
     */
    handedOverAt?: string | null
}
export type OrderLoyaltyReward = {
    id: string
    type: 'PERCENT' | 'FIXED' | 'FREE_PRODUCT'
    label: string
    active: boolean
}
export type OrderLoyaltyStamp = {
    id: string
    position: number
    source: 'ORDER_MANUAL' | 'ORDER_AUTO' | 'WALK_IN'
    createdAt: string
}
/** Tarjeta de lealtad al finalizar un pedido (respuesta del cambio de estado). */
export type OrderStatusLoyalty = {
    mode: 'MANUAL' | 'AUTO'
    stamped: {
        customerFirstName: string | null
        stampsCount: number
        stampsRequired: number
        completed: boolean
        rewardLabel: string | null
    } | null
    eligible: boolean
}
export type OrderStatusUpdate = Pick<Order, 'id' | 'orderNumber' | 'status' | 'updatedAt'> & {
    statusRevision: number
    loyalty?: OrderStatusLoyalty | null
}
/** Cuenta de mesa que la comanda muestra como una sola tarjeta con todas sus rondas. */
export type OrderListTableSession = {
    id: string
    tableId: string
    tableNumber: number
    open: boolean
    openedAt: string
}
/** Una tarjeta de la comanda: un pedido suelto o una cuenta de mesa (rondas en orden cronológico). */
export type OrderListEntry =
    | { type: 'order'; orderId: string }
    | { type: 'table'; session: OrderListTableSession; orderIds: string[] }
export type OrdersResponse = {
    /** Con `groupTables`, todos los pedidos de la página (las rondas de cada cuenta incluidas). */
    orders: Order[]
    page: number
    limit: number
    /** Con `groupTables` cuenta tarjetas (pedidos sueltos + cuentas), no pedidos. */
    total: number
    /** Solo con `groupTables` y sin filtro de historial (cancelados, rechazados, domicilio). */
    entries?: OrderListEntry[]
}
export type CreateOrderPayload = {
    customer: { name: string; phone: string }
    fulfillmentType: OrderFulfillmentType
    paymentMethod?: OrderPaymentMethod
    items: Array<{
        productId: string
        quantity: number
        optionIds: string[]
        comboChoiceIds?: string[]
        expectedUnitPrice?: number
    }>
    notes?: string
    ignoreCustomerDiscount?: boolean
    expectedSubtotal?: number
    acceptPriceChange?: boolean
    /** Solo pedidos a domicilio. Distancia y envío los calcula el servidor. */
    delivery?: {
        /** Opcionales: el pin (latitude/longitude) es lo único obligatorio. */
        address?: string
        neighborhood?: string
        reference?: string
        latitude: number
        longitude: number
    }
    /** Envío que vio el cliente; si el del servidor difiere, el pedido no se crea. */
    expectedDeliveryFee?: number
    /** Premio de lealtad: llave de la tarjeta (nunca el teléfono) y descuento que vio. */
    loyalty?: { cardToken: string; rewardId: string; expectedDiscount: number }
}
export type RestaurantOrderItemPayload = {
    productId: string
    quantity: number
    optionIds?: string[]
    comboChoiceIds?: string[]
    /** Ingredientes de la receta del producto que se quitan en este renglón. */
    removedIngredientIds?: string[]
    /** Comentario de cocina del renglón ("semi dorado"), máximo 50 caracteres. */
    notes?: string
}
export type CreateRestaurantOrderPayload = {
    customerName?: string
    customerPhone?: string | null
    fulfillmentType?: RestaurantFulfillmentType
    notes?: string
    items: RestaurantOrderItemPayload[]
    /** "Aplicar premio": premio disponible del cliente elegido (lo valida el servidor). */
    loyaltyRewardId?: string
    /** Pedido del mesero para una mesa: entra aceptado a su cuenta. */
    tableId?: string
    /** Para llevar: el personal quita el cobro de desechables. */
    packagingWaived?: boolean
}
export type UpdateOrderPayload = {
    expectedVersion: number
    customerId?: string | null
    fulfillmentType?: RestaurantFulfillmentType
    paymentMethod?: OrderPaymentMethod
    packagingWaived?: boolean
    items: Array<{
        id?: string
        productId: string
        quantity: number
        optionIds?: string[]
        comboChoiceIds?: string[]
    }>
}
export type Customer = {
    id: string
    businessId: string
    name: string
    phone: string
    isDisabled?: boolean
    orderCount: number
    totalSpent: number
    createdAt?: string
    updatedAt?: string
    orders?: Array<{
        id: string
        orderNumber: number
        status: OrderStatus
        total: number
        createdAt?: string
    }>
}
export type CustomerOrderHistory = {
    id: string
    orderNumber: number
    status: OrderStatus
    total: number
    subtotal: number
    discountAmount: number
    notes: string | null
    fulfillmentType: OrderFulfillmentType
    createdAt: string
    items: Array<{
        id: string
        productName: string
        quantity: number
        unitPrice: number
        subtotal: number
        options: Array<{ name: string; groupName: string | null; price: number }>
    }>
}
export type CustomerOrdersResponse = {
    orders: CustomerOrderHistory[]
    page: number
    limit: number
    total: number
}
export type CustomersResponse = {
    customers: Customer[]
    page: number
    limit: number
    total: number
}
export type CustomerPayload = { name: string; phone: string }
