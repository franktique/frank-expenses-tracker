# Feature Specification: Plan columnar con Débito/Crédito, precarga desde gastos reales y tirador de relleno

**Feature Branch**: `franktique/feat/cargar-columna-duplicar`

**Created**: 2026-12-17

**Status**: Draft

**Input**: User description: "Plan Columnar: dividir cada mes en Débito/Crédito, cargar gastos reales y arrastrar para rellenar" (descripción completa en el mensaje de origen; resumen fiel abajo).

## Clarifications

### Session 2026-12-17

- Q: ¿Qué filas se dividen en Débito y Crédito? → A: Solo las de Gastos; Ingresos y Ahorros siguen con una sola columna por mes.
- Q: ¿El Neto y el Saldo acumulado restan el total o solo el débito? → A: Solo el débito, como `/simular`; el crédito no reduce el saldo del mes.
- Q: ¿Hace falta un control para ver solo el total por mes? → A: Sí, un interruptor "Débito/Crédito" / "Solo total"; en "Solo total" no se editan las celdas divididas.

## Contexto

El Plan columnar (`/simular-columnar`, feature `specs/001-simulacion-columnar/`) es una grilla de conceptos (filas: Ingresos, Gastos por categoría/subgrupo, Ahorros) por meses consecutivos (columnas). Hoy cada mes guarda un solo valor por fila. Esta feature agrega tres cambios:

1. **Débito / Crédito por mes**: cada mes se muestra como dos subcolumnas (Débito y Crédito) y el total del mes es su suma. Las equivalencias con los datos reales son: Débito = pagos en efectivo (`cash`) + débito (`debit`); Crédito = pagos con tarjeta de crédito (`credit`). En simulaciones, Débito = efectivo − ahorro en efectivo y Crédito = crédito − ahorro en crédito.
2. **Precargar desde los gastos reales de un periodo**: una fuente de precarga nueva, distinta de la actual (que carga el presupuesto), que trae lo efectivamente gastado, separado en Débito y Crédito.
3. **Tirador de relleno**: un cuadradito tipo Excel en la esquina de la celda o selección enfocada que, al arrastrarlo hacia la derecha, duplica los valores en los meses siguientes.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Planear cada mes separando Débito y Crédito (Priority: P1)

Como usuario que planea varios meses, quiero registrar por separado cuánto de cada gasto pagaré con débito/efectivo y cuánto con tarjeta de crédito, y ver el total del mes como la suma, para anticipar cuánto saldrá de mi cuenta y cuánto irá a la tarjeta.

**Why this priority**: Es la base de las otras dos historias (la precarga y el relleno deben respetar las subcolumnas) y cambia el modelo de datos del plan.

**Independent Test**: Abrir un plan existente, comprobar que sus valores anteriores aparecen en Débito, escribir un valor en Crédito de una fila de gasto, ver el total del mes, los totales por subgrupo/sección y el Total anual actualizados, recargar y comprobar que persistió.

**Acceptance Scenarios**:

1. **Given** un plan creado antes de esta feature con valores en sus celdas, **When** el usuario lo abre después de aplicar la migración, **Then** cada valor previo aparece en la subcolumna Débito del mismo mes y fila, Crédito está vacío y todos los totales coinciden con los de antes.
2. **Given** una fila de gasto con Débito 100 000 en enero, **When** el usuario escribe 50 000 en Crédito de enero, **Then** el total de la fila en enero es 150 000 y los totales del subgrupo, de la sección y el Total anual reflejan ambos valores, cada uno en su subcolumna.
3. **Given** valores en Débito y Crédito, **When** el usuario recarga la página, **Then** ambos valores siguen en su subcolumna.
4. **Given** una celda Crédito enfocada, **When** el usuario navega con las flechas, **Then** el foco recorre las subcolumnas en orden (Débito ene → Crédito ene → Débito feb …) y la edición, el deshacer/rehacer y el autoguardado funcionan por subcolumna.
5. **Given** un bloque copiado de Excel de 2 filas × 4 columnas, **When** el usuario lo pega con el foco en Débito de enero, **Then** las 4 columnas se asignan a las 4 subcolumnas visibles consecutivas (Débito ene, Crédito ene, Débito feb, Crédito feb).
6. **Given** una fila de gasto con Débito y Crédito en enero, **When** el usuario usa "Rellenar hacia la derecha" o "Copiar a los meses" o "Incremento %" desde la celda Crédito de enero, **Then** solo cambia la subcolumna Crédito de los meses destino.
7. **Given** un mes con valores en ambas subcolumnas, **When** el usuario usa "Duplicar mes" o "Limpiar mes", **Then** se copian o limpian ambas subcolumnas.
8. **Given** "Comparar con real" activo, **When** el usuario mira un mes, **Then** ve el real en débito y el real en crédito por separado junto a lo simulado de cada subcolumna.
9. **Given** un plan con valores en ambas subcolumnas, **When** el usuario exporta a Excel, **Then** el archivo tiene, por mes, columnas Débito, Crédito y Total con los mismos valores que la pantalla.

---

### User Story 2 - Precargar el plan con lo gastado de verdad en un periodo (Priority: P2)

Como usuario, quiero llenar meses del plan con lo que realmente gasté en un periodo (no con lo que presupuesté), separado en débito y crédito, para partir de mis hábitos reales.

**Why this priority**: Aporta datos reales al plan pero depende de que existan las subcolumnas (US1).

**Independent Test**: Abrir "Precargar", elegir "Gastos reales de un periodo", un periodo con gastos en efectivo, débito y crédito, un rango Desde/Hasta y modo "Reemplazar"; revisar la vista previa y aplicar. Comprobar que cada fila de gasto recibe la suma de efectivo + débito en Débito y la de crédito en Crédito, que los ingresos salen de los ingresos del periodo y que pendientes y transferencias no cuentan.

**Acceptance Scenarios**:

1. **Given** el diálogo de precarga abierto, **When** el usuario despliega el tipo de fuente, **Then** ve "Presupuesto de un periodo" (la opción que antes se llamaba "Periodo real"), "Gastos reales de un periodo" y "Simulación".
2. **Given** un periodo con, para una categoría, gastos de 30 000 en efectivo, 20 000 en débito, 40 000 en crédito, uno pendiente de 10 000 y una transferencia de 5 000, **When** el usuario precarga "Gastos reales de un periodo" en un mes, **Then** la fila recibe Débito 50 000 y Crédito 40 000.
3. **Given** el mismo periodo con ingresos registrados, **When** se precarga, **Then** las filas de ingresos reciben la suma de los ingresos del periodo, igual que con la fuente de presupuesto.
4. **Given** una categoría con gastos reales que no tiene fila en el plan, **When** se precarga, **Then** la vista previa anuncia la fila nueva y al aplicar se crea, igual que con las otras fuentes.
5. **Given** modo "Solo vacías", **When** se precarga sobre un mes donde Débito ya tiene valor y Crédito está vacío, **Then** Débito no cambia y Crédito recibe el valor real.
6. **Given** una precarga aplicada, **When** el usuario deshace, **Then** se restauran los valores anteriores en un solo paso.

---

### User Story 3 - Arrastrar para duplicar valores a los meses siguientes (Priority: P2)

Como usuario, quiero arrastrar un tirador desde la esquina de una celda, de un rango o de un mes completo hacia la derecha para copiar esos valores a todos los meses hasta donde suelte, como en Excel.

**Why this priority**: Acelera mucho la edición de horizontes largos, pero las acciones del menú ya cubren el caso sin arrastre.

**Independent Test**: Enfocar una celda Débito con valor, arrastrar el tirador hasta el cuarto mes siguiente, ver el resaltado y el tooltip "Hasta: <mes>", soltar y comprobar que los cuatro meses tienen el valor solo en Débito; deshacer una vez y comprobar que todos vuelven a su valor; recargar y comprobar que lo aplicado persistió.

**Acceptance Scenarios**:

1. **Given** una celda enfocada, **When** el usuario mira la grilla, **Then** ve un cuadradito en la esquina inferior derecha de la celda (o de la selección).
2. **Given** el foco en Crédito de enero con 80 000, **When** el usuario arrastra el tirador hasta abril, **Then** durante el arrastre se resaltan Crédito de feb–abr y un tooltip dice "Hasta: abr <año>", y al soltar Crédito de feb, mar y abr vale 80 000 y Débito de esos meses no cambia.
3. **Given** un rango de 3 filas seleccionado en Débito de enero, **When** el usuario arrastra hasta marzo, **Then** las 3 filas reciben su propio valor de enero en Débito de feb y mar.
4. **Given** el mes de enero seleccionado desde su encabezado, **When** el usuario arrastra hasta junio, **Then** todas las filas visibles editables copian Débito y Crédito de enero a feb–jun.
5. **Given** un rango que incluye filas ocultas, colapsadas o de totales, **When** se rellena, **Then** esas filas no se modifican.
6. **Given** un arrastre en curso, **When** el usuario pulsa Escape, **Then** el arrastre se cancela, el resaltado desaparece y ningún valor cambia.
7. **Given** un relleno por arrastre que cambió 20 celdas, **When** el usuario deshace una vez, **Then** las 20 celdas vuelven a su valor anterior; y el relleno se guarda con el autoguardado de siempre.
8. **Given** una celda enfocada, **When** el usuario pulsa Ctrl+Shift+→, **Then** se rellena hasta el último mes del plan con la misma regla que el arrastre, y el atajo está documentado en la ayuda de atajos.

---

### Edge Cases

- Celdas en 0: en Débito o Crédito, 0 equivale a celda vacía (almacenamiento disperso); el total del mes es la suma aunque una subcolumna esté vacía.
- Pegado de un bloque más ancho que las subcolumnas restantes: las columnas que caen fuera del último mes se descartan, igual que hoy.
- Pegado con columnas de subcolumnas ocultas: el bloque se mapea solo a subcolumnas visibles.
- Arrastrar hacia la izquierda o soltar sobre el mismo mes de origen: no hace nada y no crea paso de deshacer.
- Arrastrar más allá del último mes visible: el destino se limita al último mes del plan.
- Arrastrar sobre una fila de totales o de saldo como origen: no muestra tirador (esas celdas no son editables).
- Precarga "Gastos reales" de un periodo sin gastos: la vista previa indica que no hay valores que aplicar.
- Gastos con método de pago desconocido o vacío: se tratan como Débito (ver Assumptions).
- Planes guardados antes de la feature y abiertos en otra pestaña durante la migración: el aviso de conflicto existente pide recargar.
- Dispositivos táctiles / móvil (< 768 px): sin tirador de arrastre, igual que no hay selección de rangos ni pegado de bloques; las acciones del menú de fila siguen disponibles.

## Requirements *(mandatory)*

### Functional Requirements

**Débito / Crédito**

- **FR-001**: El sistema MUST guardar el monto de cada celda del plan por fila, mes y tipo de pago (`debit` o `credit`).
- **FR-002**: La migración MUST asignar a Débito todas las celdas existentes sin cambiar su monto, y MUST poder ejecutarse varias veces sin efecto adicional; MUST existir un script de reversión.
- **FR-003**: Cada mes de las filas que se dividan MUST mostrarse como dos subcolumnas, "Débito" y "Crédito", y el total del mes MUST ser la suma de ambas. Solo se dividen las filas de **Gastos**; las filas de Ingresos y Ahorros siguen con un único valor por mes (que se guarda como Débito).
- **FR-004**: Los totales por subgrupo y sección y el Total anual MUST calcularse por subcolumna y en total.
- **FR-005**: El Neto y el Saldo acumulado del mes MUST restar solo el gasto en **Débito**, como en `/simular`: el gasto en Crédito no reduce el saldo del mes. El total de gastos del mes (débito + crédito) se sigue mostrando como total de la sección.
- **FR-006**: La barra de herramientas MUST ofrecer un interruptor entre "Débito/Crédito" y "Solo total". En "Solo total" cada mes muestra una sola columna con el total y las celdas de gastos divididas no se editan (las filas de Ingresos y Ahorros siguen editables); el pegado, el relleno y la navegación usan solo las columnas visibles.
- **FR-007**: La edición, la navegación por teclado, el deshacer/rehacer y el autoguardado MUST operar por subcolumna.
- **FR-008**: El pegado desde Excel MUST mapear las columnas del bloque a las subcolumnas visibles consecutivas desde la celda enfocada.
- **FR-009**: Las acciones por fila (Rellenar hacia la derecha, Copiar a los meses, Incremento %) MUST operar solo sobre la subcolumna de la celda de origen; las acciones de mes completo (Duplicar mes, Limpiar mes) MUST operar sobre ambas.
- **FR-010**: "Comparar con real" MUST mostrar el presupuesto real y el gasto real de débito (efectivo + débito) y de crédito por separado.
- **FR-011**: La exportación a Excel MUST incluir, por mes, Débito, Crédito y el total, con los mismos valores que la pantalla.
- **FR-012**: La precarga desde una simulación MUST llevar efectivo − ahorro en efectivo a Débito y crédito − ahorro en crédito a Crédito; la precarga desde el presupuesto de un periodo MUST llevar los presupuestos `cash` + `debit` a Débito y `credit` a Crédito.

**Precarga desde gastos reales**

- **FR-013**: El diálogo de precarga MUST ofrecer una fuente "Gastos reales de un periodo" y la fuente actual MUST llamarse "Presupuesto de un periodo".
- **FR-014**: La fuente "Gastos reales de un periodo" MUST usar el mismo criterio de gasto real que "Comparar con real" (todos los métodos de pago, excluyendo pendientes y transferencias), compartiendo una sola definición de ese criterio.
- **FR-015**: Esa fuente MUST devolver, por categoría, el gasto en Débito (efectivo + débito) y en Crédito por separado, y los ingresos del periodo como hoy.
- **FR-016**: Desde/Hasta, el modo (Reemplazar / Solo vacías), la vista previa, la creación de filas nuevas y el deshacer en un paso MUST funcionar igual que con las otras fuentes, aplicándose por subcolumna.

**Tirador de relleno**

- **FR-017**: La celda enfocada o la selección editable MUST mostrar un tirador en su esquina inferior derecha (en escritorio).
- **FR-018**: Arrastrar el tirador hacia la derecha MUST copiar los valores de origen a cada mes desde el siguiente al origen hasta el mes donde se suelte, inclusive.
- **FR-019**: Durante el arrastre MUST resaltarse el rango destino y mostrarse un tooltip con el mes final con el formato "Hasta: <mes abreviado> <año>" (p. ej. "Hasta: mar 2028").
- **FR-020**: El origen puede ser una celda, un rango de filas en una subcolumna o un mes completo seleccionado desde su encabezado. Si el origen es una subcolumna, MUST rellenarse solo esa subcolumna; si es un mes completo, MUST rellenarse ambas subcolumnas de todas las filas visibles.
- **FR-021**: El relleno MUST saltar filas ocultas, colapsadas y de totales/saldo, con la misma regla que el pegado.
- **FR-022**: Todo el relleno MUST ser un solo paso de deshacer y MUST guardarse con el autoguardado existente.
- **FR-023**: Escape durante el arrastre MUST cancelarlo sin cambiar valores.
- **FR-024**: MUST existir una alternativa de teclado (Ctrl+Shift+→ rellena hasta el último mes del plan) con la misma regla, documentada en la ayuda de atajos de la grilla y en el documento de diseño.
- **FR-025**: El arrastre MUST funcionar con eventos de puntero nativos, sin dependencias nuevas.

### Key Entities

- **Celda del plan**: monto de una fila en un mes para un tipo de pago (Débito o Crédito). Vacía = 0.
- **Tipo de pago (subcolumna)**: Débito (efectivo + débito de los datos reales) o Crédito (tarjeta de crédito).
- **Fuente de precarga**: Simulación, Presupuesto de un periodo o Gastos reales de un periodo; cada una entrega, por concepto, montos de Débito y Crédito (y de ingresos).
- **Origen de relleno**: celda, rango de filas en una subcolumna, o mes completo; define qué filas y subcolumnas se copian.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: El 100 % de los planes existentes conserva sus valores (en Débito) y sus totales idénticos tras la migración.
- **SC-002**: El usuario puede repartir un gasto entre Débito y Crédito y ver el total del mes actualizado en menos de 1 segundo tras confirmar la celda.
- **SC-003**: Precargar un mes con los gastos reales de un periodo toma menos de 30 segundos de principio a fin y los montos coinciden al peso con la suma de gastos reales no pendientes y no transferencias, separados por método de pago.
- **SC-004**: Copiar un valor a 12 meses toma un solo gesto de arrastre (o un atajo) y se revierte con un solo deshacer.
- **SC-005**: Todos los cambios (división, precarga, relleno) persisten tras recargar la página.
- **SC-006**: La grilla de 60 meses × 80 filas, ahora con dos subcolumnas por mes, sigue respondiendo a una edición en menos de 200 ms (mismo umbral que la feature original).

## Assumptions

- Débito agrupa `cash` y `debit`; Crédito es `credit`. Un método de pago vacío o desconocido se trata como Débito.
- "Comparar con real" y "Gastos reales de un periodo" comparten el criterio de gasto real ya existente (todos los métodos, sin pendientes ni transferencias); la diferencia con el dashboard por categoría ya está documentada.
- En móvil (< 768 px) no hay tirador de arrastre, coherente con la ausencia de selección de rangos y pegado de bloques en móvil; la alternativa son las acciones del menú de fila.
- El formato del mes en el tooltip usa la misma abreviatura en español que los encabezados de la grilla.
- La pila de deshacer sigue siendo de 20 pasos por instancia.
- No se agregan dependencias; el diseño se documenta en `docs/feat-columnar-debit-credit-fill.md`.
- Se respetan las reglas del repo: identificadores en inglés, textos de UI en español, acceso a datos por el cliente compartido con el patrón sentinel para condiciones opcionales, y pruebas por capa según la constitución.
