# Data Model: Gastos por día de la semana

Sin tablas, columnas ni migraciones. Todo es calculado, salvo una preferencia temporal en `sessionStorage`. Los tipos exactos están en [contracts/modules.md](./contracts/modules.md).

## Datos que se leen

| Tabla | Columnas | Notas |
|---|---|---|
| `expenses` | `id`, `period_id`, `category_id`, `date`, `amount`, `description`, `pending`, `destination_fund_id` | `amount` es `DECIMAL(15,2)`; `date` es `DATE` |
| `periods` | `id`, `name`, `month`, `year` | `month` de 0 a 11 |
| `categories` | `id`, `name` | Siempre existe para un gasto |

**Gasto contado**: no pendiente y sin fondo de destino. **Transferencia**: no pendiente y con fondo de destino. `is_verified` no interviene.

## Conceptos calculados

### Fechas consideradas
Unión de todas las fechas de los meses de los periodos elegidos, sin repetir, con `fecha <= today`. Dos periodos del mismo mes aportan sus fechas una vez. De aquí salen las **ocurrencias** de cada día.

### Resumen por día de la semana
Siete elementos, de lunes (1) a domingo (7), cada uno con dos medidas:

| Medida | Suma | Divisor |
|---|---|---|
| `total` | Todos los gastos contados de los periodos elegidos | — |
| `average` | Solo los que tienen fecha considerada, sea cual sea el mes de su periodo | Ocurrencias; con 0 no hay promedio |

Cada medida lleva `amountCents`, `count`, `hasNegative` y `largest`. El mayor se elige por monto, luego fecha más reciente, luego `id` menor.

### Fila del desglose
Una por periodo, en orden `year, month, name, id`. En promedio usa solo las fechas del mes de **su** periodo hasta hoy, para sumar y para dividir.

### Avisos

| Aviso | Qué cuenta | Dónde |
|---|---|---|
| `transfers` | Transferencias de los periodos o del mes | 7 días y calendario |
| `outsidePeriodMonth` | Gastos cuyo mes no es el de su periodo | 7 días |
| `outsideAverage` | Gastos con fecha no considerada | 7 días, solo en promedio |
| `outsideRowAverage` | Gastos que no entran en la fila de su periodo, incluidos los de fecha futura | Dentro del desglose, solo en promedio |
| `otherMonthPeriod` | Gastos del mes que pertenecen a un periodo de otro mes | Calendario |

Dos periodos del mismo mes y año son el mismo mes.

### Resumen por fecha
Total y número por fecha del mes; las fechas sin gastos se completan en cero en el cliente. Las columnas y el total del mes son sumas de esas fechas, así que siempre cuadran.

## Reglas de presentación

| Regla | Definición |
|---|---|
| Pesos | `floor((centavos + 50) / 100)` |
| Promedio | Una sola división redondeada de centavos entre `100 × ocurrencias`; nunca se redondea dos veces |
| Destacado | Todos los días cuyo valor en pesos es el máximo, si es mayor que 0. Sin promedio no compite |
| Porcentaje del día | Entero; `<1 %` si es mayor que 0 y redondea a 0; `>99 %` si es menor que 100 y redondea a 100. Se omite si el total ≤ 0 o algún día es negativo |
| Porcentaje del mayor | Igual, sobre la suma de su día en la medida elegida. Se omite si el día tiene un monto negativo |
| Intensidad | `centavos / máximo del mes`, entre 0 y 1; 0 si el valor en pesos es ≤ 0 |
| Abreviado | Desde los pesos redondeados, un decimal como máximo: `850`, `850 k`, `1,2 M`. Al llegar a 1.000 pasa a la unidad siguiente; tras `M` se usa `MM` (miles de millones) |

## Estado conservado

| Campo | Valores | Inicial |
|---|---|---|
| `version` | `1` | `1` |
| `view` | `week`, `calendar` | `week` |
| `measure` | `total`, `average` | `total` |
| `selectionMode` | `follow`, `custom` | `follow` |
| `periodIds` | UUID; solo cuentan en `custom` | `[]` |
| `followedPeriodId` | UUID o `null`: último periodo efectivo mostrado en `follow` | `null` |
| `calendarMonth` | `YYYY-MM` o `null` (aplicar la regla de FR-025) | `null` |

Un valor ilegible, de otra versión o con forma inválida se ignora y se usa el inicial.

### Transiciones

| Acción | `selectionMode` | `calendarMonth` |
|---|---|---|
| Marcar o desmarcar periodo o año, elegir todos, quitar todos | `custom` | `null` |
| Solo el periodo activo | `follow` | `null` |
| El periodo efectivo en `follow` pasa a ser distinto de `followedPeriodId` | `follow` | `null` |
| Navegar de mes | igual | el mes elegido |
| Cambiar de vista o medida | igual | igual |
| Desaparece un periodo elegido y quedan otros | `custom` | `null` |
| Desaparecen todos los elegidos | `follow` | `null` |
| `custom` con lista vacía elegida por el usuario | `custom` | mes actual, por la regla |

**Selección efectiva en `follow`**: periodo activo; si no hay o no está en la lista de periodos, el más reciente que no sea futuro; si todos son futuros, el más próximo. A igual mes, el primero por `name` y luego `id`.

**Mientras `periodsReady` es falso** no se aplica ninguna transición ni se escribe nada: al recargar, `useBudget()` da primero un periodo activo `null` o el de su caché, y tomarlo por un cambio borraría el mes conservado.

El detalle abierto no se guarda. Se cierra con cualquier cambio de periodos, medida, vista o mes.
