# Inventario de endpoints — Fase 1 (línea base)

Rama `improve-pedilo`. Esta tabla es el **antes**: todo lo que cambie en las fases 2 y 3 se
vuelve a medir con el mismo método y se compara en `REPORT.md`.

## Cómo se midió

- **Datos**: restaurante sembrado con `src/scripts/seedPerformance.ts` (backend): 60 productos
  en 6 categorías, 800 clientes y 4,192 pedidos en 90 días (10,498 renglones y 3,243 opciones).
  El script solo corre contra una base local (`PEDILO_ENV=local` y host `localhost`).
- **Backend**: instancia local en el puerto 3011 con `QUERY_METRICS=true`
  (`src/shared/observability/queryMetrics.ts`). Por cada petición registra las operaciones de
  Prisma, las sentencias SQL que llegan a Postgres (BEGIN/COMMIT incluidos), la duración y el
  tamaño. La métrica nunca se activa en producción.
- **Navegador**: Chrome sin interfaz (CDP) contra Next en modo desarrollo (`:3000`), a
  1440×900. Primero se visita cada pantalla una vez para que el servidor de desarrollo compile,
  y después se mide. Se registran todas las peticiones al backend con inicio, fin, estado y
  tamaño.
- **Repetición**: cada GET observado se repitió 5 veces directo contra el backend; se reporta la
  mediana. Con 5 muestras el p95 no es confiable; se medirá con más repeticiones al comparar.
- **Lo que NO se usó**: producción, en ningún momento. El brief menciona
  `https://dev-api.pedilo.mx`, pero ese dominio no resuelve; el código usa
  `https://api-dev.pedilo.mx` (`lib/auth/config.ts`). Solo se le hicieron dos consultas de
  cabeceras y una petición anónima a un negocio inexistente.

### Diferencias entre local y producción (cómo leer los números)

| Qué | Local | Producción | Efecto en la tabla |
| --- | --- | --- | --- |
| Sesión y usuario en cada petición autenticada | 2 SELECT (sin Redis) | Redis (`AuthUserCache`) | Se muestran aparte: columna «SQL handler» |
| Catálogo del menú público | Se arma desde Postgres | Redis, 15 min (`PublicMenuCache`) | El costo local es el de un *cache miss* |
| Compresión | Ninguna (Express no comprime) | Cloudflare responde `br` (verificado en `api-dev`) | Los tamaños son del cuerpo sin comprimir |
| Latencia a la base | ~0 ms (misma máquina) | Render ↔ Neon (en migración Ohio → Oregon) | Cada viaje a la base cuesta mucho más en prod: **el número de sentencias importa más que los ms locales** |

## 1. Peticiones por pantalla (carga completa)

`SSE` = además abre `/api/orders/events`. «Fin» = cuándo termina la última petición, desde la
primera (servidor de desarrollo, solo como referencia).

| Pantalla | Peticiones | KB* | Fin (ms) | Peticiones |
| --- | --: | --: | --: | --- |
| Menú público `/[slug]` | 1 | 0 | 1 | loyalty (catálogo, descuentos y horario llegan por SSR) |
| Menú público → checkout | 5 + 1 OPTIONS | 6 | — | loyalty, POST orders (+OPTIONS), track ×2, POST customer-discount/preview **(401)** (+OPTIONS) |
| Dashboard | 9 + SSE | 116 | 1,874 | achievements, tables/alerts, inventory/alerts, mine/setup, feedback/summary, feedback, store-visits/stats, google-reviews/stats, **mine/order-catalog (93 KB, prefetch a 1.8 s)** |
| Pedidos · comanda | 7 + SSE | 41 | 74 | achievements, tables/alerts, inventory/alerts, loyalty/program, orders (requests=pending), orders (kitchen, 17 KB), account/tours |
| Pedidos · historial | 6 + SSE | 41 | 933 | achievements, tables/alerts, inventory/alerts, loyalty/program, orders (limit=10, 20 KB), status-counts |
| Clientes | 5 + SSE | 23 | 687 | achievements, tables/alerts, inventory/alerts, loyalty/program, **customers (540 ms)** |
| Crear menú | 8 | 85 | 267 | tables/alerts, inventory/alerts, settings, ordering-hours, inventory/ingredients, mine/setup, mine/menus (78 KB), global-option-groups |
| Productos | 10 + SSE | 117 | 161 | achievements, tables/alerts, inventory/alerts, products (14 KB), **products/stats, analytics/summary, best-selling, most-requested**, mine/menus (78 KB), settings |
| Descuentos | 6 + SSE | 187 | — | achievements, tables/alerts, inventory/alerts, discounts, mine/menus (78 KB), mine/order-catalog (93 KB) |
| Ventas | 4 + SSE | 29 | — | achievements, tables/alerts, inventory/alerts, dashboard/trend (11 KB) |
| Insights | 3 + SSE | 18 | 50 | achievements, tables/alerts, inventory/alerts |
| Inventario | 5 + SSE | 20 | 66 | achievements, tables/alerts, inventory/alerts, inventory/settings, inventory/ingredients |
| Mesas | 6 + SSE | 111 | 1,877 | achievements, tables/alerts, inventory/alerts, **tables ×2 (duplicada)**, mine/order-catalog (93 KB) |
| Cuenta | 3 + SSE | 3 | 40 | tables/alerts, inventory/alerts, account |
| Primeros pasos | 4 + SSE | 19 | 50 | achievements, tables/alerts, inventory/alerts, mine/setup |

\* KB transferidos según Chrome, cabeceras incluidas (~1 KB por petición). En Descuentos y
Ventas el «fin» quedó contaminado por el prefetch de la pantalla anterior; no se reporta.

**Navegación dentro del panel (sin recargar):** Dashboard → Pedidos pide 4 (comanda,
`requests`, `account/tours`, `loyalty/program`), Pedidos → Clientes 1, regresar a Pedidos 0
(caché de TanStack Query) y Pedidos → Crear menú 6. Al volver a Dashboard el SSE se
reconectó dos veces seguidas.

### Peticiones en reposo (pantalla abierta 2 minutos, sin tocar nada)

| Pantalla | Peticiones/min | Detalle |
| --- | --: | --- |
| Mesas | **15.5** | `tables` cada 5 s (12/min), `tables/alerts` cada 20 s, 1 prefetch del catálogo |
| Comanda | 6.0 | `tables/alerts` cada 20 s, `orders?requests=pending` cada 30 s, `orders?kitchen` cada 60 s |
| Dashboard | 3.5 | `tables/alerts` cada 20 s, 1 prefetch del catálogo |
| Clientes (y cualquier pantalla) | 3.0 | `tables/alerts` cada 20 s |

El SSE ya publica `tables_updated`, `new_order` y `order_status_updated`, pero estos sondeos
corren también mientras el canal en vivo está conectado: el comentario de
`TableAlertsDock.tsx` dice que son un «respaldo si el canal en vivo se cae».

## 2. Inventario de lecturas (GET)

«SQL» = sentencias totales en local; «handler» = sin las 2 de sesión y usuario que en
producción vienen de Redis. Tamaño = cuerpo JSON sin comprimir. ms = mediana local.

Clasificación: **D** duplicada · **I** innecesaria o redundante · **W** en cascada (waterfall)
· **F** candidata a fusionarse · **P** sondeo periódico · **L** consulta lenta.

| Método y ruta | Handler | La dispara | SQL / handler | Tamaño | ms | Frecuencia | Clasif. |
| --- | --- | --- | --: | --: | --: | --- | --- |
| GET `/api/v1/dashboard/achievements` | `achievements.routes` → `controller.get` | `AchievementsRuntime` en `(protected)/layout.tsx` | 19 / 17 | 15.1 KB | 56 | Cada carga completa de cualquier pantalla del panel (12 de 14) | I: 15 KB en cada carga para una tira de progreso |
| GET `/api/v1/businesses/tables/alerts` | `tables.routes` → `controller.alerts` | `useTableAlerts` (`DashboardNav`, `TableAlertsDock`) | 7 / 5 | 52 B | 23 | Cada pantalla + cada 20 s | P (con SSE conectado) |
| GET `/api/v1/businesses/:id/inventory/alerts` | `inventory.routes` → `controller.listAlerts` | `inventoryApi.ts` (shell) | 4 / 2 | 13 B | 18 | Cada pantalla del panel | F con el resto del shell |
| GET `/api/orders/events` (SSE) | `order-events.routes` | `orderEvents.ts` | 3 al conectar | stream | — | 1 conexión por pestaña | Reconexión doble al navegar; 429 con muchas recargas seguidas |
| GET `/api/v1/businesses/mine/setup` | `business.routes` → `setupController.get` | `useBusinessSetup` (`staleTime 0`, `refetchOnMount: 'always'`) | 4 / 2 | 276 B | 18 | Dashboard, Crear menú, Primeros pasos, en **cada** montaje | I: se vuelve a pedir en cada navegación |
| GET `/api/v1/businesses/mine/order-catalog` | `PublicBusinessController.getOwnerOrderCatalog` | `orderCatalog.ts` (prefetch en reposo) | 7 / 5 | **92 KB** | 53 | Dashboard, Mesas, Descuentos (pantallas sin «Nueva orden» a la vista) | I: prefetch fuera de la comanda |
| GET `/api/v1/businesses/mine/menus` | `menu.routes` → `controller.list` | `menuApi.ts` (`useProductCategories`, Crear menú, Descuentos) | 3 / 1 | **78 KB** | 33 | Crear menú, Productos, Descuentos | I: Productos y Descuentos solo usan nombres de menú/categoría |
| GET `/api/v1/businesses/loyalty/program` | `loyalty.routes` → `controller.getProgram` | `loyaltyOwnerApi.ts` | 4 / 2 | 951 B | 16 | Comanda, Historial, Clientes | — |
| GET `/api/v1/businesses/:id/orders?requests=pending` | `order.routes` → `controller.list` | `useOrderRequests` | 7 / 5 | 1.3 KB | 28 | Comanda + cada 30 s | P (con SSE) |
| GET `/api/v1/businesses/:id/orders?kitchen=true&limit=100` | `order.routes` → `controller.list` | `useOrders` | 7 / 5 | 17 KB | 63 | Comanda + cada 60 s | L: scans de `OrderItem*` (ver §4) |
| GET `/api/v1/businesses/:id/orders?limit=10&groupTables=true` | `order.routes` → `controller.list` | Historial | 7 / 5 | 20 KB | 64 | Historial | L (ver §4) |
| GET `/api/v1/businesses/:id/orders/status-counts` | `order.routes` → `controller.statusCounts` | `orderApi.ts` (Historial) | **17 / 15** | 147 B | 28 | Historial | I: 8 `COUNT` + 4 `SELECT tableSessionId`, uno por estado; cabe en 1–2 consultas con `GROUP BY` |
| GET `/api/v1/account/tours` | `account.routes` → `tourProgress` | `comandaTourApi.ts` | 3 / 1 | 50 B | 11 | Comanda | I: vuelve a leer `user` (ya leído en auth) |
| GET `/api/v1/businesses/:id/customers` | `customer.routes` → `controller.list` | `useCustomers` | 7 / 5 | 2.5 KB | **539** | Clientes | **L: 556 ms en una sola consulta** (ver §4) |
| GET `/api/v1/businesses/settings` | `business-settings.routes` → `controller.get` | `businessSettingsApi.ts` | 8 / 6 | 379 B | 14 | Crear menú, Productos | I: 4 operaciones en una transacción para leer una fila (lee el id y luego la fila dos veces) |
| GET `/api/v1/businesses/ordering-hours` | `hours.routes` | `orderingHoursApi.ts` | 3 / 1 | 597 B | 11 | Crear menú | — |
| GET `/api/v1/businesses/:id/inventory/ingredients` | `inventory.routes` | `inventoryApi.ts` | 5 / 3 | 65 B | 16 | Crear menú, Inventario | — |
| GET `/api/v1/businesses/:id/inventory/settings` | `inventory.routes` | `inventoryApi.ts` | 4 / 2 | 139 B | 16 | Inventario | — |
| GET `/api/v1/businesses/global-option-groups` | `global-option.routes` | `globalOptionApi.ts` | 4 / 2 | 13 B | 15 | Crear menú | — |
| GET `/api/v1/businesses/:id/products` | `product.routes` → `controller.list` | `useProductCatalog` | 8 / 6 | 13.7 KB | 29 | Productos | — |
| GET `/api/v1/businesses/:id/products/stats` | `product.routes` → `controller.stats` | `useProductStats` | 10 / 8 | 126 B | 25 | Productos | **D/F**: los mismos 4 `COUNT` que `summary` |
| GET `/api/v1/businesses/:id/products/analytics/summary` | `product.routes` → `controller.summary` | `useProductAnalytics` | 12 / 10 | 1.3 KB | 50 | Productos | **F**: ya incluye stats + best-selling + most-requested |
| GET `/api/v1/businesses/:id/products/analytics/best-selling` | `product.routes` | `useProductAnalytics`, `OverviewBestSellersModule` | 5 / 3 | 585 B | 51 | Productos | **D** (dentro de `summary`) |
| GET `/api/v1/businesses/:id/products/analytics/most-requested` | `product.routes` | `useProductAnalytics`, comanda (`mostOrdered.ts`) | 5 / 3 | 530 B | 53 | Productos; en la comanda llega **después** del catálogo | **D** en Productos; **W** en la comanda |
| GET `/api/v1/businesses/:id/discounts` | `discount.routes` | `DiscountsAdminPage`, `DiscountsPanel` | 7 / 5 | 26 B | 18 | Descuentos | Escribe en cada lectura (`UPDATE … status` para vencer descuentos) |
| GET `/api/v1/businesses/feedback/summary` | `feedback.routes` → `controller.summary` | `customerFeedbackApi.ts` | 8 / 6 | 230 B | 22 | Dashboard | F con `feedback?view=attention` |
| GET `/api/v1/businesses/feedback?view=attention` | `feedback.routes` | `customerFeedbackApi.ts` | 4 / 2 | 11 B | 19 | Dashboard | F |
| GET `/api/v1/businesses/store-visits/stats` | `store-visit.routes` → `statsController.get` | `storeVisitsStats.ts` | 5 / 3 | 1.9 KB | 26 | Dashboard | — |
| GET `/api/v1/businesses/google-reviews/stats` | `google-review.routes` → `trackingController.stats` | `googleReviewsStats.ts` | 5 / 3 | 285 B | 21 | Dashboard | — |
| GET `/api/v1/dashboard/trend?period=today` | `sales.routes` → trend | `useTrendData` (`staleTime 0`) | 5 / 3 | 10.8 KB | 24 | Ventas | — |
| GET `/api/v1/businesses/tables` | `tables.routes` → `controller.list` | `useTables` | 6 / 4 | 13 B | 18 | Mesas + **cada 5 s** | **D** al cargar; P |
| GET `/api/v1/account` | `account.routes` → `accountController.get` | `accountApi.ts` | 8 / 6 | 206 B | 24 | Cuenta | I: relee `user` |
| GET `/api/v1/public/businesses/:slug/catalog` | `PublicBusinessController.getCatalog` | SSR de `app/[slug]/page.tsx` | 4 (miss) | 84 KB | 22 | Cada visita al menú (Redis en prod) | Hace un INSERT de visita en cada GET |
| GET `/api/v1/public/businesses/:slug/discounts` | `PublicBusinessController.getDiscounts` | SSR de `app/[slug]/page.tsx` | 4 (miss) | — | 22 | Cada visita al menú | Sin Redis relee el negocio completo (14 ms) solo para su id |
| GET `/api/v1/public/businesses/:id/ordering` | `hours.routes` | SSR de `app/[slug]/page.tsx` | 1 | — | 2 | Cada visita al menú | — |
| GET `/api/v1/public/businesses/:slug/loyalty` | `loyalty.routes` | `loyaltyPublicApi.ts` | 1 | 16 B | 2 | Cada visita al menú | — |
| GET `/api/v1/public/orders/track/:token` | `order.routes` | `orderTracking.ts` | 1 | 268 B | 6 | Tras pedir + sondeo | — |

## 3. Escrituras principales

3 repeticiones; los números fueron iguales en las tres.

| Acción | Ruta | SQL | ms | Observaciones |
| --- | --- | --: | --: | --- |
| Pedido desde el menú público | POST `/businesses/:id/orders` | **20** | 60–73 | 4 lecturas en paralelo antes de la transacción; dentro, `inventorySettings` se lee aunque el inventario no bloquee pedidos; `customer.upsert` = 3 sentencias (SELECT id → SELECT fila → SELECT otra vez); 2 sentencias para vencer y buscar el cupón; al final se relee el pedido completo (5 ms). Además: **OPTIONS** previo (CORS) |
| Orden desde la comanda | POST `/businesses/:id/orders/restaurant` | 15 | 37–66 | + OPTIONS |
| Aprobar solicitud | POST `/businesses/orders/:id/approve` | 7 | 15–29 | + OPTIONS |
| Cambiar estado → PREPARING | PATCH `/businesses/orders/:id/status` | 3 | 15–19 | + OPTIONS |
| Cambiar estado → READY | PATCH `/businesses/orders/:id/status` | 11 | 41–42 | Descuenta inventario (`consumeStockForOrder`) |
| Entregar | POST `/businesses/orders/:id/hand-over` | 7 | 32–41 | |
| Cancelar | PATCH `/businesses/orders/:id/status` | 9 | 30–34 | |

**CORS:** el backend no envía `Access-Control-Max-Age`, así que Chrome guarda el permiso
previo solo 5 segundos. Casi cada POST/PATCH del panel paga un viaje extra (`OPTIONS`) antes
del real.

## 4. Consultas lentas y faltan índices (EXPLAIN ANALYZE)

Se corrió `EXPLAIN ANALYZE` con la SQL exacta que genera Prisma, sin y con índices
candidatos, **dentro de una transacción que se revierte** (en la base local; nada quedó
creado).

| Consulta | Sin índice | Con índice | Causa |
| --- | --: | --: | --- |
| Lista de clientes (página de 10) | **556 ms** | **3 ms** | Prisma calcula `_count.orders` y los totales con dos `LATERAL` por **cada** cliente del negocio (801) antes del `LIMIT`; sin índice en `Order.customerId` cada uno es un *Seq Scan* de `Order` (1,602 en total). Crece con clientes × pedidos |
| Pedidos de la comanda (`kitchen`, 100) | 24 ms | 1.6 ms | Sin índice en `OrderItem.orderId` ni en `OrderItemOption.orderItemId`: por cada pedido de la página se recorre la tabla completa. (`OrderItemRemovedIngredient` sí tiene índice por `orderItemId`; su *Seq Scan* es elección del planificador porque la tabla local casi está vacía.) Crece con el historial completo, no con la página |
| Historial (10 pedidos) | 9.4 ms | 0.5 ms | Mismo motivo |
| Catálogo (cache miss) | 7.9 ms | 2.8 ms | ~~Sin índice en `Category.menuId`; `Product` solo tiene `(businessId, categoryId)`~~ **Corrección (fase 2):** repetido con `ANALYZE`, caché caliente y dos corridas por brazo, la diferencia desaparece (era ruido de la primera medición). Estos índices no entraron a la migración; ver `REPORT.md` |
| Resumen de productos | 24 ms | 8 ms | Mismo índice de `OrderItem` |

Llaves foráneas sin índice que empiece por ellas (consulta a `pg_constraint`/`pg_index` en el
esquema local, generado con las mismas migraciones que producción): `OrderItem.orderId`,
`Order.customerId`, `OrderItemOption.orderItemId`, `session.userId`, `Product.categoryId`,
`Category.menuId`, `Category.businessId`, `Menu.businessId`, `diner_sessions.businessId`,
`ComboOptionGroup.comboProductId`, `CustomerDiscount.customerId`, `loyalty_stamps.createdByUserId`,
`loyalty_stamps.voidedByUserId`, `loyalty_rewards.redeemedByUserId`, `account.userId`,
`discount_menus.menuId`, `discount_products.productId`, `discount_categories.categoryId`,
`ProductImage.productId`. Solo las que aparecen en consultas medidas se propondrán como
migración; las demás quedan anotadas.

## 5. Hallazgos que pasan a las fases 2 y 3

Por prioridad (menú público y checkout → comanda/SSE → resto del panel):

1. **[Bug, requiere tu decisión]** `POST /businesses/:id/customer-discount/preview` responde
   **401 a los clientes del menú público**, en local y en `api-dev`. La ruta es pública, pero
   `globalOptionRouter.use(requireAuth)` (`global-option.routes.ts:54`) está montado en
   `/api/v1/businesses` antes que `customerDiscountRouter` (`app.ts:124` vs `:133`) y atrapa
   todo lo que viene después. Efecto: el checkout nunca muestra el cupón personal del cliente,
   aunque el servidor sí lo aplica al crear el pedido. Las pruebas de Cypress lo simulan con
   `cy.intercept`, por eso no lo detectan. Arreglarlo cambia lo que ve el cliente.
2. **Índices** (migración reversible, sin aplicar): `Order(customerId)`, `OrderItem(orderId)`,
   `OrderItemOption(orderItemId)`, `Category(menuId)`, `Product(categoryId)`. Clientes pasa de
   556 ms a 3 ms. *(Corrección: `Category(menuId)` y `Product(categoryId)` se descartaron en la
   fase 2; su mejora no se sostuvo al repetir la medición.)*
3. **CORS `maxAge`**: elimina el `OPTIONS` de casi cada acción del panel y del checkout.
4. **Checkout público (20 SQL)**: `inventorySettings` solo cuando hace falta, `customer.upsert`
   en una sentencia (`INSERT … ON CONFLICT`), menos relecturas.
5. **Sondeos con el SSE conectado**: `tables/alerts` (cada 20 s en todas las pantallas),
   `tables` (cada 5 s), `orders?requests=pending` (30 s), `orders?kitchen` (60 s). Mientras el
   canal en vivo esté sano, refrescar por evento y sondear solo si se cae.
6. **Shell del panel**: `achievements` (15 KB, 17 SQL de handler) en cada carga completa.
7. **Productos**: 4 peticiones (`stats`, `summary`, `best-selling`, `most-requested`) que
   `summary` ya cubre sola → 1 petición.
8. **`status-counts`**: 15 SQL de handler → 1–2 con `GROUP BY`.
9. **Lecturas repetidas de `user`/negocio** en `account`, `account/tours`, `settings` y otras
   (el usuario ya se leyó en la autenticación).
10. **Mesas**: petición duplicada al cargar (la llave de la consulta cambia de `'none'` al id
    del negocio cuando el store se hidrata).
11. **Prefetch del catálogo del dueño (92 KB)** en Dashboard, Mesas y Descuentos.
12. **`mine/menus` (78 KB)** en Productos y Descuentos, que solo necesitan nombres.
13. **Comanda**: `most-requested` espera a que termine el catálogo (cascada).
14. **`mine/setup`** se vuelve a pedir en cada montaje (`staleTime 0` + `refetchOnMount: 'always'`).
15. **Menú público sin Redis**: `discounts` relee el negocio completo para obtener su id.
16. **Compresión**: Cloudflare ya comprime con `br` en `api-dev`; agregar `compression` en
    Express sería trabajo doble. No se implementa salvo que producción no pase por Cloudflare.
