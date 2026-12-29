# Orden de categorías en el Resumen de Presupuesto

Cada categoría tiene un **Orden** (`categories.sort_order`, 0 a 999, 50 por defecto) que se edita en la columna del mismo nombre en `/categorias`. Se guarda con Enter o al salir del campo.

La tabla **Resumen de Presupuesto** del dashboard lista primero el número menor; con el mismo número, orden alfabético en español (`compareCategories` en `lib/category-order.ts`). El orden se aplica en `GET /api/dashboard`, así que la exportación a Excel y los gráficos del dashboard también lo siguen. El clic en "Día por Defecto" sigue teniendo prioridad y, entre días iguales, conserva este orden.

La tabla de `/categorias` sigue en orden alfabético.

Migración: `POST /api/migrate-category-sort-order`; ver `scripts/category-sort-order-migration-README.md`.
