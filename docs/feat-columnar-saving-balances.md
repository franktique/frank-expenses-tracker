# Plan columnar: saldos iniciales de ahorro

**Ruta**: `/simular-columnar` · **Base**: [feat-simulacion-columnar.md](./feat-simulacion-columnar.md)

Cada fila de **Ahorros** tiene un saldo inicial: lo ya ahorrado antes del primer mes del plan. Se edita en el panel plegable «Saldos iniciales de ahorros», que plegado muestra solo la suma. El estado del panel se guarda en `viewState.savingBalancesOpen`.

## Efecto en los totales

La suma de los saldos arranca el Ahorro acumulado y, por tanto, Total disponible + ahorrado. El Neto, el Saldo acumulado y los totales y promedios de las filas de ahorro no cambian.

## Reglas

- Solo las filas de Ahorros lo admiten: `PATCH …/rows/[rowId]` con `initialBalance` responde 400 en las demás.
- El saldo de una fila oculta no suma ni aparece en el panel; se conserva al volver a mostrarla.
- Agregar o eliminar el primer mes no modifica los saldos, igual que el Saldo inicial del plan.
- Duplicar un plan copia los saldos. El Excel agrega una fila por cada saldo distinto de 0.
- No entra en Deshacer/Rehacer, igual que el Saldo inicial del plan.

## Migración

`POST /api/migrate-columnar-saving-balances`, antes de usar el código nuevo; ver `scripts/columnar-saving-balances-migration-README.md`.
