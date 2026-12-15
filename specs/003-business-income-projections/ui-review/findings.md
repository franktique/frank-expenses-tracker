# Revisión de interfaz: Proyectar Ingresos

Revisado el 2026-12-15 sobre `franktique/feat/bussines-projections` @ `a1cf6cb`, con `pnpm dev` en el puerto 3107, Playwright 1.57 (Chromium headless) y un script fuera del repositorio. Tamaños: 1440x900 y 390x844.

## Alcance y límites

- No existe `.env.local`. La app se levantó **sin base de datos**: no se definió `DATABASE_URL_NEW` y solo se pasaron por entorno valores de desarrollo para `SESSION_SECRET` y `FRANK_PWD=123`, sin credenciales reales. El login funcionó; toda llamada a `/api/business-projections*` responde 500.
- **Revisado**: historias 1, 2 y 4 completas en el editor `/simular-ingresos/nuevo` (cálculo en el cliente), los bloqueos y avisos del guardado, el diálogo de cambios sin guardar (escritorio) y la entrada del menú lateral. También se revisaron los estados de error de la lista, de la comparación y del escenario guardado cuando falta la base.
- **Sin revisar** (necesitan base de datos): la historia 3 casi completa: lista con datos, estado vacío, renombrar, duplicar y eliminar, reabrir un escenario guardado, la comparación con datos (columnas en escritorio, tarjetas apiladas en teléfono, selector de referencia), los diálogos de conflicto (409) y de escenario eliminado (404), el aviso de sesión vencida y `bp-migration-needed`. Tampoco se probó el diálogo de cambios sin guardar en teléfono, porque el script no abrió el menú lateral móvil.
- Errores de consola: en `console-errors.txt` y `console-errors-390x844.txt`. Todos son 500/401 de la API por falta de base, más el aviso de Fast Refresh y un `Invalid or unexpected token` intermitente del servidor de desarrollo (un chunk servido mientras recompilaba). No hay errores propios de la feature.

## Comprobado y correcto

Los montos coinciden con el spec en ambos tamaños:

| Caso | Resultado |
|---|---|
| Meta de 10.000.000 con 4 × 5 × 8 | 2.500.000 / 500.000 / 62.500 |
| 6 días | 416.667 / 52.083, el semanal no cambia |
| 2 flujos con reparto igual | 5.000.000 / 1.250.000 / 250.000 / 31.250 cada uno |
| Reparto 70/20 | "Reparto incompleto: falta 10 %" |
| Cambio a porcentaje con 3 flujos | precarga 33,33 / 33,33 / 33,34 |
| Flujo nuevo en modo porcentaje | entra en 0 % |
| Nombres de flujo nuevos | "Flujo N" con el menor N libre |
| Calendario propio de 3 × 4 | diario 416.667, por hora 104.167; el semanal y el total no cambian |
| Límite de flujos | se bloquea en 20 |
| Botón de quitar | deshabilitado con un solo flujo |
| Errores en línea | aparecen para "10,000,000", "4,333" y "0", y los montos pasan a "—" |
| Bloqueos de guardado | "Ingresa la meta", "Escribe un nombre", "Reparto incompleto: sobra 20 %" |
| Avisos | nombre duplicado y flujo en 0 %; no bloquean el guardado |
| Recálculo | ocurre mientras se escribe, sin salir del campo |
| Formato de la meta | se reformatea a "$ 10.000.000" al salir del campo |
| Diálogo de salir sin guardar | aparece al dejar el editor desde el menú lateral |
| Teléfono | sin desplazamiento horizontal en ninguna pantalla |

## Hallazgos

| id | gravedad | pantalla y tamaño | qué se ve | qué se esperaba | captura |
|---|---|---|---|---|---|
| H1 | serio | lista, editor, comparación y escenario guardado, 1440x900 | El área de contenido, incluida la barra de pestañas, no ocupa el ancho disponible: se encoge al ancho del contenido. La lista mide unos 728 px, la comparación 784 px y el editor 995 px, y deja una franja negra vacía a la derecha. La barra de pestañas queda cortada a media pantalla. Otro simulador ("Simular Tasas") sí llena todo el ancho. | Pantallas consistentes con los otros simuladores, que usan todo el ancho (FR-016, FR-017). | `1440x900__list.png`, `1440x900__editor-new-empty.png`, `1440x900__compare.png`, contra `1440x900__other-simulator-simular-tasas.png` |
| H2 | serio | editor, lista y comparación, ambos tamaños | El aviso "Reparto incompleto", los errores en línea ("Escribe un nombre", "Usa máximo dos decimales"…) y "Error interno del servidor" usan rojo muy oscuro `rgb(127,29,29)` sobre fondo casi negro. El contraste medido es de unos 2:1 y el texto se lee con dificultad. | Mensajes de error legibles. El contrato pide cero violaciones de axe (contraste mínimo 4,5:1). | `1440x900__editor-percent-incomplete.png`, `1440x900__editor-invalid-inputs.png`, `390x844__editor-percent-incomplete.png` |
| H3 | menor | editor, fila de totales, 390x844 | En la fila Total, "$ 10.000.000" y "$ 2.500.000" se parten en dos líneas: el "$" queda solo arriba y la cifra abajo. | Montos en una sola línea; el "$" no debe separarse de la cifra (FR-014). | `390x844__editor-save-blockers.png` |
| H4 | menor | editor, ambos tamaños | Los avisos "Hay flujos con el mismo nombre" y "Hay flujos con 0 %" salen como texto blanco plano, sin icono ni color de advertencia, y no dicen qué flujos son. Se pierden entre las tarjetas. | Avisos visibles como advertencia que no bloquea, que identifiquen el flujo afectado. | `1440x900__editor-warnings-dup-zero.png` |
| H5 | menor | menú lateral, 1440x900 | La entrada nueva "Proyectar Ingresos", la última de la lista, queda medio tapada por el pie ("Cerrar Sesión") en una pantalla de 900 px de alto. Hay que desplazar el menú para verla, incluso cuando es la página activa. | Entrada visible junto a los otros simuladores (FR-016). | `1440x900__editor-new-empty.png` |
| H6 | menor | escenario guardado y comparación con error, 1440x900 | El mismo error ("Error interno del servidor") sale en blanco en `/simular-ingresos/[id]` y en rojo en `/comparar` y en la lista. Además, "Volver a mis escenarios" aparece dos veces seguidas, como enlace junto al título y como botón. El mensaje no dice qué hacer. | Estados de error iguales entre pantallas, con una explicación y una acción. | `1440x900__editor-saved-id.png`, `1440x900__compare.png`, `1440x900__list.png` |
| H7 | menor | editor tras guardar, ambos tamaños | Si el guardado falla, solo aparece "Error interno del servidor" junto al botón, sin decir que el escenario no se guardó ni qué hacer. Aquí la causa es la base ausente, pero el texto sería el mismo ante cualquier falla del servidor. | Un mensaje que diga que no se guardó y ofrezca reintentar. | `1440x900__editor-after-save-attempt.png` |

No cuenta como hallazgo de la feature: la pestaña superior dice "Dashboard" en todas las páginas, también en "Simular Tasas". Es un comportamiento de toda la app.

## Veredicto

necesita arreglos (2 serios, 5 menores; la historia 3 no se pudo revisar sin base de datos)
