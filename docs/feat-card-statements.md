# Conciliación de extractos

`/conciliacion` compara los extractos en PDF de las tarjetas con los gastos
registrados. Dice qué cobros cuadran, cuáles están en otra tarjeta, cuáles
faltan por registrar y cuáles hay que preguntarle al banco.

## Cómo se usa

1. La primera vez, la página pide crear dos tablas (o `POST /api/migrate-card-statements`).
2. Suelta uno o varios PDF. Cada extracto queda en el mes de su fecha límite de
   pago; si el banco imprime "INMEDIATO", en el mes siguiente al corte.
3. Cada hallazgo trae su arreglo: mover, registrar, corregir el valor o
   marcarlo para reclamar. Ningún gasto cambia sin un clic.

Subir otra vez el mismo extracto lo reemplaza y conserva lo ya marcado.

## Cómo decide

Cada línea del extracto recibe un solo veredicto (`lib/card-statements/matching.ts`),
del emparejamiento más firme al más débil:

| Veredicto          | Cuándo                                                                                                  |
| ------------------ | ------------------------------------------------------------------------------------------------------- |
| `matches`          | mismo valor y tarjeta, a 3 días (7 si coincide el comercio), o devuelta por el banco                    |
| `wrong_card`       | mismo valor, en otra tarjeta, sin tarjeta o como efectivo                                               |
| `different_amount` | mismo comercio y tarjeta, hasta 35 % de diferencia                                                      |
| `suspicious`       | sin gasto y con algo raro: doble cobro, comercio sin nombre. También cuota o interés que no corresponde |
| `unregistered`     | ningún gasto parecido                                                                                   |
| `no_history`       | anterior al primer gasto con tarjeta de la app                                                          |
| `bank_fee`         | intereses, seguros, cuota de manejo, mora                                                               |
| `payment`          | abono recibido por el banco                                                                             |
| `refund`           | plata devuelta; se empareja con la compra que anula                                                     |

Una compra a cuotas se compara por su valor total, no por la cuota. Un gasto
respalda un solo cobro, salvo que sume exactamente varios del mismo comercio.

Un seguro, cuota de manejo u otro cargo se pregunta cuando no estaba en los 3
extractos anteriores de esa tarjeta o subió más de 20 %. Con el primer extracto
no hay con qué comparar y no se pregunta.

Si varias tarjetas se pagan con la misma categoría, el presupuesto se compara
con la suma de todas.

## Lectura de los PDF

`lib/card-statements/readers/` tiene un lector por banco: Nu, Banco Falabella CMR
y Davivienda. Cada extracto se verifica contra sus propios totales, con $10 de
tolerancia por redondeo; si no suma, o si queda un renglón con fecha y valor sin
entender, la página lo dice.

Para agregar un banco: un archivo con `recognizes` y `read`, y una línea en
`readers/index.ts`.

## Privacidad

El PDF se lee en memoria y se descarta. Se guardan sus movimientos, en
`card_statements.data`. Nada va a un modelo de IA.

Las rutas `/api/card-statements/*` piden sesión, como toda la API
(`docs/fix-protect-routes.md`).

## Probar

```bash
pnpm test card-statements
```

## Límites

- La cuenta del interés contra la tasa impresa solo se hace con Nu: los otros
  bancos no imprimen lo que haría falta.
- No lee extractos escaneados, en dólares ni de otros bancos.
- Reconoce la tarjeta por sus últimos 4 dígitos; si no está, pide elegirla.
- No revisa créditos ni cuentas de ahorro que vengan en el mismo PDF.

## Quitar

`DELETE /api/migrate-card-statements` borra las tablas. Los extras se apagan en
`components/card-statements/extras.ts`.
