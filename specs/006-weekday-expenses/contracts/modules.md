# Contrato: módulos compartidos

Lo escribe la base, antes de abrir los frentes. Después nadie lo cambia sin avisar a la integración.

## `types/weekday-expenses.ts`

```ts
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;
export type Measure = 'total' | 'average';
export type WeekdayExpensesView = 'week' | 'calendar';

export interface PeriodRef { id: string; name: string; month: number; year: number } // month 0–11
export interface CountedAmount { count: number; amountCents: number }

export interface LargestExpense {
  id: string; date: string; description: string; categoryName: string; amountCents: number;
}
export interface WeekdayMeasure extends CountedAmount {
  hasNegative: boolean;
  largest: LargestExpense | null;
}
export interface WeekdaySummary {
  weekday: Weekday; occurrences: number; total: WeekdayMeasure; average: WeekdayMeasure;
}
export interface BreakdownCell {
  weekday: Weekday; totalCents: number; averageCents: number; occurrences: number;
}
export interface SummaryResponse {
  today: string;
  periods: PeriodRef[];
  weekdays: WeekdaySummary[];
  rows: { periodId: string; weekdays: BreakdownCell[] }[];
  notices: {
    transfers: CountedAmount; outsidePeriodMonth: CountedAmount;
    outsideAverage: CountedAmount; outsideRowAverage: CountedAmount;
  };
}
export interface CalendarResponse {
  month: string;
  days: ({ date: string } & CountedAmount)[];
  notices: { transfers: CountedAmount; otherMonthPeriod: CountedAmount };
}
export interface ExpenseItem {
  id: string; date: string; periodName: string; categoryName: string;
  description: string; amountCents: number;
}
export interface ItemsResponse extends CountedAmount {
  items: ExpenseItem[]; nextOffset: number | null;
}

export type DetailRequest =
  | { scope: 'weekday'; weekday: Weekday; periodIds: string[]; measure: 'total' }
  | { scope: 'weekday'; weekday: Weekday; periodIds: string[]; measure: 'average';
      asOf: string; occurrences: number }
  | { scope: 'date'; date: string };
```

## `lib/weekday-expenses/` (base)

| Módulo | Exporta |
|---|---|
| `money.ts` | `divideRoundHalfUp(n: number, d: number): number`, `centsToPesos(c: number): number`, `averagePesos(c: number, occurrences: number): number \| null`, `formatPesos(pesos: number): string`, `formatCompactPesos(pesos: number): string`, `formatShare(part: number, total: number): string` |
| `dates.ts` | `colombiaToday(now: Date): string`, `periodMonthKey(period: Pick<PeriodRef, 'month' \| 'year'>): string`, `weekdayOf(date: string): Weekday`, `daysOfMonth(month: string): string[]`, `addMonths(month: string, n: number): string`, `formatMonth(month: string): string`, `formatLongDate(date: string): string`, `capitalizeFirst(text: string): string`, `clampMonth(month: string): string`, `MIN_YEAR`, `MAX_YEAR`, `FIRST_MONTH`, `LAST_MONTH`, `WEEKDAY_NAMES: Record<Weekday, string>`, `WEEKDAY_PLURALS: Record<Weekday, string>` |
| `highlight.ts` | `highlightedIndexes(values: (number \| null)[]): number[]`, `joinNames(names: string[]): string` |
| `api-client.ts` | `summaryUrl(periodIds: string[]): string`, `calendarUrl(month: string): string`, `itemsUrl(request: DetailRequest, offset: number): string`, `MAX_PERIODS` (240, lo usan la ruta y la vista) |
| `notices.ts` | `transfersNotice`, `outsidePeriodMonthNotice`, `outsideAverageNotice`, `otherMonthPeriodNotice`, `outsideRowAverageNotice`; todas `(amount: CountedAmount) => string \| null` |

- Meses `YYYY-MM` y fechas `YYYY-MM-DD`. `formatMonth('2026-08')` → "agosto de 2026"; `formatLongDate('2026-08-31')` → "31 de agosto de 2026".
- Nombres de días en minúscula ("viernes", "sábados"); quien empieza una frase usa `capitalizeFirst`. `joinNames` → "lunes, martes y viernes".
- `highlightedIndexes` recibe pesos ya redondeados y devuelve posiciones del arreglo (0–6), no `Weekday`.
- `formatPesos` incluye el símbolo ("$ 50.000"); `formatCompactPesos` no ("850 k"); `formatShare` incluye "%" y exige `total > 0` y `part >= 0`: quien llama decide cuándo omitirlo. El espacio dentro de los tres es U+00A0, como en `formatCurrency`.
- Los avisos devuelven `null` con `count` 0. `outsideRowAverageNotice` es la línea del desglose y no entra en `NoticesBlock`. Textos en [ui.md](./ui.md).

### Dobles de prueba (`lib/weekday-expenses/__tests__/`)

```ts
// fixtures.ts
const periods: PeriodRef[];
const summaryResponse: SummaryResponse;
const calendarResponse: CalendarResponse;
const itemsPages: ItemsResponse[]; // 100, 100 y 50 gastos

// fetch-double.ts — sustituye global.fetch
interface FetchDouble {
  calls: string[]; // URL pedidas, en orden
  aborted: string[];
  resolve(url: string, body: unknown): Promise<void>; // petición pendiente más antigua de esa URL
  fail(url: string, status?: number): Promise<void>; // sin status = fallo de red
  restore(): void;
}
function installFetchDouble(): FetchDouble;
```

## Piezas compartidas de la interfaz (base)

```ts
// hooks/use-latest-fetch.ts
type LatestFetch<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; retry: () => void }
  | { status: 'success'; data: T };
function useLatestFetch<T>(url: string | null): LatestFetch<T>; // null = idle
// Respuesta no 2xx, JSON ilegible o fallo de red = error. Abortar no es error.

// components/weekday-expenses/shared/
function NoticesBlock(props: { notices: string[] }): JSX.Element | null;
function LoadState(props: { status: 'loading' } | { status: 'error'; onRetry: () => void }): JSX.Element;
```

## Lo que entrega cada frente a la integración

```ts
// Frente B — components/weekday-expenses/week/week-view.tsx
interface WeekViewProps {
  periodIds: string[]; // vacío = pedir que elija
  measure: Measure;
  onOpenDetail: (request: DetailRequest) => void;
}

// Frente C — components/weekday-expenses/calendar/calendar-view.tsx
interface CalendarViewProps {
  month: string;
  onMonthChange: (month: string) => void;
  onOpenDetail: (request: DetailRequest) => void;
}

// Frente D — hooks/use-weekday-expenses-state.ts
interface WeekdayExpensesState {
  ready: boolean; // estado leído de sessionStorage y periodsReady; antes no se pintan las vistas
  view: WeekdayExpensesView;
  measure: Measure;
  periodIds: string[]; // selección efectiva; misma referencia mientras no cambie su contenido
  month: string; // mes efectivo del calendario
  setView(view: WeekdayExpensesView): void;
  setMeasure(measure: Measure): void;
  setPeriodIds(ids: string[]): void;
  followActivePeriod(): void;
  setMonth(month: string): void;
}
function useWeekdayExpensesState(input: {
  periods: PeriodRef[]; activePeriodId: string | null; periodsReady: boolean; // dataLoaded de useBudget()
  today: string;
}): WeekdayExpensesState;

// Frente D — components/weekday-expenses/selection/period-selector.tsx
interface PeriodSelectorProps {
  periods: PeriodRef[]; selectedIds: string[]; activePeriodId: string | null;
  onChange: (ids: string[]) => void; onFollowActive: () => void;
}

// Frente D — components/weekday-expenses/detail/expense-detail-dialog.tsx
interface ExpenseDetailDialogProps { request: DetailRequest | null; onClose: () => void }
```

## Integración

```ts
// components/weekday-expenses/weekday-expenses-view.tsx
interface WeekdayExpensesViewProps {
  periods: PeriodRef[]; activePeriodId: string | null; periodsReady: boolean; today: string;
}
```

`page.tsx` crea `periods` y a veces lo recibe con otra referencia y el mismo contenido: eso no cuenta como cambio de selección ni cierra el detalle.

Con `periods` vacío y vista de 7 días, la integración muestra "Aún no hay periodos creados" en lugar de `WeekView`.

Los frentes B, C y D no se importan entre sí ni importan código del A. B, C y D prueban con respuestas que cumplen `types/weekday-expenses.ts`.
