# Quickstart: validar Gastos por día de la semana

Contratos: [API](./contracts/api.md), [interfaz](./contracts/ui.md). Reglas: [data-model.md](./data-model.md). Ejecutados contra la base local: §1 a §4. La medición de §5 no se ha ejecutado todavía.

## 1. Preparar

**No uses la base real.** Se usa un PostgreSQL local con un puente HTTP compatible con Neon, fuera del repositorio. No hace falta una base de Neon.

`~/orca/evidence/006-weekday-expenses/local-db/README.md` dice cómo arrancarlo y qué variables necesita Node para usarlo: aplícalas en cada terminal antes de `pnpm dev`, `pnpm build`, `pnpm start` o Jest. Si `.env.local` ya existe, no lo sobrescribas.

```bash
pnpm install --frozen-lockfile
cat > .env.local <<'ENV'
DATABASE_URL_NEW=
TEST_DATABASE_URL=<base local de pruebas>
PERF_DATABASE_URL=<base local de medición>
SESSION_SECRET=<cadena-aleatoria-larga>
FRANK_PWD=123
ENV

# Arrancar contra la base de pruebas
export TEST_DATABASE_URL="$(sed -n 's/^TEST_DATABASE_URL=//p' .env.local)"
test -n "$TEST_DATABASE_URL" && DATABASE_URL_NEW="$TEST_DATABASE_URL" pnpm dev
```

En otra terminal:

```bash
export B=http://localhost:3000 J='Content-Type: application/json'
curl -s -c /tmp/sesion -H "$J" -d '{"password":"123"}' $B/api/auth/login
```

Si la base está vacía, crea el esquema con la aplicación arrancada (secuencia confirmada desde una base vacía; en la base local la ejecuta `schema.sh`, ver su README). Dos pasos no tienen endpoint y se ejecutan con `psql` en el contenedor:

```bash
get()  { echo "== $1"; curl -s -b /tmp/sesion "$B/api/$1"; echo; }
mig()  { echo "== $1"; curl -s -b /tmp/sesion -X POST "$B/api/$1"; echo; }
db()   { docker exec -i weekday-expenses-db psql -v ON_ERROR_STOP=1 -U weekday -d weekday_test "$@"; }
get setup-db
get update-budget-schema
mig migrate-db
mig migrate-fondos
db < scripts/create-category-fund-relationships-migration.sql
for m in expense-source-funds pending-expense credit-cards; do mig migrate-$m; done
db -c 'ALTER TABLE credit_cards ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true'
for m in credit-card-cutoff-day credit-card-limit events event-dates expense-details expense-verification category-credit-card; do mig migrate-$m; done
mig migrate-payment-completions
mig setup-settings
for m in tipo-gasto default-day recurrence-to-categories; do get migrate-$m; done
```

## 2. Datos de ejemplo

```bash
post() { curl -s -b /tmp/sesion -H "$J" -d "$2" "$B/api/$1"; }
# Borra lo que dejó una ejecución anterior; solo toca los nombres "(ejemplo)"
limpiar() {
  for r in periods categories; do
    for id in $(curl -s -b /tmp/sesion $B/api/$r | jq -r '.[] | select(.name | endswith("(ejemplo)")) | .id'); do
      curl -s -o /dev/null -b /tmp/sesion -X DELETE $B/api/$r/$id
    done
  done
}
limpiar
AGO=$(post periods '{"name":"Agosto 2026 (ejemplo)","month":7,"year":2026}' | jq -r .id)
SEP=$(post periods '{"name":"Septiembre 2026 (ejemplo)","month":8,"year":2026}' | jq -r .id)
CAT=$(post categories '{"name":"Días (ejemplo)"}' | jq -r .id)
FONDO=$(curl -s -b /tmp/sesion -X POST $B/api/migrate-fondos | jq -r .defaultFundId)
gasto() { post expenses "{\"category_id\":\"$CAT\",\"period_id\":\"$1\",\"date\":\"$2\",\"amount\":$3,\"description\":\"$4\",\"payment_method\":\"debit\"$5}" | jq -r .id; }
gasto "$AGO" 2026-08-03 40000 "Mercado"
gasto "$AGO" 2026-08-07 60000 "Cena" ',"is_verified":false'
gasto "$AGO" 2026-08-08 99000 "Pendiente" ',"pending":true'
gasto "$AGO" 2026-08-10 20000 "Transferencia" ",\"destination_fund_id\":\"$FONDO\""
gasto "$SEP" 2026-08-31 50000 "Cruza de mes"
```

Borrar un periodo borra también sus gastos. Se puede repetir el bloque entero sin duplicar datos.

## 3. API

```bash
A=$B/api/dashboard/weekday-expenses
curl -s -o /dev/null -w '%{http_code}\n' "$A/calendar?month=2026-08"      # 401
curl -s -b /tmp/sesion "$A/summary?periodIds=$AGO" | jq '[.weekdays[].total.amountCents], .notices.transfers'
# [4000000,0,0,0,6000000,0,0]  {"count":1,"amountCents":2000000}
curl -s -b /tmp/sesion -H "X-Period-Id: $AGO" $B/api/dashboard | jq .totalExpenses
# 120000 = 100000 + 20000 de la transferencia
curl -s -b /tmp/sesion "$A/summary?periodIds=$SEP" | jq '.weekdays[0].total.amountCents, .notices.outsidePeriodMonth'
# 5000000  {"count":1,"amountCents":5000000}
curl -s -b /tmp/sesion "$A/calendar?month=2026-08" | jq '.days, .notices'
# Tres fechas (3, 7 y 31), otherMonthPeriod = 1 por 5000000, transfers = 1 por 2000000
curl -s -b /tmp/sesion "$A/items?scope=weekday&periodIds=$AGO,$SEP&weekday=1&measure=average&asOf=2026-12-28" | jq '.count, .amountCents'
# 2  9000000
curl -s -b /tmp/sesion "$A/summary" | jq .errorCode                       # "VALIDATION_ERROR"
```

Los valores del calendario y del recorrido suponen que esa base no tiene otros periodos de 2026 ni otros gastos en agosto de 2026.

## 4. Navegador (1280×800 y 360×800, tema claro y oscuro)

1. Menú → "Gastos por día de la semana". La pestaña interna muestra ese nombre.
2. Elige solo agosto (sin periodo activo, abre en septiembre): viernes destacado con $ 60.000, 60 %, y su gasto más grande. Aviso de la transferencia.
3. Selector: "Quitar todos" pide elegir. Marca 2026 y el resumen dice "2026 · 2 periodos". El selector sigue abierto.
4. "Promedio": cinco lunes en agosto y cuatro en septiembre, "9 lunes", $ 10.000. No hay porcentajes.
5. "Comparar por periodo": el gasto que cruza no está en ninguna fila y la línea lo dice.
6. "Calendario": abre en septiembre de 2026, el periodo elegido más reciente, sin gastos. Pasa al mes anterior: el 31 de agosto muestra $ 50.000, el total del mes es $ 150.000 y el lunes destaca con $ 90.000. Con agosto a la vista, vuelve a "7 días" y regresa: conserva el mes. Cambia los periodos: se recoloca.
7. Abre un día y una fecha; cierra con Escape y el foco vuelve.
8. Recarga: todo se conserva. Abre otra pestaña del navegador: es independiente.
9. Corta la red y cambia los periodos: error con "Reintentar", sin cifras anteriores.
10. Solo con teclado. En 360 px, sin desplazamiento horizontal de la página.

## 5. Medición de SC-004

Base **distinta** de la de pruebas, con el esquema de §1. Antes de empezar: `export PERF_DATABASE_URL="$(sed -n 's/^PERF_DATABASE_URL=//p' .env.local)"`. El programa de carga vive fuera del repositorio, en `~/orca/evidence/006-weekday-expenses/performance/`.

1. Crear por la API 24 periodos (2024 y 2025) y 10 000 gastos, con un día de la semana de más de 200 gastos.
2. `DATABASE_URL_NEW="$PERF_DATABASE_URL" pnpm build && DATABASE_URL_NEW="$PERF_DATABASE_URL" pnpm start`.
3. Entrar una vez y dejar cargar la aplicación.
4. Medir 20 veces cada acción, desde la pulsación hasta ver el resultado: abrir la función, pasar de 1 a 24 periodos, abrir el calendario, cambiar de mes, abrir un detalle y "Mostrar más".
5. Pasa si al menos 19 de 20 bajan de 2 s en **cada** acción. Guardar los tiempos y el entorno. La base es local: el informe dice que no mide la red ni el arranque de Neon.

Si falla, seguir D11 de [research.md](./research.md).

## 6. Comandos de comprobación

Ver "Verificación acotada" en [plan.md](./plan.md).
