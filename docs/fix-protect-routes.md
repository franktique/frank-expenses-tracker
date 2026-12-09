# Proteger las rutas de la API

Antes, el login solo ocultaba la pantalla: el servidor respondía a cualquiera.
Ahora `middleware.ts` exige una sesión firmada en toda ruta `/api/*`. Las únicas
sin sesión son `/api/auth/login`, `/api/auth/logout` y `/api/mcp`, que pide su
propia llave. Una ruta nueva queda protegida sin hacer nada.

- **Navegador:** cookie `budget_session`, `httpOnly` y `SameSite=Strict`.
- **App móvil:** entra con `X-Client: mobile`, recibe el token y lo manda en
  `Authorization: Bearer`.
- **Duración:** 30 días. Cambiar `FRANK_PWD` o `SESSION_SECRET` cierra todas las
  sesiones. Cerrar sesión borra la cookie de ese navegador.
- **Intentos:** 5 claves malas por dirección en 15 minutos (tabla
  `login_attempts`, que se crea sola).
- **Migraciones:** `DELETE /api/migrate-*` está apagado en producción. Para
  usarlo: `ALLOW_MIGRATION_ROLLBACK=true`.

## Variables en Vercel

| Variable         | Valor                                       |
| ---------------- | ------------------------------------------- |
| `SESSION_SECRET` | 32 caracteres o más: `openssl rand -hex 32` |
| `FRANK_PWD`      | La contraseña de la app. Larga              |

Sin ellas la API responde 503. En `pnpm dev`, `SESSION_SECRET` no hace falta.

## Orden para publicar

1. Instalar la app móvil nueva. También funciona con el servidor anterior.
2. Poner las variables en Vercel (Production y Preview).
3. Publicar la web. La app y los navegadores piden la contraseña una vez.

## Llamar la API desde la terminal

```bash
curl -c /tmp/sesion -H 'Content-Type: application/json' \
  -d '{"password":"123"}' http://localhost:3000/api/auth/login
curl -b /tmp/sesion -X POST http://localhost:3000/api/migrate-fondos
```
