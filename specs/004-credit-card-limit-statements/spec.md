# Feature Specification: Cupo, extractos y auditoría de tarjetas en Seguimiento de Deudas

**Feature Branch**: `franktique/feat/imporve-credit-card`

**Created**: 2026-12-17

**Status**: Draft

**Input**: User description: "en la vista de https://v0-budget-tracking-app-nine.vercel.app/seguimiento-deudas, necesito hacer unas mejoras para las tarejtas de credito..necesito poder colcoar valores como cupo de la tarjeta (de modo que tambien me calcule el cupo disponible al restar del cupo totoal el valor del saldo actual)..tamnbien deseo aplicar la opcin aquid e cvargar extracto de la tarjeta de modo que pueda tener un detalle e loq eu se debe pagar en cada extracto, es decir debe permitirme cargar varios extracto, uno po cada periodo y tarjeta y extraer la informaiocn necesaria para mostrra un detalle de los pagos. arelziar y asocialo con los gatsos del periood anterior asi como con los pagos actuales en rpesupuetso..tambien deberi apermitir auditar aqui (como en a opcion de conciuliar extractos) que los pagos del epriod anterior hallan sido cargados. al tarjeta correcta y con el tipode. pago correcto y en caso de encontrar posible sinsositenias pertiorio subsanarlas"

## Contexto

La vista **Seguimiento de Deudas** (`/seguimiento-deudas`) ya agrupa las deudas por tarjeta de crédito y muestra por tarjeta el saldo total, el pago mensual, capital, intereses y seguros. La aplicación ya tiene, en otra vista (**Conciliación de extractos**), la lectura de extractos en PDF de algunos bancos y la comparación de sus movimientos contra los gastos registrados, con arreglos de un clic. Esta funcionalidad lleva esas capacidades a cada tarjeta dentro de Seguimiento de Deudas y agrega el cupo.

## Clarifications

### Session 2026-12-17

- Q: ¿Qué "saldo actual" se resta del cupo para calcular el cupo disponible? → A: El saldo total adeudado del extracto más reciente a su fecha de corte, sin ajustar por compras ni pagos posteriores al corte. Es el saldo total que imprime el banco; si el banco no lo imprime, se calcula como pago total más saldos pendientes de las cuotas diferidas. *[Ajustado en análisis, 2026-12-17: el "pago total" impreso ya incluye los saldos diferidos (en Nu es pago mínimo + deuda restante), así que sumarlos otra vez los contaría dos veces; el cálculo usa el pago mínimo impreso (lo que se cobra en el mes) más los saldos pendientes de las cuotas diferidas. Ver FR-008 y research R1.]* Sin extracto, se usa la suma de los saldos de las deudas de la tarjeta. La vista muestra la fuente y la fecha de corte. El ajuste por movimientos posteriores al corte queda fuera de alcance.
- Q: ¿Qué gastos se comparan contra un extracto (el "periodo anterior")? → A: Los gastos cuya fecha cae en el rango de fechas del propio extracto, con el mismo margen de días que usa la Conciliación de extractos, sin importar el periodo presupuestal en que se registraron. El "periodo actual" es el periodo del mes de la fecha límite de pago (o el mes siguiente al corte si el banco imprime "INMEDIATO").
- Q: ¿Cómo se identifican el presupuesto y lo pagado de una tarjeta en el periodo actual? → A: Por la categoría de pago asociada al extracto, la misma de la Conciliación de extractos: se sugiere y el usuario la puede editar. Presupuesto = lo presupuestado en esa categoría en el periodo actual. Pagado = gastos de esa categoría en el periodo actual. Se comparan contra el pago total y contra el pago mínimo. Si varias tarjetas comparten la categoría, se compara contra la suma de sus extractos.
- Q: ¿Se comparten extractos y decisiones con la Conciliación de extractos, y cuál es la unicidad de un extracto? → A: Sí, son los mismos extractos y las mismas decisiones. Un extracto cargado en una vista aparece en la otra. Un extracto es único por tarjeta (banco + últimos 4 dígitos) y fecha de corte, y se ubica en el mes de su fecha límite de pago. Al eliminarlo desde cualquier vista se elimina en ambas, con sus decisiones, y la confirmación lo advierte.
- Q: ¿Cargar un extracto modifica las deudas registradas en Seguimiento de Deudas? → A: No. Las deudas no cambian con un extracto. Se muestra, solo como información, la diferencia entre la suma de los saldos de las deudas de la tarjeta y el saldo total del extracto.
- Q: ¿Dónde se muestran los extractos y la auditoría en Seguimiento de Deudas, y cómo se comporta en teléfono? → A: En la pestaña "Tarjetas", el encabezado de cada tarjeta muestra el cupo y un botón "Extractos (N)". El botón abre un panel lateral (a pantalla completa en teléfono) que abre directamente el extracto más reciente y permite elegir otro de la lista (más reciente primero). El extracto se ve en tres pestañas: "Detalle de pago", "Gastos y presupuesto" y "Auditoría". Desde 360 px de ancho, las tablas de movimientos del panel se muestran como tarjetas apiladas y todas las acciones siguen disponibles.
- Q: ¿Qué pasa con las tarjetas cuyo banco el sistema no sabe leer? → A: El cupo y el saldo a partir de las deudas funcionan igual en todas las tarjetas que muestra la pestaña. El botón para cargar extracto aparece en todas ellas, porque el banco se reconoce por el contenido del PDF y no por el nombre escrito en la tarjeta. Un PDF de un banco no soportado se rechaza con un mensaje que lista los bancos soportados y no se guarda nada. La entrada manual de extractos queda fuera de alcance.
- Q: ¿Cómo se edita el cupo? → A: En línea desde el encabezado de la tarjeta en Seguimiento de Deudas (lápiz, campo, guardar o cancelar) y también como campo opcional en el formulario de la tarjeta en Tarjetas de crédito. Los dos editan el mismo dato. Debe ser un entero en pesos ≥ 0. Si se deja vacío o en 0, la tarjeta queda "sin cupo".
- Q: ¿Qué hace la acción "registrar gasto" con la categoría, el periodo y el fondo? → A: Usa el mismo registro de la Conciliación de extractos. Viene prellenado con fecha, valor, comercio como descripción y pago a crédito con esta tarjeta. La categoría es sugerida y obligatoria. El periodo, editable, es por defecto el del mes de la fecha de la compra. El gasto queda sin fondo origen y no mueve el saldo de ningún fondo. Se pueden registrar varios a la vez y deshacer.
- Q: ¿Qué tarjetas muestra la pestaña "Tarjetas"? → A: Todas las tarjetas activas, tengan o no deudas. Las inactivas aparecen solo si tienen deudas o extractos cargados, y llevan la etiqueta "inactiva".

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Registrar el cupo y ver el cupo disponible (Priority: P1)

El usuario abre Seguimiento de Deudas, en la pestaña "Tarjetas" edita en línea el cupo de una tarjeta desde su encabezado (o desde el formulario de la tarjeta en Tarjetas de crédito) y escribe su cupo total. En el encabezado de la tarjeta ve el cupo total, el saldo actual y el cupo disponible (cupo total menos saldo actual), con la fuente del saldo (extracto con su fecha de corte, o deudas registradas) y una indicación visual de qué porcentaje del cupo está usado.

**Why this priority**: Es el pedido más simple y de valor inmediato: saber cuánto le queda disponible en cada tarjeta sin hacer cuentas a mano.

**Independent Test**: Asignar un cupo a una tarjeta con deudas registradas y comprobar que el cupo disponible mostrado es exactamente cupo − saldo actual.

**Acceptance Scenarios**:

1. **Given** una tarjeta sin cupo registrado, **When** el usuario ingresa un cupo de $10.000.000 y guarda, **Then** el cupo queda guardado y el encabezado muestra "Cupo total $10.000.000".
2. **Given** una tarjeta con cupo $10.000.000 y saldo actual $3.200.000, **When** el usuario ve la tarjeta, **Then** ve "Cupo disponible $6.800.000" y "32 % usado".
3. **Given** una tarjeta con saldo actual mayor que su cupo, **When** el usuario la ve, **Then** el cupo disponible se muestra como valor negativo (el monto del sobrecupo), el porcentaje usado supera 100 % y aparece una advertencia de sobrecupo.
4. **Given** una tarjeta sin cupo registrado, **When** el usuario la ve, **Then** no se muestra cupo disponible sino una invitación a registrar el cupo.
5. **Given** un cupo con valor negativo, no numérico o con decimales, **When** el usuario intenta guardar, **Then** el sistema lo rechaza con un mensaje claro.
6. **Given** una tarjeta con cupo registrado, **When** el usuario deja el campo vacío o en 0 y guarda, **Then** la tarjeta queda "sin cupo".
7. **Given** un cupo editado en Seguimiento de Deudas, **When** el usuario abre la tarjeta en Tarjetas de crédito, **Then** ve el mismo cupo.

---

### User Story 2 - Cargar los extractos de cada tarjeta y ver el detalle a pagar (Priority: P1)

Desde el botón "Extractos" de la tarjeta en Seguimiento de Deudas, el usuario abre el panel de extractos de esa tarjeta y carga el extracto (PDF) del banco. El sistema extrae los datos clave (fecha de corte, fecha límite de pago, pago total, pago mínimo, saldo, movimientos del periodo, cuotas diferidas, intereses y cargos) y lo guarda asociado a esa tarjeta y a su fecha de corte, ubicado en el mes de su fecha límite de pago. Puede cargar varios extractos por tarjeta, uno por cada fecha de corte, y consultar para cada uno el detalle de lo que debe pagar.

**Why this priority**: Es el núcleo del pedido: tener en un solo lugar, por tarjeta y por extracto, qué se debe pagar y por qué.

**Independent Test**: Cargar dos extractos de una misma tarjeta con fechas de corte distintas y comprobar que ambos aparecen listados en la tarjeta, cada uno con su detalle de pago.

**Acceptance Scenarios**:

1. **Given** una tarjeta de un banco soportado, **When** el usuario carga su extracto PDF, **Then** el sistema muestra la fecha de corte y el rango de fechas detectados, la fecha límite de pago, el pago total, el pago mínimo y la lista de movimientos que componen el pago.
2. **Given** una tarjeta con un extracto de noviembre ya cargado, **When** el usuario carga el extracto de diciembre, **Then** ambos quedan disponibles, el panel abre el de diciembre (el más reciente) y el usuario puede elegir el de noviembre en la lista.
3. **Given** un extracto ya cargado para una tarjeta y fecha de corte, **When** el usuario carga otra vez el extracto de esa misma tarjeta y fecha de corte, **Then** el nuevo reemplaza al anterior conservando las decisiones de auditoría ya tomadas, y el sistema avisa del reemplazo.
4. **Given** un extracto cuyos últimos 4 dígitos no corresponden a la tarjeta desde la que se carga, **When** el usuario lo carga, **Then** el sistema advierte la diferencia y no lo asocia sin confirmación.
5. **Given** un PDF de un banco no soportado, escaneado o cuyos totales no cuadran, **When** el usuario lo carga, **Then** el sistema explica por qué no pudo leerlo y no guarda datos parciales como si fueran correctos.
6. **Given** un extracto con compras a cuotas, **When** el usuario ve el detalle, **Then** cada compra diferida muestra el valor de la cuota del periodo, la cuota actual de cuántas y el saldo pendiente.

---

### User Story 3 - Relacionar el extracto con los gastos que cobra y el pago presupuestado actual (Priority: P2)

Para un extracto cargado, el usuario ve dos relaciones: (a) los movimientos del extracto asociados a los gastos registrados en la aplicación cuya fecha cae en el rango de fechas del extracto (las compras que cobra), y (b) el pago total y el pago mínimo de ese extracto frente a lo presupuestado y lo ya pagado en el periodo actual (el del mes de la fecha límite de pago) en la categoría de pago de la tarjeta.

**Why this priority**: Conecta el extracto con el presupuesto: permite ver si lo que se va a pagar corresponde a lo gastado y si el presupuesto del periodo actual alcanza.

**Independent Test**: Con gastos con tarjeta registrados dentro del rango de fechas del extracto y un presupuesto en la categoría de pago de la tarjeta en el periodo actual, cargar el extracto y comprobar que se muestran los gastos asociados y la diferencia entre el pago del extracto y lo presupuestado/pagado.

**Acceptance Scenarios**:

1. **Given** un extracto cargado y gastos con esa tarjeta en el rango de fechas del extracto, **When** el usuario abre el detalle del extracto, **Then** cada movimiento muestra el gasto con el que se asoció, o que no tiene gasto asociado.
2. **Given** un presupuesto en la categoría de pago de la tarjeta en el periodo actual, **When** el usuario ve el extracto, **Then** ve el pago total y el pago mínimo del extracto, el monto presupuestado, lo ya pagado en el periodo actual y la diferencia entre ellos.
3. **Given** gastos con la tarjeta dentro del rango de fechas del extracto que no aparecen en el extracto, **When** el usuario ve el detalle, **Then** esos gastos se listan aparte como "registrados pero no en el extracto".

---

### User Story 4 - Auditar y corregir inconsistencias de los gastos que cobra el extracto (Priority: P2)

Desde el extracto de una tarjeta, el usuario revisa una auditoría que comprueba que los gastos dentro del rango de fechas del extracto quedaron registrados en la tarjeta correcta y con el tipo de pago correcto (crédito y no efectivo/débito), y que no falten ni sobren. Cada inconsistencia trae una acción para subsanarla: mover el gasto a la tarjeta correcta, cambiar el tipo de pago, registrar el gasto faltante, corregir el valor o marcarlo para reclamar al banco. Nada cambia sin la confirmación explícita del usuario.

**Why this priority**: Es lo que hace confiable el seguimiento: los saldos y el cupo solo son correctos si los gastos están bien registrados.

**Independent Test**: Registrar como efectivo un gasto con fecha dentro del rango del extracto cuyo valor aparece en el extracto de la tarjeta, cargar el extracto y comprobar que la auditoría lo marca y que la acción "cambiar a crédito con esta tarjeta" lo corrige.

**Acceptance Scenarios**:

1. **Given** un movimiento del extracto cuyo gasto está registrado en otra tarjeta, **When** el usuario ve la auditoría, **Then** aparece como "tarjeta incorrecta" con la acción "mover a esta tarjeta".
2. **Given** un movimiento del extracto cuyo gasto está registrado como efectivo o débito, **When** el usuario ve la auditoría, **Then** aparece como "tipo de pago incorrecto" con la acción "cambiar a crédito con esta tarjeta".
3. **Given** un movimiento del extracto sin gasto registrado, **When** el usuario ve la auditoría, **Then** aparece como "sin registrar" con la acción "registrar gasto" prellenada con fecha, valor, comercio como descripción, pago a crédito con esta tarjeta, categoría sugerida y periodo del mes de la compra; el gasto se guarda sin fondo origen.
4. **Given** un movimiento cuyo gasto tiene un valor distinto, **When** el usuario ve la auditoría, **Then** aparece como "valor distinto" con la acción "corregir valor".
5. **Given** una inconsistencia, **When** el usuario aplica su acción y confirma, **Then** el gasto queda corregido, los saldos de fondos afectados se mantienen consistentes y la inconsistencia pasa a "resuelta".
6. **Given** una inconsistencia que el usuario considera correcta, **When** la marca como "ignorar" o "reclamar al banco", **Then** queda con ese estado y se conserva aunque el extracto se cargue de nuevo.
7. **Given** el resumen de auditoría, **When** el usuario lo ve, **Then** muestra cuántos movimientos cuadran, cuántas inconsistencias hay por tipo y cuántas están resueltas.

---

### Edge Cases

- Tarjeta sin cupo registrado: no se calcula cupo disponible ni porcentaje usado.
- Saldo actual mayor que el cupo: el cupo disponible se muestra negativo con advertencia de sobrecupo, no se oculta.
- Cupo en cero: se trata como "sin cupo registrado" para evitar divisiones por cero en el porcentaje.
- Extracto de una tarjeta que no tiene deudas registradas en Seguimiento de Deudas: la tarjeta debe poder mostrarse igual para cargar su extracto y cupo.
- No hay ninguna tarjeta con deudas: la pestaña "Tarjetas" muestra igual las tarjetas activas; el mensaje de vacío solo aparece si no hay tarjetas que mostrar.
- Tarjeta inactiva: solo se muestra si tiene deudas o extractos, con la etiqueta "inactiva".
- Tarjeta de un banco que el sistema no lee: el cupo y el saldo desde las deudas funcionan; al cargar un PDF de un banco no soportado se rechaza con la lista de bancos soportados y no se guarda nada.
- Compra sin registrar cuyo mes no tiene periodo en la aplicación: el periodo del registro queda vacío y el usuario debe elegir uno antes de guardar.
- Extracto cuyo periodo actual (el del mes de su fecha límite de pago) no existe en la aplicación: se guarda igual y la relación con presupuesto indica "sin periodo".
- Dos extractos de la misma tarjeta y fecha de corte: el último reemplaza al anterior (ver US2 escenario 3). Dos extractos con distinta fecha de corte conviven aunque venzan el mismo mes.
- Banco que no imprime el saldo total: el saldo se calcula como el pago mínimo impreso (lo que se cobra en el mes) más los saldos pendientes de las cuotas diferidas, y la vista lo indica como "calculado". No se usa "pago total + saldos pendientes" porque el pago total impreso ya incluye esos saldos.
- Movimientos con la tarjeta posteriores a la fecha de corte: no cambian el saldo actual hasta que se cargue el siguiente extracto.
- Eliminar un extracto: lo elimina también de la Conciliación de extractos, junto con sus decisiones de auditoría; la confirmación lo advierte.
- Extracto que no cuadra con sus propios totales o tiene renglones sin entender: se avisa y no se presenta como correcto.
- Pagos/abonos, devoluciones e intereses o cargos del banco en el extracto: no se tratan como compras sin registrar.
- Una compra a cuotas: se relaciona por su valor total con el gasto, no por la cuota.
- Un mismo gasto que podría emparejar con dos movimientos: se asocia a uno solo.
- El mismo extracto ya cargado en Conciliación de extractos: es el mismo dato, no se duplica.

## Requirements *(mandatory)*

### Functional Requirements

**Cupo**

- **FR-001**: Users MUST be able to registrar y editar el cupo total de cada tarjeta de crédito en línea desde el encabezado de la tarjeta en Seguimiento de Deudas y como campo opcional en el formulario de la tarjeta en Tarjetas de crédito; ambos editan el mismo dato.
- **FR-002**: System MUST aceptar como cupo solo enteros en pesos ≥ 0 y rechazar valores negativos, no numéricos o con decimales; un cupo vacío o en 0 deja la tarjeta "sin cupo".
- **FR-003**: System MUST mostrar por tarjeta el cupo total, el saldo actual, el cupo disponible (cupo total − saldo actual) y el porcentaje del cupo usado.
- **FR-004**: System MUST tomar como saldo actual de la tarjeta el saldo total adeudado del extracto más reciente (el de fecha de corte más reciente) a su fecha de corte, sin ajustar por movimientos posteriores al corte, y, si no hay extracto, la suma de los saldos de las deudas de esa tarjeta en Seguimiento de Deudas; la vista MUST indicar de cuál de las dos fuentes viene y, si es el extracto, su fecha de corte.
- **FR-005**: System MUST advertir visualmente cuando el saldo actual supera el cupo total.
- **FR-006**: System MUST mostrar en la pestaña "Tarjetas" de Seguimiento de Deudas todas las tarjetas de crédito activas, tengan o no deudas asociadas, para poder registrar su cupo y cargar extractos; las tarjetas inactivas se muestran solo si tienen deudas o extractos cargados, con la etiqueta "inactiva".

**Extractos**

- **FR-007**: Users MUST be able to cargar el extracto PDF de cualquier tarjeta desde su panel de extractos en Seguimiento de Deudas, sin importar el banco escrito en la tarjeta; el banco se reconoce por el contenido del PDF.
- **FR-007a**: System MUST ofrecer en el encabezado de cada tarjeta un botón "Extractos (N)" que abre un panel lateral (a pantalla completa en teléfono) con el extracto más reciente abierto y la lista de extractos de la tarjeta (más reciente primero) para elegir otro; cada extracto se muestra en tres pestañas: "Detalle de pago", "Gastos y presupuesto" y "Auditoría".
- **FR-007b**: System MUST mantener usables el panel de extractos y todas sus acciones (cargar, corregir, confirmar, eliminar) desde 360 px de ancho, mostrando las tablas de movimientos como tarjetas apiladas en pantallas angostas.
- **FR-008**: System MUST extraer del extracto: tarjeta (últimos 4 dígitos), fecha de corte, fecha límite de pago, saldo total adeudado (el impreso por el banco o, si no lo imprime, el pago mínimo impreso más los saldos pendientes de las cuotas diferidas, sin sumar el pago total, que ya los incluye), pago total, pago mínimo, movimientos (fecha, comercio, valor), compras a cuotas (cuota del periodo, número de cuota, total de cuotas, saldo pendiente), intereses, seguros y otros cargos, y abonos/devoluciones.
- **FR-009**: System MUST soportar al menos los mismos bancos que ya lee la Conciliación de extractos y reutilizar esa misma lectura, de modo que un extracto leído en una vista sea el mismo en la otra. Un PDF de un banco no soportado MUST rechazarse con un mensaje que liste los bancos soportados, sin guardar nada. No hay entrada manual de extractos.
- **FR-010**: System MUST guardar un extracto por cada combinación de tarjeta (banco + últimos 4 dígitos) y fecha de corte, ubicarlo en el mes de su fecha límite de pago (o en el mes siguiente al corte si el banco imprime "INMEDIATO"), permitir varios extractos por tarjeta y reemplazar el existente si se carga otro de la misma tarjeta y fecha de corte, conservando las decisiones de auditoría.
- **FR-011**: System MUST verificar que los movimientos del extracto suman sus totales impresos y advertir si no cuadran o si hay renglones sin interpretar.
- **FR-012**: System MUST advertir cuando el extracto pertenece a otra tarjeta distinta de aquella desde la que se carga y pedir confirmación.
- **FR-013**: Users MUST be able to ver la lista de extractos cargados de cada tarjeta y, para cada uno, el detalle de lo que se debe pagar: pago total, pago mínimo, fecha límite y desglose (compras del periodo, cuotas diferidas, intereses, seguros y cargos, abonos y devoluciones).
- **FR-014**: Users MUST be able to eliminar un extracto cargado; la eliminación aplica también en la Conciliación de extractos y borra sus decisiones de auditoría, y la confirmación MUST advertirlo.

**Relación con gastos y presupuesto**

- **FR-015**: System MUST asociar cada movimiento de compra del extracto con a lo sumo un gasto cuya fecha cae en el rango de fechas del extracto (con el margen de días de la Conciliación de extractos), sin importar su periodo presupuestal, usando la misma lógica de emparejamiento que la Conciliación de extractos.
- **FR-016**: System MUST listar los gastos con esa tarjeta, con fecha dentro del rango del extracto, que no aparecen en el extracto.
- **FR-017**: System MUST mostrar, para el extracto, el pago total y el pago mínimo frente a lo presupuestado y frente a lo ya pagado en la categoría de pago de la tarjeta en el periodo actual (el del mes en que se ubica el extracto, ver FR-010), con las diferencias. La categoría de pago es la misma de la Conciliación de extractos: se sugiere y el usuario la puede editar. Si varios extractos ubicados en ese mismo periodo comparten la categoría (de varias tarjetas o de varias fechas de corte), la comparación usa la suma de sus pagos. Si no existe el periodo, se indica "sin periodo".
- **FR-017a**: System MUST NOT modificar las deudas registradas en Seguimiento de Deudas al cargar o eliminar un extracto; MUST mostrar, solo como información, la diferencia entre la suma de los saldos de las deudas de la tarjeta y el saldo total del extracto más reciente.

**Auditoría y corrección**

- **FR-018**: System MUST clasificar cada movimiento del extracto con un único veredicto: cuadra, tarjeta incorrecta, tipo de pago incorrecto, valor distinto, sin registrar, sospechoso, cargo del banco, abono o devolución.
- **FR-019**: System MUST ofrecer para cada inconsistencia una acción de corrección: mover a esta tarjeta, cambiar a crédito con esta tarjeta, corregir valor, registrar gasto (prellenado), ignorar o marcar para reclamar al banco.
- **FR-019a**: La acción "registrar gasto" MUST usar el mismo registro de la Conciliación de extractos: prellenar fecha, valor, comercio como descripción y pago a crédito con esta tarjeta; exigir una categoría (sugerida y editable); proponer como periodo el del mes de la fecha de la compra (editable, vacío si ese periodo no existe); guardar el gasto sin fondo origen, sin mover el saldo de ningún fondo; permitir registrar varios movimientos a la vez y deshacer el registro.
- **FR-020**: System MUST aplicar una corrección solo tras confirmación explícita del usuario, y MUST mantener consistentes los saldos de fondos afectados por la corrección.
- **FR-021**: System MUST conservar el estado de cada inconsistencia (pendiente, resuelta, ignorada, para reclamar) entre sesiones y entre recargas del mismo extracto.
- **FR-022**: System MUST mostrar un resumen de la auditoría por extracto: movimientos que cuadran, inconsistencias por tipo y cuántas están resueltas.
- **FR-023**: System MUST compartir los extractos y las decisiones de auditoría con la Conciliación de extractos (un extracto cargado en una vista aparece en la otra), de modo que lo resuelto en una vista aparezca resuelto en la otra.

**Generales**

- **FR-024**: System MUST requerir sesión iniciada para todas estas operaciones, como el resto de la aplicación.
- **FR-025**: System MUST leer el PDF solo para extraer los datos y no conservar el archivo; los datos extraídos se guardan.
- **FR-026**: Todo el texto visible al usuario MUST estar en español.

### Key Entities

- **Tarjeta de crédito**: tarjeta ya existente (banco, franquicia, últimos 4 dígitos, día de corte); se le agrega el **cupo total**.
- **Extracto de tarjeta**: un extracto de una tarjeta; incluye fecha de corte, fecha límite, saldo total adeudado, pago total, pago mínimo, categoría de pago y sus movimientos. Único por tarjeta (banco + últimos 4 dígitos) y fecha de corte; se ubica en el mes de su fecha límite de pago (o el mes siguiente al corte si el banco imprime "INMEDIATO"). Es el mismo extracto que usa la Conciliación de extractos.
- **Movimiento de extracto**: un renglón del extracto (compra, cuota diferida, interés, seguro, cargo, abono, devolución) con fecha, comercio y valor, y su veredicto de auditoría.
- **Decisión de auditoría**: el estado que el usuario le dio a una inconsistencia (resuelta, ignorada, para reclamar) y la corrección aplicada, si la hubo.
- **Gasto**: gasto existente con su tarjeta, tipo de pago y fondo origen; puede ser corregido por una acción de auditoría.
- **Periodo / Presupuesto**: periodos y presupuestos existentes; el periodo actual de un extracto es el del mes en que se ubica (el de su fecha límite de pago, o el siguiente al corte si es "INMEDIATO"), y su presupuesto de pago es el de la categoría de pago de la tarjeta.
- **Deuda**: deuda existente en Seguimiento de Deudas; solo se lee para el saldo de respaldo y la diferencia informativa, nunca la modifica un extracto.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: El usuario registra el cupo de una tarjeta y ve su cupo disponible en menos de 30 segundos.
- **SC-002**: El cupo disponible mostrado coincide al peso con cupo total − saldo actual en el 100 % de los casos.
- **SC-003**: Un extracto de un banco soportado se carga y su detalle de pago se muestra en menos de 10 segundos.
- **SC-004**: Para extractos de bancos soportados, el pago total y el pago mínimo mostrados coinciden con los impresos en el 100 % de los casos.
- **SC-005**: El usuario puede consultar cualquier extracto de cualquier periodo previamente cargado en máximo 2 clics desde la tarjeta.
- **SC-006**: Cada inconsistencia de tarjeta o tipo de pago detectada se corrige en un solo clic más su confirmación, sin salir de Seguimiento de Deudas.
- **SC-007**: Después de aplicar las correcciones, volver a auditar el mismo extracto no muestra como pendiente ninguna inconsistencia ya resuelta.

## Assumptions

- "Saldo actual" es el saldo total adeudado del extracto más reciente a su fecha de corte, porque es el dato real del banco; no se ajusta por movimientos posteriores al corte (un pago no siempre se puede atribuir a una sola tarjeta). Si no hay extracto se usa el saldo de las deudas registradas en Seguimiento de Deudas.
- "Periodo anterior" son las compras que cobra el extracto, es decir, los gastos dentro de su rango de fechas, no un periodo presupuestal. "Pagos actuales en presupuesto" son lo presupuestado y lo pagado en la categoría de pago de la tarjeta en el periodo en que vence el extracto. Se reutiliza la regla existente: un extracto pertenece al mes de su fecha límite de pago, o al mes siguiente al corte si el banco imprime "INMEDIATO".
- El "tipo de pago correcto" para un movimiento de tarjeta es crédito con esa tarjeta; efectivo o débito se consideran incorrectos.
- La lectura de PDF es determinista por banco (la misma de Conciliación de extractos); no se piden bancos nuevos en este alcance. La descripción no nombra inteligencia artificial para la extracción.
- La Conciliación de extractos sigue existiendo; esta funcionalidad comparte sus datos y no la reemplaza.
- Hay un solo usuario por instalación (login solo con contraseña), así que no hay permisos por usuario.
- Extractos en otra moneda o escaneados quedan fuera de alcance, como en la Conciliación de extractos.
