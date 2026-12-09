# Periodo activo local por instancia

## Objetivo

Antes, el periodo activo era **global**: `POST /api/periods/open/{id}` ponía
`is_open = false` en todos los periodos y `true` en el elegido, y el backend
resolvía "el periodo activo" con `is_open = true`. Cambiar de periodo en una
pestaña (o en la app móvil) cambiaba el periodo de todas las demás.

Ahora cada instancia (pestaña del navegador, instancia de la app móvil)
trabaja en su propio periodo sin afectar a las demás.

## Contrato (compartido con mobile-expenses-tracker)

- El cliente envía su periodo en el header HTTP `X-Period-Id: <uuid>` en cada
  request a la API.
- Todo endpoint que resuelve "el periodo activo" usa, en orden:
  1. el `period_id` explícito que ya acepte el endpoint (query/body);
  2. `X-Period-Id`, si es un UUID de un periodo existente;
  3. `periods.is_open = true` (compatibilidad con clientes viejos).
  Un `X-Period-Id` mal formado o de un periodo inexistente **se ignora** (cae
  al periodo por defecto, con `console.warn`), para que una pestaña con un id
  obsoleto no rompa todas las llamadas.
- Elegir periodo en un cliente **no** llama a `POST /api/periods/open/{id}` ni
  cambia `is_open`.
- `is_open` queda como **periodo por defecto** para instancias nuevas sin
  selección local.

## Backend

`lib/period-resolver.ts` centraliza la resolución (`resolveRequestPeriod`,
`resolvePeriodById`, `getPeriodIdFromHeaders`). Endpoints adaptados:

| Endpoint | Cambio |
|---|---|
| `GET /api/dashboard` | periodo = X-Period-Id → is_open |
| `GET /api/dashboard/remainder` | idem |
| `GET /api/dashboard/history`, `/overexpense-history` | el periodo "actual" (primero en la lista, `is_open` en la respuesta) es el de X-Period-Id |
| `GET /api/credit-cards/projection` | `?period_id` → X-Period-Id → is_open |
| `POST /api/incomes`, `PUT /api/incomes/{id}` | sin `period_id` en el body: X-Period-Id → is_open → último periodo |
| `POST /api/assistant/conversations/{id}/messages` | las tools del asistente (`getActivePeriod()`) usan el X-Period-Id de la request vía `AsyncLocalStorage` (`runWithRequestPeriod` en `lib/assistant/tool-utils.ts`) |

Sin cambios a propósito:

- `POST /api/periods/open/{id}`: conserva su semántica (marca `is_open` y
  ejecuta `syncDebtsToPeriod`). Ahora se usa solo para **"Marcar por
  defecto"**.
- `POST /api/periods/close/{id}`: quita `is_open`. Se usa para **"Quitar por
  defecto"**.
- `GET /api/simulations/{id}/analytics` sigue comparando contra periodos con
  `is_open = false` (histórico); no depende del periodo elegido.
- El servidor MCP (`lib/mcp/server.ts`) no recibe X-Period-Id; sus tools usan
  el periodo por defecto.

### Efecto secundario de open/{id}: sincronización de deudas

`open/{id}` ejecutaba `syncDebtsToPeriod(id)` (pone al día las cuotas de las
deudas hasta ese periodo). Es *forward-only* e idempotente, así que al
seleccionar un periodo localmente el cliente llama al endpoint ya existente
`POST /api/debt-obligations/sync-to-period { period_id }`. Un fallo en esa
llamada no deshace la selección. Seleccionar un periodo anterior no revierte
cuotas (igual que antes).

## Desktop (web)

- `lib/local-period.ts`:
  - la selección se guarda en `sessionStorage` (`budget_tracker_selected_period_id`),
    que es **por pestaña**. Duplicar una pestaña copia la selección (aceptado).
    Va en una clave aparte de la caché de `ActivePeriodStorage` porque esa
    caché expira a las 24 h y la pestaña no debe volver sola al periodo por
    defecto.
  - `applyLocalPeriodSelection(periods)`: reescribe `is_open`/`isOpen` del
    lado cliente como "seleccionado en esta pestaña" y guarda el flag del
    servidor en `is_default`. Sin selección válida adopta el periodo por
    defecto **y lo persiste**, para que un cambio posterior del defecto desde
    otra instancia no mueva esta pestaña.
  - `installPeriodHeaderFetch()`: envuelve `window.fetch` una vez (al cargar
    `context/budget-context.tsx`) y agrega `X-Period-Id` a toda request
    same-origin `/api/...`; un header explícito del llamador tiene prioridad.
- `context/budget-context.tsx`: `openPeriod(id)` ahora es selección local
  (+ sync de deudas); nuevos `setDefaultPeriod(id)` y `closePeriod(id)` (=
  quitar por defecto). El sync en segundo plano cada 5 min se mantiene pero ya
  no puede pisar la selección: `loadActivePeriod` (en
  `lib/active-period-service.ts`) resuelve con la selección local.
- `/periodos`: estado "Activo en esta ventana" + badge "Por defecto"; acciones
  "Usar en esta ventana", "Marcar por defecto" / "Quitar por defecto". Se
  quitó el diálogo de confirmación de activación (cambiar de periodo en una
  pestaña ya no afecta a nadie más).

## Cómo probar

1. Abrir la app en dos pestañas (`/periodos`). En la pestaña A, "Usar en esta
   ventana" sobre el periodo X; en la B, sobre el periodo Y.
2. Ir al dashboard en ambas: cada una muestra su periodo. Recargar (F5)
   conserva la selección de cada pestaña.
3. En DevTools → Network, las llamadas `/api/*` llevan `X-Period-Id`.
4. `is_open` en la tabla `periods` no cambia al seleccionar.
5. "Marcar por defecto" en Z → una pestaña **nueva** abre Z; A y B no cambian.
6. `curl -H 'X-Period-Id: <uuid>' localhost:3000/api/dashboard` devuelve ese
   periodo; sin header, el de `is_open`.
