# Auditoría de rendimiento de Pedilo — Reporte final

Rama `improve-pedilo` en los dos repositorios, creada desde `development`. Nada se subió a
remoto ni a `main`. Nada se ejecutó contra producción ni contra `api-dev`: todas las mediciones
son locales (ver «Cómo se midió»). La línea base completa por pantalla y endpoint está en
[`endpoints.md`](./endpoints.md).

## Resumen

- **Base de datos:**
  - Tres índices (migración reversible, **sin aplicar** en ningún entorno compartido) llevan la
    lista de Clientes de 541 ms a 35 ms y bajan la comanda y el historial.
  - Contadores de pestañas: de 17 a 5 consultas.
  - Checkout: de 11 a 8 viajes en serie dentro de la transacción.
  - Editar un pedido de 6 renglones: de 26 a 20 consultas.
  - Las lecturas de listas y conteos ya no se serializan dentro de una transacción.
- **Con 2 ms de latencia a la base (como Render ↔ Neon en la misma región)**, el código de la
  rama contra el de `development` (los dos con los índices aplicados en local, para aislar el
  efecto del código):
  - pedidos de la comanda: 108 → 78 ms;
  - checkout: 126 → 100 ms;
  - editar pedido: 195 → 151 ms;
  - ajustes: 40 → 27 ms;
  - cuenta: 48 → 31 ms.
- **Frontend:**
  - Las alertas de mesas dejan de pedirse cada 20 s mientras el canal en vivo está conectado
    (de 3 a 1 petición por minuto en **todas** las pantallas del panel).
  - Mesas y el detalle de mesa ya no piden dos veces lo mismo al cargar.
  - Productos pasa de 3 consultas de analytics a 1.
- **Bugs encontrados y corregidos (con prueba):**
  - El checkout no podía consultar el cupón personal del cliente (respondía 401 sin sesión).
  - El bloque «Resumen» de analytics en Productos mostraba siempre 0.
- **Cypress:** las 10 pruebas que fallaban en la primera corrida completa quedaron en verde:
  - 5 fallaban por carga de la máquina;
  - 5 eran pruebas desactualizadas respecto a cambios anteriores de `development`.

## Cómo se midió

- **Datos:** base local con un restaurante sembrado (`src/scripts/seedPerformance.ts`): 60
  productos, 800 clientes y unos 4,200 pedidos. Se corrió `ANALYZE` antes de comparar planes.
- **Consultas por petición:** instrumentación de Prisma activable con `QUERY_METRICS=true`
  (apagada por defecto). Registra cuántas sentencias SQL hace cada petición y su tiempo; con
  `QUERY_METRICS_SQL=full` guarda la SQL completa con parámetros para `EXPLAIN`.
- **Latencia realista:** la base local responde en ~0 ms, lo que esconde el costo de cada viaje.
  Para las tablas «con latencia» se puso un proxy TCP delante de Postgres que agrega 1 ms por
  sentido (2 ms de ida y vuelta). Se comparó el código de `development` contra el de la rama,
  los dos apuntando a la misma base y con los mismos índices. Se reporta la mediana de 24
  repeticiones por endpoint (dos rondas alternadas de 12) medida desde el cliente.
- **Frontend:** build de producción (`next build --webpack` + `next start`) y Chrome sin interfaz
  por CDP, emulando un celular (390×844, CPU 4× más lenta, 150 ms y 1.6 Mbps) con caché vacía.
  Las peticiones por pantalla se contaron en la app de desarrollo contra el backend local.
- **Diferencias con producción:**
  - En local no hay Redis, así que la sesión cuesta 2 consultas que en producción vienen de
    caché.
  - En producción el backend corre en Render y la base en Neon; esa latencia real no se midió,
    para no tocar producción.

## Antes y después

### Backend: consultas y tiempo por petición (local, sin latencia agregada)

| Petición | SQL antes → después | p50 antes → después | Cambio |
| --- | --: | --: | --- |
| Lista de clientes (10 por página) | igual | 541 → 35 ms | Índice `Order(customerId)` (EXPLAIN 521 → 3.4 ms) |
| Pedidos de la comanda (`kitchen`, 100) | 7 → 5 | 52 → 26 ms | Índices de renglones + lecturas en paralelo |
| Historial (10 pedidos) | igual | 60 → 29 ms | Índices de renglones |
| Contadores de pestañas (`status-counts`) | 17 → 5 | 28 → 12 ms | Dos `GROUP BY` en lugar de una consulta por estado |
| Ajustes del negocio (`GET settings`) | 8 → 4 | 14 → 10 ms | Lee primero; crea solo si no existen |
| Clientes, productos, cuenta, estadísticas | −2 cada uno | p. ej. cuenta 13 → 9 ms | Lecturas en `Promise.all` en lugar de `$transaction` |
| Checkout público (`POST orders`) | 20 → 17 | — | Cliente en una sola sentencia (`INSERT … ON CONFLICT`); ajustes de inventario leídos una vez |
| Editar pedido (6 renglones, 1 cambio) | 26 → 20 | — | Opciones de todos los renglones en una pasada |
| Editar pedido (agregar un renglón) | 28 → 22 | — | Igual |
| Ronda de cocina (4 altas + 8 cambios) | 12 → 5 `OPTIONS` | — | El navegador guarda el permiso CORS 10 min |

### Backend con 2 ms de latencia a la base (`development` → `improve-pedilo`)

| Petición | p50 antes | p50 después |
| --- | --: | --: |
| `status-counts` | 46 ms | 32 ms |
| Pedidos de la comanda | 108 ms | 78 ms |
| Historial | 58 ms | 58 ms |
| Ajustes | 40 ms | 27 ms |
| Clientes | 63 ms | 51 ms |
| Productos (lista) | 64 ms | 53 ms |
| Estadísticas de productos | 55 ms | 37 ms |
| Cuenta | 48 ms | 31 ms |
| Checkout público | 126 ms | 100 ms |
| Aceptar solicitud | 49 ms | 44 ms |
| Orden desde la comanda | 88 ms | 83 ms |
| Cambiar a «Listo» | 80 ms | 69 ms |
| Editar pedido (+1 a un renglón) | 195 ms | 151 ms |
| Editar pedido (agregar renglón) | 207 ms | 161 ms |

El historial no cambia aquí porque su mejora es el índice, presente en los dos lados de esta
comparación. Con más latencia (por ejemplo durante la migración de Neon entre regiones) la
diferencia crece en proporción al número de viajes ahorrados.

### Frontend: peticiones

| Pantalla | Antes | Después | Cambio |
| --- | --: | --: | --- |
| Cualquier pantalla del panel, en reposo | 3 `tables/alerts` por minuto | 1 por minuto | Con el canal en vivo conectado las alertas llegan por evento |
| Resumen, en reposo 2 min | 7 | 2 | Igual |
| Clientes, en reposo 2 min | 6 | 2 | Igual |
| Mesas, en reposo 2 min | 31 | 26 | Igual (el sondeo de 5 s de la lista se mantiene, ver propuestas) |
| Mesas, carga completa | 8 | 7 | Ya no se pide la lista dos veces al hidratar la sesión |
| Detalle de mesa, carga completa | 10 | 8 | Igual, para la mesa y la lista |
| Productos, carga completa | 12 | 10 | Analytics con una sola consulta (`summary`) |

### Frontend: Web Vitals en celular (línea base, build de producción)

| Pantalla | FCP | LCP | CLS | JS transferido |
| --- | --: | --: | --: | --: |
| Menú público | 1.5 s | 1.5 s | 0 | 585 KB |
| Inicio (`/`) | 1.44 s | 1.44 s | 0.019 | 497 KB |
| Comanda (primera visita) | 1.46 s | 5.7 s | 0.054 | 668 KB |
| Resumen (primera visita) | 1.44 s | 4.2 s | **0.22** | 570 KB |
| Productos (primera visita) | 1.52 s | 4.6 s | 0 | 601 KB |
| Clientes (primera visita) | 1.49 s | 1.49 s | 0 | 617 KB |

Los cambios del frontend de esta rama reducen peticiones, no el JS ni el pintado, así que estos
números no cambian con ellos. Las dos mejoras que sí los moverían requieren tu decisión (ver
«Pendiente de tu aprobación», puntos 2 y 3).

## Hallazgos por severidad

### Altos (corregidos)

1. **Cupón personal invisible en el checkout.** `POST /customer-discount/preview` respondía 401
   a los clientes sin sesión: un `router.use(requireAuth)` sin ruta en otro router montado
   antes en `/api/v1/businesses` lo alcanzaba. El servidor sí aplicaba el descuento al crear el
   pedido, pero el cliente nunca lo veía antes de pagar. Corregido acotando ese middleware a sus
   rutas, con prueba de integración del enrutamiento. *(98c3243)*
2. **Lista de Clientes lenta y creciendo con el historial.** Sin índice en
   `Order.customerId`, cada cliente del negocio recorría la tabla de pedidos completa (de todos
   los negocios): 541 ms con 800 clientes. Índice en la migración pendiente. *(bb7e01e)*
3. **Renglones de pedido sin índice.** `OrderItem.orderId` y `OrderItemOption.orderItemId`:
   comanda, historial y resumen de productos recorrían las tablas completas. *(bb7e01e)*

### Medios (corregidos)

4. **Contadores de pestañas (N+1):** una consulta por estado → 2 `GROUP BY` (17 → 5 SQL).
   Equivalencia comprobada contra el algoritmo anterior en 954 casos sin diferencias. *(76ef7b8)*
5. **Editar un pedido (N+1 dentro de la transacción):** 2 a 4 consultas por renglón conservado,
   aunque no cambiara → constante. Verificado que cada renglón conserva exactamente sus opciones
   en 32 ediciones reales. *(0965623)*
6. **Checkout:** el cliente se guardaba con un `upsert` (3 lecturas en serie); ahora es una
   sentencia. Los ajustes de inventario se leían dos veces. *(4bd4e69)*
7. **Lecturas serializadas:** `$transaction([...])` de solo lectura bajo READ COMMITTED no da
   consistencia extra y obliga a usar una sola conexión en serie: se cambió a `Promise.all` en
   cuentas, lealtad, productos, pedidos y clientes. *(375ecb4)*
8. **CORS sin `maxAge`:** casi cada acción del panel pagaba un `OPTIONS` previo. *(7f8c4a1)*
9. **Ajustes:** `upsert` en cada lectura (3 consultas aunque ya existieran). *(38ae1b8)*
10. **Alertas de mesas:** sondeo cada 20 s en todas las pantallas aunque el canal en vivo ya las
    entregaba. Ahora 60 s como red de seguridad mientras el canal está conectado, 20 s si se cae,
    y se vuelven a pedir al reconectar (los avisos perdidos durante el corte no se reenvían).
    *(224da50)*
11. **Productos:** pedía `best-selling`, `most-requested` y `summary` con los mismos filtros;
    `summary` ya contiene los otros dos. Al unificarlo apareció un bug: la respuesta
    `{ summary }` nunca se desempacaba y el bloque «Resumen» mostraba 0 productos activos, 0
    categorías y 0 inactivos. Corregido con prueba. *(30f26d7)*

### Bajos

12. **Mesas y detalle de mesa:** petición duplicada al hidratar la sesión (la llave pasaba de
    `'none'` al id del negocio). Corregido; las pantallas muestran su esqueleto mientras tanto.
    *(5ff88d6)*
13. **Barrido de cierre (cada 60 s, en segundo plano):** lee el horario de cada negocio con
    solicitudes pendientes, uno por uno. Acotado por cuántos negocios tienen solicitudes en ese
    momento; no se cambió (ver propuestas).
14. **Tarjeta «Sin categoría» de Productos:** siempre muestra 0 porque el backend manda
    `productsWithoutCategory` y el frontend lee `uncategorizedProducts`. En la práctica vale 0
    (todo producto requiere categoría). No se tocó porque no es de rendimiento.
15. **Cliente de Prisma duplicado sin uso** (`src/shared/database/prisma.ts`): eliminado.
    *(33d7866)*

### Revisados sin cambio (son intencionales o no se sostuvieron)

- **Precarga del catálogo de «Nueva orden» (92 KB) en todas las pantallas:** intencional. Espera
  a que la pantalla termine de cargar y el navegador esté en reposo, respeta el ahorro de datos y
  alimenta el modo sin internet. Es lo que hace que crear un pedido se sienta instantáneo.
- **`mine/menus` (78 KB) en Productos y Descuentos:** se usan los productos completos (editor de
  combos, nombres de productos de cada descuento). Separarlo exige un endpoint nuevo; en
  producción son unos 10 KB comprimidos y el backend ya lo guarda en caché.
- **`most-requested` después del catálogo en la comanda:** orden deliberado (el catálogo es lo
  que hace falta para capturar).
- **`mine/setup` siempre fresco:** deliberado (WhatsApp y productos se guardan en otras
  pantallas).
- **«El canal en vivo se reconecta dos veces al volver al Resumen»:** solo pasa en desarrollo
  (React Strict Mode). En el build de producción abre una conexión.
- **Índices de catálogo (`Category.menuId`, `Product.categoryId`):** la mejora de la fase 1 fue
  ruido; se descartaron (corregido en `endpoints.md`).
- **Imágenes del menú público:** ya usan Cloudinary con `f_auto,q_auto` y ancho por tamaño.
- **Logros (`achievements`):** sin N+1. Lanza unas 16 consultas pesadas en paralelo en cada
  carga completa y 4 s después de cada pedido o cambio de estado, en cada dispositivo abierto.
  Es de diseño (ver propuestas).

## Pendiente de tu aprobación

1. **Migración de índices** `prisma/migrations/20261213120000_add_order_lookup_indexes`
   (backend):
   - Solo agrega 3 índices; no toca datos ni columnas.
   - `CREATE INDEX` bloquea las escrituras de esas tablas mientras se construye (en tablas de
     este tamaño, típicamente menos de un segundo).
   - Alternativa sin bloqueo: crearlos a mano con `CREATE INDEX CONCURRENTLY`, uno por uno, y
     marcar la migración con `npx prisma migrate resolve --applied
     20261213120000_add_order_lookup_indexes`.
   - Reversión: `down.sql` en la misma carpeta.
   - Sugerencia: aplicarla primero en `api-dev` y, después de la migración de Neon a Oregon,
     en producción.
2. **Salto de contenido en Resumen (CLS 0.22).** Lo causa la tarjeta «Configura tu negocio», que
   aparece arriba de las cifras cuando llega `mine/setup`. Pasa en cada primera carga mientras
   falte algún paso, incluidos los opcionales («revisar el menú», «compartirlo»). Opciones:
   - **(a)** Pedir `setup` en el servidor junto con las cifras que ya se envían por streaming:
     la tarjeta queda en su lugar desde el primer pintado. Costo: una petición más del servidor
     al backend por carga completa, porque la tarjeta vuelve a pedirlo al montarse.
   - **(b)** Mover la tarjeta debajo de las cifras. Es un cambio visual.
   - **(c)** Dejarlo así.
3. **JS del menú público.** Sentry y PostHog (con grabación de sesión) son unos 230 KB
   comprimidos de los 480 KB de JS que carga el menú antes de interactuar. Opciones:
   - Cargar PostHog después de que la página esté lista.
   - Apagar la grabación de sesión solo en el menú público.

   Las dos cambian qué se mide en los primeros segundos, por eso no se tocaron.
   `excludeDebugStatements` de Sentry se probó: ahorra solo ~3 KB.
4. **Comportamiento nuevo, a propósito, que conviene que confirmes:**
   - La vista previa del cupón (`POST /customer-discount/preview`) queda pública, como estaba
     diseñada.
   - Con el mismo arreglo, los tres stubs heredados de `business.routes` (`GET /`,
     `/slug/:slug`, `/:id`, que responden `[]`/`{}`) también quedan sin sesión, como dicen sus
     comentarios. Si ya no se usan, conviene borrarlos.

## Propuestas (no implementadas)

| Propuesta | Por qué | Riesgo / costo |
| --- | --- | --- |
| Evento en vivo `order_updated` al editar un pedido | Hoy la edición no emite nada; la cocina se entera por el sondeo de 60 s. Con el evento, ese sondeo puede ser solo red de seguridad | Backend + frontend; cambia el contrato del SSE (compatible: evento nuevo) |
| Eventos de apertura y cierre de cuenta de mesa | La lista de Mesas se sondea cada 5 s (12 peticiones/min) porque abrir o cerrar una cuenta en otro dispositivo no avisa | Igual que el anterior |
| Caché de logros por negocio, o cálculo al ocurrir pedidos | Mismo resultado para todos los dispositivos; hoy cada uno lo recalcula (16 consultas) en cada carga y tras cada evento | Cambio de arquitectura del módulo de logros |
| `businessId` dentro del usuario en caché de sesión | Ahorra una consulta en ~31 handlers | Sensible a seguridad (invalidación al cambiar de negocio) |
| Subir imágenes directo a Cloudinary (firma del backend), o reducirlas en el navegador | Hoy pasan por Render (hasta 5 MB por imagen) | Cambio de arquitectura; pediste no implementarlo |
| Barrido de cierre en lote | Una lectura de horarios para todos los negocios en lugar de una por negocio | Bajo; beneficio bajo hoy |
| Tamaño del pool / pooler de Neon | No se revisó la configuración de producción (no se leen secretos ni variables de producción) | Requiere revisar la infraestructura después de la migración de Neon |
| Hub del SSE en memoria | Funciona con una sola instancia; al escalar a varias, los eventos no llegarían a todos | Requiere Redis pub/sub u otro canal |
| `GET discounts` escribe un `UPDATE` en cada lectura | Marca vencidos al leer | Bajo |
| `linkCustomer` de lealtad usa el mismo `upsert` de 3 lecturas | Ruta poco frecuente, no medida | Bajo |

## Riesgos y cómo revertir

Cada hallazgo es un commit independiente; cualquiera se revierte con `git revert <sha>` sin
afectar a los demás.

- **Índices:** la migración no está aplicada fuera de la base local. Para deshacerla en un
  entorno donde ya se aplicó, usar `down.sql`.
- **Alertas de mesas cada 60 s con el canal conectado:** si algún cambio de alertas no emitiera
  evento, tardaría hasta 60 s en verse (antes 20 s). Se revisaron todas las fuentes (llamadas,
  solicitudes por QR, cambios de mesa, cierre); todas emiten. Revertir: `224da50`.
- **Checkout:** el alta del cliente pasó a SQL directa (`INSERT … ON CONFLICT DO NOTHING`).
  Pruebas de integración contra Postgres real: cliente nuevo, existente sin cambios, mismo
  teléfono en otro negocio y 6 altas simultáneas → un solo cliente. Revertir: `4bd4e69`.
- **Productos:** depende de que `summary` siga devolviendo los dos rankings (se comprobó
  igualdad exacta contra los endpoints individuales con tres combinaciones de filtros).
  Revertir: `30f26d7`.
- **Semilla del dashboard de Cypress:** ahora borra todos los pedidos del negocio de prueba
  antes de sembrar. El script ya se niega a correr fuera de una base local.

## Pruebas

- **Backend:**
  - 849 pruebas pasan; 110 se omiten, la mayoría de integración y que solo corren contra una
    base de pruebas.
  - Las de integración nuevas del checkout y las de lealtad se corrieron contra Postgres local
    y pasan.
  - `tsc` y el build pasan.
  - `eslint` reporta 7 errores en `payment-card.routes.ts` y `discount.routes.ts`, archivos que
    esta rama no toca (preexistentes).
- **Frontend:**
  - 759 pruebas unitarias pasan.
  - `tsc` sin errores; `eslint` sin errores (10 avisos preexistentes).
  - El build de producción compila.
- **Cypress:**
  - En la primera corrida completa fallaron 10 de 130 especificaciones. Cinco pasaron al
    repetirlas con la máquina en reposo: los fallos eran tiempo de espera agotado y límite de
    peticiones mientras corrían builds en paralelo.
  - Las otras cinco eran pruebas desactualizadas respecto a cambios ya presentes en
    `development`:
    - recetas por lotes;
    - colonia opcional;
    - tarjeta completa clicable;
    - negocio cerrado en la validación de transferencia;
    - semilla del dashboard contaminada por otras pruebas.

    Se corrigieron las pruebas, no la app.
  - Resultado de la corrida completa final: ver la nota al final.

## Observaciones

- **Arranque en frío de Render:** si el servicio se duerme por falta de tráfico, la primera
  petición paga el arranque completo. No se midió aquí (habría que medir contra un entorno
  desplegado). No es de código; se resuelve con un plan que no se duerma o con un ping
  periódico.
- **URL del backend de pruebas:** el brief menciona `https://dev-api.pedilo.mx`, que no resuelve;
  la real es `https://api-dev.pedilo.mx`. No se usó ninguna de las dos para medir.
- **Migración de Neon Ohio → Oregon:** no se tocó infraestructura. Si durante la transición el
  backend y la base quedan en regiones distintas, cada viaje a la base cuesta mucho más que los
  2 ms usados aquí. Ahí
  es donde más se notan los viajes ahorrados en esta rama.

## Archivos modificados

**Backend** (`pediloBackend`, 30 archivos):

- `prisma/schema.prisma`
- `prisma/migrations/20261213120000_add_order_lookup_indexes/{migration.sql,down.sql}`
- `src/app.ts`, `src/app.test.ts`, `src/libs/prisma.ts`
- `src/shared/observability/queryMetrics.ts` (+ prueba)
- `src/shared/database/prisma.ts` (eliminado)
- `src/scripts/seedPerformance.ts`
- `src/modules/Business/infrastructure/persistence/PrismaBusinessSettingsRepository.ts`
  (+ prueba)
- `src/modules/Business/presentation/http/public-menu-invalidation.middleware.ts` (+ prueba)
- `src/modules/Product/presentation/http/global-option.routes.ts` (+ prueba)
- `src/modules/Product/infrastructure/persistence/PrismaProductRepository.ts`
- `src/modules/Customer/infrastructure/persistence/PrismaCustomerRepository.ts`
- `src/modules/auth/infrastructure/persistence/PrismaAccountRepository.ts`
- `src/modules/loyalty/infrastructure/persistence/PrismaLoyaltyRepository.ts`
- `src/modules/inventory/infrastructure/persistence/stockLedger.ts`
- `src/modules/orders/infrastructure/persistence/PrismaOrderRepository.ts` (+ 6 archivos de
  prueba)
- `src/modules/orders/infrastructure/persistence/orderCustomer.ts` (+ prueba de integración)

**Frontend** (`Pedilo`, 18 archivos):

- `app/(protected)/dashboard/features/tables/TableAlertsDock.tsx`,
  `useTables.ts`
- `app/(protected)/dashboard/features/orders/useOrderEvents.ts`
- `app/(protected)/dashboard/(business)/tables/TablesPage.tsx`,
  `tables/[tableId]/TableDetailPage.tsx`
- `app/(protected)/dashboard/(business)/products/ProductsPage.tsx`
- `app/(protected)/dashboard/features/dashboard-products/useProductAdmin.ts`
- `app/(protected)/create-menu/features/product-management/productApi.ts`
- `tests/table-alerts-refresh.test.tsx`, `tests/tables-hydration.test.tsx`,
  `tests/dashboard-api-contract.test.ts`
- `cypress/e2e/products/products.cy.ts`, `orders/recipe-prefetch.cy.ts`,
  `delivery/delivery-api.cy.ts`, `payment-api-security.cy.ts`
- `scripts/seed-dashboard-orders.mjs`
- `docs/audit/endpoints.md`, `docs/audit/REPORT.md`
