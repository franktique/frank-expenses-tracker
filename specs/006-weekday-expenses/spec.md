# Feature Specification: Gastos por día de la semana y calendario del mes

**Feature Branch**: `franktique/feature/gastos-x-dia-semana`

**Created**: 2026-12-28

**Status**: Draft

**Input**: User description: "quiero agregar una nueva opción de menú, donde pueda ver los gastos acumulados para cada día de la semana (lunes, martes, etc.) o cambiar a una vista de calendario del mes. En la vista de 7 días (lunes a domingo), quiero ser capaz de agrupar no solo por un periodo, sino por muchos periodos. Mi meta es poder identificar en diferentes temporalidades en qué días de la semana se concentran la mayor cantidad de gastos: al año, por meses o dentro de un mismo mes."

## Clarifications

### Session 2026-12-28

- Q: ¿Las transferencias entre fondos cuentan como gasto en esta función? → A: No. Mover dinero entre fondos no es gastarlo: se excluyen de todas las cifras y, si hay, se avisa su cantidad y monto para poder cuadrar con el panel principal, que sí las suma.
- Q: ¿Cómo se trata un gasto cuya fecha cae fuera del mes de su periodo? → A: La vista de 7 días agrupa por el periodo del gasto y el calendario por su fecha real; cada vista avisa cuántos gastos y qué monto cruzan de mes.
- Q: ¿Qué fechas y qué gastos entran en el promedio por ocurrencia? → A: Las fechas de los meses de los periodos elegidos, cada una una sola vez y hasta hoy inclusive; solo se promedian gastos con fecha dentro de ese conjunto, y los demás siguen en el total con un aviso.
- Q: ¿Cómo se distingue esta función de las pantallas parecidas que ya existen? → A: Es una función aparte que no cambia ninguna de ellas, se llama "Gastos por día de la semana" e indica que muestra gasto real confirmado, no presupuesto.
- Q: ¿Cómo se evita que un solo gasto grande, como un arriendo, haga parecer habitual el día de mayor gasto? → A: El gasto cuenta completo, pero cada día destacado muestra su gasto más grande y qué parte de su total representa; no se añade un filtro en esta entrega.
- Q: ¿Qué mes muestra el calendario al abrirlo y cómo se relaciona con los periodos elegidos? → A: El del periodo elegido más reciente que no sea futuro; si todos son futuros, el más próximo; sin selección, el mes actual. Navegar de mes no cambia los periodos elegidos; cambiar los periodos sí vuelve a colocar el calendario con esa regla.
- Q: ¿Cómo se evita confundir el promedio con el porcentaje? → A: No se muestran juntos en los días: con "Total" cada día muestra su monto y su porcentaje del total; con "Promedio" muestra el promedio y cuántas veces ocurre ese día, sin porcentaje.
- Q: ¿Cómo se eligen y se quitan muchos periodos? → A: En un selector agrupado por año, donde cada año se marca o desmarca entero, con acciones para elegir todos, quitar todos y volver al periodo activo. Cada cambio se aplica al momento y el selector sigue abierto.
- Q: ¿Qué se conserva al cambiar de vista, cambiar de pantalla o recargar? → A: Vista, periodos, medida y mes se conservan en la misma pestaña del navegador hasta cerrarla. Dos instancias visibles a la vez no se afectan. Si el usuario no ha cambiado los periodos, la función sigue al periodo activo.
- Q: ¿Qué se ve primero y qué queda en segundo plano, también en teléfono? → A: Primero una frase con el día de mayor gasto y luego los siete días. El número de gastos pasa al detalle del día, el desglose empieza plegado y dos o más avisos se resumen en una línea que se despliega.
- Q: ¿Cómo se redondean las cifras y cuándo hay empate? → A: Se calcula con montos exactos y se redondea solo al mostrar, a pesos y porcentajes enteros, sin ajustar los porcentajes para que sumen 100. Hay empate cuando los valores redondeados a pesos son iguales, porque es lo que el usuario ve. Solo se abrevian los montos de fechas y columnas del calendario.
- Q: ¿Qué efecto tiene un monto en cero o negativo? → A: La aplicación exige montos positivos al registrar, así que es un caso excepcional: suma con su signo, como en el panel principal, pero un valor de cero o menos nunca se destaca ni tiene intensidad, y los porcentajes se omiten si algún día es negativo o el total no es positivo.
- Q: ¿Qué hace el promedio del desglose con un gasto que cruza de mes? → A: No entra en la fila de su periodo. Una sola línea dentro del desglose, solo con "Promedio" y solo si ocurre, indica cuántos gastos y qué monto quedaron fuera de las filas.
- Q: ¿Qué cubre el límite de 2 segundos y cómo se muestran las listas muy largas? → A: Cubre abrir la función, cambiar periodos, abrir el calendario, cambiar de mes y abrir o ampliar un detalle. El detalle muestra los 100 gastos de mayor monto y permite mostrar 100 más cada vez; su número y su suma son siempre los de todos los gastos.
- Q: ¿Qué se muestra si los periodos elegidos no tienen gastos? → A: Un mensaje en lugar de la frase principal y los siete días en cero, sin destacar ninguno. Solo sin periodos elegidos se ocultan los siete días.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Ver en qué días de la semana se concentra el gasto (Priority: P1)

Como usuario, quiero abrir una opción nueva del menú y ver, de lunes a domingo, cuánto gasté en total cada día de la semana en un periodo, para reconocer qué días gasto más.

**Why this priority**: Es el centro del encargo: sin los siete totales no hay nada que agrupar ni comparar.

**Independent Test**: Con un periodo de gastos conocidos, abrir la opción del menú y comprobar que los siete totales, el porcentaje de cada día y el día de mayor gasto coinciden con el cálculo a mano.

**Acceptance Scenarios**:

1. **Given** la aplicación abierta, **When** el usuario pulsa "Gastos por día de la semana" en el menú, **Then** se abre la vista de 7 días con el periodo activo ya seleccionado, si en esa pestaña del navegador no había elegido otros periodos ni otra vista.
2. **Given** un periodo con gastos en varios días, **When** se muestra la vista de 7 días, **Then** aparecen siempre los siete días en orden de lunes a domingo, cada uno con su total y su porcentaje del total.
3. **Given** un periodo con gastos, **When** se muestra la vista, **Then** lo primero que se lee es una frase que nombra el día con mayor total y su monto, y ese día está destacado, no solo con color, junto con su gasto más grande y el porcentaje que ese gasto representa del total del día.
4. **Given** un periodo sin gastos los domingos, **When** se muestra la vista, **Then** el domingo aparece en cero.
5. **Given** la vista de 7 días, **When** el usuario elige un día de la semana, **Then** ve cuántos gastos forman ese total y la lista de ellos, con fecha, periodo, categoría, descripción y monto, del más reciente al más antiguo, y su suma coincide con el total.
6. **Given** un periodo con gastos confirmados por 100 000 y una transferencia entre fondos confirmada de 20 000, **When** se muestra la vista, **Then** los siete días suman 100 000 y un aviso indica que se excluyó 1 transferencia por 20 000.
7. **Given** un gasto del periodo de septiembre con fecha 31 de agosto, **When** el usuario ve el periodo de septiembre, **Then** el gasto suma en el día de la semana del 31 de agosto y un aviso indica que 1 gasto, con su monto, tiene fecha fuera del mes de su periodo.
8. **Given** una selección con dos o más avisos, **When** se muestra la vista, **Then** aparece una sola línea con el número de avisos, debajo de los siete días, y al desplegarla se lee cada uno con su cantidad y monto.
9. **Given** un teléfono de 360 px de ancho, **When** se muestra la vista de 7 días, **Then** los siete días aparecen uno debajo de otro, con nombre, monto y porcentaje completos y sin desplazamiento horizontal.
10. **Given** un lunes con 100,40 y un martes con 100,49, los mayores de la selección, **When** se muestra la vista, **Then** ambos aparecen con 100 y ambos se destacan como empatados.
11. **Given** un día con 250 gastos, **When** el usuario lo elige, **Then** ve los 100 de mayor monto, el número 250 y la suma de los 250, y al pulsar "Mostrar más" dos veces ve todos, sin repetidos ni faltantes.
12. **Given** un periodo con un gasto confirmado y verificado, otro confirmado sin verificar y otro pendiente, **When** se muestra la vista, **Then** suman los dos confirmados y no el pendiente, y la página indica que muestra gasto real confirmado, no presupuesto.

---

### User Story 2 - Agrupar muchos periodos en la vista de 7 días (Priority: P1)

Como usuario, quiero elegir varios periodos a la vez, incluido un año completo, y ver sus gastos sumados por día de la semana, para saber si el patrón se mantiene más allá de un mes.

**Why this priority**: El usuario lo pide de forma expresa y sin ello no se puede responder "al año".

**Independent Test**: Elegir tres periodos conocidos y comprobar que cada día suma los tres; pulsar un año y comprobar que quedan elegidos todos sus periodos.

**Acceptance Scenarios**:

1. **Given** la vista de 7 días, **When** el usuario elige varios periodos, consecutivos o no, **Then** cada día muestra la suma de todos ellos, se indica cuántos están incluidos y el selector muestra cuáles.
2. **Given** periodos de varios años, **When** el usuario marca un año en el selector, **Then** se añaden a la selección todos los periodos existentes de ese año, y si lo desmarca se quitan todos.
3. **Given** varios periodos elegidos, **When** el usuario cambia de total a promedio, **Then** cada día muestra la suma de sus gastos con fecha dentro de las fechas consideradas, dividida entre las veces que ese día de la semana ocurre en ellas, para que un día que cae cinco veces no parezca mayor solo por eso.
4. **Given** varios periodos elegidos, **When** el usuario quita todos, **Then** la vista pide elegir al menos uno y no muestra cifras anteriores.
5. **Given** la medida promedio y un gasto cuya fecha no está entre las fechas consideradas, **When** se muestra la vista, **Then** el gasto no entra en el promedio, sigue en el total y un aviso indica cuántos gastos y qué monto quedaron fuera del promedio.
6. **Given** la medida promedio, **When** el usuario mira un día, **Then** ve su promedio y cuántas veces ocurre ese día en las fechas consideradas, por ejemplo "13 viernes", y no ve porcentaje del total.
7. **Given** la medida promedio, **When** el usuario elige un día, **Then** ve los gastos incluidos en el promedio, su suma, las veces que ocurre el día y el promedio que resulta.
8. **Given** solo agosto de 2026 elegido, **When** el usuario abre el selector, quita todos y marca 2025, **Then** ve solo los periodos de 2025 en tres acciones.
9. **Given** un año con algunos periodos elegidos, **When** el usuario mira el selector, **Then** el año aparece como parcialmente elegido, y marcarlo elige los que faltan.
10. **Given** varios periodos elegidos y la medida promedio, **When** el usuario pasa a "Calendario" y vuelve, o recarga la página, **Then** encuentra los mismos periodos y la misma medida.
11. **Given** la función abierta en dos pestañas del navegador, **When** el usuario cambia los periodos en una, **Then** la otra conserva los suyos, también después de recargar.
12. **Given** la vista de 7 días, **When** el usuario elige solo agosto de 2026, luego los 12 periodos de 2025 y luego 3 periodos sueltos, **Then** el resumen muestra el nombre de agosto de 2026, después 2025 con 12 periodos y después 3 periodos.

---

### User Story 3 - Ver los gastos en un calendario del mes (Priority: P1)

Como usuario, quiero cambiar a un calendario del mes con lo gastado cada día, para ver en qué fechas y semanas concretas se concentra el gasto dentro de un mismo mes.

**Why this priority**: Es la segunda vista que el usuario nombra y la que responde "dentro de un mismo mes".

**Independent Test**: Cambiar a calendario en un mes con gastos conocidos y comprobar el monto de cada fecha, el total por columna de día y la navegación a otro mes.

**Acceptance Scenarios**:

1. **Given** la vista de 7 días, **When** el usuario cambia a "Calendario", **Then** ve el mes en semanas de lunes a domingo, con el total gastado en cada fecha.
2. **Given** el calendario, **When** hay fechas con distinto gasto, **Then** la intensidad visual de cada fecha es proporcional a su gasto respecto a la fecha de mayor gasto del mes y el monto se puede leer.
3. **Given** el calendario de un mes, **When** el usuario pasa al mes anterior o siguiente, **Then** el calendario muestra ese mes con sus propios gastos.
4. **Given** el calendario, **When** el usuario elige una fecha, **Then** ve los gastos de esa fecha, con el periodo de cada uno, y su suma coincide con el total mostrado.
5. **Given** el calendario, **When** el usuario mira cada columna, **Then** ve el total del mes para ese día de la semana, y las siete columnas suman el total del mes, que también se muestra.
6. **Given** el calendario de agosto y un gasto del periodo de septiembre con fecha 31 de agosto, **When** el usuario mira el calendario, **Then** el gasto aparece el 31 de agosto y un aviso indica que 1 gasto del mes, con su monto, pertenece a un periodo de otro mes.
7. **Given** elegidos junio, julio y un periodo futuro, **When** el usuario abre "Calendario" por primera vez, **Then** se muestra julio.
8. **Given** el calendario abierto en julio, **When** el usuario pasa a mayo y vuelve a "7 días", **Then** los periodos elegidos no han cambiado, y al regresar al calendario sigue en mayo.
9. **Given** el calendario dejado en mayo, **When** el usuario cambia los periodos elegidos en "7 días" y abre "Calendario", **Then** se muestra el mes que corresponde a la nueva selección.
10. **Given** un mes con gastos, **When** se muestra el calendario, **Then** una frase nombra el día de la semana con mayor total de ese mes y su columna está destacada, no solo con color.
11. **Given** un teléfono de 360 px de ancho, **When** se muestra el calendario, **Then** se ven las siete columnas sin desplazamiento horizontal, con montos abreviados si no caben, y al elegir una fecha o enfocar o pulsar el total de una columna se lee su monto completo.

---

### User Story 4 - Comparar el patrón mes a mes (Priority: P2)

Como usuario, quiero ver los periodos elegidos uno junto a otro, cada uno con sus siete días, para saber si el día de mayor gasto cambia entre meses.

**Why this priority**: Responde "por meses". La suma de varios periodos oculta las diferencias entre ellos, pero la función ya es útil sin esta comparación.

**Independent Test**: Con dos periodos cuyo día de mayor gasto es distinto, activar el desglose y comprobar que cada uno muestra sus siete valores y su propio día de mayor gasto.

**Acceptance Scenarios**:

1. **Given** dos o más periodos elegidos, **When** el usuario despliega el desglose por periodo, que empieza plegado, **Then** ve una fila por periodo, identificada por su nombre y en orden cronológico, con sus siete días y su día de mayor gasto destacado.
2. **Given** el desglose con la medida total, **When** el usuario suma una columna, **Then** el resultado coincide con el total agrupado de ese día, antes de redondear.
3. **Given** un solo periodo elegido, **When** se muestra la vista, **Then** no aparece un desglose redundante.
4. **Given** un teléfono de 360 px de ancho y el desglose desplegado, **When** el usuario lo recorre, **Then** el nombre del periodo y su día de mayor gasto se leen sin desplazarse, y solo el desglose, no la página, se desplaza en horizontal para ver los siete valores.
5. **Given** agosto y septiembre elegidos, la medida promedio y un gasto de 50 000 del periodo de septiembre con fecha 31 de agosto, **When** el usuario despliega el desglose, **Then** ese gasto cuenta en el promedio agrupado, no cuenta en la fila de septiembre ni en la de agosto, y una línea dentro del desglose indica que 1 gasto por 50 000 quedó fuera de las filas.

---

### Edge Cases

- **Selección o mes sin gastos**: un mensaje sustituye a la frase principal, los días o fechas aparecen en cero, sin porcentajes, y no se destaca ninguno.
- **Empate en el mayor valor**: se destacan y se nombran todos los días empatados, según FR-021. Si varios gastos empatan como el más grande de un día, se muestra el de fecha más reciente.
- **Gasto con fecha fuera del mes de su periodo**: en la vista de 7 días cuenta en el periodo al que pertenece y en el día de la semana de su fecha; en el calendario aparece en su fecha real. Ambas vistas lo avisan.
- **Mes sin periodo creado**: el calendario se muestra con sus fechas en cero.
- **Periodo en curso**: los días posteriores a hoy no cuentan como ocurrencias para el promedio.
- **Gasto confirmado con fecha futura**: suma en el total y en el calendario, pero no en el promedio.
- **Día sin ocurrencias** (periodo futuro o mes recién empezado): en promedio muestra "Sin promedio", no cero, y no compite por el mayor gasto. Si ningún día tiene ocurrencias, un mensaje lo explica en lugar de la frase principal.
- **Dos periodos del mismo mes y año**: sus gastos se suman, sus fechas cuentan una sola vez para el promedio agrupado y el desglose los muestra en filas separadas.
- **Solo transferencias en la selección**: se muestra como una selección sin gastos, con el aviso de lo excluido.
- **Monto en cero o negativo**: se trata según FR-028.
- **El periodo activo cambia mientras la selección lo sigue**: cuenta como un cambio de periodos y el calendario se vuelve a colocar.
- **Zona horaria**: un gasto conserva el día de la semana de su fecha registrada, sin importar la zona horaria del dispositivo.
- **Fallo al cargar**: se muestra un mensaje con opción de reintentar y nunca cifras de una selección anterior como si fueran actuales.
- **Cambio rápido de selección**: solo se muestra el resultado de la última selección.
- **Carga en curso**: se indica que está cargando y las cifras anteriores no se presentan como si fueran de la nueva selección.
- **Detalle abierto al cambiar periodos, medida, vista o mes**: el detalle se cierra.
- **Periodo conservado que ya no existe**: se ignora; si no queda ninguno, se aplica la selección inicial.
- **Selección vacía conservada**: al recargar sigue vacía y pide elegir al menos un periodo.
- **Sin ningún periodo creado**: la vista de 7 días explica que aún no hay periodos y el calendario muestra el mes actual.
- **Pantalla de teléfono**: la página nunca se desplaza en horizontal; solo el desglose por periodo puede hacerlo dentro de su propio bloque.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: El menú principal MUST tener una opción nueva, "Gastos por día de la semana", que abre esta función.
- **FR-002**: Los usuarios MUST poder cambiar entre la vista "7 días" y la vista "Calendario" dentro de la misma página.
- **FR-003**: Con al menos un periodo elegido, la vista de 7 días MUST mostrar siempre los siete días, de lunes a domingo, con la medida elegida, también los que están en cero. Con "Total", cada día MUST mostrar su monto y su porcentaje del total de la selección. Con "Promedio", cada día MUST mostrar su promedio y sus ocurrencias, y MUST NOT mostrar porcentaje del total.
- **FR-004**: La vista de 7 días MUST empezar por una frase que nombre el día o los días de mayor gasto según la medida elegida, con su monto, y destacarlos visualmente. La frase MUST decir si habla de total o de promedio. El calendario MUST hacer lo mismo con el total de las columnas del mes mostrado.
- **FR-005**: Los usuarios MUST poder elegir uno o muchos periodos, consecutivos o no, y ver sus gastos sumados.
- **FR-006**: El selector MUST agrupar los periodos por año, del más reciente al más antiguo, y permitir con una sola acción marcar o desmarcar un año, elegir todos, quitar todos y dejar solo el periodo activo. Marcar un año MUST añadirlo a lo ya elegido. Cada cambio MUST aplicarse al momento, sin cerrar el selector.
- **FR-007**: Al abrir la función, si no hay una selección conservada, el sistema MUST elegir el periodo activo del usuario; si no hay, el más reciente que no sea futuro; si todos son futuros, el más próximo.
- **FR-008**: Los usuarios MUST poder alternar entre total acumulado y promedio por ocurrencia del día; el total es la medida inicial.
- **FR-009**: Con dos o más periodos, el sistema MUST ofrecer el desglose por periodo, plegado al inicio: una fila por periodo con sus siete días en la medida elegida y su día o días de mayor gasto destacados. Las filas no llevan porcentajes ni gasto más grande.
- **FR-010**: El calendario MUST mostrar un mes en semanas de lunes a domingo, con el total de cada fecha, el total de cada columna y el total del mes.
- **FR-011**: Los usuarios MUST poder pasar al mes anterior y al siguiente en el calendario.
- **FR-012**: Los usuarios MUST poder ver los gastos que forman el total de un día de la semana o de una fecha, con su número y su suma. En promedio, la lista MUST contener solo los gastos promediados. La lista MUST ir del más reciente al más antiguo y, en la misma fecha, de mayor a menor monto, con un orden que no cambie entre cargas. MUST mostrar 100 gastos al inicio y 100 más cada vez que el usuario lo pida; el número y la suma MUST ser siempre los de todos los gastos. MUST poder cambiarse por los totales por categoría de todos esos gastos, y volver al detalle.
- **FR-013**: El sistema MUST contar solo gastos confirmados que no sean transferencias entre fondos, en todas las cifras y listas de ambas vistas. Los gastos confirmados sin verificar sí cuentan.
- **FR-014**: El día de la semana MUST salir de la fecha registrada del gasto.
- **FR-015**: La función MUST ser de solo lectura: no cambia gastos, periodos ni el periodo activo.
- **FR-016**: La función MUST exigir la misma sesión que el resto de la aplicación.
- **FR-017**: Todas las acciones MUST poder completarse solo con teclado, y un lector de pantalla MUST anunciar cada día o fecha con su nombre y su monto completo. Ninguna información MUST depender solo del color.
- **FR-018**: Cuando existan transferencias excluidas, el sistema MUST avisar su cantidad y monto: en 7 días, las de los periodos elegidos; en el calendario, las del mes mostrado.
- **FR-019**: La vista de 7 días MUST asignar cada gasto a su periodo y avisar la cantidad y el monto de los que tienen fecha fuera del mes de su propio periodo. El calendario MUST asignar cada gasto a su fecha, sea cual sea su periodo, y avisar la cantidad y el monto de los que pertenecen a un periodo de otro mes. Dos periodos del mismo mes y año cuentan como el mismo mes.
- **FR-020**: El promedio MUST usar las mismas fechas para sumar y para dividir: todas las de los meses de los periodos elegidos, sin repetir y hasta hoy inclusive, según la fecha de Colombia. Los gastos fuera de esas fechas MUST seguir en el total, quedar fuera del promedio y avisarse con cantidad y monto al ver el promedio. En el desglose, cada fila MUST usar solo las fechas del mes de su periodo hasta hoy; si algún gasto queda fuera de la fila de su periodo, una línea dentro del desglose MUST indicar cuántos y qué monto.
- **FR-021**: Los cálculos MUST usar montos exactos, con centavos, y redondear solo al mostrar: montos a pesos enteros y porcentajes a enteros, con la mitad hacia arriba. Un porcentaje mayor que cero que redondea a 0 MUST mostrarse como "<1 %", y uno menor que 100 que redondea a 100, como ">99 %". Los porcentajes pueden no sumar 100 y MUST NOT ajustarse. Dos días empatan cuando sus valores redondeados a pesos son iguales; el valor abreviado nunca decide un empate.
- **FR-022**: Junto a cada día destacado entre los siete días principales, no en el desglose, el sistema MUST mostrar el gasto más grande incluido en la medida elegida y el porcentaje que representa de la suma de ese día en esa medida, con un texto que diga de qué es el porcentaje, por ejemplo "62 % de lo gastado los viernes".
- **FR-023**: La página MUST indicar que muestra gasto real confirmado, no presupuesto. La función MUST NOT cambiar las pantallas existentes ni sus cifras.
- **FR-024**: Los avisos, salvo la línea propia del desglose (FR-020), MUST aparecer solo cuando haya algo que avisar, en un único bloque debajo de los siete días o del calendario. Un solo aviso MUST leerse completo; dos o más MUST resumirse en una línea que se despliega.
- **FR-025**: El calendario MUST abrir en el mes del periodo elegido más reciente que no sea futuro; si todos son futuros, en el del más próximo; sin selección, en el mes actual según la fecha de Colombia. Navegar de mes MUST NOT cambiar los periodos elegidos; cambiar los periodos MUST aplicar de nuevo esta regla.
- **FR-026**: El calendario MUST NOT ofrecer el selector de periodos ni la medida promedio, y MUST nombrar el mes y año que muestra.
- **FR-027**: Vista, periodos, medida y mes MUST conservarse al cambiar de vista, ir a otra pantalla y volver, o recargar, dentro de la misma pestaña del navegador y hasta cerrarla. Mientras el usuario no cambie los periodos, la selección MUST seguir al periodo activo. Dos instancias de la función visibles a la vez MUST NOT cambiarse la vista, los periodos, la medida ni el mes entre sí.
- **FR-028**: Un monto en cero o negativo MUST sumarse con su signo. Un día o fecha cuyo valor redondeado sea cero o menos MUST NOT destacarse ni tener intensidad. Los porcentajes de los días MUST omitirse si el total no es positivo o algún día es negativo, y el porcentaje del gasto más grande, si su día contiene algún monto negativo.
- **FR-029**: La página MUST mostrar siempre un resumen corto de la selección en la vista de 7 días: el nombre si es un periodo, el año y la cantidad si es un año completo, o la cantidad en otro caso. La lista completa MUST estar en el selector.
- **FR-030**: Desde 360 px de ancho, la página MUST poder usarse sin desplazamiento horizontal. Solo los montos de las fechas y columnas del calendario pueden abreviarse, con un decimal como máximo y pasando a la unidad siguiente al llegar a 1.000: "850 k", "1,2 M", y 999 950 como "1 M". Todo monto abreviado MUST poder leerse completo al elegir la fecha o al enfocar o pulsar la columna, y con lector de pantalla.

### Key Entities

- **Transferencia entre fondos**: movimiento con un fondo de destino; no es gasto en esta función. Ya existe.
- **Fechas consideradas**: fechas de los meses de los periodos elegidos, sin repetir y hasta hoy inclusive; base del promedio.
- **Gasto**: movimiento con fecha, monto, categoría, descripción, periodo y estado confirmado o pendiente. Ya existe.
- **Periodo**: mes y año en que se agrupan los gastos. Ya existe.
- **Resumen por día de la semana**: valor calculado, no guardado: total, número de gastos, ocurrencias, promedio y gasto más grande de cada día para una selección de periodos.
- **Resumen por fecha**: valor calculado, no guardado: total y número de gastos de cada fecha de un mes.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: El usuario identifica el día de mayor gasto del periodo activo en menos de 10 segundos desde que abre la opción del menú.
- **SC-002**: El usuario pasa de ver un mes a ver solo un año completo, sea o no el año de ese mes, en 3 acciones o menos, contando abrir el selector.
- **SC-003**: Sobre montos exactos, antes de redondear, en el 100 % de las selecciones la suma de los siete días es igual al total de gastos confirmados, sin transferencias, de los periodos elegidos; para un solo periodo, esa suma más las transferencias avisadas es igual al total de gastos del panel principal sin filtro de fondo. En cada mes del calendario, la suma de las fechas y la de las columnas son iguales al total del mes.
- **SC-004**: Con 24 periodos y 10 000 gastos, en al menos 19 de 20 intentos con la aplicación y la base de datos ya activas, el resultado aparece en menos de 2 segundos desde la acción del usuario al abrir la función, cambiar los periodos, abrir el calendario, cambiar de mes y abrir o ampliar un detalle.
- **SC-005**: La función se completa en escritorio y en un teléfono de 360 px de ancho, sin problemas de accesibilidad graves en una revisión automática.

## Assumptions

- "Gatos" en el mensaje original significa "gastos".
- "Concentrar la mayor cantidad de gastos" se mide por monto; el número de gastos se muestra en el detalle de cada día como dato de apoyo.
- El promedio por ocurrencia no se pidió. Se incluye porque los meses tienen cuatro o cinco repeticiones de cada día y el total solo puede engañar.
- La agrupación de muchos periodos aplica a la vista de 7 días; el calendario muestra un mes a la vez, como se pidió.
- El panel principal suma las transferencias entre fondos y esta función no; el panel no se modifica y el aviso explica la diferencia.
- Un pago de tarjeta de crédito registrado como gasto cuenta como cualquier otro gasto, igual que en el panel principal. Si también están registradas las compras de esa tarjeta, ese dinero aparece dos veces; esta entrega no lo detecta.
- El calendario de pagos existente muestra presupuesto esperado por fecha, y las vistas semanales de agrupadores muestran semanas del mes, no días de la semana. Ninguna responde a la meta de esta función.
- Filtrar por categoría, fondo o medio de pago, exportar y configurar alertas quedan fuera de esta entrega.
- Se usan los gastos y periodos existentes; no se guardan datos nuevos.
- Lo que se conserva de la pantalla es una preferencia temporal de la pestaña del navegador, no un dato de la cuenta: no pasa a otros dispositivos.
- Añadir la función a la lista de pantallas del panel dividido queda fuera de esta entrega. Si se añade después, la independencia entre instancias de FR-027 también aplica.
- Las tres temporalidades del encargo se responden así: al año, con un año marcado en la vista de 7 días; por meses, con el desglose por periodo; dentro de un mismo mes, con el calendario o con un solo periodo en la vista de 7 días. Las cuatro historias forman parte de la entrega; la prioridad solo marca el orden.
- El calendario destaca por total, así que un día que cae cinco veces en el mes puede destacar por eso. Para compararlo de forma justa se usa el promedio en la vista de 7 días con ese periodo.
- Los importes visibles, ya redondeados, pueden diferir en unos pesos de su total visible.
