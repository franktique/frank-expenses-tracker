# Revisión de interfaz: 004-credit-card-limit-statements

Estado: **bloqueada, sin recorrido en vivo** (2026-12-17, commit 55b7125).

## Por qué

- El worktree no tiene `.env.local`. El README (sección de arranque) exige `DATABASE_URL_NEW` apuntando a una base Neon real, además de `SESSION_SECRET` y `FRANK_PWD`.
- Sin `DATABASE_URL_NEW`, `lib/db.ts` cae al cliente que lanza error en cada consulta, así que ninguna historia de usuario (cupo, carga de extractos, detalle de pago, gastos y presupuesto, auditoría) se puede completar ni mostrar con datos.
- No se copió `.env.local` de otro checkout ni se creó una base, porque son credenciales del usuario.
- Docker está apagado; el proyecto no lo necesita para la base, pero tampoco ofrece una alternativa local.

## Qué se vio en vivo

Nada. No hay capturas en `shots/`.

## Qué falta para revisar

Un `.env.local` con una base de pruebas (por ejemplo la rama de Neon de `TEST_DATABASE_URL`) provisto por el usuario. Con eso se recorren /seguimiento-deudas → "Tarjetas" y /tarjetas-credito en 1440x900 y 390x844 (y 360 px), modo claro y oscuro.

## Hallazgos

| id | gravedad | pantalla y tamaño | qué se ve | qué se esperaba | captura |
|---|---|---|---|---|---|
| — | — | — | sin revisión | — | — |

Veredicto: bloqueada (no se puede emitir "lista" ni "necesita arreglos").
