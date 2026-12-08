# Feature Specification: Simulación de Presupuesto Columnar (multi-mes)

**Feature Branch**: `feat/simulacion-columnar`

**Created**: 2026-12-08

**Status**: Draft

**Input**: User description: "Simulación de presupuesto columnar (multi-mes). Hoy existe una opción de simulación de presupuesto (/simular) donde puedo agregar ingresos y gastos simulados para un solo periodo. Quiero una simulación completa de presupuesto en formato columnar: una tabla donde las filas son los conceptos (gastos por categoría y, también en filas, los ingresos y todo lo que suma, incluyendo posibles ahorros) y las columnas son meses que puedo ir agregando a voluntad. Debo poder registrar montos presupuestados y simulados para cada concepto en cada mes, simular un año o varios años enteros mes a mes, y verlo todo en una tabla con totales por mes (ingresos, gastos, ahorros, balance/neto) y acumulados. Se debe buscar y considerar la mejor opción de UI/UX para esta vista (tabla tipo hoja de cálculo con columnas de meses, encabezados y primera columna fijos, edición en línea, agrupaciones colapsables, copiar/rellenar valores a varios meses) sin perder la funcionalidad buscada."

## Contexto

La simulación actual (`/simular`) modela **un solo periodo**: ingresos simulados, montos por categoría y ahorro esperado. Esta funcionalidad agrega un nuevo tipo de simulación, el **Plan Columnar**, que proyecta el presupuesto **mes a mes durante uno o varios años** en una sola tabla tipo hoja de cálculo:

- **Filas** = conceptos: ingresos, gastos (por categoría) y ahorros.
- **Columnas** = meses, que el usuario agrega cuando quiere (uno a uno o un año completo de una vez).
- **Celdas** = monto simulado de ese concepto en ese mes.
- **Filas de totales** = ingresos, gastos, ahorros, neto del mes y saldo acumulado.

La simulación de un solo periodo existente se mantiene sin cambios.

### Decisión de UI/UX (dirección recomendada)

Se evaluaron tres enfoques: (a) tarjetas por mes, (b) un formulario por mes con navegación entre meses y (c) una **grilla tipo hoja de cálculo**. Se elige **(c)** porque es la única que permite comparar meses lado a lado y ver la evolución del saldo de un vistazo, que es el objetivo central. Para que la grilla siga siendo usable con 12–60 columnas y decenas de filas:

1. **Encabezado de meses y primera columna (concepto) fijos** al desplazarse en ambos ejes; la fila de totales también queda fija abajo.
2. **Secciones colapsables** Ingresos / Gastos / Ahorros, con subgrupos colapsables dentro de Gastos; cada fila de sección/subgrupo muestra su subtotal por mes aunque esté colapsada.
3. **Años colapsables**: cada año muestra una columna de **Total anual**; colapsar un año oculta sus 12 meses y deja solo el total.
4. **Edición en línea** al estilo hoja de cálculo: clic o Enter para editar, Tab/Enter/flechas para moverse, Esc para cancelar.
5. **Acciones de relleno** desde una celda o fila: "Rellenar hacia la derecha", "Copiar a los meses…", "Aplicar incremento %" y pegar un rango copiado.
6. **Columna de totales de fila** (total y promedio mensual del concepto en el horizonte visible).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Crear un plan columnar y proyectar meses (Priority: P1)

Como usuario, creo un plan columnar con un nombre y un mes de inicio, agrego columnas de meses (uno a uno o un año completo), registro ingresos, gastos por categoría y ahorros en cada mes, y veo por cada mes el total de ingresos, gastos, ahorros, el neto y el saldo acumulado.

**Why this priority**: Es el núcleo de la funcionalidad: sin poder crear el plan, agregar meses, editar celdas y ver los totales no hay simulación multi-mes.

**Independent Test**: Crear un plan desde enero 2027, agregar 12 meses, ingresar un ingreso de 10.000.000 en todos los meses, un gasto de 6.000.000 y un ahorro de 1.000.000; verificar que cada mes muestra neto 3.000.000 y que el saldo acumulado de diciembre es 36.000.000.

**Acceptance Scenarios**:

1. **Given** no existe ningún plan, **When** el usuario crea un plan "Proyección 2027" con mes de inicio enero 2027, **Then** el plan aparece en la lista de planes y se abre con la columna de enero 2027 y las filas de categorías existentes bajo la sección Gastos.
2. **Given** un plan con columnas enero–marzo 2027, **When** el usuario usa "Agregar mes", **Then** se agrega abril 2027 al final, vacío (en cero).
3. **Given** un plan con columnas, **When** el usuario usa "Agregar año", **Then** se agregan los 12 meses siguientes al último mes existente.
4. **Given** una celda de gasto vacía, **When** el usuario escribe un monto y confirma, **Then** el valor se guarda automáticamente y los subtotales, el neto y el saldo acumulado de ese mes y de los meses siguientes se actualizan de inmediato.
5. **Given** un plan con saldo inicial 2.000.000 y un primer mes con neto -500.000, **When** se muestra la tabla, **Then** el saldo acumulado del primer mes es 1.500.000 y se resalta en negativo cualquier mes cuyo saldo acumulado sea menor que cero.
6. **Given** el usuario cierra y vuelve a abrir el plan, **Then** ve exactamente los mismos meses, conceptos y montos que dejó.

---

### User Story 2 - Edición eficiente tipo hoja de cálculo (Priority: P1)

Como usuario, quiero llenar muchos meses rápido: navegar con teclado, rellenar un valor hacia la derecha, copiar un valor a un rango de meses, aplicar un incremento porcentual y pegar rangos copiados desde una hoja de cálculo externa.

**Why this priority**: Simular uno o varios años implica cientos de celdas; sin herramientas de relleno la funcionalidad no es práctica.

**Independent Test**: En un plan de 24 meses, poner 1.500.000 en el arriendo de enero y usar "Rellenar hacia la derecha"; verificar los 24 meses en 1.500.000. Luego aplicar +5% desde enero del segundo año y verificar 1.575.000 en esos 12 meses.

**Acceptance Scenarios**:

1. **Given** una celda seleccionada, **When** el usuario presiona Tab / Enter / flechas, **Then** la selección se mueve a la celda contigua correspondiente; Esc cancela la edición en curso sin guardar.
2. **Given** una celda con valor, **When** el usuario elige "Rellenar hacia la derecha", **Then** todas las celdas de esa fila desde el mes siguiente hasta el último mes toman ese valor.
3. **Given** una fila, **When** el usuario elige "Copiar a los meses…" y selecciona un rango (p. ej. jul–dic), **Then** solo esos meses toman el valor de origen.
4. **Given** una fila con valores, **When** el usuario aplica "Incremento %" de 5% desde un mes, **Then** los valores desde ese mes en adelante se multiplican por 1,05 y se redondean a pesos enteros.
5. **Given** el usuario copió un bloque de valores desde una hoja de cálculo externa, **When** pega sobre una celda, **Then** los valores se distribuyen en las filas/columnas a partir de esa celda, ignorando lo que exceda la grilla y rechazando textos no numéricos con un aviso.
6. **Given** una acción masiva (rellenar, copiar, incremento, pegar), **When** el usuario elige "Deshacer", **Then** las celdas vuelven a su valor anterior.

---

### User Story 3 - Navegar y leer horizontes largos (Priority: P2)

Como usuario con un plan de varios años, quiero que el concepto y los meses siempre estén visibles al desplazarme, colapsar secciones y años, y ver totales anuales y por fila.

**Why this priority**: Con 24–60 columnas la tabla se vuelve ilegible sin estos controles; no bloquea el núcleo pero define si la vista es útil.

**Independent Test**: En un plan de 36 meses, desplazarse al mes 30 y verificar que la columna de concepto y el encabezado siguen visibles; colapsar 2027 y verificar que solo queda su columna "Total 2027" con la suma correcta.

**Acceptance Scenarios**:

1. **Given** un plan con más meses de los que caben en pantalla, **When** el usuario se desplaza horizontal o verticalmente, **Then** la columna de concepto, el encabezado de meses y la fila de totales permanecen visibles.
2. **Given** la sección Gastos expandida, **When** el usuario la colapsa, **Then** se oculta el detalle pero la fila de sección sigue mostrando el subtotal de gastos de cada mes.
3. **Given** un año completo o parcial en el plan, **When** se muestra la tabla, **Then** aparece una columna "Total <año>" al final de sus meses; al colapsar el año solo se ve esa columna.
4. **Given** cualquier fila, **Then** una columna final muestra el total y el promedio mensual de ese concepto sobre los meses del plan.
5. **Given** el usuario colapsa secciones/años, **When** vuelve a abrir el plan, **Then** se conserva el estado de colapso.

---

### User Story 4 - Gestionar conceptos (filas) (Priority: P2)

Como usuario, quiero agregar conceptos de ingreso y de ahorro con nombre libre, elegir qué categorías de gasto aparecen, agruparlas y reordenarlas, y ocultar filas que no uso.

**Why this priority**: Cada usuario proyecta conceptos distintos (salario, prima, bonos, ahorro para vivienda); sin poder ajustar filas, el plan no refleja su realidad.

**Independent Test**: Agregar el ingreso "Prima" solo con valores en junio y diciembre, el ahorro "Fondo emergencia", ocultar 3 categorías y crear el subgrupo "Hogar" con 4 categorías; verificar subtotales y que las filas ocultas no suman.

**Acceptance Scenarios**:

1. **Given** un plan, **When** el usuario agrega un concepto en Ingresos o Ahorros con un nombre, **Then** aparece como una nueva fila editable en esa sección.
2. **Given** las filas de Gastos se basan en las categorías existentes, **When** el usuario agrega una categoría nueva a la aplicación después de crear el plan, **Then** puede incluirla en el plan desde "Agregar categoría".
3. **Given** una fila, **When** el usuario la oculta o la excluye, **Then** deja de mostrarse y deja de sumar en los totales; puede volver a mostrarla.
4. **Given** varias categorías, **When** el usuario crea un subgrupo dentro de Gastos y las asigna, **Then** el subgrupo aparece colapsable con su subtotal por mes.
5. **Given** filas dentro de una sección, **When** el usuario las reordena, **Then** el nuevo orden persiste.
6. **Given** un concepto con montos, **When** el usuario lo elimina, **Then** se le pide confirmación y, al confirmar, se eliminan sus montos de todos los meses.

---

### User Story 5 - Precargar meses desde datos existentes (Priority: P2)

Como usuario, quiero llenar un mes (o un rango) a partir de una simulación de un solo periodo existente, del presupuesto de un periodo real o de otro mes del mismo plan, para no empezar de cero.

**Why this priority**: Ahorra mucho trabajo y conecta el plan con lo que ya existe en la app, pero el plan es funcional sin esto.

**Independent Test**: Crear un plan, elegir "Precargar desde…" una simulación existente y aplicarla a los 12 meses; verificar que los montos por categoría, los ingresos y el ahorro coinciden con la simulación de origen.

**Acceptance Scenarios**:

1. **Given** una simulación de un solo periodo existente, **When** el usuario la usa para precargar uno o varios meses, **Then** los montos de cada categoría (efectivo + crédito), sus ingresos y su ahorro esperado se copian a esos meses.
2. **Given** un periodo real con presupuestos, **When** el usuario lo usa para precargar, **Then** los montos presupuestados por categoría se copian a los meses elegidos.
3. **Given** meses destino que ya tienen valores, **When** se precarga, **Then** el usuario elige entre reemplazar todo o llenar solo celdas vacías antes de aplicar.
4. **Given** un mes del plan, **When** el usuario usa "Duplicar mes", **Then** se crea el mes siguiente (o se rellena uno elegido) con los mismos valores.

---

### User Story 6 - Comparar con lo presupuestado real (Priority: P3)

Como usuario, para los meses del plan que coinciden con un periodo real de la app, quiero ver lo presupuestado y lo realmente gastado junto al valor simulado, para saber qué tan bien proyecto.

**Why this priority**: Aporta análisis, pero la planificación hacia adelante funciona sin ello.

**Independent Test**: Con un plan que incluye un mes ya existente como periodo real, activar "Comparar con real" y verificar que cada celda de categoría muestra el presupuesto real y el gasto real de ese periodo junto al simulado.

**Acceptance Scenarios**:

1. **Given** un mes del plan que corresponde a un periodo real, **When** el usuario activa "Comparar con real", **Then** cada celda de gasto muestra el simulado y, como referencia de solo lectura, el presupuesto real y el gasto real de esa categoría, con la diferencia resaltada.
2. **Given** un mes sin periodo real, **When** la comparación está activa, **Then** esas celdas muestran solo el simulado sin error.

---

### User Story 7 - Gestionar y exportar planes (Priority: P3)

Como usuario, quiero listar, renombrar, duplicar y eliminar planes columnares, y exportar la tabla a Excel.

**Why this priority**: Gestión y salida de datos; útil pero secundaria al modelado.

**Independent Test**: Duplicar un plan, renombrarlo, cambiar un valor en la copia y verificar que el original no cambia; exportar a Excel y verificar que el archivo tiene los mismos meses, filas y totales.

**Acceptance Scenarios**:

1. **Given** un plan, **When** el usuario lo duplica, **Then** se crea una copia independiente con todos sus meses, conceptos, montos y saldo inicial.
2. **Given** un plan, **When** el usuario lo elimina y confirma, **Then** desaparece de la lista junto con todos sus datos.
3. **Given** un plan, **When** el usuario exporta, **Then** obtiene un archivo Excel con los meses como columnas, los conceptos como filas, subtotales por sección, totales anuales, neto y saldo acumulado.

---

### Edge Cases

- **Plan sin meses**: no puede existir; crear un plan siempre crea al menos su mes de inicio, y no se permite eliminar el último mes.
- **Eliminar un mes intermedio**: no se permite (dejaría un hueco en la serie); en su lugar el usuario puede "Vaciar mes", que pone todas sus celdas en 0 con confirmación. Al eliminar el primer o el último mes, el saldo acumulado se recalcula.
- **Agregar mes antes del inicio**: el usuario puede extender el plan hacia atrás ("Agregar mes anterior").
- **Límite de horizonte**: un plan admite hasta 120 meses (10 años); al superarlo se informa y no se agregan columnas.
- **Valores inválidos**: texto, negativos en ingresos/gastos/ahorros, o más de 2 decimales se rechazan con mensaje en la celda; la celda conserva su valor anterior. Una celda vacía equivale a 0.
- **Montos grandes**: se soportan valores de hasta 999.999.999.999 sin pérdida de precisión en totales y acumulados.
- **Categoría eliminada en la app**: la fila se mantiene en el plan con su nombre y montos, marcada como "categoría eliminada".
- **Categoría inactiva/oculta en la app**: no aparece por defecto en planes nuevos, pero puede agregarse manualmente.
- **Precarga con categorías que no están en el plan**: se agregan como filas nuevas en Gastos.
- **Saldo acumulado negativo**: el mes se resalta en rojo; el primer mes en que el saldo se vuelve negativo se señala explícitamente.
- **Fallo al guardar** (sin conexión o error del servidor): la celda queda marcada como "no guardada", se reintenta y se avisa al usuario; el valor no se pierde mientras la página esté abierta.
- **Pantalla angosta (móvil)**: la grilla sigue siendo desplazable con la columna de concepto fija; la edición masiva puede limitarse a escritorio.

## Requirements *(mandatory)*

### Functional Requirements

**Planes**

- **FR-001**: El sistema MUST permitir crear un plan columnar con nombre, mes/año de inicio, saldo inicial opcional (por defecto 0) y una cantidad inicial de meses (1, 12, 24 o 36; por defecto 12).
- **FR-002**: El sistema MUST listar los planes existentes con nombre, rango de meses y fecha de última modificación, y permitir abrir, renombrar, duplicar y eliminar (con confirmación) cada uno.
- **FR-003**: Los planes columnares MUST ser independientes de las simulaciones de un solo periodo existentes; estas no cambian de comportamiento.

**Columnas (meses)**

- **FR-004**: Los usuarios MUST poder agregar un mes al final, un mes al inicio, o un año completo (12 meses) al final del plan.
- **FR-005**: Los meses de un plan MUST ser consecutivos y estar ordenados cronológicamente; solo se pueden eliminar el primer o el último mes, con confirmación si contienen valores, y nunca el único mes restante.
- **FR-006**: Un plan MUST admitir como máximo 120 meses.
- **FR-007**: Los usuarios MUST poder duplicar los valores de un mes en otro mes del plan.

**Filas (conceptos)**

- **FR-008**: La tabla MUST tener tres secciones en este orden: **Ingresos**, **Gastos** y **Ahorros**.
- **FR-009**: Al crear un plan, la sección Gastos MUST incluir una fila por cada categoría activa de la aplicación, en el mismo orden en que se muestran en la simulación existente; Ingresos y Ahorros comienzan con una fila por defecto cada una ("Ingreso principal", "Ahorro").
- **FR-010**: Los usuarios MUST poder agregar, renombrar, eliminar (con confirmación) y reordenar conceptos de Ingresos y Ahorros con nombre libre.
- **FR-011**: Los usuarios MUST poder agregar o quitar categorías de la sección Gastos, ocultar/mostrar filas, y agrupar categorías en subgrupos colapsables dentro de Gastos.
- **FR-012**: Las filas ocultas o excluidas MUST no sumar en ningún total.

**Celdas y cálculos**

- **FR-013**: Cada celda MUST guardar un monto simulado no negativo (en pesos, hasta 2 decimales) para un concepto en un mes; una celda vacía vale 0.
- **FR-014**: Para cada mes el sistema MUST calcular y mostrar: total de Ingresos, total de Gastos, total de Ahorros, **Neto del mes = Ingresos − Gastos − Ahorros**, y **Saldo acumulado = Saldo inicial + suma de los Netos desde el primer mes hasta ese mes**. También MUST mostrar el **Ahorro acumulado** (suma de Ahorros hasta ese mes).
- **FR-015**: El sistema MUST mostrar subtotales por mes para cada sección y subgrupo, una columna de **Total anual** por cada año presente en el plan, y una columna final con el **total y el promedio mensual** de cada fila.
- **FR-016**: Todo total MUST recalcularse inmediatamente al cambiar cualquier celda, fila o mes, sin recargar la página.
- **FR-017**: Los valores negativos de Neto y Saldo acumulado MUST resaltarse visualmente; el primer mes con saldo acumulado negativo MUST señalarse.

**Interacción tipo hoja de cálculo**

- **FR-018**: El encabezado de meses, la columna de conceptos y la fila de totales MUST permanecer visibles al desplazarse.
- **FR-019**: Las celdas MUST editarse en línea; Tab, Shift+Tab, Enter, Shift+Enter y las flechas MUST mover la selección; Esc MUST cancelar la edición.
- **FR-020**: Los usuarios MUST poder: rellenar un valor hacia la derecha hasta el último mes; copiar un valor a un rango de meses elegido; aplicar un incremento/decremento porcentual a una fila desde un mes dado; y pegar un bloque rectangular de valores copiado desde una hoja de cálculo externa.
- **FR-021**: Las acciones masivas (relleno, copia, incremento, pegado, precarga) MUST poder deshacerse al menos en el último paso.
- **FR-022**: Las secciones, subgrupos y años MUST poder colapsarse y expandirse; el estado de colapso MUST conservarse por plan.
- **FR-023**: Los montos MUST mostrarse con formato de moneda colombiana (separador de miles, sin decimales cuando sean enteros) y la interfaz MUST estar en español.

**Persistencia**

- **FR-024**: Cada cambio de celda, fila, mes o configuración MUST guardarse automáticamente sin botón "Guardar"; el usuario MUST ver un indicador del estado de guardado (guardando / guardado / error).
- **FR-025**: Ante un fallo de guardado, el sistema MUST conservar el valor en pantalla, marcarlo como pendiente, reintentar y avisar al usuario.

**Precarga y comparación**

- **FR-026**: Los usuarios MUST poder precargar uno o varios meses desde: una simulación de un solo periodo existente (categorías con efectivo + crédito sumados, ingresos y ahorro esperado), el presupuesto de un periodo real, o otro mes del mismo plan; eligiendo "reemplazar todo" o "solo celdas vacías".
- **FR-027**: Los usuarios MUST poder activar una vista "Comparar con real" que, para los meses que coincidan con un periodo real existente, muestre junto a cada gasto simulado el presupuesto real y el gasto real de esa categoría (solo lectura) y su diferencia.

**Exportación**

- **FR-028**: Los usuarios MUST poder exportar el plan a Excel con meses como columnas, conceptos como filas, subtotales por sección, totales anuales, Neto, Saldo acumulado y Ahorro acumulado.

### Key Entities *(include if feature involves data)*

- **Plan columnar**: una proyección multi-mes con nombre, saldo inicial, mes de inicio, cantidad de meses, estado de colapso de la vista y fechas de creación/modificación.
- **Mes del plan (columna)**: un mes/año dentro del plan; los meses son consecutivos.
- **Concepto (fila)**: un renglón del plan perteneciente a una sección (Ingreso, Gasto o Ahorro); en Gastos puede estar vinculado a una categoría de la app; tiene nombre, orden, visibilidad y subgrupo opcional.
- **Subgrupo del plan**: agrupación con nombre de conceptos de Gastos, con orden propio; independiente de los subgrupos de la simulación de un solo periodo.
- **Monto (celda)**: el valor simulado de un concepto en un mes del plan.
- **Referencias de solo lectura**: simulaciones de un solo periodo, periodos reales con sus presupuestos y gastos, y categorías; se leen para precargar y comparar, nunca se modifican desde el plan.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Un usuario puede crear un plan de 12 meses con al menos 3 ingresos, 20 categorías de gasto y 2 ahorros completamente llenos en menos de 10 minutos usando las acciones de relleno.
- **SC-002**: Al editar una celda, los totales del mes, el neto y el saldo acumulado de todos los meses posteriores se actualizan en menos de 200 ms percibidos en un plan de 60 meses y 80 filas.
- **SC-003**: Desplazarse por un plan de 60 meses × 80 filas se siente fluido (sin saltos visibles) y la columna de concepto y el encabezado nunca dejan de verse.
- **SC-004**: El 100% de los totales mostrados (sección, anual, neto, saldo acumulado, total de fila) coincide con el cálculo manual sobre los mismos datos, incluido el archivo exportado.
- **SC-005**: El 100% de los cambios confirmados persiste tras cerrar y reabrir el plan; ningún cambio se pierde silenciosamente ante un fallo de guardado.
- **SC-006**: Precargar 12 meses desde una simulación existente toma menos de 3 acciones del usuario.
- **SC-007**: El usuario puede identificar en menos de 5 segundos el primer mes en que su saldo acumulado se vuelve negativo.

## Assumptions

- **"Presupuestado y simulado"** se interpreta así: el valor que el usuario ingresa en cada celda es el **monto simulado/presupuestado** del plan (un solo valor por celda); lo **presupuestado real** de la app se muestra como referencia de solo lectura (User Story 6) y como fuente de precarga (User Story 5). No se registran dos valores editables por celda.
- Cada celda guarda un único monto; no se distingue método de pago (efectivo/crédito) en el plan columnar. Al precargar desde una simulación existente se suman efectivo + crédito.
- "Todo lo que suma (incluyendo posibles ahorros)": los ahorros son una sección propia que **resta** del neto disponible del mes pero se acumula aparte como Ahorro acumulado; los ingresos son las filas que suman.
- La aplicación es de un solo usuario (autenticación por contraseña existente); no hay permisos por plan ni edición colaborativa.
- Moneda única: pesos colombianos; no hay conversión de monedas ni ajuste automático por inflación más allá de la acción manual "Incremento %".
- El plan columnar no afecta saldos de fondos, periodos, presupuestos ni gastos reales; es solo simulación.
- No se modelan fondos por fila en esta versión.
- La edición masiva y el pegado desde hojas de cálculo están pensados para escritorio; en móvil la tabla es navegable y editable celda a celda.
- Deshacer cubre al menos la última acción masiva; no se requiere historial completo de versiones.
- La nueva vista se ubica junto a la simulación existente (p. ej. accesible desde el menú de Simulaciones) con su propia ruta.
