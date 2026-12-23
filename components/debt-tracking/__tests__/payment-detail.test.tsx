import { render, screen, within } from '@testing-library/react';
import { PaymentDetail } from '../payment-detail';
import { reconcile } from '@/lib/card-statements/matching';
import {
  expense,
  line,
  statement,
} from '@/lib/card-statements/__tests__/factory';
import { formatPesos } from '@/lib/card-statements/format';

// El texto del DOM se compara con los espacios normalizados.
const price = (n: number) => formatPesos(n).replace(/ /g, ' ');

const lines = [
  line({ description: 'Panadería Aurora', amount: 50_000 }),
  line({
    description: 'Nevera',
    amount: 2_400_000,
    installment: 3,
    installments: 10,
    principal: 240_000,
    interest: 36_000,
    balance: 1_680_000,
  }),
  line({
    type: 'fee',
    fee: 'interest',
    description: 'Intereses corrientes',
    amount: 12_000,
    principal: 12_000,
  }),
  line({
    type: 'fee',
    fee: 'insurance',
    description: 'Seguro de vida',
    amount: 9_900,
    principal: 9_900,
  }),
  line({
    type: 'payment',
    description: 'Abono PSE',
    amount: 300_000,
    principal: -300_000,
  }),
];

const printed = statement(lines, {
  id: 's1',
  totalPayment: 3_200_000,
  minimumPayment: 410_000,
  totalBalance: 5_000_000,
  totalBalanceSource: 'printed',
});
const reconciled = reconcile({
  statements: [printed],
  expenses: [expense()],
  historyStart: '2026-01-01',
  decisions: [],
}).lines;

const view = (s = printed, today = '2026-12-01') =>
  render(<PaymentDetail statement={s} lines={reconciled} today={today} />);

const rowOf = (label: string) => screen.getByText(label).closest('div')!;

describe('PaymentDetail', () => {
  it('muestra corte, periodo, fecha límite y los pagos', () => {
    view();
    expect(rowOf('Fecha de corte')).toHaveTextContent('19 nov 2026');
    expect(rowOf('Periodo del extracto')).toHaveTextContent(
      '20 oct 2026 al 19 nov 2026'
    );
    expect(rowOf('Fecha límite')).toHaveTextContent('Vence el 9 dic');
    expect(rowOf('Pago total')).toHaveTextContent(price(3_200_000));
    expect(rowOf('Pago mínimo')).toHaveTextContent(price(410_000));
  });

  it('dice que el saldo total lo imprimió el banco', () => {
    view();
    const row = rowOf('Saldo total');
    expect(row).toHaveTextContent(price(5_000_000));
    expect(row).toHaveTextContent('impreso por el banco');
  });

  it('dice cuando el saldo total es calculado', () => {
    view(statement(lines, { totalBalanceSource: 'computed' }));
    expect(rowOf('Saldo total')).toHaveTextContent('calculado');
    expect(screen.queryByText('impreso por el banco')).toBeNull();
  });

  it('avisa cuando el pago es inmediato', () => {
    view(statement(lines, { dueDate: null }));
    expect(rowOf('Fecha límite')).toHaveTextContent('Pago inmediato');
  });

  const breakdownRows = () =>
    Array.from(
      screen
        .getByRole('region', { name: 'De dónde sale el pago' })
        .querySelectorAll('dl > div')
    ).map((row) => [
      row.querySelector('dt')!.textContent,
      row.querySelector('dd')!.textContent,
    ]);

  it('separa lo de 1 cuota de las obligaciones y suma el pago mínimo', () => {
    const all = [
      ...lines,
      line({
        description: 'Televisor',
        amount: 1_200_000,
        installment: 1,
        installments: 12,
        principal: 100_000,
        balance: 1_100_000,
      }),
      line({
        type: 'late',
        fee: 'overdue_balance',
        description: 'Saldo en mora del mes anterior',
        amount: 5_000,
        principal: 5_000,
      }),
    ];
    view(statement(all, { totalPayment: 3_200_000, minimumPayment: 452_900 }));
    expect(breakdownRows()).toEqual([
      ['Compras a 1 cuota', formatPesos(50_000)],
      ['Cuotas y obligaciones anteriores', formatPesos(381_000)],
      ['Diferidas en meses anteriores', formatPesos(276_000)],
      ['Diferidas este mes (cuota 1)', formatPesos(100_000)],
      ['Saldo vencido', formatPesos(5_000)],
      ['Intereses, seguros y cargos', formatPesos(21_900)],
      [
        `Abonos y devolucionesrecibidos en el periodo: ${formatPesos(300_000)}`,
        formatPesos(0),
      ],
      [
        'Total a pagar este meses el pago mínimo del banco',
        formatPesos(452_900),
      ],
    ]);
  });

  it('muestra la diferencia cuando las filas no suman lo que cobra el banco', () => {
    view();
    expect(rowOf('Diferencia con el banco')).toHaveTextContent(price(62_100));
  });

  it('cada compra a cuotas muestra su cuota, su número y su saldo', () => {
    view();
    const item = within(
      screen.getByRole('region', { name: 'Cuotas diferidas' })
    ).getByRole('listitem');
    expect(item).toHaveTextContent('Nevera');
    expect(item).toHaveTextContent('3 de 10');
    expect(item).toHaveTextContent(`Cuota del periodo ${price(276_000)}`);
    expect(item).toHaveTextContent(`Saldo pendiente ${price(1_680_000)}`);
  });

  it('sin compras a cuotas no pinta la lista', () => {
    view(statement([line()]));
    expect(
      screen.queryByRole('region', { name: 'Cuotas diferidas' })
    ).toBeNull();
  });
});
