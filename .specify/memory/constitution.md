<!--
Sync Impact Report
- Version change: (template) → 1.0.0
- Modified principles: none renamed (all six are new)
- Added sections: Core Principles I–VI, Additional Constraints, Development Workflow, Governance
- Removed sections: none
- Deferred items: none
-->
# Frank Expenses Tracker Constitution

## Core Principles

### I. Un solo comando de puertas
El proyecto tiene un comando `check` que corre, en este orden, lint y formato, tipos, pruebas unitarias, pruebas de integración, build y pruebas de navegador. Cada parte tiene también su propio comando para correrla sola. El comando se crea en la primera fase de tareas y el README lo nombra. Lint y formato no analizan `smoke-tests/` ni `specs/`. Las pruebas de navegador se diseñan para correr en paralelo: cada proceso usa sus propios datos (su base, su esquema o su cliente de prueba) y el comando las lanza con varios procesos.

### II. Pruebas por capa y deterministas
Cada historia de usuario se entrega con sus pruebas: unitarias para la lógica pura, de integración para rutas y persistencia, y al menos una prueba de navegador de su flujo principal, en tamaño de escritorio y de teléfono, con revisión automática de accesibilidad. Las pruebas van en carpetas separadas por capa. Ninguna prueba depende del orden en que corre, del reloj real ni de esperas fijas. Una prueba que a veces falla es un defecto y se arregla en su causa, no con reintentos.

### III. Arranque documentado
El README dice, con comandos que se copian y pegan, cómo arrancar la aplicación desde una copia limpia con datos de ejemplo, qué servicios necesita y cómo levantarlos, y con qué usuarios de ejemplo se entra. Quien no conoce el código debe poder arrancarla solo con el README.

### IV. Evidencia de humo
Al terminar la implementación se entrega la carpeta `smoke-tests/` con un escenario por comportamiento, titulado "NN - WHEN <acción>, THEN <estado esperado>", con la petición real, su respuesta, el resultado y una captura. Se corre contra la aplicación arrancada desde el README, sin importar nada del código. La escribe el bot de smoke al final, no el de implementación.

### V. Las pruebas no se aflojan
Ninguna prueba ni regla de lint se borra, se salta o se relaja para que la puerta pase. Lo que no se pueda arreglar se deja en rojo y se reporta como riesgo abierto.

### VI. El encargo manda sobre la facilidad de prueba
Cada capacidad que el encargo nombra se construye con la tecnología que nombra. Si pide inteligencia artificial, NLP o bots conversacionales, la implementación principal usa un modelo de lenguaje real detrás de una interfaz, con el modelo configurable. Para la puerta, el smoke y los datos de ejemplo se usa un doble determinista de esa misma interfaz: el doble es para probar, no es el producto. No se elige una opción más simple solo porque es más fácil de probar, más barata o no necesita credenciales. Lo que el encargo pide y se decide no construir se anota en el plan como recorte, con su motivo, y va al reporte final. Cada cualidad que el encargo nombra (robusta, escalable, segura) lleva al menos una prueba que la mide, por ejemplo una prueba de carga para "escalable" y una de recuperación tras caída para "robusta".

## Additional Constraints

- Los identificadores de código, rutas, tablas y claves JSON están en inglés; solo el texto visible al usuario está en español.
- No se añaden dependencias ni scripts de `package.json` sin aprobación previa, salvo el comando `check` y sus partes (Principio I).
- Nada de uso solo para desarrollo se publica en el producto.

## Development Workflow

- Una funcionalidad no está terminada hasta que `check` pasa o los fallos restantes están reportados como riesgo abierto (Principio V).
- Cada ruta de API nueva tiene prueba de integración; cada módulo de lógica pura tiene prueba unitaria.
- Las instrucciones del proyecto en `CLAUDE.md` siguen vigentes en lo que no contradigan esta constitución.

## Governance

Esta constitución prevalece sobre otras prácticas del proyecto. Una enmienda se documenta en este archivo, actualiza la versión y la fecha de última enmienda, y se aplica en el mismo cambio que la motiva. La versión sigue versionado semántico: MAJOR por eliminar o redefinir un principio de forma incompatible, MINOR por añadir un principio o ampliar guía de forma material, PATCH por aclaraciones. Toda revisión de plan, tareas e implementación verifica el cumplimiento de los seis principios.

**Version**: 1.0.0 | **Ratified**: 2026-12-15 | **Last Amended**: 2026-12-15
