# UI contract (Spanish copy)

## `/seguimiento-deudas` → pestaña "Tarjetas de crédito"

Lists every visible card (R4). Count badge = number of cards. Empty state only
when no card is visible: "No tienes tarjetas de crédito. Créalas en Tarjetas de crédito."

### Card header (`DebtCardGroup`)

| Element | Content |
|---|---|
| Name | franchise badge, bank, `···1234`, badge "inactiva" when `is_active = false`, debts badge |
| Cupo total | `Cupo total $10.000.000` + pencil (aria-label "Editar cupo") |
| Inline editor | numeric input (`inputMode="numeric"`, label "Cupo total"), buttons "Guardar" / "Cancelar"; Enter saves, Esc cancels; error text under the field |
| Saldo actual | amount + source: "según extracto del 18 nov 2026" or "según deudas registradas" (+ "saldo calculado" when `totalBalanceSource = computed`) |
| Cupo disponible | `Cupo disponible $6.800.000` and `32 % usado` with a progress bar (`role="progressbar"`, `aria-valuenow`) |
| Sobrecupo | negative available in red, `> 100 %`, alert "Sobrecupo: el saldo supera el cupo en $X" (`role="status"`) |
| Sin cupo | "Sin cupo registrado · Registrar cupo" (link opens the editor) |
| Diferencia deudas | info line "Deudas registradas: $X (difieren $Y del extracto)" when statement exists |
| Extractos | button "Extractos (N)" |

Header wraps on phones (no `hidden sm:flex` for limit figures).

Missing migration (`409 missing_migration`): button "Preparar cupo y extractos"
that runs both migrations and reloads the tab.

### `/tarjetas-credito` form

Optional field "Cupo total (opcional)" in the existing card form, same
validation; empty → sin cupo.

## Statements panel (`CardStatementsPanel`)

`Sheet` right side; full width under 640 px. Title "Extractos · Nu ···1111".

- Top: statement `Select` "Corte 18 nov 2026 · vence 9 dic" (newest first,
  newest preselected) + "Cargar extracto" (drop zone / file button, password
  prompt as in Conciliación). Delete icon → confirm: "Se eliminará este
  extracto y sus decisiones también en Conciliación de extractos. Los gastos no
  cambian." ("Eliminar" / "Cancelar").
- Card mismatch dialog: "Este extracto es de la tarjeta ···X, no de ···Y.
  ¿Asociarlo a esta tarjeta?" ("Asociar" / "Cancelar").
- Replace toast: "Reemplazó el extracto del corte 18 nov y conservó tus decisiones."
- Sum warning (existing): "Este extracto no cuadra con sus totales…".
- No statements: "Aún no hay extractos de esta tarjeta. Carga el PDF del banco."

Tabs:

1. **Detalle de pago** — fecha de corte, rango, fecha límite (due label),
   pago total, pago mínimo, saldo total (+ "impreso por el banco" / "calculado"),
   breakdown: Compras del periodo, Cuotas diferidas (cuota del periodo,
   "3 de 10", saldo pendiente), Intereses, Seguros y cargos, Abonos y
   devoluciones. Upcoming installments (existing component).
2. **Gastos y presupuesto** — categoría de pago (editable select) ·
   "Periodo: Diciembre 2026" or "sin periodo" · Pago total vs presupuestado vs
   pagado, Pago mínimo vs presupuestado vs pagado, differences; note
   "Incluye N extractos que se pagan con esta categoría" when grouped ·
   movements with their matched expense or "sin gasto asociado" ·
   "Registrados pero no en el extracto" (actions "Dejar así" and, for
   duplicates, "Borrar el repetido", reused from Conciliación). Without a
   payment category: "elige la categoría de pago".
3. **Auditoría** — summary chips: Cuadran N · Tarjeta incorrecta · Tipo de
   pago incorrecto · Valor distinto · Sin registrar · Sospechosos · and
   "Resueltas N de M", "Ignoradas", "Para reclamar"; then `Findings` with
   actions: "Mover a esta tarjeta", "Cambiar a crédito con esta tarjeta",
   "Corregir valor", "Registrar gasto" (multi-select + `RegisterExpenses`
   dialog), "Ignorar" (= "Está bien así"), "Reclamar al banco". Every change
   asks confirmation, then shows a toast with "Deshacer".

## Accessibility and size

- All controls reachable by keyboard; tabs with arrow keys (Radix).
- Touch targets ≥ 44 px; layout usable from 360 px; movement tables become
  stacked cards (container queries already in `Findings`).
- No colour-only signals: over-limit and states carry text.
