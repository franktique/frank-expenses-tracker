# Orden de categorías en el Resumen de Presupuesto

Cada categoría tiene un **Orden** (`categories.sort_order`, 0 a 999, 50 por defecto) que se edita en la columna del mismo nombre en `/categorias`. Se guarda con Enter o al salir del campo.

La tabla **Resumen de Presupuesto** del dashboard lista primero el número menor; con el mismo número, orden alfabético en español (`compareCategories` en `lib/category-order.ts`). El orden se aplica en `GET /api/dashboard`, así que la exportación a Excel y los gráficos del dashboard también lo siguen. El clic en "Día por Defecto" sigue teniendo prioridad y, entre días iguales, conserva este orden.

## Grupos y subtotales

Cuando dos o más categorías visibles comparten el mismo orden, la tabla las marca como grupo (borde izquierdo) y agrega debajo una fila **Subtotal** (`getSortOrderGroups` en `lib/category-order.ts`, `components/budget-subtotal-row.tsx`).

- El subtotal suma solo las filas visibles: respeta las categorías excluidas y "Solo sin pagos".
- **Saldo** no se suma: muestra el saldo acumulado al cierre del grupo.
- Las categorías con el orden por defecto (50) nunca forman grupo.
- No hay subtotales si toda la tabla es un solo grupo (repetiría el TOTAL) ni al ordenar por "Día por Defecto", que separa las filas del grupo.
- La exportación a Excel incluye los mismos subtotales, pero sobre todas las categorías: no aplica los filtros ni el orden por día de la pantalla.

La tabla de `/categorias` sigue en orden alfabético.

Migración: `POST /api/migrate-category-sort-order`; ver `scripts/category-sort-order-migration-README.md`.
