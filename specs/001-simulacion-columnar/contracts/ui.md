# UI Contract: Plan columnar

Contrato observable de la interfaz (rutas, textos clave y selectores de prueba) que verifican los tests de componentes y quickstart.md. La UI está en español.

## Rutas y navegación

| Ruta | Contenido |
|---|---|
| `/simular-columnar` | Lista de planes (nombre, rango "ene 2027 – dic 2027", última modificación, acciones Abrir / Renombrar / Duplicar / Crear escenario / Eliminar). Sin planes → estado vacío con explicación y botón **"Crear plan"**. |
| `/simular-columnar/[id]` | Grilla del plan. Si el plan no existe → **"Plan no encontrado"** con enlace "Volver a planes". |

- Sidebar (`components/app-sidebar.tsx` y `components/tabs/tab-aware-sidebar.tsx`): ítem **"Plan columnar"** justo debajo de **"Simular"**.
- `/simular`: enlace "Plan columnar (multi-mes)".

## Estructura de la grilla

```text
┌ Barra: [nombre] [Saldo inicial (antes de ene 2027): $ …] [⚠ Saldo negativo desde mar 2028]
│        [Agregar mes anterior] [Agregar mes] [Agregar año] [Precargar…] [Comparar con real ☐]
│        [Deshacer] [Rehacer] [Exportar Excel] [● Guardado]
├──────────────────┬── ene 2027 ─┬ … ┬ dic 2027 ┬ Total 2027 ┬ ene 2028 … ┬ Total ┬ Promedio
│ ▾ Ingresos       │  subtotal   │   │          │            │            │       │
│    Salario   ⋯   │  celda      │   │          │            │            │       │
│ ▾ Gastos         │  subtotal   │   │          │            │            │       │
│   ▾ Hogar        │  subtotal   │   │          │            │            │       │
│      Arriendo ⋯  │  celda      │   │          │            │            │       │
│ ▾ Ahorros        │  subtotal   │   │          │            │            │       │
├══════════════════╪═════════════╪═══╪══════════╪════════════╪════════════╪═══════╪═════ (fija abajo)
│ Neto del mes     │             │   │          │            │            │       │
│ Saldo acumulado  │             │   │          │            │            │       │
│ Ahorro acumulado │             │   │          │            │            │       │
│ Total disp.+aho… │             │   │          │            │            │       │
└──────────────────┴─────────────┴───┴──────────┴────────────┴────────────┴───────┴─────
```

- **Fijos**: el encabezado de meses (`top`), la columna Concepto (`left`) y el bloque de totales (`bottom`), con `position: sticky` (FR-018).
- En el encabezado de cada año va un botón para colapsarlo; colapsado, solo se ve "Total <año>".
- Las filas ocultas se ven atenuadas cuando está activo "Mostrar ocultas"; si no, no aparecen. Una fila de gasto con categoría eliminada muestra la etiqueta "categoría eliminada".
- En pantallas `< 768px` la columna Concepto se angosta (truncada con tooltip) y el botón "⋯" de cada fila abre: Rellenar hacia la derecha, Copiar a los meses…, Incremento %, Duplicar mes…, Ocultar, Quitar. "Duplicar mes…" es un atajo a la acción de mes: pide origen y destino y actúa sobre **todas** las filas (FR-007a, FR-021a).
- La última fila del bloque fijo se rotula "Total disponible + ahorrado" (en `< 768px` puede truncarse con tooltip).
- En "Comparar con real", el gasto real lleva el tooltip "Excluye pendientes y transferencias entre fondos" (FR-027).

## Selectores estables (`data-*`)

| Selector | Significado |
|---|---|
| `data-testid="columnar-grid"` | contenedor desplazable |
| `data-cell="<rowId>:<monthKey>"` | celda editable |
| `data-row-total="<rowId or aggregate>"`, `data-row-average="<rowId or aggregate>"` | columnas Total / Promedio. En las filas de saldo, Total y Total anual = valor al cierre (tooltip "Valor al cierre") y Promedio = "—" (FR-015a) |
| `data-year-total="<rowId or aggregate>:<year>"` | Total anual |
| `data-aggregate="income|expense|saving|subgroup:<subgroupId>|net|cumulative|cumulativeSavings|availablePlusSaved"` + `data-month="<monthKey>"` | filas de subtotal y de totales. `cumulative` = Saldo acumulado (`cumulativeBalance` en `PlanTotals`). El valor de `<aggregate>` es el mismo en `data-row-total`, `data-row-average` y `data-year-total` |
| `data-negative="true"` | celda de Neto o Saldo acumulado < 0 (estilo `text-destructive`) |
| `data-first-negative="true"` | celda de Saldo acumulado del primer mes negativo (máx. 1) |
| `data-testid="first-negative-indicator"` | chip "Saldo negativo desde <mes año>"; al hacer clic desplaza hasta esa columna |
| `data-pending="true"` | celda con guardado pendiente o fallido |
| `data-testid="save-status"` | texto "Guardando…" / "Guardado" / "Error al guardar, reintentando…" |
| `data-testid="conflict-banner"` | "Este plan cambió en otra pestaña o ventana. Recarga para ver los últimos datos." + botón "Recargar" |

## Teclado (escritorio)

| Tecla | Selección | Edición |
|---|---|---|
| Enter / F2 / escribir un dígito | entra en edición | confirma y baja una fila (Shift+Enter: sube) |
| Tab / Shift+Tab | derecha / izquierda | confirma y se mueve |
| Flechas | mueve | (cursor del input) |
| Esc | — | cancela sin guardar |
| Supr / Backspace | pone la celda en 0 | — |
| Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z | deshacer / rehacer | (propio del input) |
| Ctrl/Cmd+V | pega un bloque desde la celda seleccionada | (pegado normal en el input) |

Al escribir en una celda se aceptan los mismos formatos que al pegar (`parsePastedAmount`, research R6: "1.500" = 1500, "1,5" = 1,5, "$ 1.250.000"); vaciarla la deja en 0. Cuando no se cumplen las reglas, la celda muestra un mensaje en línea según el `reason` del parser (`invalid`, `negative`, `decimals`, `max`): "Ingresa un número válido", "No se permiten valores negativos", "Máximo 2 decimales" y "Máximo 999.999.999.999". En esos casos se conserva el valor anterior.

## Mensajes clave

- Pegado: **"N celdas pegadas, M omitidas"**, y si aplica: "Se saltaron filas ocultas o colapsadas".
- Vaciar mes: "¿Vaciar <mes>? Todas sus celdas quedarán en 0 (incluye N filas ocultas)."
- Eliminar primer mes: "Se eliminará <mes>. Los acumulados se recalcularán con el mismo Saldo inicial; el nuevo primer mes será <mes+1>. Esta acción no se puede deshacer."
- Límite: "Un plan admite como máximo 120 meses."
- Copiar estructura sin datos locales: "El orden y las exclusiones de esa simulación no están guardados en este navegador; se usará orden alfabético."
- Vista previa de la precarga: tabla origen → destino ("fila nueva" con casilla, "(oculta)"), opción "Agrupar todo en Ingreso principal", modo "Reemplazar todo" / "Solo celdas vacías" y aviso "Se crearán N filas nuevas; deshacer no las elimina."
- Incremento %: vista previa de factores por tramo ("jul 2027–jun 2028 ×1,05; jul 2028–jun 2029 ×1,1025").
