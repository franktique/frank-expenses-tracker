# Gastos por día de la semana y calendario del mes

Página de solo lectura en `/dashboard/weekday-expenses`. Sirve para ver en qué
días de la semana se concentra el gasto: en un año, en varios meses o dentro de
un mismo mes.

## Qué muestra

**7 días.** Los siete días, de lunes a domingo, de los periodos elegidos, en
total o en promedio. Una frase nombra el día de mayor gasto, cada día trae su
barra y su gasto más grande, y con dos o más periodos se puede comparar por
periodo.

**Calendario.** Un mes, con el monto de cada fecha y el total de cada día de la
semana. Es por fecha del gasto, sea cual sea su periodo, y no usa la selección
de periodos ni el promedio.

En las dos vistas, un día o una fecha abren la lista de sus gastos, del más
reciente al más antiguo y, en la misma fecha, de mayor a menor monto, de 100 en
100. "Agrupar por categoría" cambia la lista por el total y el número de gastos
de cada categoría, de mayor a menor, y "Ver detalle" vuelve a ella. Los totales
cuentan todos los gastos, aunque la lista no se haya cargado entera.

## Excluir categorías

"Excluir categorías" quita categorías de todas las cifras de la página: totales,
promedios, gasto más grande, desglose, calendario y detalle. Sirve para ver cómo
se mueve el resto sin el ruido de gastos grandes y recurrentes.

- Se guarda en `localStorage`
  (`budget-tracker-weekday-expenses:excluded-categories`), sin vencimiento, y es
  el mismo en todas las pestañas y paneles, que se actualizan al cambiarlo.
- Es independiente de las exclusiones del dashboard y de overspend.
- Las categorías nuevas entran incluidas; las eliminadas dejan de contar en el
  filtro.
- Un aviso dice cuántos gastos quedaron fuera y por cuánto. Una transferencia se
  avisa solo como transferencia.
- El divisor del promedio no cambia.
- Máximo 100 categorías, para que la consulta quepa en la dirección.

## Rutas

Todas son `GET`, piden sesión y devuelven montos en centavos enteros. El contrato
completo está en `specs/006-weekday-expenses/contracts/api.md`.

| Ruta                                       | Parámetros                                                                       |
| ------------------------------------------ | -------------------------------------------------------------------------------- |
| `/api/dashboard/weekday-expenses/summary`  | `periodIds`                                                                      |
| `/api/dashboard/weekday-expenses/calendar` | `month` (`YYYY-MM`)                                                              |
| `/api/dashboard/weekday-expenses/items`    | `scope`, y con él `periodIds`, `weekday`, `measure`, `asOf` o `date`; y `offset` |

Las tres aceptan además `excludedCategoryIds`, opcional: ids separados por coma,
100 como máximo. `summary` y `calendar` devuelven lo apartado en
`notices.excluded`.

## Reglas de cálculo

- Cuentan los gastos confirmados (`pending` falso o vacío), verificados o no.
- Una transferencia entre fondos (con fondo de destino) no es gasto. Se avisa
  cuántas quedaron fuera.
- El día sale de la fecha del gasto, no de su periodo.
- El total suma todo lo de los periodos elegidos, también lo que tiene fecha
  fuera del mes de su periodo, con un aviso.
- El promedio divide, para cada día de la semana, lo gastado en las fechas
  consideradas entre cuántas veces cae ese día en ellas. Las fechas consideradas
  son las de los meses de los periodos elegidos, sin repetir, hasta hoy en
  Colombia.
- En el desglose, cada fila es un periodo. En total suma todos sus gastos; en
  promedio usa solo las fechas del mes de su periodo hasta hoy.
- El día mayor se decide con los montos ya redondeados a pesos; hay empates, y
  no se destaca ninguno si ningún valor es mayor que cero.

## Estado que se conserva

En `sessionStorage`: vista, medida, periodos elegidos y mes del calendario. Se
mantiene al recargar y es independiente en cada pestaña del navegador y en cada
panel dividido.

Mientras no se elija nada, la selección sigue al periodo activo. Sin activo, usa
el más reciente que no sea de un mes futuro. "Solo el periodo activo" vuelve a
ese modo. El calendario se coloca según la selección hasta que se navega a otro
mes, y se recoloca al cambiar los periodos.

## Límites

- Una consulta admite 240 periodos. Si se eligen más, la vista lo dice y pide
  quitar algunos, sin consultar.
- El calendario va de enero de 2000 a diciembre de 9998.
- La página no está en la lista del panel dividido.
- No hay índice nuevo en `expenses`.
- En teléfono la aplicación no muestra ningún botón para abrir el menú, así que
  la página se abre por su dirección. Pasa igual con las demás páginas.
