# Feature Specification: Cupo, extractos y auditoría de tarjetas en Seguimiento de Deudas

**Feature Branch**: `franktique/feat/imporve-credit-card`

**Created**: 2026-12-17

**Status**: Draft

**Input**: User description: "en la vista de https://v0-budget-tracking-app-nine.vercel.app/seguimiento-deudas, necesito hacer unas mejoras para las tarejtas de credito..necesito poder colcoar valores como cupo de la tarjeta (de modo que tambien me calcule el cupo disponible al restar del cupo totoal el valor del saldo actual)..tamnbien deseo aplicar la opcin aquid e cvargar extracto de la tarjeta de modo que pueda tener un detalle e loq eu se debe pagar en cada extracto, es decir debe permitirme cargar varios extracto, uno po cada periodo y tarjeta y extraer la informaiocn necesaria para mostrra un detalle de los pagos. arelziar y asocialo con los gatsos del periood anterior asi como con los pagos actuales en rpesupuetso..tambien deberi apermitir auditar aqui (como en a opcion de conciuliar extractos) que los pagos del epriod anterior hallan sido cargados. al tarjeta correcta y con el tipode. pago correcto y en caso de encontrar posible sinsositenias pertiorio subsanarlas"

## Contexto

La vista **Seguimiento de Deudas** (`/seguimiento-deudas`) ya agrupa las deudas por tarjeta de crédito y muestra por tarjeta el saldo total, el pago mensual, capital, intereses y seguros. La aplicación ya tiene, en otra vista (**Conciliación de extractos**), la lectura de extractos en PDF de algunos bancos y la comparación de sus movimientos contra los gastos registrados, con arreglos de un clic. Esta funcionalidad lleva esas capacidades a cada tarjeta dentro de Seguimiento de Deudas y agrega el cupo.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Registrar el cupo y ver el cupo disponible (Priority: P1)

El usuario abre Seguimiento de Deudas, edita una tarjeta de crédito y escribe su cupo total. En el encabezado de la tarjeta ve el cupo total, el saldo actual y el cupo disponible (cupo total menos saldo actual), con una indicación visual de qué porcentaje del cupo está usado.

**Why this priority**: Es el pedido más simple y de valor inmediato: saber cuánto le queda disponible en cada tarjeta sin hacer cuentas a mano.

**Independent Test**: Asignar un cupo a una tarjeta con deudas registradas y comprobar que el cupo disponible mostrado es exactamente cupo − saldo actual.

**Acceptance Scenarios**:

1. **Given** una tarjeta sin cupo registrado, **When** el usuario ingresa un cupo de $10.000.000 y guarda, **Then** el cupo queda guardado y el encabezado muestra "Cupo total $10.000.000".
2. **Given** una tarjeta con cupo $10.000.000 y saldo actual $3.200.000, **When** el usuario ve la tarjeta, **Then** ve "Cupo disponible $6.800.000" y "32 % usado".
3. **Given** una tarjeta con saldo actual mayor que su cupo, **When** el usuario la ve, **Then** el cupo disponible se muestra en $0 o negativo con una advertencia de sobrecupo.
4. **Given** una tarjeta sin cupo registrado, **When** el usuario la ve, **Then** no se muestra cupo disponible sino una invitación a registrar el cupo.
5. **Given** un cupo con valor negativo o no numérico, **When** el usuario intenta guardar, **Then** el sistema lo rechaza con un mensaje claro.

---

### User Story 2 - Cargar extractos por periodo y tarjeta y ver el detalle a pagar (Priority: P1)

Desde la tarjeta en Seguimiento de Deudas, el usuario carga el extracto (PDF) del banco. El sistema extrae los datos clave (fecha de corte, fecha límite de pago, pago total, pago mínimo, saldo, movimientos del periodo, cuotas diferidas, intereses y cargos) y lo guarda asociado a esa tarjeta y a su periodo. Puede cargar varios extractos, uno por cada periodo y tarjeta, y consultar para cada uno el detalle de lo que debe pagar.

**Why this priority**: Es el núcleo del pedido: tener en un solo lugar, por tarjeta y por periodo, qué se debe pagar y por qué.

**Independent Test**: Cargar dos extractos de una misma tarjeta para dos periodos distintos y comprobar que ambos aparecen listados en la tarjeta, cada uno con su detalle de pago.

**Acceptance Scenarios**:

1. **Given** una tarjeta de un banco soportado, **When** el usuario carga su extracto PDF, **Then** el sistema muestra el periodo detectado, la fecha límite de pago, el pago total, el pago mínimo y la lista de movimientos que componen el pago.
2. **Given** una tarjeta con un extracto de noviembre ya cargado, **When** el usuario carga el extracto de diciembre, **Then** ambos quedan disponibles y el usuario puede elegir cuál ver.
3. **Given** un extracto ya cargado para una tarjeta y periodo, **When** el usuario carga otra vez el extracto de ese mismo periodo y tarjeta, **Then** el nuevo reemplaza al anterior conservando las decisiones de auditoría ya tomadas, y el sistema avisa del reemplazo.
4. **Given** un extracto cuyos últimos 4 dígitos no corresponden a la tarjeta desde la que se carga, **When** el usuario lo carga, **Then** el sistema advierte la diferencia y no lo asocia sin confirmación.
5. **Given** un PDF de un banco no soportado, escaneado o cuyos totales no cuadran, **When** el usuario lo carga, **Then** el sistema explica por qué no pudo leerlo y no guarda datos parciales como si fueran correctos.
6. **Given** un extracto con compras a cuotas, **When** el usuario ve el detalle, **Then** cada compra diferida muestra el valor de la cuota del periodo, la cuota actual de cuántas y el saldo pendiente.

---

### User Story 3 - Relacionar el extracto con los gastos del periodo anterior y el pago presupuestado actual (Priority: P2)

Para un extracto cargado, el usuario ve dos relaciones: (a) los movimientos del extracto asociados a los gastos registrados en la aplicación durante el periodo anterior (el periodo en que se hicieron las compras) con esa tarjeta, y (b) el pago de ese extracto frente a lo presupuestado y lo ya pagado en el periodo actual para esa tarjeta.

**Why this priority**: Conecta el extracto con el presupuesto: permite ver si lo que se va a pagar corresponde a lo gastado y si el presupuesto del periodo actual alcanza.

**Independent Test**: Con gastos con tarjeta registrados en el periodo anterior y un presupuesto de pago en el periodo actual, cargar el extracto y comprobar que se muestran los gastos asociados y la diferencia entre el pago del extracto y lo presupuestado/pagado.

**Acceptance Scenarios**:

1. **Given** un extracto cargado y gastos con esa tarjeta en el periodo anterior, **When** el usuario abre el detalle del extracto, **Then** cada movimiento muestra el gasto con el que se asoció, o que no tiene gasto asociado.
2. **Given** un presupuesto de pago de la tarjeta en el periodo actual, **When** el usuario ve el extracto, **Then** ve el pago total del extracto, el monto presupuestado, lo ya pagado en el periodo actual y la diferencia entre ellos.
3. **Given** gastos con la tarjeta en el periodo anterior que no aparecen en el extracto, **When** el usuario ve el detalle, **Then** esos gastos se listan aparte como "registrados pero no en el extracto".

---

### User Story 4 - Auditar y corregir inconsistencias del periodo anterior (Priority: P2)

Desde el extracto de una tarjeta, el usuario revisa una auditoría que comprueba que los gastos del periodo anterior quedaron registrados en la tarjeta correcta y con el tipo de pago correcto (crédito y no efectivo/débito), y que no falten ni sobren. Cada inconsistencia trae una acción para subsanarla: mover el gasto a la tarjeta correcta, cambiar el tipo de pago, registrar el gasto faltante, corregir el valor o marcarlo para reclamar al banco. Nada cambia sin la confirmación explícita del usuario.

**Why this priority**: Es lo que hace confiable el seguimiento: los saldos y el cupo solo son correctos si los gastos están bien registrados.

**Independent Test**: Registrar un gasto del periodo anterior como efectivo cuyo valor aparece en el extracto de la tarjeta, cargar el extracto y comprobar que la auditoría lo marca y que la acción "cambiar a crédito con esta tarjeta" lo corrige.

**Acceptance Scenarios**:

1. **Given** un movimiento del extracto cuyo gasto está registrado en otra tarjeta, **When** el usuario ve la auditoría, **Then** aparece como "tarjeta incorrecta" con la acción "mover a esta tarjeta".
2. **Given** un movimiento del extracto cuyo gasto está registrado como efectivo o débito, **When** el usuario ve la auditoría, **Then** aparece como "tipo de pago incorrecto" con la acción "cambiar a crédito con esta tarjeta".
3. **Given** un movimiento del extracto sin gasto registrado, **When** el usuario ve la auditoría, **Then** aparece como "sin registrar" con la acción "registrar gasto" prellenada con fecha, valor y comercio.
4. **Given** un movimiento cuyo gasto tiene un valor distinto, **When** el usuario ve la auditoría, **Then** aparece como "valor distinto" con la acción "corregir valor".
5. **Given** una inconsistencia, **When** el usuario aplica su acción y confirma, **Then** el gasto queda corregido, los saldos de fondos afectados se mantienen consistentes y la inconsistencia pasa a "resuelta".
6. **Given** una inconsistencia que el usuario considera correcta, **When** la marca como "ignorar" o "reclamar al banco", **Then** queda con ese estado y se conserva aunque el extracto se cargue de nuevo.
7. **Given** el resumen de auditoría, **When** el usuario lo ve, **Then** muestra cuántos movimientos cuadran, cuántas inconsistencias hay por tipo y cuántas están resueltas.

---

### Edge Cases

- Tarjeta sin cupo registrado: no se calcula cupo disponible ni porcentaje usado.
- Saldo actual mayor que el cupo: se muestra sobrecupo, no se oculta.
- Cupo en cero: se trata como "sin cupo registrado" para evitar divisiones por cero en el porcentaje.
- Extracto de una tarjeta que no tiene deudas registradas en Seguimiento de Deudas: la tarjeta debe poder mostrarse igual para cargar su extracto y cupo.
- Extracto cuyo periodo no existe en la aplicación: se guarda igual y la relación con presupuesto indica que no hay periodo correspondiente.
- Dos extractos del mismo periodo y tarjeta: el último reemplaza al anterior (ver US2 escenario 3).
- Extracto que no cuadra con sus propios totales o tiene renglones sin entender: se avisa y no se presenta como correcto.
- Pagos/abonos, devoluciones e intereses o cargos del banco en el extracto: no se tratan como compras sin registrar.
- Una compra a cuotas: se relaciona por su valor total con el gasto, no por la cuota.
- Un mismo gasto que podría emparejar con dos movimientos: se asocia a uno solo.
- El mismo extracto ya cargado en Conciliación de extractos: es el mismo dato, no se duplica.

## Requirements *(mandatory)*

### Functional Requirements

**Cupo**

- **FR-001**: Users MUST be able to registrar y editar el cupo total de cada tarjeta de crédito desde Seguimiento de Deudas.
- **FR-002**: System MUST rechazar cupos negativos o no numéricos.
- **FR-003**: System MUST mostrar por tarjeta el cupo total, el saldo actual, el cupo disponible (cupo total − saldo actual) y el porcentaje del cupo usado.
- **FR-004**: System MUST tomar como saldo actual de la tarjeta el saldo del extracto más reciente cargado cuando exista y, si no hay extracto, la suma de los saldos de las deudas de esa tarjeta en Seguimiento de Deudas; la vista MUST indicar de cuál de las dos fuentes viene.
- **FR-005**: System MUST advertir visualmente cuando el saldo actual supera el cupo total.
- **FR-006**: System MUST mostrar en Seguimiento de Deudas todas las tarjetas de crédito registradas, tengan o no deudas asociadas, para poder registrar su cupo y cargar extractos.

**Extractos**

- **FR-007**: Users MUST be able to cargar el extracto PDF de una tarjeta desde su sección en Seguimiento de Deudas.
- **FR-008**: System MUST extraer del extracto: tarjeta (últimos 4 dígitos), fecha de corte, fecha límite de pago, saldo, pago total, pago mínimo, movimientos (fecha, comercio, valor), compras a cuotas (cuota del periodo, número de cuota, total de cuotas, saldo pendiente), intereses, seguros y otros cargos, y abonos/devoluciones.
- **FR-009**: System MUST soportar al menos los mismos bancos que ya lee la Conciliación de extractos y reutilizar esa misma lectura, de modo que un extracto leído en una vista sea el mismo en la otra.
- **FR-010**: System MUST guardar un extracto por cada combinación de tarjeta y periodo, permitir varios extractos por tarjeta y reemplazar el existente si se carga otro de la misma tarjeta y periodo, conservando las decisiones de auditoría.
- **FR-011**: System MUST verificar que los movimientos del extracto suman sus totales impresos y advertir si no cuadran o si hay renglones sin interpretar.
- **FR-012**: System MUST advertir cuando el extracto pertenece a otra tarjeta distinta de aquella desde la que se carga y pedir confirmación.
- **FR-013**: Users MUST be able to ver la lista de extractos cargados de cada tarjeta y, para cada uno, el detalle de lo que se debe pagar: pago total, pago mínimo, fecha límite y desglose (compras del periodo, cuotas diferidas, intereses, seguros y cargos, abonos y devoluciones).
- **FR-014**: Users MUST be able to eliminar un extracto cargado.

**Relación con gastos y presupuesto**

- **FR-015**: System MUST asociar cada movimiento de compra del extracto con a lo sumo un gasto registrado en el periodo anterior (el periodo de las compras), usando la misma lógica de emparejamiento que la Conciliación de extractos.
- **FR-016**: System MUST listar los gastos con esa tarjeta del periodo anterior que no aparecen en el extracto.
- **FR-017**: System MUST mostrar, para el extracto, el pago total frente al presupuesto de pago de la tarjeta en el periodo actual y frente a lo ya pagado a la tarjeta en el periodo actual, con la diferencia.

**Auditoría y corrección**

- **FR-018**: System MUST clasificar cada movimiento del extracto con un único veredicto: cuadra, tarjeta incorrecta, tipo de pago incorrecto, valor distinto, sin registrar, sospechoso, cargo del banco, abono o devolución.
- **FR-019**: System MUST ofrecer para cada inconsistencia una acción de corrección: mover a esta tarjeta, cambiar a crédito con esta tarjeta, corregir valor, registrar gasto (prellenado), ignorar o marcar para reclamar al banco.
- **FR-020**: System MUST aplicar una corrección solo tras confirmación explícita del usuario, y MUST mantener consistentes los saldos de fondos afectados por la corrección.
- **FR-021**: System MUST conservar el estado de cada inconsistencia (pendiente, resuelta, ignorada, para reclamar) entre sesiones y entre recargas del mismo extracto.
- **FR-022**: System MUST mostrar un resumen de la auditoría por extracto: movimientos que cuadran, inconsistencias por tipo y cuántas están resueltas.
- **FR-023**: System MUST compartir las decisiones de auditoría con la Conciliación de extractos, de modo que lo resuelto en una vista aparezca resuelto en la otra.

**Generales**

- **FR-024**: System MUST requerir sesión iniciada para todas estas operaciones, como el resto de la aplicación.
- **FR-025**: System MUST leer el PDF solo para extraer los datos y no conservar el archivo; los datos extraídos se guardan.
- **FR-026**: Todo el texto visible al usuario MUST estar en español.

### Key Entities

- **Tarjeta de crédito**: tarjeta ya existente (banco, franquicia, últimos 4 dígitos, día de corte); se le agrega el **cupo total**.
- **Extracto de tarjeta**: un extracto de una tarjeta para un periodo; incluye fecha de corte, fecha límite, saldo, pago total, pago mínimo y sus movimientos. Único por tarjeta y periodo. Es el mismo extracto que usa la Conciliación de extractos.
- **Movimiento de extracto**: un renglón del extracto (compra, cuota diferida, interés, seguro, cargo, abono, devolución) con fecha, comercio y valor, y su veredicto de auditoría.
- **Decisión de auditoría**: el estado que el usuario le dio a una inconsistencia (resuelta, ignorada, para reclamar) y la corrección aplicada, si la hubo.
- **Gasto**: gasto existente con su tarjeta, tipo de pago y fondo origen; puede ser corregido por una acción de auditoría.
- **Periodo / Presupuesto**: periodos y presupuestos existentes; se usan para el periodo anterior (compras) y el pago presupuestado del periodo actual.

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

- "Saldo actual" es el saldo del extracto más reciente cuando existe, porque es el dato real del banco; si no hay extracto se usa el saldo de las deudas registradas en Seguimiento de Deudas.
- "Periodo anterior" es el periodo presupuestal en el que se hicieron las compras que cobra el extracto; "pagos actuales en presupuesto" es el presupuesto y lo pagado para la tarjeta en el periodo en que vence el extracto. Se reutiliza la regla existente: un extracto pertenece al mes de su fecha límite de pago.
- El "tipo de pago correcto" para un movimiento de tarjeta es crédito con esa tarjeta; efectivo o débito se consideran incorrectos.
- La lectura de PDF es determinista por banco (la misma de Conciliación de extractos); no se piden bancos nuevos en este alcance. La descripción no nombra inteligencia artificial para la extracción.
- La Conciliación de extractos sigue existiendo; esta funcionalidad comparte sus datos y no la reemplaza.
- Hay un solo usuario por instalación (login solo con contraseña), así que no hay permisos por usuario.
- Extractos en otra moneda o escaneados quedan fuera de alcance, como en la Conciliación de extractos.
