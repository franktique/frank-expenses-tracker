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
- Q: En modo Débito/Crédito, ¿cómo se muestran, navegan y exportan las filas no divididas (Ingresos y Ahorros)? → A: Una sola celda editable (guardada como Débito) que ocupa el ancho de las dos subcolumnas del mes. La grilla sigue siendo rectangular: cada mes tiene dos posiciones en todas las filas y en las filas no divididas ambas posiciones apuntan a la misma celda. ←/→ salta al mes vecino, ↑/↓ conserva la subcolumna al entrar en una fila de Gastos. Al pegar, el valor que cae en la posición de Crédito de una fila no dividida se descarta y cuenta como omitido. En la exportación a Excel el valor va en la columna Total del mes y Débito/Crédito quedan vacías.
- Q: ¿"Comparar con real" divide también el presupuesto real por tipo de pago? → A: Sí. Por subcolumna se muestran presupuesto real y gasto real (Crédito = `credit`; Débito = cualquier otro método, incluidos vacíos o desconocidos). Diferencia = simulado de la subcolumna − presupuesto real de esa subcolumna. En "Solo total" se muestran los totales (débito + crédito).
- Q: Si el rango de relleno cruza años colapsados, ¿se rellenan esos meses? → A: Sí. Colapsar un año es solo visual: el relleno se define por rango de meses del plan y las filas siguen la regla del pegado. Soltar sobre la columna de total de un año fija como destino el último mes de ese año que exista en el plan. El aviso de resultado indica cuántas celdas cambiaron en años colapsados.
- Q: Si la celda origen del relleno está vacía (0), ¿se limpian los destinos? → A: Sí, se copia el 0, como en Excel y en "Rellenar hacia la derecha". Solo cuentan las celdas que cambian; si ninguna cambia, no se crea paso de deshacer ni se dispara el autoguardado.
- Q: Si la selección abarca varias columnas (p. ej. Crédito ene → Débito feb, o ene–feb), ¿qué rellena el tirador? → A: Por cada fila y subcolumna, el origen es la celda seleccionada más a la derecha de esa subcolumna; los destinos son los meses posteriores al último mes de la selección. No se repite un patrón de varios meses como en Excel. En el ejemplo Crédito ene → Débito feb, Crédito toma su valor de ene y Débito el de feb. Las filas no divididas copian su único valor.
- Q: ¿El interruptor "Débito/Crédito" / "Solo total" se guarda con la vista del plan o solo en el navegador? → A: Con la vista del plan, igual que los años colapsados y "Comparar con real": se guarda en el servidor y se restaura al abrir el plan en cualquier pestaña o dispositivo. Si el plan no tiene valor guardado, abre en "Débito/Crédito". Cambiarlo no es un paso de deshacer ni modifica los montos. Con dos pestañas abiertas, queda el último valor guardado.
- Q: En "Solo total", ¿qué pasa al pegar, escribir o pulsar Supr sobre la celda total de una fila de Gastos? → A: No cambia nada. La celda se puede enfocar y recorrer con el teclado, pero es de solo lectura: al escribir o pulsar Supr no pasa nada, y el tooltip dice "Cambia a Débito/Crédito para editar". Al pegar, cada mes ocupa una sola posición; el valor que cae en el total de una fila de Gastos se descarta y cuenta como omitido en el aviso.
- Q: En "Solo total", ¿qué hacen las acciones por fila y el tirador cuando el origen es la celda total de una fila de Gastos? → A: Actúan sobre las dos subcolumnas, cada una con su propio valor de origen: Débito copia Débito y Crédito copia Crédito. Incremento % se aplica a cada subcolumna y redondea cada una al peso, así que el total puede diferir en 1 peso de aplicar el % al total. Nunca se reparte el total. Toda la acción es un solo paso de deshacer.
- Q: En modo "Débito/Crédito", ¿dónde se ve el total del mes de una fila de Gastos y cómo se muestran las columnas de total de cada año, Total y Promedio? → A: No hay una tercera columna Total por mes: cada mes sigue con dos posiciones. El total del mes de la fila se ve en el tooltip y en la etiqueta accesible de sus celdas Débito y Crédito ("Débito X · Crédito Y · Total Z"; si "Comparar con real" está activo, su texto va después) y como columna en "Solo total". Las columnas de total de cada año (también cuando el año está colapsado), Total y Promedio muestran tres subcolumnas de solo lectura, Débito, Crédito y Total, que no se enfocan ni reciben pegado; en "Solo total" muestran una sola columna. Soltar el tirador sobre cualquiera de las tres subcolumnas de un año fija como destino el último mes de ese año y conserva la subcolumna del origen.
- Q: En la precarga en modo "Reemplazar", si la fuente trae Crédito 0 para una fila y el plan ya tenía Crédito en ese mes, ¿se borra? → A: Sí. "Reemplazar" deja cada subcolumna de los meses destino igual a la fuente, incluido 0. Las filas de Gastos sin correspondencia en la fuente quedan en 0 en ambas subcolumnas (las de Ingresos, en su única celda). Ahorros nunca se toca. "Solo vacías" evalúa cada subcolumna por separado. La vista previa muestra cuántas celdas con valor quedarán en 0, contadas sobre los mismos cambios que se aplican, incluidas las de filas con correspondencia.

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
2. **Given** una fila de gasto con Débito 100 000 en enero, **When** el usuario escribe 50 000 en Crédito de enero, **Then** el total de la fila en enero es 150 000 (visible en el tooltip de sus celdas y en el modo "Solo total") y los totales del subgrupo, de la sección y el Total anual reflejan ambos valores, cada uno en su subcolumna.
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
- Relleno que no cambia ninguna celda (p. ej. origen vacío sobre destinos vacíos): no crea paso de deshacer.
- Rango de relleno que cruza un año colapsado: esos meses se rellenan y el aviso lo indica.
- Selección de Crédito ene a Débito feb: Crédito rellena desde ene, Débito desde feb, ambos a partir de mar.
- Pegado sobre filas no divididas en modo Débito/Crédito: el valor de la posición Crédito se descarta y se cuenta como omitido.
- "Solo total": pegar sobre el total de una fila de Gastos descarta el valor y lo cuenta como omitido; escribir o pulsar Supr no hace nada.
- "Solo total": Rellenar, Copiar a los meses, Incremento % o el tirador desde el total de una fila de Gastos copian o ajustan Débito y Crédito por separado. Con Incremento %, el total puede diferir en 1 peso por el redondeo de cada subcolumna.
- Plan abierto en dos pestañas con modos distintos: al recargar se muestra el último modo guardado.
- Arrastrar más allá del último mes visible: el destino se limita al último mes del plan.
- Arrastrar sobre una fila de totales o de saldo como origen: no muestra tirador (esas celdas no son editables).
- Precarga "Gastos reales" de un periodo sin gastos: la vista previa indica que no hay valores que aplicar.
- Precarga en "Reemplazar" cuya fuente trae Crédito 0 para una fila que tiene Crédito en el plan: ese Crédito queda en 0 y la vista previa lo cuenta entre las celdas que se vacían.
- Soltar el tirador sobre la subcolumna Total de un año: rellena hasta el último mes de ese año solo en la subcolumna del origen, no en ambas.
- Gastos con método de pago desconocido o vacío: se tratan como Débito (ver Assumptions).
- Planes guardados antes de la feature y abiertos en otra pestaña durante la migración: el aviso de conflicto existente pide recargar.
- Dispositivos táctiles / móvil (< 768 px): sin tirador de arrastre, igual que no hay selección de rangos ni pegado de bloques; las acciones del menú de fila siguen disponibles.

## Requirements *(mandatory)*

### Functional Requirements

**Débito / Crédito**

- **FR-001**: El sistema MUST guardar el monto de cada celda del plan por fila, mes y tipo de pago (`debit` o `credit`).
- **FR-002**: La migración MUST asignar a Débito todas las celdas existentes sin cambiar su monto, y MUST poder ejecutarse varias veces sin efecto adicional; MUST existir un script de reversión.
- **FR-003**: Cada mes de las filas que se dividan MUST mostrarse como dos subcolumnas, "Débito" y "Crédito", y el total del mes MUST ser la suma de ambas. Solo se dividen las filas de **Gastos**; las filas de Ingresos y Ahorros siguen con un único valor por mes (que se guarda como Débito), mostrado como una sola celda que ocupa el ancho de las dos subcolumnas del mes.
- **FR-004**: Los totales por subgrupo y sección y el Total anual MUST calcularse por subcolumna y en total. En modo Débito/Crédito no hay columna Total por mes: el total del mes de una fila de Gastos MUST mostrarse en el tooltip y en la etiqueta accesible de sus celdas Débito y Crédito ("Débito X · Crédito Y · Total Z", seguido del texto de "Comparar con real" si está activo). Las columnas de total de cada año (también colapsado), Total y Promedio MUST mostrar tres subcolumnas de solo lectura (Débito, Crédito, Total), que no se enfocan ni reciben pegado; en "Solo total" muestran una sola columna. En las filas no divididas muestran un único valor.
- **FR-005**: El Neto y el Saldo acumulado del mes MUST restar solo el gasto en **Débito**, como en `/simular`: el gasto en Crédito no reduce el saldo del mes. El total de gastos del mes (débito + crédito) se sigue mostrando como total de la sección.
- **FR-006**: La barra de herramientas MUST ofrecer un interruptor entre "Débito/Crédito" y "Solo total". La elección MUST guardarse con la vista del plan, como los años colapsados: se restaura al abrir el plan en cualquier pestaña o dispositivo, y un plan sin valor guardado abre en "Débito/Crédito". Cambiarla MUST NOT crear un paso de deshacer ni cambiar montos; entre pestañas gana el último valor guardado. En "Solo total" cada mes muestra una sola columna con el total. Las celdas total de las filas de Gastos se pueden enfocar y navegar, pero son de solo lectura: escribir o pulsar Supr no hace nada y el tooltip dice "Cambia a Débito/Crédito para editar". Las filas de Ingresos y Ahorros siguen editables. El pegado y la navegación usan solo las columnas visibles, con una posición por mes. El valor pegado sobre el total de una fila de Gastos se descarta y cuenta como omitido. El relleno se rige por FR-018 y FR-021 (rango de meses, no columnas visibles).
- **FR-007**: La edición, la navegación por teclado, el deshacer/rehacer y el autoguardado MUST operar por subcolumna. En modo Débito/Crédito la grilla MUST seguir siendo rectangular: cada mes tiene dos posiciones (Débito, Crédito) en todas las filas, y en las filas no divididas ambas posiciones apuntan a la misma celda. ←/→ en una fila no dividida salta al mes vecino; ↑/↓ conserva la subcolumna al entrar en una fila de Gastos. En "Solo total" cada mes tiene una sola posición.
- **FR-008**: El pegado desde Excel MUST mapear las columnas del bloque a las posiciones visibles consecutivas desde la celda enfocada, con el mismo número de columnas en todas las filas. El valor que cae en la posición de Crédito de una fila no dividida MUST descartarse y contarse como omitido en el aviso de resultado.
- **FR-009**: Las acciones por fila (Rellenar hacia la derecha, Copiar a los meses, Incremento %) MUST operar solo sobre la subcolumna de la celda de origen; las acciones de mes completo (Duplicar mes, Limpiar mes) MUST operar sobre ambas. En "Solo total", si el origen es la celda total de una fila de Gastos, las acciones por fila y el tirador MUST operar sobre las dos subcolumnas, cada una con su propio valor de origen, y nunca repartir el total. Incremento % redondea cada subcolumna al peso por separado, así que el total puede diferir en 1 peso. La acción completa es un solo paso de deshacer.
- **FR-010**: "Comparar con real" MUST mostrar, por subcolumna, el presupuesto real y el gasto real de Débito (todo método distinto de `credit`, incluidos vacíos o desconocidos) y de Crédito (`credit`), con diferencia = simulado de la subcolumna − presupuesto real de esa subcolumna. En "Solo total" MUST mostrar los totales (débito + crédito). Los ingresos reales siguen siendo un solo valor por mes.
- **FR-011**: La exportación a Excel MUST incluir, por mes, Débito, Crédito y el total, con los mismos valores que la pantalla. En las filas no divididas (Ingresos, Ahorros) el valor va en la columna Total y Débito/Crédito quedan vacías.
- **FR-012**: La precarga desde una simulación MUST llevar efectivo − ahorro en efectivo a Débito y crédito − ahorro en crédito a Crédito; la precarga desde el presupuesto de un periodo MUST llevar los presupuestos `cash` + `debit` a Débito y `credit` a Crédito.

**Precarga desde gastos reales**

- **FR-013**: El diálogo de precarga MUST ofrecer una fuente "Gastos reales de un periodo" y la fuente actual MUST llamarse "Presupuesto de un periodo".
- **FR-014**: La fuente "Gastos reales de un periodo" MUST usar el mismo criterio de gasto real que "Comparar con real" (todos los métodos de pago, excluyendo pendientes y transferencias), compartiendo una sola definición de ese criterio.
- **FR-015**: Esa fuente MUST devolver, por categoría, el gasto en Débito (efectivo + débito) y en Crédito por separado, y los ingresos del periodo como hoy.
- **FR-016**: Desde/Hasta, el modo (Reemplazar / Solo vacías), la vista previa, la creación de filas nuevas y el deshacer en un paso MUST funcionar igual que con las otras fuentes, aplicándose por subcolumna. En "Reemplazar" cada subcolumna de los meses destino MUST quedar igual a la fuente, incluido 0. Las filas de Gastos sin correspondencia quedan en 0 en ambas subcolumnas y las de Ingresos en su única celda; Ahorros nunca se toca. "Solo vacías" MUST evaluar cada subcolumna por separado. La vista previa MUST mostrar cuántas celdas con valor quedarán en 0, contadas sobre los mismos cambios que se aplican (incluidas las de filas con correspondencia).

**Tirador de relleno**

- **FR-017**: La celda enfocada o la selección editable MUST mostrar un tirador en su esquina inferior derecha (en escritorio).
- **FR-018**: Arrastrar el tirador hacia la derecha MUST copiar los valores de origen a cada mes desde el siguiente al origen hasta el mes donde se suelte, inclusive, incluidos los meses de años colapsados dentro del rango. Soltar sobre cualquiera de las subcolumnas de total de un año fija como destino el último mes de ese año que exista en el plan y conserva la subcolumna del origen. Un origen vacío (0) MUST copiarse (deja vacías las celdas destino).
- **FR-019**: Durante el arrastre MUST resaltarse el rango destino y mostrarse un tooltip con el mes final con el formato "Hasta: <mes abreviado> <año>" (p. ej. "Hasta: mar 2028").
- **FR-020**: El origen puede ser una celda, un rango de filas en una subcolumna o un mes completo seleccionado desde su encabezado. Si el origen es una subcolumna, MUST rellenarse solo esa subcolumna; si es un mes completo, MUST rellenarse ambas subcolumnas de todas las filas visibles (también en "Solo total"), a diferencia de "Duplicar mes", que incluye las filas ocultas. Si la selección abarca varias columnas, por cada fila y subcolumna el origen MUST ser la celda seleccionada más a la derecha de esa subcolumna, y los destinos MUST ser los meses posteriores al último mes de la selección. No se repite un patrón de varios meses. Las filas no divididas copian su único valor.
- **FR-021**: El relleno MUST saltar filas ocultas, colapsadas y de totales/saldo, con la misma regla que el pegado. Los años colapsados no se saltan (ver FR-018), y el aviso de resultado MUST indicar cuántas celdas cambiaron en años colapsados.
- **FR-022**: Todo el relleno MUST ser un solo paso de deshacer y MUST guardarse con el autoguardado existente. Solo cuentan las celdas cuyo valor cambia; si ninguna cambia, MUST NOT crearse paso de deshacer ni dispararse el autoguardado.
- **FR-023**: Escape durante el arrastre MUST cancelarlo sin cambiar valores.
- **FR-024**: MUST existir una alternativa de teclado (Ctrl+Shift+→, o ⌘+Shift+→ en macOS, rellena hasta el último mes del plan y tiene prioridad sobre extender la selección con Shift+→) con la misma regla, documentada en la ayuda de atajos de la grilla y en el documento de diseño.
- **FR-025**: El arrastre MUST funcionar con eventos de puntero nativos, sin dependencias nuevas.

### Key Entities

- **Celda del plan**: monto de una fila en un mes para un tipo de pago (Débito o Crédito). Vacía = 0. En filas de Ingresos y Ahorros solo existe la de Débito.
- **Tipo de pago (subcolumna)**: Débito (efectivo + débito de los datos reales) o Crédito (tarjeta de crédito).
- **Fuente de precarga**: Simulación, Presupuesto de un periodo o Gastos reales de un periodo; cada una entrega, por concepto, montos de Débito y Crédito (y de ingresos).
- **Origen de relleno**: celda, rango de filas en una o varias columnas, o mes completo; define qué filas y subcolumnas se copian (por subcolumna, la celda más a la derecha de la selección).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: El 100 % de los planes existentes conserva sus valores (en Débito) y sus totales idénticos tras la migración.
- **SC-002**: El usuario puede repartir un gasto entre Débito y Crédito y ver el total del mes actualizado en menos de 1 segundo tras confirmar la celda.
- **SC-003**: Precargar un mes con los gastos reales de un periodo toma menos de 30 segundos de principio a fin y los montos coinciden al peso con la suma de gastos reales no pendientes y no transferencias, separados por método de pago.
- **SC-004**: Copiar un valor a 12 meses toma un solo gesto de arrastre (o un atajo) y se revierte con un solo deshacer.
- **SC-005**: Todos los cambios (división, precarga, relleno) persisten tras recargar la página.
- **SC-006**: La grilla de 60 meses × 80 filas, ahora con dos subcolumnas por mes, sigue respondiendo a una edición en menos de 200 ms (mismo umbral que la feature original).

## Assumptions

- Débito agrupa `cash` y `debit`; Crédito es `credit`. Un método de pago vacío o desconocido se trata como Débito (la clasificación es "`credit` → Crédito; todo lo demás → Débito", en presupuestos y en gastos).
- "Comparar con real" y "Gastos reales de un periodo" comparten el criterio de gasto real ya existente (todos los métodos, sin pendientes ni transferencias); la diferencia con el dashboard por categoría ya está documentada.
- En móvil (< 768 px) no hay tirador de arrastre, coherente con la ausencia de selección de rangos y pegado de bloques en móvil; la alternativa son las acciones del menú de fila.
- El formato del mes en el tooltip usa la misma abreviatura en español que los encabezados de la grilla.
- La pila de deshacer sigue siendo de 20 pasos por instancia.
- No se agregan dependencias; el diseño se documenta en `docs/feat-columnar-debit-credit-fill.md`.
- Se respetan las reglas del repo: identificadores en inglés, textos de UI en español, acceso a datos por el cliente compartido con el patrón sentinel para condiciones opcionales, y pruebas por capa según la constitución.
