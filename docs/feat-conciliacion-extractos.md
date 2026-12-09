# Conciliación de extractos

`/conciliacion` compara los extractos en PDF de las tarjetas con los gastos
registrados. Dice qué cobros cuadran, cuáles están en otra tarjeta, cuáles
faltan por registrar y cuáles hay que preguntarle al banco.

## Cómo se usa

1. La primera vez, la página pide crear dos tablas (o `POST /api/migrate-conciliacion`).
2. Suelta uno o varios PDF. Cada extracto queda en el mes de su fecha límite de
   pago; si el banco imprime "INMEDIATO", en el mes siguiente al corte.
3. Cada hallazgo trae su arreglo: mover, registrar, corregir el valor o
   marcarlo para reclamar. Ningún gasto cambia sin un clic.

Subir otra vez el mismo extracto lo reemplaza y conserva lo ya marcado.

## Cómo decide

Cada línea del extracto recibe un solo veredicto (`lib/conciliacion/conciliar.ts`),
del emparejamiento más firme al más débil:

| Veredicto            | Cuándo                                                                                                  |
| -------------------- | ------------------------------------------------------------------------------------------------------- |
| `cuadra`             | mismo valor y tarjeta, a 3 días (7 si coincide el comercio)                                             |
| `tarjeta_equivocada` | mismo valor, en otra tarjeta, sin tarjeta o como efectivo                                               |
| `monto_distinto`     | mismo comercio y tarjeta, hasta 35 % de diferencia                                                      |
| `sospechoso`         | sin gasto y con algo raro: doble cobro, comercio sin nombre. También cuota o interés que no corresponde |
| `no_registrado`      | ningún gasto parecido                                                                                   |
| `sin_historial`      | anterior al primer gasto con tarjeta de la app                                                          |
| `cargo_banco`        | intereses, seguros, cuota de manejo, mora                                                               |
| `pago`               | abono recibido por el banco                                                                             |

Una compra a cuotas se compara por su valor total, no por la cuota. Un gasto
respalda un solo cobro, salvo que sume exactamente varios del mismo comercio.

## Lectura de los PDF

`lib/conciliacion/lectores/` tiene un lector por banco: Nu, Banco Falabella CMR
y Davivienda. Cada extracto se verifica contra sus propios totales, con $10 de
tolerancia por redondeo; si no suma, la página lo dice.

Para agregar un banco: un archivo con `reconoce` y `leer`, y una línea en
`lectores/index.ts`.

## Privacidad

El PDF se lee en memoria y se descarta. Se guardan sus movimientos, en
`conciliacion_extractos.datos`. Nada va a un modelo de IA.

Ojo: como el resto de la API de esta app, `/api/conciliacion/*` no pide clave.
Quien conozca la dirección puede leer los extractos. Antes de publicarla hay que
ponerle un control de acceso.

## Probar

```bash
pnpm dev:local /ruta/extractos            # app con base local y errores a propósito
pnpm extractos:probar /ruta/extractos     # ¿cada extracto suma su total?
pnpm conciliacion:probar /ruta/extractos  # ¿encuentra los errores plantados?
pnpm test lib/conciliacion
```

`dev:local` no necesita `.env.local`. Clave: 123. La base vive en memoria.

## Límites

- La cuenta del interés contra la tasa impresa solo se hace con Nu: los otros
  bancos no imprimen lo que haría falta.
- No lee extractos escaneados, en dólares ni de otros bancos.
- Reconoce la tarjeta por sus últimos 4 dígitos; si no está, pide elegirla.
- No revisa créditos ni cuentas de ahorro que vengan en el mismo PDF.

## Quitar

`DELETE /api/migrate-conciliacion` borra las tablas. Los extras se apagan en
`components/conciliacion/extras.ts`.
