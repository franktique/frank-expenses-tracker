# Quickstart: validar "pago completado" en el Dashboard

**Feature**: `002-dashboard-payment-completed`

Contratos: [contracts/api.md](./contracts/api.md) · Modelo: [data-model.md](./data-model.md)

## Prerrequisitos

- `.env.local` con `DATABASE_URL_NEW`.
- `pnpm install`
- Un periodo activo con al menos una categoría con presupuesto efectivo/débito.

## 1. Checks estáticos y unitarios

```bash
pnpm lint
npx tsc --noEmit
pnpm test types/__tests__/dashboard-cash-obligation.test.ts
pnpm test lib/__tests__/dashboard-row-status.test.ts
pnpm test lib/__tests__/payment-completion-state.test.ts
pnpm test app/api/dashboard
pnpm test hooks/__tests__/use-payment-completions.test.ts
pnpm test components/__tests__/dashboard-payment-completion.test.tsx
```

Esperado: todo verde. Recordar que `pnpm build` ignora errores de TS/ESLint.

## 2. Migración

```bash
pnpm dev
curl -X POST http://localhost:3000/api/migrate-payment-completions   # created: true
curl -X POST http://localhost:3000/api/migrate-payment-completions   # created: false (idempotente)
```

Antes de migrar, `GET /api/dashboard` debe seguir respondiendo 200 con
`completedCategoryIds: []`.

## 3. API

```bash
# ids del periodo activo y de una categoría
curl -s http://localhost:3000/api/dashboard | jq '{p: .activePeriod.id, c: .budgetSummary[0].category_id, done: .completedCategoryIds}'

curl -X PUT http://localhost:3000/api/dashboard/payment-completions \
  -H 'Content-Type: application/json' \
  -d '{"category_id":"<C>","period_id":"<P>","completed":true}'     # 200; repetir → 200
curl -s http://localhost:3000/api/dashboard | jq .completedCategoryIds  # contiene <C>

curl -X PUT … -d '{"category_id":"<C>","period_id":"<OTRO_PERIODO>","completed":true}'  # 409
curl -X PUT … -d '{"category_id":"<C>","period_id":"<P>","completed":"si"}'             # 400
curl -X PUT … -d '{"category_id":"<C>","period_id":"<P>","completed":false}'            # 200; repetir → 200
```

## 4. Escenarios en el navegador (login con contraseña `123`)

| # | Pasos | Resultado esperado | Req. |
|---|-------|--------------------|------|
| 1 | Categoría con presupuesto efectivo 500.000 y 430.000 pagados; anotar KPI; marcar checkbox | Disponible Efectivo +70.000, Obligaciones −70.000, celda verde, al instante | US1, FR-004/006/007, SC-001 |
| 2 | Desmarcar | KPI vuelve al valor anotado; color original | FR-005/008 |
| 3 | Marcar y recargar la página | Sigue marcada y el KPI ajustado | FR-003, SC-003 |
| 4 | Con la categoría marcada, agregar gasto en efectivo de 10.000 (botón +) | KPI usa 440.000 sin re-marcar | US1-AS3 |
| 5 | Marcar categoría con gasto pendiente | Verde + ícono reloj con tooltip de pendientes | FR-007a |
| 6 | Marcar categoría sin presupuesto efectivo | Verde; KPI sin cambio | Edge case |
| 7 | Activar "Solo sin pagos" con una categoría marcada sin gastos | La fila marcada se oculta; al desmarcar reaparece | FR-011b |
| 8 | Excluir una categoría marcada con el filtro de exclusión | KPI sigue usando su valor pagado | Edge case filtros |
| 9 | Clics rápidos (5×) en el mismo checkbox | Estado final = último clic; tras recargar, igual | FR-011a |
| 10 | DevTools → Network offline; marcar | Checkbox y KPI se revierten; toast de error en español | FR-011 |
| 11 | Activar otro periodo | Categoría desmarcada; volver al periodo original → marcada | US3, FR-009 |
| 12 | Dos pestañas del Dashboard; marcar en una y luego cambiar en la otra (obsoleta) | Gana la última acción tras recargar | Clarificación 8 |
| 13 | Desmarcar todo | KPI idéntico al de antes de la feature | SC-004 |
| 14 | Hover sobre la tarjeta "Disponible Efectivo" | Tooltip menciona el uso de lo pagado en categorías marcadas | FR-011c |

## 5. Rollback

```bash
curl -X DELETE http://localhost:3000/api/migrate-payment-completions
```

El Dashboard sigue funcionando (sin marcas).
