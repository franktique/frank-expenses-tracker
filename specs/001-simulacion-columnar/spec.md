# Feature Specification: Simulación de Presupuesto Columnar (multi-mes)

**Feature Branch**: `feat/simulacion-columnar`

**Created**: 2026-12-08

**Status**: Draft

**Input**: User description: "Simulación de presupuesto columnar (multi-mes). Hoy existe una opción de simulación de presupuesto (/simular) donde puedo agregar ingresos y gastos simulados para un solo periodo. Quiero una simulación completa de presupuesto en formato columnar: una tabla donde las filas son los conceptos (gastos por categoría y, también en filas, los ingresos y todo lo que suma, incluyendo posibles ahorros) y las columnas son meses que puedo ir agregando a voluntad. Debo poder registrar montos presupuestados y simulados para cada concepto en cada mes, simular un año o varios años enteros mes a mes, y verlo todo en una tabla con totales por mes (ingresos, gastos, ahorros, balance/neto) y acumulados. Se debe buscar y considerar la mejor opción de UI/UX para esta vista (tabla tipo hoja de cálculo con columnas de meses, encabezados y primera columna fijos, edición en línea, agrupaciones colapsables, copiar/rellenar valores a varios meses) sin perder la funcionalidad buscada."

## Contexto

La simulación actual (`/simular`) modela **un solo periodo**: ingresos simulados y montos por categoría (efectivo, crédito y su recorte de ahorro). Esta funcionalidad agrega un nuevo tipo de simulación, el **Plan Columnar**, que proyecta el presupuesto **mes a mes durante uno o varios años** en una sola tabla tipo hoja de cálculo:

- **Filas** = conceptos: ingresos, gastos (por categoría) y ahorros.
- **Columnas** = meses, que el usuario agrega cuando quiere (uno a uno o un año completo de una vez).
- **Celdas** = monto simulado de ese concepto en ese mes.
- **Filas de totales** = ingresos, gastos, ahorros, neto del mes y saldo acumulado.

La simulación de un solo periodo existente se mantiene sin cambios.

## Clarifications

### Session 2026-12-08

- Q: ¿Cada celda guarda un solo valor editable o dos (presupuestado y simulado)? → A: Un solo valor editable por celda (el monto simulado/presupuestado del plan). Lo presupuestado y gastado real de la app son referencia de solo lectura y fuente de precarga. Los escenarios alternativos se modelan duplicando el plan ("Crear escenario").
- Q: ¿Cómo afectan los Ahorros a los totales del mes? → A: Restan del Neto (Neto = Ingresos − Gastos − Ahorros). El Saldo acumulado no los incluye. Se muestran aparte el Ahorro acumulado y una fila derivada "Total disponible + ahorrado" (Saldo acumulado + Ahorro acumulado), que no se llama "Patrimonio" porque no incluye deudas ni fondos.
- Q: ¿Se distingue efectivo vs crédito por celda? → A: No. Hay un único monto por celda y el gasto se registra en el mes en que ocurre, no en el mes en que se paga la tarjeta.
- Q: Al precargar desde una simulación o un periodo real, ¿cómo se mapean ingresos, gastos y ahorros? → A: Los ingresos se emparejan por nombre normalizado (sin distinguir mayúsculas ni espacios) con una fila de Ingresos existente; si no hay coincidencia se crea una fila nueva, y los nombres repetidos en el origen se suman. El gasto de cada categoría desde una simulación es efectivo + crédito − ahorro_efectivo − ahorro_crédito, porque el "ahorro" de la simulación es un recorte de gasto, no dinero apartado; la sección Ahorros no se toca. Desde un periodo real se copian los presupuestos por categoría (todos los métodos de pago sumados) y los ingresos del periodo agrupados por descripción. Antes de aplicar se muestra una vista previa del mapeo (origen → fila destino o "fila nueva"), con la opción "Agrupar todo en Ingreso principal".
- Q: ¿Qué abarca "Comparar con real"? → A: Por cada categoría de gasto se muestran el presupuesto real y el gasto real del periodo, con su diferencia frente al simulado. En la fila de total de Ingresos se muestra el ingreso real del periodo frente al simulado. El gasto real suma todos los métodos de pago (efectivo, débito y crédito) y excluye los gastos pendientes y las transferencias entre fondos (gastos con fondo destino). *(Ajustado en /speckit-analyze: el dashboard por categoría no excluye las transferencias, así que en una categoría con transferencias el gasto real puede diferir del dashboard justo en ese monto; no se modifica el dashboard.)* Un mes del plan se compara con el periodo real del mismo mes y año.
- Q: ¿Con qué orden y subgrupos arranca la sección Gastos al crear un plan? → A: Por defecto sin subgrupos y en orden alfabético (el default de /simular). Al crear se puede elegir "Copiar estructura desde simulación": copia los subgrupos y su orden de esa simulación, y además su orden de categorías y sus categorías excluidas si están guardados en este navegador (si no, se avisa y se usa orden alfabético). No copia montos; después la estructura del plan es independiente.
- Q: ¿Qué cubre "Deshacer"? → A: Pila de deshacer/rehacer de hasta 20 pasos en la sesión (Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z y botones). Cubre ediciones de celda individuales y cada acción masiva (rellenar, copiar, incremento, pegar, precarga, vaciar mes) como un solo paso. Deshacer/rehacer se guarda automáticamente como un único lote. No cubre cambios estructurales (eliminar fila/mes/plan, crear, renombrar), que piden confirmación; los pasos que apunten a filas o meses ya eliminados se descartan. Deshacer una precarga restaura los montos, pero las filas que la precarga creó quedan en el plan con montos en 0 (crear filas es estructural); la vista previa lo avisa. La pila se pierde al recargar o cerrar.
- Q: ¿Qué reglas y límites tiene pegar un bloque desde una hoja externa? → A: Acepta números con o sin "$", espacios y separadores en formato colombiano (punto de miles, coma decimal). La regla de los 3 dígitos aplica solo al punto: un punto seguido de exactamente 3 dígitos se lee como miles ("1.500" = 1500). Una sola coma es siempre decimal ("1,500" = 1,5); varias comas se leen como miles, y si hay punto y coma, el último separador es el decimal ("1,250,000.50" = 1250000,50). Pega solo en filas visibles (salta ocultas, colapsadas y filas de totales) y en columnas de meses (salta Total anual). Lo que excede la grilla se descarta (no crea meses ni filas). Las celdas vacías del bloque se saltan (no ponen 0) y las inválidas se omiten una a una; al final se muestra "N celdas pegadas, M omitidas" y se avisa si se saltaron filas ocultas o colapsadas. Bloque máximo de 120 columnas × 200 filas; el pegado es un solo paso de deshacer.
- Q: ¿Qué se puede hacer en pantallas angostas (móvil)? → A: Por debajo de 768 px se usa la misma grilla (sin vista alternativa de tarjetas), con la columna de concepto fija y angosta y edición celda a celda por toque. Las acciones de fila (Rellenar hacia la derecha, Copiar a los meses…, Incremento %, Duplicar mes) se ofrecen desde un botón "⋯" en la fila, no con pulsación larga. Pegar bloques, seleccionar rangos y los atajos de teclado son solo de escritorio. Precarga, comparación y exportación están disponibles.
- Q: ¿Qué contiene exactamente la exportación a Excel? → A: Un .xlsx de una hoja llamado "<plan>-<AAAA-MM>_<AAAA-MM>.xlsx" (nombre saneado). Incluye todos los meses y todas las filas no ocultas, siempre expandidas (ignora el colapso, incluidos los subgrupos), con una fila de Saldo inicial, subtotales por sección y subgrupo, columnas Total anual, Total y Promedio, y las filas Neto, Saldo acumulado, Ahorro acumulado y Total disponible + ahorrado. Los montos van como números con el mismo formato de moneda de las demás exportaciones de la app. Los totales se exportan como valores calculados, no como fórmulas. No incluye la vista "Comparar con real".
- Q: ¿Qué validaciones tienen los nombres de plan, conceptos y subgrupos? → A: Todos son obligatorios y se recortan; un nombre con solo espacios cuenta como vacío. Plan: 1–80 caracteres, único entre planes sin distinguir mayúsculas ni espacios repetidos. Duplicar y "Crear escenario" proponen "<nombre> (copia)", "(copia 2)"…, recortando la base si se pasa de 80 caracteres para conservar el sufijo. Conceptos de Ingresos/Ahorros: 1–60 caracteres, únicos dentro de su sección con la misma normalización de la precarga; el mismo nombre puede repetirse en secciones distintas. Subgrupos: 1–60 caracteres, únicos dentro del plan. Renombrar aplica las mismas reglas sin compararse consigo mismo. Las filas de Gastos muestran el nombre actual de la categoría y no se renombran en el plan (el nombre se congela solo si la categoría se elimina). Un nombre inválido muestra el error en el mismo campo y no se guarda.
- Q: ¿Cómo interactúan "Agregar mes anterior" y eliminar el primer mes con el Saldo inicial? → A: El Saldo inicial siempre es el saldo antes del primer mes actual del plan y nunca se ajusta solo. Un mes agregado al inicio llega vacío (neto 0), así que los acumulados no cambian. Al eliminar el primer mes, los acumulados se recalculan con el mismo Saldo inicial; la confirmación lo advierte y muestra cuál será el nuevo primer mes. Eliminar un mes no se puede deshacer. La etiqueta dice "Saldo inicial (antes de <primer mes>)". No se puede agregar un mes anterior si el plan ya tiene 120 meses.
- Q: ¿Cómo se calcula "Incremento %"? → A: Por defecto se aplica una sola vez, sin componer, sobre el valor actual de cada celda de la fila desde el mes elegido hasta el último. Cada celda se redondea al peso entero más cercano (la mitad hacia arriba). El rango va de −100% a +1000%, con hasta 2 decimales; las celdas en 0 siguen en 0 y −100% deja todo en 0. La opción "Repetir cada 12 meses", desactivada por defecto, compone el incremento cada 12 meses contados desde el mes elegido, no desde enero: los meses 1–12 desde el elegido ×(1+p), los 13–24 ×(1+p)², y así. Antes de aplicar se ve el factor de cada tramo. Todo cuenta como un solo paso de deshacer.
- Q: ¿Las acciones de mes afectan las filas ocultas o colapsadas? → A: Sí. "Duplicar mes", "Vaciar mes" y la precarga actúan sobre todas las filas del plan, incluidas las ocultas y las colapsadas; las ocultas conservan sus valores aunque no sumen. Solo el pegado las salta, porque depende de la alineación visual. "Ocultar" mantiene la fila en el plan; "quitar" la saca del plan junto con sus montos. La confirmación de "Vaciar mes" dice "incluye N filas ocultas". En la vista previa de la precarga, un destino oculto se marca "(oculta)": se escribe y la fila sigue oculta. Las categorías que no están en el plan aparecen como "fila nueva" y se pueden desmarcar. "Duplicar mes" respeta el límite de 120 meses. Las acciones de fila (rellenar, copiar, incremento) solo afectan la fila elegida.
- Q: ¿Dónde vive la vista en la navegación y qué muestra cuando está vacía? → A: Una entrada nueva, "Plan columnar", en el sidebar justo debajo de "Simular", con ruta hermana propia (`/simular-columnar`, no bajo `/simular/`), más un enlace desde /simular. La página abre en la lista de planes. Si no hay ninguno, muestra un estado vacío con una explicación breve y el botón "Crear plan". Cada plan abre su grilla en una URL propia que funciona en pestañas y split-view; un plan inexistente o eliminado muestra "Plan no encontrado" con un enlace a la lista.

### Decisión de UI/UX (dirección recomendada)

Se evaluaron tres enfoques: (a) tarjetas por mes, (b) un formulario por mes con navegación entre meses y (c) una **grilla tipo hoja de cálculo**. Se elige **(c)** porque es la única que permite comparar meses lado a lado y ver la evolución del saldo de un vistazo, que es el objetivo central. Para que la grilla siga siendo usable con 12–60 columnas y decenas de filas:

1. **Encabezado de meses y primera columna (concepto) fijos** al desplazarse en ambos ejes; la fila de totales también queda fija abajo.
2. **Secciones colapsables** Ingresos / Gastos / Ahorros, con subgrupos colapsables dentro de Gastos; cada fila de sección/subgrupo muestra su subtotal por mes aunque esté colapsada.
3. **Años colapsables**: cada año muestra una columna de **Total anual**; colapsar un año oculta sus 12 meses y deja solo el total.
4. **Edición en línea** al estilo hoja de cálculo: clic o Enter para editar, Tab/Enter/flechas para moverse, Esc para cancelar.
5. **Acciones de relleno** desde una celda o fila: "Rellenar hacia la derecha", "Copiar a los meses…", "Aplicar incremento %" y pegar un rango copiado.
6. **Columna de totales de fila** (total y promedio mensual del concepto sobre todos los meses del plan, FR-015a).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Crear un plan columnar y proyectar meses (Priority: P1)

Como usuario, creo un plan columnar con un nombre y un mes de inicio, agrego columnas de meses (uno a uno o un año completo), registro ingresos, gastos por categoría y ahorros en cada mes, y veo por cada mes el total de ingresos, gastos, ahorros, el neto y el saldo acumulado.

**Why this priority**: Es el núcleo de la funcionalidad: sin poder crear el plan, agregar meses, editar celdas y ver los totales no hay simulación multi-mes.

**Independent Test**: Crear un plan desde enero 2027, agregar 12 meses, ingresar un ingreso de 10.000.000 en todos los meses, un gasto de 6.000.000 y un ahorro de 1.000.000; verificar que cada mes muestra neto 3.000.000 y que el saldo acumulado de diciembre es 36.000.000.

**Acceptance Scenarios**:

0. **Given** no existe ningún plan, **When** el usuario abre "Plan columnar" en el sidebar, **Then** ve un estado vacío con una explicación breve y el botón "Crear plan".
1. **Given** no existe ningún plan, **When** el usuario crea un plan "Proyección 2027" con mes de inicio enero 2027, **Then** el plan aparece en la lista de planes y se abre con la columna de enero 2027 y una fila por cada categoría existente (todas cuentan como activas, FR-009) bajo la sección Gastos, sin subgrupos y en orden alfabético.
7. **Given** una simulación existente con subgrupos, **When** el usuario crea un plan eligiendo "Copiar estructura desde simulación", **Then** la sección Gastos arranca con esos subgrupos y su orden (y con el orden y las exclusiones de categorías de esa simulación si están guardados en este navegador; si no, se avisa y se usa orden alfabético), sin montos.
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
4. **Given** una fila con valores, **When** el usuario aplica "Incremento %" de 5% desde un mes, **Then** el valor actual de cada celda desde ese mes en adelante se multiplica por 1,05 una sola vez y se redondea al peso entero más cercano (la mitad hacia arriba).
8. **Given** una fila en 1.000.000 en un plan de 36 meses, **When** el usuario aplica +5% desde julio 2027 con "Repetir cada 12 meses", **Then** jul 2027–jun 2028 quedan en 1.050.000, jul 2028–jun 2029 en 1.102.500 y los meses anteriores a julio 2027 no cambian.
5. **Given** el usuario copió un bloque de valores desde una hoja de cálculo externa, **When** pega sobre una celda, **Then** los valores se distribuyen en las filas visibles y columnas de meses a partir de esa celda (saltando filas ocultas o colapsadas, filas de totales y columnas de Total anual), se descarta lo que exceda la grilla, las celdas vacías o no numéricas del bloque no modifican la celda destino, y se muestra "N celdas pegadas, M omitidas".
6. **Given** una edición de celda o una acción masiva (rellenar, copiar, incremento, pegar, precarga, vaciar mes), **When** el usuario elige "Deshacer" (o Ctrl/Cmd+Z), **Then** las celdas afectadas vuelven a su valor anterior en un solo paso y el cambio se guarda; "Rehacer" lo vuelve a aplicar.
7. **Given** el usuario pega "1.500" y "1.250.000,50", **Then** se guardan 1500 y 1250000,50.

---

### User Story 3 - Navegar y leer horizontes largos (Priority: P2)

Como usuario con un plan de varios años, quiero que el concepto y los meses siempre estén visibles al desplazarme, colapsar secciones y años, y ver totales anuales y por fila.

**Why this priority**: Con 24–60 columnas la tabla se vuelve ilegible sin estos controles; no bloquea el núcleo pero define si la vista es útil.

**Independent Test**: En un plan de 36 meses, desplazarse al mes 30 y verificar que la columna de concepto y el encabezado siguen visibles; colapsar 2027 y verificar que solo queda su columna "Total 2027" con la suma correcta.

**Acceptance Scenarios**:

1. **Given** un plan con más meses de los que caben en pantalla, **When** el usuario se desplaza horizontal o verticalmente, **Then** la columna de concepto, el encabezado de meses y la fila de totales permanecen visibles.
2. **Given** la sección Gastos expandida, **When** el usuario la colapsa, **Then** se oculta el detalle pero la fila de sección sigue mostrando el subtotal de gastos de cada mes.
3. **Given** un año completo o parcial en el plan, **When** se muestra la tabla, **Then** aparece una columna "Total <año>" al final de sus meses; al colapsar el año solo se ve esa columna.
4. **Given** cualquier fila, **Then** una columna final muestra el total y el promedio mensual de ese concepto sobre los meses del plan; en las filas de saldo (Saldo acumulado, Ahorro acumulado, Total disponible + ahorrado) Total anual y Total muestran el valor al cierre y Promedio muestra "—" (FR-015a).
5. **Given** el usuario colapsa secciones/años, **When** vuelve a abrir el plan, **Then** se conserva el estado de colapso.

---

### User Story 4 - Gestionar conceptos (filas) (Priority: P2)

Como usuario, quiero agregar conceptos de ingreso y de ahorro con nombre libre, elegir qué categorías de gasto aparecen, agruparlas y reordenarlas, y ocultar filas que no uso.

**Why this priority**: Cada usuario proyecta conceptos distintos (salario, prima, bonos, ahorro para vivienda); sin poder ajustar filas, el plan no refleja su realidad.

**Independent Test**: Agregar el ingreso "Prima" solo con valores en junio y diciembre, el ahorro "Fondo emergencia", ocultar 3 categorías y crear el subgrupo "Hogar" con 4 categorías; verificar subtotales y que las filas ocultas no suman.

**Acceptance Scenarios**:

1. **Given** un plan, **When** el usuario agrega un concepto en Ingresos o Ahorros con un nombre, **Then** aparece como una nueva fila editable en esa sección.
2. **Given** las filas de Gastos se basan en las categorías existentes, **When** el usuario agrega una categoría nueva a la aplicación después de crear el plan, **Then** puede incluirla en el plan desde "Agregar categoría".
3. **Given** una fila, **When** el usuario la oculta, **Then** deja de mostrarse y de sumar en los totales pero conserva sus montos; puede volver a mostrarla. Si en cambio la quita del plan, la fila y sus montos se eliminan, con confirmación.
7. **Given** un concepto "Salario" en Ingresos, **When** el usuario intenta crear o renombrar otro concepto de Ingresos a " salario ", **Then** se muestra un error en el mismo campo y no se guarda; el nombre "Salario" sí se permite en Ahorros.
4. **Given** varias categorías, **When** el usuario crea un subgrupo dentro de Gastos y las asigna, **Then** el subgrupo aparece colapsable con su subtotal por mes.
5. **Given** filas dentro de una sección, **When** el usuario las reordena, **Then** el nuevo orden persiste.
6. **Given** un concepto con montos, **When** el usuario lo elimina, **Then** se le pide confirmación y, al confirmar, se eliminan sus montos de todos los meses.

---

### User Story 5 - Precargar meses desde datos existentes (Priority: P2)

Como usuario, quiero llenar un mes (o un rango) a partir de una simulación de un solo periodo existente, del presupuesto de un periodo real o de otro mes del mismo plan, para no empezar de cero.

**Why this priority**: Ahorra mucho trabajo y conecta el plan con lo que ya existe en la app, pero el plan es funcional sin esto.

**Independent Test**: Crear un plan, elegir "Precargar…" con una simulación existente y aplicarla a los 12 meses; verificar que el gasto neto por categoría (efectivo + crédito − ahorros de la simulación) y los ingresos coinciden con la simulación de origen.

**Acceptance Scenarios**:

1. **Given** una simulación de un solo periodo existente, **When** el usuario la usa para precargar uno o varios meses, **Then** el gasto neto de cada categoría (efectivo + crédito − ahorro efectivo − ahorro crédito) y sus ingresos (emparejados por nombre o como filas nuevas) se copian a esos meses; la sección Ahorros no cambia.
2. **Given** un periodo real con presupuestos e ingresos, **When** el usuario lo usa para precargar, **Then** los montos presupuestados por categoría (todos los métodos de pago sumados) y los ingresos del periodo agrupados por descripción se copian a los meses elegidos.
5. **Given** cualquier precarga, **When** el usuario la confirma, **Then** antes de aplicar se ve una vista previa del mapeo de cada origen a su fila destino (existente o "fila nueva"), con la opción "Agrupar todo en Ingreso principal".
3. **Given** meses destino que ya tienen valores, **When** se precarga, **Then** el usuario elige entre reemplazar todo o llenar solo celdas vacías antes de aplicar.
4. **Given** un mes del plan, **When** el usuario usa "Duplicar mes", **Then** se crea el mes siguiente (o se rellena uno elegido) con los mismos valores.
6. **Given** una simulación de origen, **When** se precarga un mes desde ella en modo "Reemplazar todo", sin desmarcar filas nuevas, con todos los destinos visibles y sin montos recortados a 0, **Then** el total de Gastos y de Ingresos de ese mes coincide con los totales de la simulación de origen. (Los destinos ocultos se escriben pero no suman, FR-012.)
8. **Given** una precarga que creó filas nuevas, **When** el usuario la deshace, **Then** los montos vuelven a su valor anterior y las filas creadas quedan en el plan con montos en 0, como avisó la vista previa.

---

### User Story 6 - Comparar con lo presupuestado real (Priority: P3)

Como usuario, para los meses del plan que coinciden con un periodo real de la app, quiero ver lo presupuestado y lo realmente gastado junto al valor simulado, para saber qué tan bien proyecto.

**Why this priority**: Aporta análisis, pero la planificación hacia adelante funciona sin ello.

**Independent Test**: Con un plan que incluye un mes ya existente como periodo real, activar "Comparar con real" y verificar que cada celda de categoría muestra el presupuesto real y el gasto real de ese periodo junto al simulado.

**Acceptance Scenarios**:

1. **Given** un mes del plan que corresponde a un periodo real, **When** el usuario activa "Comparar con real", **Then** cada celda de gasto muestra el simulado y, como referencia de solo lectura, el presupuesto real y el gasto real de esa categoría (todos los métodos de pago, sin gastos pendientes ni transferencias entre fondos; un tooltip lo aclara: "Excluye pendientes y transferencias entre fondos"), con la diferencia resaltada; la fila de total de Ingresos muestra el ingreso real del periodo frente al simulado.
2. **Given** un mes sin periodo real, **When** la comparación está activa, **Then** esas celdas muestran solo el simulado sin error.

---

### User Story 7 - Gestionar y exportar planes (Priority: P3)

Como usuario, quiero listar, renombrar, duplicar y eliminar planes columnares, y exportar la tabla a Excel.

**Why this priority**: Gestión y salida de datos; útil pero secundaria al modelado.

**Independent Test**: Duplicar un plan, renombrarlo, cambiar un valor en la copia y verificar que el original no cambia; exportar a Excel y verificar que el archivo tiene los mismos meses, filas y totales.

**Acceptance Scenarios**:

1. **Given** un plan, **When** el usuario lo duplica, **Then** se crea una copia independiente con todos sus meses, conceptos, montos y saldo inicial.
2. **Given** un plan, **When** el usuario lo elimina y confirma, **Then** desaparece de la lista junto con todos sus datos.
3. **Given** un plan, **When** el usuario exporta, **Then** obtiene un archivo .xlsx de una hoja con los meses como columnas, las filas no ocultas siempre expandidas (aunque estén colapsadas en pantalla), fila de Saldo inicial, subtotales por sección y subgrupo, totales anuales, Total y Promedio, Neto, Saldo acumulado, Ahorro acumulado y Total disponible + ahorrado, con montos numéricos.

---

### Edge Cases

- **Plan sin meses**: no puede existir; crear un plan siempre crea al menos su mes de inicio, y no se permite eliminar el último mes.
- **Eliminar un mes intermedio**: no se permite (dejaría un hueco en la serie); en su lugar el usuario puede "Vaciar mes", que pone todas sus celdas en 0 con confirmación. Al eliminar el primer o el último mes, el saldo acumulado se recalcula.
- **Agregar mes antes del inicio**: el usuario puede extender el plan hacia atrás ("Agregar mes anterior"). El mes nuevo llega vacío y el Saldo inicial pasa a aplicarse antes de él, sin ajustarse, así que los acumulados no cambian. Al eliminar el primer mes, los acumulados se recalculan con el mismo Saldo inicial y la confirmación lo advierte.
- **Nombres duplicados o inválidos**: los nombres vacíos, los que superan su largo máximo o los que repiten otro nombre (sin distinguir mayúsculas ni espacios, dentro del mismo ámbito) se rechazan en el mismo campo y no se guardan.
- **Plan inexistente**: abrir la URL de un plan eliminado o que no existe muestra "Plan no encontrado" con un enlace a la lista.
- **Acciones de mes con filas ocultas**: "Duplicar mes", "Vaciar mes" y la precarga incluyen las filas ocultas y colapsadas; la confirmación de "Vaciar mes" indica cuántas filas ocultas se verán afectadas.
- **Límite de horizonte**: un plan admite hasta 120 meses (10 años); al superarlo se informa y no se agregan columnas.
- **Valores inválidos**: texto, negativos en ingresos/gastos/ahorros, o más de 2 decimales se rechazan con mensaje en la celda; la celda conserva su valor anterior. Una celda vacía equivale a 0. Al escribir en una celda se aceptan los mismos formatos que al pegar ("$", espacios, punto de miles, coma decimal; FR-020).
- **Montos grandes**: se soportan valores de hasta 999.999.999.999 sin pérdida de precisión en totales y acumulados.
- **Categoría eliminada en la app**: la fila se mantiene en el plan con su nombre y montos, marcada como "categoría eliminada".
- **Categoría inactiva en la app**: no aplica hoy, porque `categories` no tiene un estado activo/inactivo (research R14). Toda categoría existente cuenta como activa y entra en los planes nuevos; el usuario puede quitarla del plan o volver a agregarla con "Agregar categoría".
- **Precarga con categorías que no están en el plan**: se agregan como filas nuevas en Gastos (el usuario puede desmarcarlas en la vista previa).
- **Saldo acumulado negativo**: el mes se resalta en rojo; el primer mes en que el saldo se vuelve negativo se señala explícitamente.
- **Fallo al guardar** (sin conexión o error del servidor): la celda queda marcada como "no guardada", se reintenta y se avisa al usuario; el valor no se pierde mientras la página esté abierta.
- **Pantalla angosta (móvil, < 768 px)**: misma grilla desplazable con la columna de concepto fija y angosta; edición celda a celda por toque; las acciones de fila se abren desde el botón "⋯" de la fila. Pegar bloques, seleccionar rangos y los atajos de teclado son solo de escritorio.
- **Pegado ambiguo o parcial**: un punto seguido de exactamente 3 dígitos es de miles ("1.500" = 1500) y una sola coma es decimal ("1,500" = 1,5); las celdas vacías del bloque no sobrescriben (a diferencia de vaciar una celda al editarla, que la deja en 0); las celdas inválidas se omiten individualmente y se informa el conteo.
- **Deshacer tras un cambio estructural**: los pasos de deshacer que apunten a filas o meses ya eliminados se descartan sin error.
- **Copiar estructura sin datos locales**: si la simulación de origen no tiene orden ni exclusiones guardados en este navegador, se copian solo sus subgrupos, se usa orden alfabético y se avisa.

## Requirements *(mandatory)*

### Functional Requirements

**Planes**

- **FR-001**: El sistema MUST permitir crear un plan columnar con nombre, mes/año de inicio, saldo inicial opcional (por defecto 0; puede ser negativo, hasta ±999.999.999.999 con 2 decimales) y una cantidad inicial de meses (1, 12, 24 o 36; por defecto 12).
- **FR-002**: El sistema MUST listar los planes existentes con nombre, rango de meses y fecha de última modificación, y permitir abrir, renombrar, duplicar y eliminar (con confirmación) cada uno.
- **FR-002a**: Los nombres MUST validarse al crear y al renombrar. Todos son obligatorios, se recortan y uno con solo espacios cuenta como vacío. Plan: 1–80 caracteres, único entre planes. Conceptos de Ingresos/Ahorros: 1–60 caracteres, únicos dentro de su sección. Subgrupos: 1–60 caracteres, únicos dentro del plan. La unicidad no distingue mayúsculas ni espacios (la misma normalización de la precarga) y no compara el nombre consigo mismo al renombrar. Duplicar y "Crear escenario" MUST proponer "<nombre> (copia)", "(copia 2)"…, recortando la base para no pasar de 80 caracteres. Las filas de Gastos muestran el nombre actual de su categoría y no se renombran en el plan. Un nombre inválido muestra el error en el mismo campo y no se guarda.
- **FR-002b**: La vista MUST tener una entrada "Plan columnar" en el sidebar, justo debajo de "Simular", con ruta propia hermana de las demás simulaciones (no bajo `/simular/`), y un enlace desde /simular. Al entrar MUST mostrarse la lista de planes, o un estado vacío con una explicación breve y el botón "Crear plan" si no hay ninguno. Cada plan MUST tener una URL propia que funcione en pestañas y split-view; una URL de un plan inexistente MUST mostrar "Plan no encontrado" con un enlace a la lista.
- **FR-003**: Los planes columnares MUST ser independientes de las simulaciones de un solo periodo existentes; estas no cambian de comportamiento.

**Columnas (meses)**

- **FR-004**: Los usuarios MUST poder agregar un mes al final, un mes al inicio, o un año completo (12 meses) al final del plan.
- **FR-005**: Los meses de un plan MUST ser consecutivos y estar ordenados cronológicamente; solo se pueden eliminar el primer o el último mes, con confirmación si contienen valores, y nunca el único mes restante.
- **FR-005a**: El Saldo inicial MUST significar siempre "saldo antes del primer mes actual del plan" y mostrarse como "Saldo inicial (antes de <primer mes>)". Agregar un mes anterior (que llega vacío) o eliminar el primer mes MUST NOT modificar su valor. La confirmación de eliminar el primer mes MUST advertir que los acumulados se recalculan y mostrar cuál será el nuevo primer mes.
- **FR-006**: Un plan MUST admitir como máximo 120 meses (incluye agregar mes anterior, agregar año y duplicar mes).
- **FR-007**: Los usuarios MUST poder duplicar los valores de un mes en otro mes del plan.
- **FR-007a**: Las acciones de mes (Duplicar mes, Vaciar mes, precarga) MUST actuar sobre todas las filas del plan, incluidas las ocultas y las colapsadas; solo el pegado las salta. La confirmación de "Vaciar mes" MUST indicar cuántas filas ocultas incluye. Las acciones de fila MUST afectar solo la fila elegida.

**Filas (conceptos)**

- **FR-008**: La tabla MUST tener tres secciones en este orden: **Ingresos**, **Gastos** y **Ahorros**.
- **FR-009**: Al crear un plan, la sección Gastos MUST incluir una fila por cada categoría activa de la aplicación (hoy, todas las categorías existentes, porque no hay estado inactivo; research R14), sin subgrupos y en orden alfabético; Ingresos y Ahorros comienzan con una fila por defecto cada una ("Ingreso principal", "Ahorro").
- **FR-009a**: Al crear un plan, el usuario MAY elegir "Copiar estructura desde simulación": el sistema MUST copiar los subgrupos de esa simulación y su orden y, si están guardados en el navegador actual, su orden de categorías y sus categorías excluidas; si no lo están, MUST avisarlo y usar orden alfabético. No se copian montos, y la estructura del plan queda independiente de la simulación.
- **FR-010**: Los usuarios MUST poder agregar, renombrar, eliminar (con confirmación) y reordenar conceptos de Ingresos y Ahorros con nombre libre.
- **FR-011**: Los usuarios MUST poder agregar o quitar categorías de la sección Gastos, ocultar/mostrar filas, y agrupar categorías en subgrupos colapsables dentro de Gastos. "Ocultar" mantiene la fila y sus montos en el plan; "quitar" elimina la fila y sus montos, con confirmación.
- **FR-012**: Las filas ocultas MUST no sumar en ningún total, aunque conserven sus montos.

**Celdas y cálculos**

- **FR-013**: Cada celda MUST guardar un monto simulado no negativo (en pesos, hasta 2 decimales) para un concepto en un mes; una celda vacía vale 0.
- **FR-014**: Para cada mes el sistema MUST calcular y mostrar: total de Ingresos, total de Gastos, total de Ahorros, **Neto del mes = Ingresos − Gastos − Ahorros**, y **Saldo acumulado = Saldo inicial + suma de los Netos desde el primer mes hasta ese mes**. También MUST mostrar el **Ahorro acumulado** (suma de Ahorros hasta ese mes) y la fila derivada **Total disponible + ahorrado = Saldo acumulado + Ahorro acumulado** (no se guarda; se calcula).
- **FR-015**: El sistema MUST mostrar subtotales por mes para cada sección y subgrupo, una columna de **Total anual** por cada año presente en el plan, y una columna final con el **total y el promedio mensual** de cada fila.
- **FR-015a**: Las columnas de agregados dependen del tipo de fila:
  - **Filas de flujo** (conceptos, subtotales de sección y subgrupo, Neto): Total anual = suma de los meses de ese año en el plan; Total = suma de todos los meses del plan; Promedio = Total ÷ número de meses del plan (los meses en 0 cuentan).
  - **Filas de saldo** (Saldo acumulado, Ahorro acumulado, Total disponible + ahorrado): Total anual = valor al último mes de ese año presente en el plan (cierre del año, también con años parciales); Total = valor al último mes del plan; Promedio = vacío ("—" en pantalla, celda vacía en Excel). En pantalla, esas celdas llevan el tooltip "Valor al cierre".
  - **Redondeo**: el Promedio se calcula exacto y se redondea al peso entero, alejándose de cero en la mitad (−2,5 → −3; 2,5 → 3), solo para mostrarlo y exportarlo; nunca alimenta otro total.
- **FR-016**: Todo total MUST recalcularse inmediatamente al cambiar cualquier celda, fila o mes, sin recargar la página.
- **FR-017**: Los valores negativos de Neto y Saldo acumulado MUST resaltarse visualmente; el primer mes con saldo acumulado negativo MUST señalarse.

**Interacción tipo hoja de cálculo**

- **FR-018**: El encabezado de meses, la columna de conceptos y la fila de totales MUST permanecer visibles al desplazarse.
- **FR-019**: Las celdas MUST editarse en línea; Tab, Shift+Tab, Enter, Shift+Enter y las flechas MUST mover la selección; Esc MUST cancelar la edición.
- **FR-020**: Los usuarios MUST poder: rellenar un valor hacia la derecha hasta el último mes; copiar un valor a un rango de meses elegido; aplicar un incremento/decremento porcentual a una fila desde un mes dado (de −100% a +1000%, hasta 2 decimales, aplicado una sola vez sobre el valor actual de cada celda y redondeado por celda al peso entero más cercano, la mitad hacia arriba; con la opción "Repetir cada 12 meses", desactivada por defecto, se compone cada 12 meses contados desde el mes elegido: ×(1+p) en los meses 1–12, ×(1+p)² en los 13–24, y así; antes de aplicar se muestra el factor de cada tramo); y pegar un bloque rectangular de valores copiado desde una hoja de cálculo externa. Reglas de pegado: números con o sin "$", espacios y separadores colombianos (punto de miles, coma decimal; un punto seguido de exactamente 3 dígitos es de miles, una sola coma es siempre decimal —"1,500" = 1,5—, varias comas son de miles, y con punto y coma a la vez el último separador es el decimal; casos de referencia en research R6); solo sobre filas visibles y columnas de meses (salta filas ocultas, colapsadas y de totales, y columnas de Total anual); lo que exceda la grilla se descarta sin crear meses ni filas; las celdas vacías del bloque se saltan y las inválidas se omiten individualmente; al terminar MUST mostrarse "N celdas pegadas, M omitidas" y un aviso si se saltaron filas ocultas o colapsadas; bloque máximo de 120 columnas × 200 filas.
- **FR-021**: El sistema MUST ofrecer deshacer/rehacer de hasta 20 pasos durante la sesión (Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z y botones). Cada edición de celda y cada acción masiva (relleno, copia, incremento, pegado, precarga, vaciar mes) cuenta como un paso, y deshacerla o rehacerla se guarda automáticamente como un único lote. Los cambios estructurales (eliminar fila, mes o plan; crear; renombrar) no se deshacen y piden confirmación; los pasos que apunten a filas o meses eliminados se descartan. Deshacer una precarga MUST restaurar los montos previos de las celdas, pero MUST NOT eliminar las filas que la precarga creó: quedan en el plan con montos en 0, y la vista previa MUST avisarlo ("Se crearán N filas nuevas; deshacer no las elimina."). "Duplicar mes" sobre un mes existente es un paso deshacible; duplicar hacia un mes nuevo al final agrega el mes (estructural): deshacer no lo elimina, solo restaura sus celdas a 0. La pila se pierde al recargar o cerrar el plan.
- **FR-021a**: En pantallas de menos de 768 px, la grilla MUST mantenerse (sin vista alternativa), con la columna de concepto fija, edición celda a celda por toque, y las acciones de fila (Rellenar hacia la derecha, Copiar a los meses…, Incremento %) MUST estar disponibles desde un botón "⋯" por fila. Ese menú también ofrece "Duplicar mes…" como atajo: es una acción de mes, pide el mes de origen y el destino, y actúa sobre todas las filas (FR-007a), no solo la fila del menú. Pegar bloques, seleccionar rangos y los atajos de teclado solo son obligatorios en escritorio.
- **FR-022**: Las secciones, subgrupos y años MUST poder colapsarse y expandirse; el estado de colapso MUST conservarse por plan.
- **FR-023**: Los montos MUST mostrarse con formato de moneda colombiana (separador de miles, sin decimales cuando sean enteros) y la interfaz MUST estar en español.

**Persistencia**

- **FR-024**: Cada cambio de celda, fila, mes o configuración MUST guardarse automáticamente sin botón "Guardar"; el usuario MUST ver un indicador del estado de guardado (guardando / guardado / error).
- **FR-025**: Ante un fallo de guardado, el sistema MUST conservar el valor en pantalla, marcarlo como pendiente, reintentar y avisar al usuario.

**Precarga y comparación**

- **FR-026**: Los usuarios MUST poder precargar uno o varios meses desde: una simulación de un solo periodo existente, el presupuesto de un periodo real, o otro mes del mismo plan; eligiendo "reemplazar todo" o "solo celdas vacías". Reglas de mapeo:
  - Desde una simulación, el gasto por categoría es efectivo + crédito − ahorro efectivo − ahorro crédito (el "ahorro" de la simulación es un recorte de gasto), y la sección Ahorros del plan no se modifica.
  - Desde un periodo real, se copian los presupuestos por categoría (todos los métodos de pago sumados) y los ingresos del periodo agrupados por descripción.
  - Los ingresos se emparejan por nombre normalizado (sin distinguir mayúsculas ni espacios) con filas de Ingresos existentes. Si no hay coincidencia se crea una fila nueva, y los nombres repetidos en el origen se suman.
  - Las categorías que no están en el plan se agregan como filas de Gastos; en la vista previa aparecen como "fila nueva" y se pueden desmarcar.
  - Los destinos ocultos se escriben y siguen ocultos; la vista previa los marca "(oculta)".
  - Antes de aplicar, el sistema MUST mostrar una vista previa del mapeo (origen → fila destino o "fila nueva"), con la opción "Agrupar todo en Ingreso principal". Esa opción suma todos los ingresos del origen en la primera fila de Ingresos del plan (por orden); si la sección está vacía, crea la fila "Ingreso principal".
- **FR-027**: Los usuarios MUST poder activar una vista "Comparar con real" que, para los meses del plan cuyo mes y año coincidan con un periodo real existente, muestre junto a cada gasto simulado el presupuesto real y el gasto real de esa categoría (solo lectura) y su diferencia, y en la fila de total de Ingresos el ingreso real del periodo frente al simulado. El gasto real MUST ser la suma de los gastos de esa categoría y periodo de todos los métodos de pago (efectivo, débito y crédito), excluyendo los pendientes y las transferencias entre fondos (gastos con fondo destino). Puede diferir del dashboard por categoría, que sí incluye las transferencias; la UI MUST aclararlo con el tooltip "Excluye pendientes y transferencias entre fondos". El presupuesto real suma todos los métodos de pago.

**Exportación**

- **FR-028**: Los usuarios MUST poder exportar el plan a un archivo .xlsx de una sola hoja llamado "<plan>-<AAAA-MM>_<AAAA-MM>.xlsx" (nombre saneado), con meses como columnas y todas las filas no ocultas como filas, siempre expandidas sin importar el estado de colapso (subgrupos incluidos). MUST incluir una fila "Saldo inicial (antes de <primer mes>)" con el valor solo en la columna del primer mes (las demás columnas, incluidas Total anual, Total y Promedio, quedan vacías, no en 0), subtotales por sección y subgrupo, columnas Total anual, Total y Promedio según FR-015a, y las filas Neto, Saldo acumulado, Ahorro acumulado y Total disponible + ahorrado. Los montos MUST ser numéricos, con el mismo formato de moneda de las demás exportaciones de la app; los totales se exportan como valores calculados (no fórmulas) y la vista "Comparar con real" no se exporta.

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

- **"Presupuestado y simulado"** se interpreta así: el valor que el usuario ingresa en cada celda es el **monto simulado/presupuestado** del plan (un solo valor por celda); lo **presupuestado real** de la app se muestra como referencia de solo lectura (User Story 6) y como fuente de precarga (User Story 5). No se registran dos valores editables por celda. Los escenarios alternativos se hacen duplicando el plan (confirmado en Clarifications).
- Cada celda guarda un único monto; no se distingue método de pago (efectivo/crédito) en el plan columnar, y el gasto se registra en el mes en que ocurre (no en el mes de pago de la tarjeta), por lo que el saldo acumulado no modela el desfase de caja del crédito.
- "Todo lo que suma (incluyendo posibles ahorros)": los ahorros son una sección propia que **resta** del neto disponible del mes pero se acumula aparte como Ahorro acumulado; los ingresos son las filas que suman. Los "ahorros" de la sección Ahorros son dinero apartado, a diferencia del ahorro por categoría de la simulación de un solo periodo, que es un recorte de gasto.
- La aplicación es de un solo usuario (autenticación por contraseña existente); no hay permisos por plan ni edición colaborativa.
- Moneda única: pesos colombianos; no hay conversión de monedas ni ajuste automático por inflación más allá de la acción manual "Incremento %".
- El plan columnar no afecta saldos de fondos, periodos, presupuestos ni gastos reales; es solo simulación.
- No se modelan fondos por fila en esta versión.
- El pegado de bloques, la selección de rangos y los atajos de teclado son solo de escritorio; en móvil la tabla es navegable, editable celda a celda y las acciones de fila están en el botón "⋯" (FR-021a).
- Deshacer/rehacer es una pila en sesión de hasta 20 pasos (FR-021); no se requiere historial persistente de versiones.
- En la simulación de un solo periodo, el orden de categorías y las categorías excluidas se guardan en el navegador, no en el servidor; por eso "Copiar estructura desde simulación" solo puede traerlos si existen en el navegador actual.
- La nueva vista se ubica en el sidebar justo debajo de "Simular", con su propia ruta hermana (FR-002b).
