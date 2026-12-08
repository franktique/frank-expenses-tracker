# Quickstart: validar el Plan columnar

Guía de validación de punta a punta. Para los detalles de endpoints y selectores, ver `contracts/api.md` y `contracts/ui.md`; para el esquema, `data-model.md`.

## Prerrequisitos

```bash
pnpm install
pnpm dev                                                    # http://localhost:3000 (contraseña: 123)
curl -X POST http://localhost:3000/api/migrate-columnar-plans  # idempotente; se puede repetir
```

La BD debe tener categorías, al menos una simulación con subgrupos e ingresos, y un periodo real (p. ej. el activo) con presupuestos, gastos e ingresos.

## Verificación automática

```bash
pnpm test lib/columnar-plan        # motor de cálculo, meses, parseo de pegado, incremento, mapeo de precarga, deshacer, nombres, export-model
pnpm test components/columnar-plan # grilla: negativos/primer negativo, teclado, pegado, colapso
pnpm test app/api/columnar-plans   # validación Zod y armado de las sentencias
pnpm test hooks/__tests__/use-columnar-autosave.test.ts   # cola, reintentos, conflict
pnpm test lib/__tests__/excel-export-columnar.test.ts     # libro de una hoja, formato y nombre de archivo
pnpm lint && npx tsc --noEmit      # obligatorios (pnpm build no tipa)
```

Casos que deben estar cubiertos (research R1, R6, R7, R8, R11):

- `months`: `{year:2027, month:0}` ↔ `monthKey 24324` ↔ `"2027-01"` ↔ "ene 2027"; dic → ene con cambio de año.
- `paste-parse`: la tabla completa de R6 en `parsePastedAmount`, que también usa la celda al escribir (`"1.500"`=1500, `"1,500"`=1,5, `"1.250.000,50"`, inválidos y vacíos).
- `calculations`: el escenario de US1 (neto 3.000.000/mes; saldo acumulado de dic = 36.000.000); saldo inicial 2.000.000 con neto −500.000 → 1.500.000; las filas ocultas no suman; precisión con 200 filas × 120 meses en 999.999.999.999; en las filas de saldo, Total anual y Total = valor al cierre y Promedio = `null`, también con años parciales (nov 2027–feb 2028); Promedio de un Neto negativo redondeado alejándose de cero.
- `increase`: +5% simple → 1.575.000 (sobre 1.500.000); +5% con "Repetir cada 12 meses" desde jul 2027 → 1.050.000 / 1.102.500; −100% → 0; redondeo de la mitad hacia arriba.
- `undo-stack`: tope de 20; poda de filas y meses eliminados.

## Escenarios manuales

### 1. Crear y proyectar (US1, SC-004)
1. Sidebar → **Plan columnar** (debajo de "Simular"). Sin planes se ve el estado vacío y el botón **Crear plan**.
2. Crea "Proyección 2027", inicio ene 2027, 12 meses. **Esperado**: las columnas ene–dic 2027 + "Total 2027", Gastos con todas las categorías en orden alfabético y las filas "Ingreso principal" y "Ahorro".
3. Ingreso 10.000.000, un gasto de 6.000.000 y un ahorro de 1.000.000 en ene, con **Rellenar hacia la derecha** en cada fila. **Esperado**: Neto 3.000.000 en cada mes, Saldo acumulado de dic = 36.000.000, Ahorro acumulado de dic = 12.000.000, Total disponible + ahorrado de dic = 48.000.000.
4. Recarga la página. **Esperado**: los mismos valores (SC-005).

### 2. Saldo negativo (SC-007, FR-017)
1. Con los datos del escenario 1 y Saldo inicial 0, sube el gasto de mar a 20.000.000 (Neto mar = −11.000.000; Saldo acumulado feb = 6.000.000 → mar = −5.000.000; abr = −2.000.000; may = 1.000.000).
2. **Esperado**: las celdas de Saldo acumulado < 0 tienen `data-negative="true"` y estilo rojo; solo la de mar tiene `data-first-negative="true"` con icono; el chip `first-negative-indicator` dice "Saldo negativo desde mar 2027". Al hacer clic en el chip la grilla se desplaza a mar. Colapsa 2027: el indicador sigue visible en "Total 2027".

### 3. Edición tipo hoja (US2)
1. Tab, Enter y flechas mueven la selección; Esc cancela; escribir `1.500.000` guarda 1500000; un valor `-5` ("No se permiten valores negativos") o `1,234` ("Máximo 2 decimales") muestra un error en línea y conserva el valor anterior.
2. Agrega un año (24 meses). Pon el arriendo en 1.500.000 → Rellenar → +5% desde ene 2028. **Esperado**: 1.575.000 en ene–dic 2028.
3. Copia desde una hoja externa un bloque de 3×4 que incluya `1.500`, `1,500`, una celda vacía y `abc`, con una fila oculta en el medio. Pega. **Esperado**: "N celdas pegadas, M omitidas" + aviso de filas saltadas; `1.500` → 1500 y `1,500` → 1,5; la vacía no cambió.
4. Ctrl/Cmd+Z deshace el pegado completo en un paso; Ctrl/Cmd+Shift+Z lo rehace. El indicador pasa por "Guardando…" → "Guardado".

### 4. Navegación larga (US3, SC-002, SC-003)
1. Agrega meses hasta 60 y asegúrate de tener ~80 filas (crea ingresos y ahorros si faltan).
2. Desplázate a la columna 50 y al final: el concepto, el encabezado y los totales siguen visibles.
3. React DevTools Profiler: editar una celda, confirmar y re-renderizar los totales debe tardar **< 200 ms**. Si no se cumple, aplica la contingencia de virtualización (research R9).
4. Colapsa Gastos y 2027, y recarga: el colapso se conserva.
5. Intenta superar 120 meses: aparece "Un plan admite como máximo 120 meses."

### 5. Conceptos (US4)
"Prima" con valores solo en jun y dic; " salario " en Ingresos → error de nombre duplicado en el campo; "Salario" en Ahorros → se permite. Crea el subgrupo "Hogar" con 4 categorías: su subtotal es correcto. Oculta 3 categorías: no suman.

### 6. Precarga (US5, SC-006)
1. **Precargar…** → Simulación X → 12 meses → vista previa (filas nuevas marcadas, "(oculta)" donde aplique) → **Aplicar**: 3 acciones.
2. **Esperado**: Gastos de cada mes = Σ(efectivo + crédito − ahorro_efectivo − ahorro_crédito) de la simulación; Ingresos = total de la simulación; Ahorros sin cambios.
3. Repite con un **periodo real**, modo "Solo celdas vacías": solo se llenan las celdas en 0.

### 7. Comparar con real (US6, R1)
Crea un plan que incluya el mes del periodo activo. Activa **Comparar con real**. **Esperado**: el presupuesto real y el gasto real (sin pendientes ni transferencias) aparecen en el **mismo** mes calendario. Confírmalo contra el dashboard del periodo con una categoría **sin** transferencias entre fondos: el gasto real debe coincidir exactamente. Un desfase de un mes indica un error de conversión 0–11/1–12. Luego, con una categoría **con** transferencias, la diferencia frente al dashboard debe ser exactamente el monto de esas transferencias (FR-027), y el tooltip debe decir "Excluye pendientes y transferencias entre fondos". Los meses sin periodo muestran solo el simulado.

### 8. Gestión y exportación (US7, SC-004)
Duplica el plan → "Proyección 2027 (copia)"; cambia una celda en la copia y verifica que el original no cambió. **Exportar Excel**: archivo `<plan>-<primer mes>_<último mes>.xlsx` (p. ej. `Proyección 2027-2027-01_2028-12.xlsx` para un plan ene 2027–dic 2028) de una hoja, con todas las filas no ocultas expandidas, Saldo inicial (valor solo en la columna del primer mes), subtotales, Total <año>, Total, Promedio y filas finales. Los valores son numéricos con formato `"$"#,##0` y coinciden con la pantalla.

### 9. Concurrencia (R5)
Abre el mismo plan en dos pestañas de la app (o en split-view). Edita en A. **Esperado**: B muestra el `conflict-banner`; **Recargar** trae el valor de A y vacía la pila de deshacer de B. Simula un fallo de red (DevTools offline), edita y verás `data-pending` y "Error al guardar, reintentando…"; al volver online se guarda solo.
