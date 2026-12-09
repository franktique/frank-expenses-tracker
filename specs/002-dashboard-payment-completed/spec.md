# Feature Specification: Marcar categoría como "pago completado" en el Dashboard

**Feature Branch**: `franktique/feat/dasboard-completed-check`

**Created**: 2026-12-09

**Status**: Draft

**Input**: User description: "Dashboard: checkbox 'pago completado' por categoría que afecta el KPI 'Disponible Efectivo'. Hoy el KPI se calcula como: obligations = Σ (cash_debit_budget > 0 ? cash_debit_budget : cash_amount + debit_amount); balance = totalIncome − obligations. Es decir, si la categoría tiene presupuesto se resta el presupuesto, si no, el valor real gastado. Problema: muchas veces se hacen los pagos de una categoría con presupuesto pero el total pagado queda por debajo del presupuesto, y el usuario sabe que ya se completaron todos los pagos de ese ítem en el periodo. Se quiere agregar en la vista de dashboard un checkbox a la izquierda de cada categoría que permita marcar la categoría como 'pago completado' para el periodo. Al marcarla: (1) la categoría se muestra en verde en el dashboard, igual que cuando el pago se completa totalmente; (2) en el cálculo del KPI 'Disponible Efectivo' se usa el valor total realmente pagado en esa categoría (efectivo + débito) en lugar del valor del presupuesto. Al desmarcarla, se vuelve al comportamiento original."

## Contexto

El KPI **Disponible Efectivo** del Dashboard estima cuánto efectivo queda libre en el periodo:

- **Obligaciones** = suma, por categoría, de: el presupuesto en efectivo/débito si la categoría tiene uno (> 0); si no, lo realmente gastado en efectivo + débito.
- **Disponible Efectivo** = Ingresos totales − Obligaciones.

Cuando una categoría con presupuesto se termina de pagar por **menos** de lo presupuestado (p. ej. presupuesto 500.000, pagado 430.000 y no habrá más pagos), el KPI sigue restando los 500.000, subestimando el efectivo disponible en 70.000. Hoy no hay forma de decirle al sistema "esta categoría ya quedó saldada para este periodo".

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Marcar una categoría como pago completado y ver el KPI corregido (Priority: P1)

Como usuario, en la tabla de categorías del Dashboard marco el checkbox a la izquierda de una categoría cuyos pagos ya terminé en el periodo, aunque haya pagado menos de lo presupuestado. El KPI "Disponible Efectivo" se recalcula de inmediato usando lo realmente pagado en esa categoría (efectivo + débito) en vez de su presupuesto.

**Why this priority**: Es el objetivo central de la funcionalidad: que el KPI refleje el efectivo realmente comprometido.

**Independent Test**: Con una categoría presupuestada en 500.000 y 430.000 pagados en efectivo/débito, marcar el checkbox y verificar que "Disponible Efectivo" aumenta exactamente 70.000 y que "Obligaciones" disminuye 70.000.

**Acceptance Scenarios**:

1. **Given** una categoría con presupuesto efectivo/débito de 500.000 y pagos efectivo/débito de 430.000 sin marcar, **When** el usuario marca su checkbox, **Then** las Obligaciones del KPI usan 430.000 para esa categoría y el Disponible Efectivo sube 70.000.
2. **Given** una categoría marcada como pago completado, **When** el usuario desmarca el checkbox, **Then** el KPI vuelve a usar el presupuesto (500.000) para esa categoría.
3. **Given** una categoría marcada como pago completado, **When** se registra un nuevo gasto en efectivo/débito en esa categoría para el mismo periodo, **Then** el KPI usa el nuevo total pagado (incluyendo ese gasto) sin que el usuario tenga que volver a marcar.
4. **Given** una categoría marcada, **When** el usuario recarga la página o vuelve al Dashboard más tarde (incluso desde otro dispositivo), **Then** la categoría sigue marcada para ese periodo.

---

### User Story 2 - Indicación visual en verde de categoría completada (Priority: P1)

Al marcar una categoría como pago completado, su celda de nombre en la tabla del Dashboard se muestra en verde, igual que una categoría cuyo pago se completó al 100% del presupuesto, para que de un vistazo sepa qué ya está saldado.

**Why this priority**: Sin la señal visual el usuario no puede distinguir qué categorías ya cerró, y es parte explícita del pedido.

**Independent Test**: Marcar una categoría que hoy se ve sin color (pagado por debajo del presupuesto) y verificar que pasa a verde; desmarcar y verificar que recupera su color anterior.

**Acceptance Scenarios**:

1. **Given** una categoría con pagos por debajo del presupuesto (sin color verde), **When** el usuario la marca, **Then** se muestra con el mismo verde usado para categorías completamente pagadas.
2. **Given** una categoría marcada, **When** el usuario la desmarca, **Then** recupera el color que le correspondía según las reglas existentes.

---

### User Story 3 - Marcas independientes por periodo (Priority: P2)

La marca de pago completado aplica sólo al periodo en que se hizo. Al pasar a un nuevo periodo, todas las categorías empiezan sin marcar.

**Why this priority**: Los pagos son mensuales; arrastrar la marca a otro periodo produciría un KPI incorrecto.

**Independent Test**: Marcar una categoría en el periodo A, cambiar a un periodo B y verificar que aparece desmarcada y el KPI de B usa el presupuesto.

**Acceptance Scenarios**:

1. **Given** una categoría marcada en el periodo activo, **When** se activa un periodo distinto, **Then** la categoría aparece desmarcada en ese periodo.
2. **Given** que se vuelve a activar el periodo original, **When** se abre el Dashboard, **Then** la categoría aparece marcada de nuevo.

---

### Edge Cases

- **Categoría sin presupuesto efectivo/débito**: el KPI ya usa lo realmente gastado; marcarla sólo cambia el color a verde, sin variación en el KPI.
- **Categoría marcada con pagos mayores al presupuesto (sobregasto)**: el KPI usa el total pagado (mayor que el presupuesto), reflejando la salida real de efectivo.
- **Categoría marcada sin ningún pago en efectivo/débito**: el KPI usa 0 para esa categoría (el usuario declara que no habrá pagos); se muestra en verde.
- **Categoría presupuestada sólo con tarjeta de crédito**: su presupuesto efectivo/débito es 0, así que el KPI ya usa lo gastado; marcarla sólo afecta el color.
- **Categorías excluidas por el filtro del Dashboard**: el KPI "Disponible Efectivo" ignora filtros; la marca de una categoría excluida sigue afectando el KPI aunque la fila no se vea.
- **Gastos pendientes**: el monto pagado usado para una categoría marcada es el mismo monto efectivo + débito que el KPI ya usa para categorías sin presupuesto (incluye pendientes).
- **Fallo al guardar la marca**: el checkbox vuelve a su estado anterior, el KPI no cambia y se muestra un mensaje de error en español.
- **Clics repetidos rápidos**: el estado final mostrado coincide con el último estado guardado.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: El Dashboard MUST mostrar un checkbox a la izquierda del nombre de cada categoría en la tabla de resumen de categorías.
- **FR-002**: Users MUST poder marcar y desmarcar el checkbox para indicar que los pagos de esa categoría están completos en el periodo mostrado.
- **FR-003**: El sistema MUST guardar la marca por combinación categoría + periodo, de forma persistente (sobrevive a recargas, cierres de sesión y uso desde otros dispositivos).
- **FR-004**: El cálculo de Obligaciones del KPI "Disponible Efectivo" MUST usar, para cada categoría marcada, su total pagado en efectivo + débito del periodo, en lugar de su presupuesto efectivo/débito.
- **FR-005**: Para categorías no marcadas, el cálculo MUST mantenerse exactamente igual al actual (presupuesto efectivo/débito si es > 0; si no, efectivo + débito gastado).
- **FR-006**: El KPI y el detalle "Obligaciones" MUST actualizarse inmediatamente tras marcar o desmarcar, sin recargar la página.
- **FR-007**: Una categoría marcada MUST mostrarse en la tabla con el mismo color verde que se usa para categorías cuyo pago está completo.
- **FR-008**: Al desmarcar, la categoría MUST volver al color que le corresponde según las reglas de color existentes.
- **FR-009**: La marca MUST aplicar sólo al periodo en que se hizo; otros periodos no se ven afectados.
- **FR-010**: La marca MUST afectar únicamente el KPI "Disponible Efectivo"; los demás KPIs, columnas y totales del Dashboard (saldo, restantes, totales por método de pago) MUST permanecer sin cambios.
- **FR-011**: Si guardar la marca falla, el sistema MUST revertir el checkbox a su estado previo y mostrar un mensaje de error en español.
- **FR-012**: El checkbox MUST tener una etiqueta accesible/tooltip en español que explique su efecto (p. ej. "Marcar pago completado").

### Key Entities

- **Marca de pago completado**: indica que el usuario declaró completos los pagos de una categoría en un periodo. Atributos: categoría, periodo, estado (marcada/no marcada), fecha de la última modificación. Como máximo una por categoría y periodo.
- **Categoría** (existente): recibe la marca; su presupuesto efectivo/débito y su total pagado efectivo + débito del periodo alimentan el KPI.
- **Periodo** (existente): ámbito temporal de la marca.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Para una categoría marcada con presupuesto P y pagado efectivo/débito R, el Disponible Efectivo cambia exactamente en (P − R) respecto al valor sin marcar, en el 100% de los casos verificados.
- **SC-002**: El usuario puede marcar o desmarcar una categoría y ver el KPI y el color actualizados en menos de 1 segundo percibido.
- **SC-003**: El 100% de las marcas hechas persisten al recargar la página y al volver al mismo periodo.
- **SC-004**: Con todas las categorías desmarcadas, el valor del KPI es idéntico al que se obtenía antes de esta funcionalidad.
- **SC-005**: El usuario identifica qué categorías están saldadas en el periodo sólo mirando la tabla (verde), sin cálculos manuales.

## Assumptions

- La aplicación tiene un único usuario (login por contraseña), por lo que la marca es global y no por usuario.
- El Dashboard muestra el periodo activo; la marca se asocia a ese periodo.
- "Total pagado" significa la suma de gastos en efectivo + débito de la categoría en el periodo, la misma cifra que el KPI ya usa para categorías sin presupuesto (incluye gastos pendientes).
- El verde de una categoría marcada tiene prioridad sobre los demás colores de estado (rojo/amarillo por sobregasto, blanco sin gastos, morado por pendientes).
- La marca no se borra automáticamente si se agregan o eliminan gastos; el usuario la desmarca manualmente si es necesario.
- No se requiere marcar/desmarcar en bloque ni mostrar la marca fuera del Dashboard (simulaciones, exportes, asistente) en esta versión.
- Los periodos cerrados mantienen sus marcas como parte de sus datos congelados.
