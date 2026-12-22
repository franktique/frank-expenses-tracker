# Plan columnar: retiros de ahorro

**Ruta**: `/simular-columnar` · **Base**: [feat-simulacion-columnar.md](./feat-simulacion-columnar.md)

Un monto **negativo** en una fila de **Ahorros** es un retiro: `500.000` aparta y `-500.000` saca.

## Efecto en los totales

Las fórmulas no cambian (`neto = ingresos − gastos débito − ahorros`). Con un retiro de 500.000, el Neto y el Saldo acumulado suben 500.000, el Ahorro acumulado baja 500.000 y Total disponible + ahorrado queda igual.

El Ahorro acumulado se pinta en rojo (`data-negative`) cuando se retira más de lo apartado.

## Reglas

- Solo las filas de Ahorros admiten negativos (`allowsNegative` en `lib/columnar-plan/cell-key.ts`). La grilla rechaza los demás; `PUT …/cells` los descarta y los cuenta en `skipped`.
- Se escriben o pegan como `-500.000` o `(500.000)`. El tirador, copiar a meses y duplicar mes conservan el signo.
- Incremento % conserva el signo y redondea la mitad alejándose de cero.

## Migración

`POST /api/migrate-columnar-saving-withdrawals`; ver `scripts/columnar-saving-withdrawals-migration-README.md`.

## Limitación

El Ahorro acumulado empieza en 0. Los ahorros anteriores al plan se registran sumándolos al Saldo inicial y apartándolos en el primer mes.
