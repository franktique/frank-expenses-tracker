# Feature Specification: Gastos por día de la semana y calendario del mes

**Feature Branch**: `franktique/feature/gastos-x-dia-semana`

**Created**: 2026-12-28

**Status**: Draft

**Input**: User description: "quiero agregar una nueva opción de menú, donde pueda ver los gastos acumulados para cada día de la semana (lunes, martes, etc.) o cambiar a una vista de calendario del mes. En la vista de 7 días (lunes a domingo), quiero ser capaz de agrupar no solo por un periodo, sino por muchos periodos. Mi meta es poder identificar en diferentes temporalidades en qué días de la semana se concentran la mayor cantidad de gastos: al año, por meses o dentro de un mismo mes."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Ver en qué días de la semana se concentra el gasto (Priority: P1)

Como usuario, quiero abrir una opción nueva del menú y ver, de lunes a domingo, cuánto gasté en total cada día de la semana en un periodo, para reconocer qué días gasto más.

**Why this priority**: Es el centro del encargo: sin los siete totales no hay nada que agrupar ni comparar.

**Independent Test**: Con un periodo de gastos conocidos, abrir la opción del menú y comprobar que los siete totales, el porcentaje de cada día y el día de mayor gasto coinciden con el cálculo a mano.

**Acceptance Scenarios**:

1. **Given** la aplicación abierta, **When** el usuario pulsa "Gastos por día" en el menú, **Then** se abre la vista de 7 días con el periodo activo ya seleccionado.
2. **Given** un periodo con gastos en varios días, **When** se muestra la vista de 7 días, **Then** aparecen siempre los siete días en orden de lunes a domingo, cada uno con su total, su porcentaje del total y su número de gastos.
3. **Given** un periodo con gastos, **When** se muestra la vista, **Then** el día con mayor total está destacado y nombrado en texto, no solo con color.
4. **Given** un periodo sin gastos los domingos, **When** se muestra la vista, **Then** el domingo aparece en cero.
5. **Given** la vista de 7 días, **When** el usuario elige un día de la semana, **Then** ve los gastos que forman ese total, con fecha, categoría, descripción y monto, y su suma coincide con el total.

---

### User Story 2 - Agrupar muchos periodos en la vista de 7 días (Priority: P1)

Como usuario, quiero elegir varios periodos a la vez, incluido un año completo, y ver sus gastos sumados por día de la semana, para saber si el patrón se mantiene más allá de un mes.

**Why this priority**: El usuario lo pide de forma expresa y sin ello no se puede responder "al año".

**Independent Test**: Elegir tres periodos conocidos y comprobar que cada día suma los tres; pulsar un año y comprobar que quedan elegidos todos sus periodos.

**Acceptance Scenarios**:

1. **Given** la vista de 7 días, **When** el usuario elige varios periodos, consecutivos o no, **Then** cada día muestra la suma de todos ellos y se indica cuántos y cuáles están incluidos.
2. **Given** periodos de varios años, **When** el usuario elige un año con una sola acción, **Then** quedan elegidos todos los periodos existentes de ese año.
3. **Given** varios periodos elegidos, **When** el usuario cambia de total a promedio, **Then** cada día muestra su total dividido entre las veces que ese día de la semana ocurre en las fechas consideradas, para que un día que cae cinco veces no parezca mayor solo por eso.
4. **Given** varios periodos elegidos, **When** el usuario quita todos, **Then** la vista pide elegir al menos uno y no muestra cifras anteriores.

---

### User Story 3 - Ver los gastos en un calendario del mes (Priority: P1)

Como usuario, quiero cambiar a un calendario del mes con lo gastado cada día, para ver en qué fechas y semanas concretas se concentra el gasto dentro de un mismo mes.

**Why this priority**: Es la segunda vista que el usuario nombra y la que responde "dentro de un mismo mes".

**Independent Test**: Cambiar a calendario en un mes con gastos conocidos y comprobar el monto de cada fecha, el total por columna de día y la navegación a otro mes.

**Acceptance Scenarios**:

1. **Given** la vista de 7 días, **When** el usuario cambia a "Calendario", **Then** ve el mes en semanas de lunes a domingo, con el total gastado en cada fecha.
2. **Given** el calendario, **When** hay fechas con distinto gasto, **Then** la intensidad visual de cada fecha es proporcional a su gasto y el monto se puede leer.
3. **Given** el calendario de un mes, **When** el usuario pasa al mes anterior o siguiente, **Then** el calendario muestra ese mes con sus propios gastos.
4. **Given** el calendario, **When** el usuario elige una fecha, **Then** ve los gastos de esa fecha y su suma coincide con el total mostrado.
5. **Given** el calendario, **When** el usuario mira cada columna, **Then** ve el total del mes para ese día de la semana.

---

### User Story 4 - Comparar el patrón mes a mes (Priority: P2)

Como usuario, quiero ver los periodos elegidos uno junto a otro, cada uno con sus siete días, para saber si el día de mayor gasto cambia entre meses.

**Why this priority**: Responde "por meses". La suma de varios periodos oculta las diferencias entre ellos, pero la función ya es útil sin esta comparación.

**Independent Test**: Con dos periodos cuyo día de mayor gasto es distinto, activar el desglose y comprobar que cada uno muestra sus siete valores y su propio día de mayor gasto.

**Acceptance Scenarios**:

1. **Given** dos o más periodos elegidos, **When** el usuario mira el desglose por periodo, **Then** ve una fila por periodo, en orden cronológico, con sus siete días y su día de mayor gasto destacado.
2. **Given** el desglose, **When** el usuario suma una columna, **Then** el resultado coincide con el total agrupado de ese día.
3. **Given** un solo periodo elegido, **When** se muestra la vista, **Then** no aparece un desglose redundante.

---

### Edge Cases

- **Selección sin gastos**: se muestra un estado vacío claro, sin destacar ningún día.
- **Empate en el mayor total**: se destacan todos los días empatados.
- **Gasto con fecha fuera del mes de su periodo**: en la vista de 7 días cuenta en el periodo al que pertenece y en el día de la semana de su fecha; en el calendario aparece en su fecha real.
- **Mes sin periodo creado**: el calendario se muestra con sus fechas en cero.
- **Periodo en curso**: los días futuros no cuentan como ocurrencias para el promedio.
- **Zona horaria**: un gasto conserva el día de la semana de su fecha registrada, sin importar la zona horaria del dispositivo.
- **Fallo al cargar**: se muestra un mensaje con opción de reintentar y nunca cifras de una selección anterior como si fueran actuales.
- **Cambio rápido de selección**: solo se muestra el resultado de la última selección.
- **Pantalla de teléfono**: los siete días y el calendario se leen sin desplazar la página entera en horizontal.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: El menú principal MUST tener una opción nueva, "Gastos por día", que abre esta función.
- **FR-002**: Los usuarios MUST poder cambiar entre la vista "7 días" y la vista "Calendario" dentro de la misma página.
- **FR-003**: La vista de 7 días MUST mostrar siempre los siete días, de lunes a domingo, con total, porcentaje del total y número de gastos.
- **FR-004**: La vista de 7 días MUST señalar, en texto y visualmente, el día o los días de mayor gasto según la medida elegida.
- **FR-005**: Los usuarios MUST poder elegir uno o muchos periodos, consecutivos o no, y ver sus gastos sumados.
- **FR-006**: Los usuarios MUST poder elegir todos los periodos de un año con una sola acción.
- **FR-007**: Al abrir la función, el sistema MUST elegir el periodo activo del usuario; si no hay, el más reciente.
- **FR-008**: Los usuarios MUST poder alternar entre total acumulado y promedio por ocurrencia del día; el total es la medida inicial.
- **FR-009**: Con dos o más periodos, el sistema MUST ofrecer el desglose de los siete días por periodo.
- **FR-010**: El calendario MUST mostrar un mes en semanas de lunes a domingo, con el total de cada fecha, el total de cada columna y el total del mes.
- **FR-011**: Los usuarios MUST poder pasar al mes anterior y al siguiente en el calendario.
- **FR-012**: Los usuarios MUST poder ver los gastos que forman el total de un día de la semana o de una fecha.
- **FR-013**: El sistema MUST contar solo gastos confirmados; los pendientes no suman.
- **FR-014**: El día de la semana MUST salir de la fecha registrada del gasto.
- **FR-015**: La función MUST ser de solo lectura: no cambia gastos, periodos ni el periodo activo.
- **FR-016**: La función MUST exigir la misma sesión que el resto de la aplicación.
- **FR-017**: La función MUST poder usarse con teclado y lector de pantalla, y ninguna información MUST depender solo del color.

### Key Entities

- **Gasto**: movimiento con fecha, monto, categoría, descripción, periodo y estado confirmado o pendiente. Ya existe.
- **Periodo**: mes y año en que se agrupan los gastos. Ya existe.
- **Resumen por día de la semana**: valor calculado, no guardado: total, número de gastos, ocurrencias y promedio de cada día para una selección de periodos.
- **Resumen por fecha**: valor calculado, no guardado: total y número de gastos de cada fecha de un mes.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: El usuario identifica el día de mayor gasto del periodo activo en menos de 10 segundos desde que abre la opción del menú.
- **SC-002**: El usuario pasa de ver un mes a ver un año completo en 3 acciones o menos.
- **SC-003**: En el 100 % de las selecciones, la suma de los siete días es igual al total de gastos confirmados de los periodos elegidos.
- **SC-004**: Con 24 periodos y 10 000 gastos, el resultado de una selección aparece en menos de 2 segundos.
- **SC-005**: La función se completa en escritorio y en teléfono, sin problemas de accesibilidad graves en una revisión automática.

## Assumptions

- "Gatos" en el mensaje original significa "gastos".
- "Concentrar la mayor cantidad de gastos" se mide por monto; el número de gastos se muestra como dato de apoyo.
- El promedio por ocurrencia no se pidió. Se incluye porque los meses tienen cuatro o cinco repeticiones de cada día y el total solo puede engañar.
- La agrupación de muchos periodos aplica a la vista de 7 días; el calendario muestra un mes a la vez, como se pidió.
- Las transferencias entre fondos se tratan igual que en los totales del panel principal, para que las cifras coincidan.
- Filtrar por categoría, fondo o medio de pago, exportar y configurar alertas quedan fuera de esta entrega.
- Se usan los gastos y periodos existentes; no se guardan datos nuevos.
