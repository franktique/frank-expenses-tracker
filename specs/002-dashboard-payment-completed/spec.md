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

## Clarifications

### Session 2026-12-09

- Q: ¿Qué color gana cuando una categoría marcada tiene gastos pendientes (morado) o sobregasto (rojo/amarillo)? → A: El verde de la marca gana sobre todos los colores, incluido el morado; si la categoría marcada tiene gastos pendientes (`pending_amount > 0`), se muestra además un indicador secundario pequeño (ícono con tooltip en español) para no ocultarlos.
- Q: ¿El "total pagado" de una categoría marcada incluye gastos pendientes? → A: Sí; se usa efectivo + débito tal como ya lo calcula el Dashboard (incluye pendientes), la misma cifra de la rama "sin presupuesto" de la fórmula actual.
- Q: ¿El checkbox aparece en todas las categorías o sólo en las que tienen presupuesto efectivo/débito > 0? → A: En todas las categorías de la tabla; en las que no tienen presupuesto efectivo/débito sólo cambia el color (el KPI no varía).
- Q: ¿Qué pasa con las marcas al eliminar una categoría o un periodo, y se pueden editar marcas de periodos no activos? → A: La marca existe como registro único por (categoría, periodo); si existe, la categoría está marcada, y al desmarcar se elimina. Se borra en cascada al eliminar la categoría o el periodo. Sólo se puede marcar o desmarcar en el periodo activo, y el servidor rechaza los cambios sobre otros periodos. Las marcas de periodos no activos se conservan y reaparecen al reactivarlos.
- Q: ¿El guardado de la marca es optimista o espera al servidor? → A: Es optimista: la UI y el KPI cambian al instante y se revierten con un mensaje de error en español si falla. La petición envía el estado deseado (marcar/desmarcar), no un "alternar", así que repetirla da el mismo resultado. En clics rápidos gana la última acción: se ignoran las respuestas viejas de la misma categoría.
- Q: ¿El filtro "sólo categorías sin pagos" debe mostrar una categoría marcada que no tiene gastos? → A: No; el filtro oculta las categorías marcadas, porque el usuario ya las declaró saldadas. Las no marcadas siguen filtrándose como hoy (sin gastos).
- Q: ¿Cómo se refleja el ajuste en el texto del KPI "Disponible Efectivo"? → A: La línea "Obligaciones: X" muestra el valor ya ajustado, sin texto adicional, y el tooltip de la tarjeta se actualiza para explicar que las categorías marcadas como pago completado usan lo realmente pagado en vez del presupuesto.
- Q: Si el Dashboard está abierto en dos pestañas o paneles a la vez (vista dividida), ¿una marca hecha en uno debe verse al instante en el otro? → A: No se exige sincronización en vivo; la otra instancia muestra la marca al recargar o volver a abrir el Dashboard. Como cada petición envía el estado deseado, una instancia desactualizada no corrompe la marca (gana la última acción guardada).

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
- **Categoría marcada sin ningún pago en efectivo/débito**: el KPI usa 0 para esa categoría (el usuario declara que no habrá pagos); se muestra en verde. Debe cubrirse con una prueba.
- **Categoría presupuestada sólo con tarjeta de crédito**: su presupuesto efectivo/débito es 0, así que el KPI ya usa lo gastado; marcarla sólo afecta el color.
- **Categorías excluidas por el filtro del Dashboard**: el KPI "Disponible Efectivo" ignora filtros; la marca de una categoría excluida sigue afectando el KPI aunque la fila no se vea.
- **Gastos pendientes**: el monto pagado usado para una categoría marcada es el mismo monto efectivo + débito que el KPI ya usa para categorías sin presupuesto (incluye pendientes).
- **Categoría marcada con gastos pendientes o sobregasto**: se muestra en verde (la marca tiene prioridad sobre morado/rojo/amarillo); si tiene pendientes, aparece además un indicador secundario con tooltip en español.
- **Intento de marcar en un periodo que no es el activo** (p. ej. petición con un periodo obsoleto): el servidor lo rechaza, el checkbox se revierte y se muestra un error en español.
- **Eliminación de categoría o periodo**: sus marcas se eliminan con ellos.
- **Fallo al guardar la marca**: el checkbox vuelve al último estado confirmado por el servidor (en un clic aislado, su estado anterior), el KPI se recalcula con ese estado y se muestra un mensaje de error en español.
- **Filtro "sólo categorías sin pagos" activo**: las categorías marcadas se ocultan aunque no tengan gastos; al desmarcarlas vuelven a aparecer si siguen sin gastos.
- **Dashboard abierto en dos pestañas o paneles**: una marca hecha en una instancia no se propaga en vivo a la otra; aparece al recargar. Si la instancia desactualizada envía otro cambio, prevalece el último guardado.
- **Clics repetidos rápidos**: gana la última acción del usuario; las respuestas tardías de peticiones anteriores de la misma categoría se ignoran y no revierten el estado mostrado.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: El Dashboard MUST mostrar un checkbox a la izquierda del nombre de cada categoría en la tabla de resumen de categorías, en todas las categorías, tengan o no presupuesto efectivo/débito.
- **FR-002**: Users MUST poder marcar y desmarcar el checkbox para indicar que los pagos de esa categoría están completos en el periodo mostrado.
- **FR-003**: El sistema MUST guardar la marca por combinación categoría + periodo, de forma persistente (sobrevive a recargas, cierres de sesión y uso desde otros dispositivos). Si existe el registro, la categoría está marcada, y desmarcar lo elimina. Las marcas MUST eliminarse en cascada al borrar la categoría o el periodo.
- **FR-004**: El cálculo de Obligaciones del KPI "Disponible Efectivo" MUST usar, para cada categoría marcada, su total pagado en efectivo + débito del periodo (incluidos gastos pendientes, la misma cifra que ya usa el Dashboard), en lugar de su presupuesto efectivo/débito.
- **FR-005**: Para categorías no marcadas, el cálculo MUST mantenerse exactamente igual al actual (presupuesto efectivo/débito si es > 0; si no, efectivo + débito gastado).
- **FR-006**: El KPI y el detalle "Obligaciones" MUST actualizarse inmediatamente tras marcar o desmarcar, sin recargar la página.
- **FR-007**: Una categoría marcada MUST mostrarse en la tabla con el mismo color verde que se usa para categorías cuyo pago está completo. Este verde tiene prioridad sobre todos los demás colores de estado: morado (pendientes), blanco (sin gastos), rojo y amarillo (sobregasto).
- **FR-007a**: Si una categoría marcada tiene gastos pendientes, la celda MUST mostrar además un indicador secundario (ícono con tooltip en español) que avise de los pendientes.
- **FR-008**: Al desmarcar, la categoría MUST volver al color que le corresponde según las reglas de color existentes.
- **FR-009**: La marca MUST aplicar sólo al periodo en que se hizo; otros periodos no se ven afectados.
- **FR-009a**: Sólo se MUST permitir marcar o desmarcar en el periodo activo. El servidor MUST rechazar los cambios sobre cualquier otro periodo. Las marcas de periodos no activos se conservan sin cambios.
- **FR-010**: Entre los valores numéricos, la marca MUST afectar únicamente el KPI "Disponible Efectivo"; los demás KPIs, columnas y totales del Dashboard (saldo, restantes, totales por método de pago) MUST permanecer sin cambios. Sus otros efectos son sólo visuales y de filtrado (FR-007, FR-007a, FR-011b).
- **FR-011**: El guardado MUST ser optimista: checkbox, color y KPI cambian al instante. Si guardar falla, el sistema MUST revertir el checkbox al último estado confirmado por el servidor (en un clic aislado, su estado previo) y mostrar un mensaje de error en español.
- **FR-011a**: Cada petición MUST enviar el estado deseado (marcada/no marcada), no un "alternar", para que repetirla dé el mismo resultado. Ante clics rápidos, MUST prevalecer la última acción del usuario y se MUST ignorar las respuestas tardías de peticiones anteriores de la misma categoría.
- **FR-011b**: El filtro del Dashboard "sólo categorías sin pagos" MUST excluir las categorías marcadas, además de las que tienen gastos.
- **FR-011c**: La línea "Obligaciones" del KPI MUST mostrar el valor ya ajustado por las marcas, y el tooltip de la tarjeta "Disponible Efectivo" MUST explicar en español que las categorías marcadas como pago completado usan lo realmente pagado (efectivo + débito) en lugar de su presupuesto.
- **FR-012**: El checkbox MUST tener una etiqueta accesible/tooltip en español que explique su efecto (p. ej. "Marcar pago completado").

### Key Entities

- **Marca de pago completado**: indica que el usuario declaró completos los pagos de una categoría en un periodo. Atributos: categoría, periodo, fecha de la última modificación. Si existe el registro, la categoría está marcada; si no, está desmarcada. Hay como máximo uno por categoría y periodo, y se elimina en cascada con su categoría o su periodo.
- **Categoría** (existente): recibe la marca; su presupuesto efectivo/débito y su total pagado efectivo + débito del periodo alimentan el KPI.
- **Periodo** (existente): ámbito temporal de la marca.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Para una categoría marcada con presupuesto efectivo/débito P > 0 y pagado efectivo/débito R (incluidos pendientes), el Disponible Efectivo cambia exactamente en (P − R) respecto al valor sin marcar, en el 100% de los casos verificados (si P = 0, el KPI no cambia).
- **SC-002**: El usuario puede marcar o desmarcar una categoría y ver el KPI y el color actualizados en menos de 1 segundo percibido.
- **SC-003**: El 100% de las marcas hechas persisten al recargar la página y al volver al mismo periodo.
- **SC-004**: Con todas las categorías desmarcadas, el valor del KPI es idéntico al que se obtenía antes de esta funcionalidad.
- **SC-005**: El usuario identifica qué categorías están saldadas en el periodo sólo mirando la tabla (verde), sin cálculos manuales.

## Assumptions

- La aplicación tiene un único usuario (login por contraseña), por lo que la marca es global y no por usuario.
- El Dashboard muestra el periodo activo; la marca se asocia a ese periodo.
- "Total pagado" significa la suma de gastos en efectivo + débito de la categoría en el periodo, la misma cifra que el KPI ya usa para categorías sin presupuesto (incluye gastos pendientes).
- La marca no se borra automáticamente si se agregan o eliminan gastos; el usuario la desmarca manualmente si es necesario.
- No se requiere marcar/desmarcar en bloque ni mostrar la marca fuera del Dashboard (simulaciones, exportes, asistente) en esta versión.
- Los periodos no activos mantienen sus marcas sin cambios (sólo el periodo activo es editable, ver FR-009a).
- El filtro por fondo de la ruta del Dashboard hoy no se usa en esta vista; si se activara, el total pagado de las categorías marcadas quedaría filtrado por fondo (fuera de alcance en esta versión).
