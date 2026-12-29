# Contrato: interfaz

Ruta `/dashboard/weekday-expenses`. Título "Gastos por día de la semana". Subtítulo "Gasto real confirmado, no presupuesto". Contenedor con `lang="es"`.

## Orden en la página

1. Título, subtítulo y conmutador "7 días" / "Calendario".
2. **7 días**: resumen y selector de periodos, medida "Total" / "Promedio", frase, siete días, avisos, desglose.
3. **Calendario**: mes anterior, nombre del mes y año, mes siguiente; frase, cuadrícula, columnas y total del mes, avisos. Sin selector ni medida.

## Frase principal

| Caso | Texto |
|---|---|
| Total | "El viernes es el día en que más gastaste: $ 1.250.000 en total" |
| Promedio | "El viernes es el día en que más gastas en promedio: $ 96.000 por viernes" |
| Empate, total | "Lunes y martes empatan como los días en que más gastaste: $ 100 en total" |
| Empate, promedio | "Lunes y martes empatan como los días en que más gastas en promedio: $ 100 por día" |
| Calendario | "En agosto de 2026, el viernes es el día en que más gastaste: $ 420.000 en total" |
| Empate, calendario | "En agosto de 2026, lunes y martes empatan como los días en que más gastaste: $ 100 en total" |
| Sin gastos | "No hay gastos confirmados en los periodos elegidos" / "…en agosto de 2026" |
| Promedio sin gastos que promediar | "No hay gastos para promediar en las fechas transcurridas" |
| Promedio sin ocurrencias | "Aún no hay fechas transcurridas en los periodos elegidos, así que no hay promedio" |
| Ningún valor > 0 | "Ningún día tiene un gasto mayor que cero" |
| Selección vacía | "Elige al menos un periodo" y no se muestran los siete días |
| Más de 240 periodos | "Elegiste 243 periodos y se pueden consultar 240 como máximo. Quita al menos 3." No se consulta ni se muestran los siete días |
| Sin periodos creados | "Aún no hay periodos creados" |

Si se cumplen varios casos sin día destacado, gana el primero de este orden: sin periodos creados, selección vacía, sin gastos, promedio sin ocurrencias, promedio sin gastos que promediar, ningún valor > 0. "Sin gastos" mira siempre el total de la selección, también en promedio; los días sin ocurrencias siguen diciendo "Sin promedio".

## Siete días

- Lista de siete botones, uno debajo de otro en todos los anchos, con nombre, barra proporcional y monto. Total: porcentaje. Promedio: ocurrencias ("13 viernes") y nunca porcentaje; sin ocurrencias, "Sin promedio".
- Día destacado: borde, icono y texto "Mayor gasto", más una línea: "Gasto más grande: Arriendo, $ 900.000 (62 % de lo gastado los viernes)". En promedio: "(62 % de lo promediado los viernes)".
- Nombre accesible: repite el texto visible en su orden y añade al final lo que solo se dice. Sin destacar: "Viernes, $ 1.250.000, 32 % del total. Ver gastos"; en promedio: "Viernes, $ 96.000, 13 viernes, en promedio. Ver gastos"; sin ocurrencias: "Viernes, sin promedio. Ver gastos".
- Día destacado: "Viernes, mayor gasto, $ 1.250.000, 32 %. Gasto más grande: Arriendo, $ 900.000 (62 % de lo gastado los viernes). 32 % del total. Ver gastos"; en promedio termina en "En promedio. Ver gastos". La línea va en el nombre, sin `aria-describedby`.

## Selector de periodos

- Botón con el resumen: "Agosto 2026", "2025 · 12 periodos", "3 periodos", "Ningún periodo". El año solo se nombra si están elegidos todos sus periodos, no hay otros y son más de uno.
- Acciones: "Elegir todos", "Quitar todos", "Solo el periodo activo" (deshabilitada si no hay).
- Años del más reciente al más antiguo, con casilla (`aria-checked="mixed"` y guion si es parcial) y "3 de 12". Marcar un año parcial elige los que faltan. Sus periodos quedan visibles debajo.
- No se cierra al marcar. En 360 px ocupa el ancho disponible y se desplaza en vertical por dentro.

## Desglose por periodo

- Solo con dos o más periodos. `Collapsible` cerrado: "Comparar por periodo". El botón mide lo que su texto, para que el botón flotante del asistente no lo tape.
- Tabla con encabezados de fila y columna, dentro de una región con foco, nombre y desplazamiento horizontal propio.
- El nombre del periodo y su día de mayor gasto van juntos en la primera columna, que queda fija. Las celdas destacadas llevan icono, no solo color.
- Línea en promedio: "1 gasto por $ 50.000 quedó fuera de las filas porque su fecha no está en el mes de su periodo o es futura".

## Calendario

- "Mes anterior" y "Mes siguiente" no salen de enero de 2000 a diciembre de 9998: en el límite quedan con `aria-disabled` y sin efecto, y un mes fuera de ese rango se muestra como el límite más cercano.
- Tabla de 7 columnas, de lunes a domingo. Cada fecha es un botón; también se puede abrir una fecha en cero.
- Nombre accesible de cada fecha: empieza con lo visible (día y monto) y añade la fecha completa: "31 $ 50.000, 31 de agosto de 2026". Con el monto abreviado, añade además el monto completo: "31 50 k, 31 de agosto de 2026, $ 50.000". Por debajo de mil, la forma corta ya es la cifra entera y no se repite: "2 0, 2 de agosto de 2026".
- Intensidad: `--primary` con opacidad de 0 a 0,5, proporcional al gasto. El texto usa siempre `text-foreground`.
- Totales de columna: botón que muestra el monto completo al enfocar o pulsar; destacado con icono. Nombre accesible: "$ 140.000, total de los viernes, mayor gasto"; abreviado, "140 k, total de los viernes: $ 140.000, mayor gasto".
- Por debajo de 640 px, montos abreviados y márgenes negativos para ganar ancho; desde 640 px, abreviados solo si no caben. El total del mes se muestra completo.

## Detalle

- `Dialog` con el nombre del día o fecha, número de gastos y suma. En promedio añade ocurrencias y promedio.
- Lista vacía: "No hay gastos confirmados"; en promedio, "No hay gastos para promediar en las fechas transcurridas".
- Lista con fecha, periodo, categoría, descripción y monto. "Mostrar más" añade 100, conserva el foco y anuncia "200 de 250 gastos".
- Al cerrar, el foco vuelve al botón que lo abrió. El diálogo se abre por `request`, sin `DialogTrigger`, y Radix no devuelve el foco en ese caso: el diálogo guarda `document.activeElement` al abrirse y lo enfoca en `onCloseAutoFocus` (con `preventDefault`), si sigue en la página. Los botones que lo abren toman el foco al pulsarlos, porque Safari no lo hace con el ratón.

## Avisos

- Nada que avisar: el bloque no existe. Uno: se lee completo. Dos o más: "2 avisos", que se despliega.
- "Se excluyó 1 transferencia entre fondos por $ 20.000."
- "1 gasto por $ 50.000 tiene fecha fuera del mes de su periodo."
- "1 gasto por $ 50.000 no entra en el promedio porque su fecha no está entre las consideradas."
- "1 gasto del mes por $ 50.000 pertenece a un periodo de otro mes."
- Plurales correctos en todos.

## Estados de carga

- Cargando: esqueleto y `role="status"` "Cargando gastos…". Las cifras anteriores desaparecen.
- Error: `role="alert"`, "No se pudieron cargar los gastos" y "Reintentar". En "Mostrar más", el error sale junto al botón y conserva la lista.
- Solo se pinta la respuesta cuya clave coincide con la selección actual; la petición anterior se aborta.
- Periodos de la aplicación (`useBudget()`), en este orden: con `dataLoaded`, se muestra la vista, aunque `error` tenga texto de otra operación; sin `dataLoaded` y con `isLoading`, carga; en otro caso, error.
- "Reintentar" en ese error llama a `refreshData()` si `isDbInitialized`; si no, recarga la página, porque `refreshData()` no hace nada sin la base inicializada.
- `refreshData()` pone `dataLoaded` en falso mientras corre, así que la vista se desmonta y vuelve después con el estado conservado. Si la aplicación nunca llegó a cargar, durante el reintento se ve la pantalla "Cargando aplicación" del layout.

## Accesibilidad y ancho

- Todo con teclado y foco visible. Contraste mínimo 4,5:1 en tema claro y oscuro.
- No usar texto blanco sobre `--primary` o `--accent`. Botones `outline` o `ghost`; el estado activo de los conmutadores se sobrescribe con `bg-foreground text-background`.
- Desde 360 px la página no se desplaza en horizontal.
- La función mide 60rem, o lo disponible si es menos: a 1280 px el desglose muestra los siete días sin desplazarse.
