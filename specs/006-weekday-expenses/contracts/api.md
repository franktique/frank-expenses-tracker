# Contrato: API

Base: `/api/dashboard/weekday-expenses`. Solo `GET`. Requieren sesión: sin ella responde el middleware con 401 y `{ "error": "Tu sesión terminó. Ingresa de nuevo." }`. Montos en centavos enteros, fechas `YYYY-MM-DD`, `weekday` de 1 (lunes) a 7 (domingo). `X-Period-Id` no se usa.

## `GET /summary?periodIds=<uuid>,<uuid>`

De 1 a 240 UUID; los repetidos cuentan una vez. Los que no existen se ignoran: `periods` dice cuáles se usaron.

```json
{
  "today": "2026-12-28",
  "periods": [{ "id": "…", "name": "Agosto 2026", "month": 7, "year": 2026 }],
  "weekdays": [
    {
      "weekday": 1,
      "occurrences": 5,
      "total": {
        "amountCents": 12050000,
        "count": 4,
        "hasNegative": false,
        "largest": {
          "id": "…", "date": "2026-08-31", "description": "Mercado",
          "categoryName": "Hogar", "amountCents": 8000000
        }
      },
      "average": { "amountCents": 12050000, "count": 4, "hasNegative": false, "largest": { "…": "igual forma que en total" } }
    }
  ],
  "rows": [
    {
      "periodId": "…",
      "weekdays": [
        { "weekday": 1, "totalCents": 12050000, "averageCents": 12050000, "occurrences": 5 }
      ]
    }
  ],
  "notices": {
    "transfers": { "count": 1, "amountCents": 2000000 },
    "outsidePeriodMonth": { "count": 0, "amountCents": 0 },
    "outsideAverage": { "count": 0, "amountCents": 0 },
    "outsideRowAverage": { "count": 0, "amountCents": 0 }
  }
}
```

(Ejemplo de forma, recortado.) `weekdays` y cada `rows[].weekdays` tienen siempre siete elementos en orden. `average.amountCents` y `averageCents` son la **suma** que entra en el promedio, sin dividir. `largest` es `null` si `count` es 0. `periods` y `rows` van en el mismo orden (`year, month, name, id`); `rows` trae una fila también con un solo periodo; la interfaz decide no mostrarla.

## `GET /calendar?month=YYYY-MM`

`month` con mes de 01 a 12 y año de 2000 a 9998.

```json
{
  "month": "2026-08",
  "days": [{ "date": "2026-08-31", "amountCents": 5000000, "count": 1 }],
  "notices": {
    "transfers": { "count": 0, "amountCents": 0 },
    "otherMonthPeriod": { "count": 1, "amountCents": 5000000 }
  }
}
```

`days` solo trae fechas con gastos, en orden ascendente.

## `GET /items`

| Parámetro | Regla |
|---|---|
| `scope` | `weekday` o `date` |
| `periodIds`, `weekday`, `measure` | Obligatorios con `scope=weekday`; `measure` es `total` o `average` |
| `asOf` | Obligatorio con `measure=average`: el `today` del resumen |
| `date` | Obligatorio con `scope=date` |
| `offset` | Opcional; entero múltiplo de 100, inicial 0 |

Un parámetro de esta tabla que no corresponde al `scope` o a la medida es un error; los nombres desconocidos se ignoran, en las tres rutas. `asOf` y `date` son fechas reales con año de 2000 a 9998. Los periodos que no existen se ignoran, como en el resumen.

```json
{
  "count": 250,
  "amountCents": 981230050,
  "categories": [
    { "categoryId": "…", "categoryName": "Hogar", "count": 250, "amountCents": 981230050 }
  ],
  "items": [
    {
      "id": "…", "date": "2026-08-31", "periodName": "Septiembre 2026",
      "categoryName": "Hogar", "description": "Mercado", "amountCents": 8000000
    }
  ],
  "nextOffset": 100
}
```

Hasta 100 elementos por `date DESC, amount DESC, id ASC`. `count`, `amountCents` y `categories` son de todos los gastos, no solo de la página. `categories` va de mayor a menor monto. `nextOffset` es `null` en la última página. Un `offset` mayor que `count` devuelve `items: []`.

## Errores

| Estado | `errorCode` | `message` | `errorDetails` |
|---|---|---|---|
| 400 | `VALIDATION_ERROR` | `Los parámetros de la consulta no son válidos` | `{ "fields": [{ "path": "periodIds", "code": "REQUIRED", "message": "…" }] }` |
| 500 | `INTERNAL_ERROR` | `No se pudieron cargar los gastos` | `{}` |

| Código de campo | `message` del campo |
|---|---|
| `REQUIRED` | `Este parámetro es obligatorio` |
| `INVALID_FORMAT` | `El valor no es válido` |
| `TOO_MANY` | `Se permiten 240 periodos como máximo` |
| `NOT_ALLOWED` | `Este parámetro no corresponde a la consulta` |

El error original va al registro del servidor, nunca a la respuesta.

## Reglas de las consultas

- Todo por `sql` de `lib/db.ts`, con parámetros. Condiciones opcionales con el centinela `(${valor}::tipo IS NULL OR …)`.
- `items` tiene un solo `WHERE`, en una CTE, del que salen número, suma y página.
- Rangos de mes semiabiertos: `>= primer día` y `< primer día del mes siguiente`. Un mes de periodo se arma con `make_date(year, month + 1, 1)`.
