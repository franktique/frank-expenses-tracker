import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { RowActionsMenu } from '../row-actions-menu';
import { CopyToMonthsDialog } from '../copy-to-months-dialog';
import { IncreaseDialog } from '../increase-dialog';
import {
  clearMonth,
  copyToMonths,
  fillRight,
  increaseRow,
  type PaymentSlots,
} from '@/lib/columnar-plan/fill-actions';
import { monthRange, toMonthKey } from '@/lib/columnar-plan/months';
import type { CellChangeRecord } from '@/lib/columnar-plan/undo-stack';

const START = toMonthKey(2027, 0);
const MONTHS = monthRange(START, 3);
const ROW = 'r1';
const CELLS = new Map<string, number>([
  [`${ROW}:${START}:debit`, 1_000_00],
  [`${ROW}:${START}:credit`, 400_00],
]);

/** Cablea menú y diálogos como la página: cada acción es un paso de cambios. */
function Harness({
  slots,
  onChanges,
}: {
  slots: PaymentSlots;
  onChanges: (label: string, changes: CellChangeRecord[]) => void;
}) {
  const [dialog, setDialog] = useState<'copy' | 'increase' | null>(null);
  return (
    <>
      <RowActionsMenu
        rowName="Mercado"
        getSlots={() => slots}
        onFillRight={() =>
          onChanges('fill', fillRight(ROW, START, slots, MONTHS, CELLS))
        }
        onCopyToMonths={() => setDialog('copy')}
        onIncrease={() => setDialog('increase')}
        onDuplicateMonth={() =>
          onChanges('clear', clearMonth(START, [ROW], CELLS))
        }
      />
      <CopyToMonthsDialog
        open={dialog === 'copy'}
        onOpenChange={() => setDialog(null)}
        rowName="Mercado"
        monthKeys={MONTHS}
        sourceMonthKey={START}
        slots={slots}
        onApply={(targets) =>
          onChanges('copy', copyToMonths(ROW, START, targets, slots, CELLS))
        }
      />
      <IncreaseDialog
        open={dialog === 'increase'}
        onOpenChange={() => setDialog(null)}
        rowName="Mercado"
        monthKeys={MONTHS}
        defaultStartMonthKey={START}
        slots={slots}
        onApply={(start, bp, repeat) =>
          onChanges(
            'increase',
            increaseRow({
              rowId: ROW,
              slots,
              startMonthKey: start,
              basisPoints: bp,
              repeatEvery12: repeat,
              monthKeys: MONTHS,
              cells: CELLS,
            })
          )
        }
      />
    </>
  );
}

async function openMenu() {
  await userEvent.click(
    screen.getByRole('button', { name: 'Acciones de Mercado' })
  );
}

describe('RowActionsMenu con subcolumnas', () => {
  it.each([
    [['debit'], 'Subcolumna: Débito'],
    [['credit'], 'Subcolumna: Crédito'],
    [['debit', 'credit'], 'Subcolumna: Ambas'],
  ] as [PaymentSlots, string][])(
    'el menú muestra la subcolumna afectada %j',
    async (slots, label) => {
      render(<Harness slots={slots} onChanges={jest.fn()} />);
      await openMenu();
      expect(await screen.findByText(label)).toBeInTheDocument();
    }
  );

  it('Rellenar desde una celda de Crédito cambia solo Crédito', async () => {
    const onChanges = jest.fn();
    render(<Harness slots={['credit']} onChanges={onChanges} />);
    await openMenu();
    await userEvent.click(await screen.findByText('Rellenar hacia la derecha'));
    expect(onChanges).toHaveBeenCalledTimes(1);
    expect(onChanges).toHaveBeenCalledWith('fill', [
      {
        rowId: ROW,
        monthKey: START + 1,
        paymentType: 'credit',
        before: 0,
        after: 400_00,
      },
      {
        rowId: ROW,
        monthKey: START + 2,
        paymentType: 'credit',
        before: 0,
        after: 400_00,
      },
    ]);
  });

  it('Rellenar desde una celda total cambia ambas subcolumnas', async () => {
    const onChanges = jest.fn();
    render(<Harness slots={['debit', 'credit']} onChanges={onChanges} />);
    await openMenu();
    await userEvent.click(await screen.findByText('Rellenar hacia la derecha'));
    const [, changes] = onChanges.mock.calls[0] as [string, CellChangeRecord[]];
    expect(changes.map((c) => [c.monthKey, c.paymentType, c.after])).toEqual([
      [START + 1, 'debit', 1_000_00],
      [START + 2, 'debit', 1_000_00],
      [START + 1, 'credit', 400_00],
      [START + 2, 'credit', 400_00],
    ]);
  });

  it('Copiar a los meses desde Crédito muestra la subcolumna y copia solo Crédito', async () => {
    const onChanges = jest.fn();
    render(<Harness slots={['credit']} onChanges={onChanges} />);
    await openMenu();
    await userEvent.click(await screen.findByText('Copiar a los meses…'));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Subcolumna: Crédito');
    await userEvent.click(
      screen.getByRole('button', { name: /Aplicar a 2 meses/ })
    );
    expect(onChanges).toHaveBeenCalledTimes(1);
    expect(onChanges).toHaveBeenCalledWith('copy', [
      {
        rowId: ROW,
        monthKey: START + 1,
        paymentType: 'credit',
        before: 0,
        after: 400_00,
      },
      {
        rowId: ROW,
        monthKey: START + 2,
        paymentType: 'credit',
        before: 0,
        after: 400_00,
      },
    ]);
  });

  it('Incremento % desde una celda total muestra "Ambas" y cambia ambas', async () => {
    const onChanges = jest.fn();
    render(<Harness slots={['debit', 'credit']} onChanges={onChanges} />);
    await openMenu();
    await userEvent.click(await screen.findByText('Incremento %…'));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Subcolumna: Ambas');
    await userEvent.type(screen.getByLabelText('Porcentaje'), '10');
    await userEvent.click(screen.getByRole('button', { name: 'Aplicar' }));
    await waitFor(() => expect(onChanges).toHaveBeenCalledTimes(1));
    expect(onChanges).toHaveBeenCalledWith('increase', [
      {
        rowId: ROW,
        monthKey: START,
        paymentType: 'debit',
        before: 1_000_00,
        after: 1_100_00,
      },
      {
        rowId: ROW,
        monthKey: START,
        paymentType: 'credit',
        before: 400_00,
        after: 440_00,
      },
    ]);
  });

  it('Incremento % desde Crédito no toca Débito', async () => {
    const onChanges = jest.fn();
    render(<Harness slots={['credit']} onChanges={onChanges} />);
    await openMenu();
    await userEvent.click(await screen.findByText('Incremento %…'));
    expect(await screen.findByRole('dialog')).toHaveTextContent(
      'Subcolumna: Crédito'
    );
    await userEvent.type(screen.getByLabelText('Porcentaje'), '10');
    await userEvent.click(screen.getByRole('button', { name: 'Aplicar' }));
    expect(onChanges).toHaveBeenCalledWith('increase', [
      {
        rowId: ROW,
        monthKey: START,
        paymentType: 'credit',
        before: 400_00,
        after: 440_00,
      },
    ]);
  });
});
