# Reporte final: Proyectar Ingresos (escenarios "what if")

**Feature**: `specs/003-business-income-projections/`
**Rama**: `franktique/feat/bussines-projections`
**Fecha**: 2026-12-15

## Funcionalidad implementada

Simulador nuevo **"Proyectar Ingresos"** en `/simular-ingresos`, en el menú lateral después de "Simular Tasas".

- **Meta mensual → semanas, días y horas (US1).** El usuario escribe la meta en pesos colombianos y ve al instante los montos semanal, diario y por hora. El calendario es editable (por defecto 4 semanas × 5 días × 8 horas, con hasta 2 decimales) y los errores se muestran en línea en español.
- **Reparto entre varios flujos (US2).** Se aceptan de 1 a 20 flujos con reparto igual o por porcentaje. Cada flujo muestra sus montos mensual, semanal, diario y por hora. Si los porcentajes no suman 100 %, aparece el aviso "Reparto incompleto" con el porcentaje que falta o sobra.
- **Escenarios "what if" (US3).**
  - Guardar, listar, reabrir, renombrar, duplicar ("<nombre> (copia)") y borrar.
  - Comparar de 2 a 4 escenarios con un selector de referencia. Las diferencias se muestran en pesos y en porcentaje: en columnas en escritorio y en tarjetas en teléfono.
- **Calendario propio por flujo (US4).** Un flujo puede usar sus propios días y horas; eso cambia solo su fila.
- **Calidad del diseño.**
  - Hay una única función de cálculo (`computeBreakdown`) que trabaja con fracciones exactas (BigInt) y solo redondea al mostrar.
  - Se guardan solo los datos que escribe el usuario.
  - Las reglas de validación son las mismas en la pantalla y en el servidor.
  - Hay control de concurrencia por revisión: un guardado con una revisión vieja recibe 409 ("Guardar como copia" o "Recargar"), y un escenario borrado en otro lado da 404 ("Guardar como nuevo").
  - Avisa antes de salir con cambios sin guardar.
- **Puerta de calidad.**
  - `pnpm check` (`scripts/check.mjs`) corre todas las partes aunque alguna falle y compara los tipos con la línea base.
  - Jest está separado por capas, con una guarda que impide que las pruebas toquen la base real.

**Archivos compartidos tocados**:
- `components/app-sidebar.tsx`: la entrada del menú.
- `package.json`: solo los scripts `check*` y `test:*`, sin dependencias nuevas.
- `.eslintrc.json`, `.prettierignore`, `jest.config.js` y `jest.integration.config.js`.
- `README.md`: las secciones `pnpm check` y "Proyectar ingresos".

## Recortes frente a la descripción original

- **Ninguna capacidad pedida quedó sin construir.** El plan no registra sustituciones (principio VI). Todo lo que nombra la descripción está implementado: la meta, su desglose en semanas, días y horas, el reparto entre flujos con métricas por flujo y los escenarios "what if".
- **Capa de pruebas no construida por decisión del usuario.** No se aprobaron las devDependencies `@playwright/test` y `@axe-core/playwright`, ni se entregó `TEST_DATABASE_URL`. Por eso quedaron sin hacer 9 tareas: T005–T008, T031, T041, T055, T074 y T078. Sin ellas no existen pruebas de navegador con revisión de accesibilidad, y la suite de persistencia no se ha ejecutado. No se sustituyó nada por una opción más simple.

## Puerta de calidad

### Última corrida completa: corrida 1, commit `091a166`. Estado: ROJO, ningún fallo atribuible a la feature

| Parte | Resultado |
|---|---|
| Lint y formato | ❌ Fallos preexistentes en archivos fuera de la feature. Prettier cuenta 179 archivos: 107 son skills locales `.claude/` ignorados por git y el resto ya fallaba antes. Hay 0 fallos en archivos de la feature. |
| Tipos | ❌ 92 errores, idénticos a `tsc-baseline.txt`; 0 nuevos. |
| Unitarias | ❌ 30 suites y 199 pruebas fallan igual que en `main`. Todas las suites de la feature pasan. |
| Integración: rutas | ✅ 5/5 suites, 52/52 pruebas. |
| Integración: persistencia | ⛔ No corrió porque falta `TEST_DATABASE_URL`. La guarda la rechaza; no se saltó. |
| Build | ✅ |
| Navegador | ⛔ No corrió porque Playwright no está aprobado ni instalado y `tests/e2e` no existe. |

Como la puerta no quedó en verde, no se marcó ninguna tarea de puerta en `tasks.md`.

### Corridas cortas posteriores

- **Corrida 2 (corta), commit `6111c2b`.** Revisó los 12 archivos de los arreglos de interfaz H1 y H2.
  - Lint: limpio en esos archivos.
  - Tipos: 92 errores, igual que la línea base.
  - Componentes de la feature: 83/83 pruebas.
  - Rutas: 52/52 pruebas.
  - Build: ✅.
  - Los rojos que quedan son los mismos preexistentes y bloqueados de la corrida 1.

### Commits que no pasaron por una corrida completa

- `6111c2b`: arreglos de ancho y contraste. Solo pasó la corrida corta 2.
- `a1cf6cb`, `efab9b1`, `8b3010b`, `58be258` y el commit de este reporte. Contienen solo evidencia y documentación, sin código.

## Pruebas intermitentes

Ninguna. Jocasta repitió cada archivo fallido y todos dieron los mismos conteos.

## Smoke test

**0 de 0 escenarios.** Dum-E quedó bloqueado porque no existe `.env.local` (sin `DATABASE_URL_NEW`) en ningún checkout, así que la API no tiene base. No se copiaron credenciales reales. No hay carpeta `smoke-tests/`.

## Revisión de interfaz (Heimdall)

**Veredicto final: lista.** Hubo dos hallazgos serios y los dos se arreglaron y verificaron:

- **H1, ancho completo.** Ahora mide 1184 px en 1440x900, igual que Simular Tasas, y no hay desplazamiento horizontal en 390x844.
- **H2, contraste de errores en tema oscuro.** Pasó de 1,9:1 a 6,95–7,16:1.

Hallazgos menores que siguen abiertos:

- **H3:** en teléfono, la fila Total parte "$" y la cifra en dos líneas.
- **H4:** los avisos de nombre duplicado y de flujo en 0 % no tienen estilo de advertencia ni dicen qué flujo es.
- **H5:** "Proyectar Ingresos" queda medio tapado en el menú lateral cuando la ventana mide 900 px de alto.
- **H6:** el error del escenario guardado se muestra en blanco, y "Volver a mis escenarios" aparece dos veces.
- **H7:** si falla el guardado, el mensaje no dice que no se guardó ni ofrece reintentar.

Detalle y capturas: `ui-review/findings.md` y `ui-review/shots/`.

## Tareas manuales (White Vision)

1. Decidir si se aprueban `@playwright/test` y `@axe-core/playwright` como devDependencies, y si se entrega `TEST_DATABASE_URL` (una rama Neon dedicada a pruebas). Con eso se desbloquean T005–T008, T031, T041, T055, T074 y T078.
2. Ejecutar una vez `POST /api/migrate-business-projections`, con sesión iniciada, en cada entorno donde se use la funcionalidad, incluida producción. Sin ese paso no se pueden guardar escenarios; el cálculo sí funciona. El README trae los `curl`.
3. Abrir el PR y hacer merge cuando se decida.

## Riesgos abiertos

- **Pruebas de navegador y accesibilidad (axe) inexistentes**, en escritorio y teléfono. Falta la aprobación de las dependencias.
- **Suite de persistencia contra PostgreSQL real sin ejecutar.** Está escrita (`tests/integration/business-projections/scenarios.int.test.ts`), pero falta `TEST_DATABASE_URL`. El UPDATE con control de revisión y los CHECK de la tabla solo se probaron con `sql` simulado.
- **Smoke test sin ejecutar**, porque no hay base de datos local.
- **La historia 3 no se revisó visualmente con datos.** Heimdall no pudo ver con escenarios reales:
  - la lista con datos y el estado vacío;
  - renombrar, duplicar, borrar y reabrir;
  - la comparación con datos, el selector y los colores de las diferencias;
  - los diálogos de conflicto y de escenario borrado;
  - los avisos de sesión vencida y de migración pendiente.

  La historia está cubierta solo por pruebas RTL y de rutas.
- **Errores preexistentes en el repositorio que dejan la puerta en rojo** sin relación con la feature:
  - 92 errores de `tsc`;
  - errores de lint y prettier;
  - 30 suites de Jest fallando: faltan módulos de fondos, hay problemas del entorno jsdom y faltan providers.

  `pnpm build` ignora todos estos errores.
- **El arreglo de ancho H1 usa `w-[100vw] max-w-full`** en el contenedor de las páginas, porque un ancestro se ajusta al ancho del contenido. Funciona en las medidas revisadas, pero es un parche local y no corrige la causa en el layout compartido.
- **`types/business-projections.ts` y `lib/business-projections/validate.ts` se importan entre sí.** Funciona porque esas importaciones solo se usan dentro de funciones, pero es frágil ante refactors.
