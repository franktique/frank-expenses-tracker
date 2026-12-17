import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { cellKey } from '@/lib/columnar-plan/cell-key';
import { ColumnarGrid } from '@/components/columnar-plan/columnar-grid';
import {
  EXPENSE,
  INCOME,
  MONTHS,
  ROWS,
  SAVING,
  START,
  scenarioCells,
  totalsFor,
} from './fixtures';

function setup(props: Partial<React.ComponentProps<typeof ColumnarGrid>> = {}) {
  const cells = scenarioCells();
  const handlers = {
    onCellChange: jest.fn(),
    onApplyChanges: jest.fn(),
    onUndo: jest.fn(),
    onRedo: jest.fn(),
  };
  const utils = render(
    <ColumnarGrid
      monthKeys={MONTHS}
      rows={ROWS}
      subgroups={[]}
      cells={cells}
      totals={totalsFor(cells)}
      pendingKeys={new Set()}
      {...handlers}
      {...props}
    />
  );
  const cell = (row: string, mk: number, slot = 'debit') =>
    utils.container.querySelector<HTMLElement>(
      `[data-cell="${row}:${mk}:${slot}"]`
    )!;
  return { ...utils, ...handlers, cell, user: userEvent.setup() };
}

const PESO = 100;

describe('Teclado de la grilla (contracts/ui.md)', () => {
  it('Enter, F2 y un dígito entran en edición', async () => {
    const { cell, user } = setup();
    cell(INCOME, START).focus();
    await user.keyboard('{Enter}');
    expect(screen.getByLabelText('Monto')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    cell(INCOME, START).focus();
    await user.keyboard('{F2}');
    expect(screen.getByLabelText('Monto')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    cell(INCOME, START).focus();
    await user.keyboard('7');
    expect(screen.getByLabelText('Monto')).toHaveValue('7');
  });

  it('escribir dos dígitos desde una celda seleccionada conserva ambos ("15" → 15)', async () => {
    const { cell, user, onCellChange } = setup();
    cell(INCOME, START).focus();
    await user.keyboard('15');
    expect(screen.getByLabelText('Monto')).toHaveValue('15');
    await user.keyboard('{Enter}');
    expect(onCellChange).toHaveBeenCalledWith(
      INCOME,
      START,
      'debit',
      15 * PESO
    );
  });

  it('Enter y F2 entran con el texto seleccionado (reemplazable)', async () => {
    const { cell, user, onCellChange } = setup();
    cell(INCOME, START).focus();
    await user.keyboard('{Enter}');
    await user.keyboard('42{Enter}');
    expect(onCellChange).toHaveBeenCalledWith(
      INCOME,
      START,
      'debit',
      42 * PESO
    );
  });

  it('Enter confirma y baja; Shift+Enter sube', async () => {
    const { cell, user, onCellChange } = setup();
    cell(INCOME, START).focus();
    await user.keyboard('{Enter}');
    await user.clear(screen.getByLabelText('Monto'));
    await user.keyboard('123{Enter}');
    expect(onCellChange).toHaveBeenCalledWith(
      INCOME,
      START,
      'debit',
      123 * PESO
    );
    expect(cell(EXPENSE, START)).toHaveFocus();

    await user.keyboard('{Shift>}{Enter}{/Shift}');
    await user.keyboard('{Escape}');
    // Shift+Enter dentro de edición sube
    cell(EXPENSE, START).focus();
    await user.keyboard('9{Shift>}{Enter}{/Shift}');
    expect(cell(INCOME, START)).toHaveFocus();
  });

  it('Tab confirma y mueve a la derecha; Shift+Tab a la izquierda', async () => {
    const { cell, user, onCellChange } = setup();
    cell(INCOME, START + 1).focus();
    await user.keyboard('5{Tab}');
    expect(onCellChange).toHaveBeenCalledWith(
      INCOME,
      START + 1,
      'debit',
      5 * PESO
    );
    expect(cell(INCOME, START + 2)).toHaveFocus();
    await user.keyboard('6{Shift>}{Tab}{/Shift}');
    expect(cell(INCOME, START + 1)).toHaveFocus();
  });

  it('las flechas mueven la selección', async () => {
    const { cell, user } = setup();
    cell(EXPENSE, START + 3).focus();
    await user.keyboard('{ArrowRight}');
    expect(cell(EXPENSE, START + 3, 'credit')).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(cell(EXPENSE, START + 4)).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(cell(SAVING, START + 4)).toHaveFocus();
    await user.keyboard('{ArrowLeft}');
    expect(cell(SAVING, START + 3)).toHaveFocus();
    await user.keyboard('{ArrowUp}');
    expect(cell(EXPENSE, START + 3)).toHaveFocus();
  });

  it('las flechas no salen de la grilla', async () => {
    const { cell, user } = setup();
    cell(INCOME, START).focus();
    await user.keyboard('{ArrowLeft}{ArrowUp}');
    expect(cell(INCOME, START)).toHaveFocus();
  });

  describe('posiciones Débito/Crédito', () => {
    it('Débito ene → Crédito ene → Débito feb en una fila de gasto', async () => {
      const { cell, user } = setup();
      cell(EXPENSE, START, 'debit').focus();
      await user.keyboard('{ArrowRight}');
      expect(cell(EXPENSE, START, 'credit')).toHaveFocus();
      await user.keyboard('{ArrowRight}');
      expect(cell(EXPENSE, START + 1, 'debit')).toHaveFocus();
      await user.keyboard('{ArrowLeft}');
      expect(cell(EXPENSE, START, 'credit')).toHaveFocus();
      await user.keyboard('{ArrowLeft}');
      expect(cell(EXPENSE, START, 'debit')).toHaveFocus();
    });

    it('Tab y Shift+Tab recorren las mismas posiciones', () => {
      const { cell } = setup();
      cell(EXPENSE, START, 'debit').focus();
      fireEvent.keyDown(cell(EXPENSE, START, 'debit'), { key: 'Tab' });
      expect(cell(EXPENSE, START, 'credit')).toHaveFocus();
      fireEvent.keyDown(cell(EXPENSE, START, 'credit'), {
        key: 'Tab',
        shiftKey: true,
      });
      expect(cell(EXPENSE, START, 'debit')).toHaveFocus();
    });

    it('la fila de ingresos salta de mes en mes', async () => {
      const { cell, user } = setup();
      cell(INCOME, START).focus();
      await user.keyboard('{ArrowRight}');
      expect(cell(INCOME, START + 1)).toHaveFocus();
      await user.keyboard('{ArrowLeft}');
      expect(cell(INCOME, START)).toHaveFocus();
    });

    it('↑/↓ conservan la subcolumna al volver a una fila de gasto', async () => {
      const { cell, user } = setup();
      cell(EXPENSE, START, 'credit').focus();
      await user.keyboard('{ArrowUp}');
      expect(cell(INCOME, START)).toHaveFocus();
      await user.keyboard('{ArrowDown}');
      expect(cell(EXPENSE, START, 'credit')).toHaveFocus();
      await user.keyboard('{ArrowDown}');
      expect(cell(SAVING, START)).toHaveFocus();
      await user.keyboard('{ArrowUp}');
      expect(cell(EXPENSE, START, 'credit')).toHaveFocus();
    });

    it('Supr en una celda de Crédito escribe solo el Crédito', async () => {
      const cells = scenarioCells({
        [cellKey(EXPENSE, START, 'credit')]: 70 * PESO,
      });
      const { cell, user, onApplyChanges } = setup({
        cells,
        totals: totalsFor(cells),
      });
      cell(EXPENSE, START, 'credit').focus();
      await user.keyboard('{Delete}');
      expect(onApplyChanges).toHaveBeenCalledWith('Borrar celdas', [
        {
          rowId: EXPENSE,
          monthKey: START,
          paymentType: 'credit',
          before: 70 * PESO,
          after: 0,
        },
      ]);
    });
  });

  describe('vista "Solo total"', () => {
    const totalView = () => setup({ paymentView: 'total' });

    it('escribir un dígito o Supr en el total de un gasto no hace nada', async () => {
      const { cell, user, onApplyChanges, onCellChange } = totalView();
      cell(EXPENSE, START, 'total').focus();
      await user.keyboard('7');
      expect(screen.queryByLabelText('Monto')).not.toBeInTheDocument();
      await user.keyboard('{Enter}');
      expect(screen.queryByLabelText('Monto')).not.toBeInTheDocument();
      await user.keyboard('{Delete}');
      expect(onApplyChanges).not.toHaveBeenCalled();
      expect(onCellChange).not.toHaveBeenCalled();
    });

    it('las celdas de ingresos siguen editables', async () => {
      const { cell, user, onApplyChanges } = totalView();
      cell(INCOME, START, 'total').focus();
      await user.keyboard('{Delete}');
      expect(onApplyChanges).toHaveBeenCalledWith('Borrar celdas', [
        {
          rowId: INCOME,
          monthKey: START,
          paymentType: 'debit',
          before: 10_000_000 * PESO,
          after: 0,
        },
      ]);
      await user.keyboard('{Enter}');
      expect(screen.getByLabelText('Monto')).toBeInTheDocument();
    });

    it('← / → recorren un mes por paso', async () => {
      const { cell, user } = totalView();
      cell(EXPENSE, START, 'total').focus();
      await user.keyboard('{ArrowRight}');
      expect(cell(EXPENSE, START + 1, 'total')).toHaveFocus();
    });
  });

  it('Esc cancela sin guardar', async () => {
    const { cell, user, onCellChange, onApplyChanges } = setup();
    cell(INCOME, START).focus();
    await user.keyboard('999{Escape}');
    expect(screen.queryByLabelText('Monto')).not.toBeInTheDocument();
    expect(onCellChange).not.toHaveBeenCalled();
    expect(onApplyChanges).not.toHaveBeenCalled();
  });

  it('Supr y Backspace ponen la celda en 0', async () => {
    const { cell, user, onApplyChanges } = setup();
    cell(INCOME, START).focus();
    await user.keyboard('{Delete}');
    expect(onApplyChanges).toHaveBeenCalledWith(expect.any(String), [
      {
        rowId: INCOME,
        monthKey: START,
        paymentType: 'debit',
        before: 10_000_000 * PESO,
        after: 0,
      },
    ]);
    cell(EXPENSE, START).focus();
    await user.keyboard('{Backspace}');
    expect(onApplyChanges).toHaveBeenCalledTimes(2);
  });

  it('Tab fuera de edición mueve la selección a la celda contigua (no al "⋯")', async () => {
    const { cell, user } = setup();
    cell(INCOME, START + 1).focus();
    // El foco lo mueve la grilla (preventDefault), no el orden natural del DOM.
    expect(fireEvent.keyDown(cell(INCOME, START + 1), { key: 'Tab' })).toBe(
      false
    );
    expect(cell(INCOME, START + 2)).toHaveFocus();
    expect(
      fireEvent.keyDown(cell(INCOME, START + 2), { key: 'Tab', shiftKey: true })
    ).toBe(false);
    expect(cell(INCOME, START + 1)).toHaveFocus();
    await user.tab();
  });

  it('Ctrl/Cmd+Z funciona con el foco fuera de la grilla, una sola vez', async () => {
    const { cell, user, onUndo, onRedo } = setup();
    document.body.focus();
    await user.keyboard('{Control>}z{/Control}');
    expect(onUndo).toHaveBeenCalledTimes(1);
    await user.keyboard('{Meta>}{Shift>}z{/Shift}{/Meta}');
    expect(onRedo).toHaveBeenCalledTimes(1);
    cell(INCOME, START).focus();
    await user.keyboard('{Control>}z{/Control}');
    expect(onUndo).toHaveBeenCalledTimes(2);
  });

  it('Ctrl+Z global se ignora con un input o un diálogo abierto', async () => {
    const { user, onUndo } = setup();
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();
    await user.keyboard('{Control>}z{/Control}');
    input.remove();
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    const btn = document.createElement('button');
    dialog.appendChild(btn);
    document.body.appendChild(dialog);
    btn.focus();
    await user.keyboard('{Control>}z{/Control}');
    dialog.remove();
    expect(onUndo).not.toHaveBeenCalled();
  });

  it('Ctrl/Cmd+Z deshace y Ctrl/Cmd+Shift+Z rehace fuera de edición', async () => {
    const { cell, user, onUndo, onRedo } = setup();
    cell(INCOME, START).focus();
    await user.keyboard('{Control>}z{/Control}');
    expect(onUndo).toHaveBeenCalledTimes(1);
    await user.keyboard('{Meta>}z{/Meta}');
    expect(onUndo).toHaveBeenCalledTimes(2);
    await user.keyboard('{Control>}{Shift>}z{/Shift}{/Control}');
    expect(onRedo).toHaveBeenCalledTimes(1);
    await user.keyboard('{Meta>}{Shift>}z{/Shift}{/Meta}');
    expect(onRedo).toHaveBeenCalledTimes(2);
  });

  it('en edición, Ctrl+Z pertenece al input', async () => {
    const { cell, user, onUndo } = setup();
    cell(INCOME, START).focus();
    await user.keyboard('{Enter}');
    await user.keyboard('{Control>}z{/Control}');
    expect(onUndo).not.toHaveBeenCalled();
  });

  describe('pegado de bloques (Ctrl/Cmd+V)', () => {
    const paste = (el: HTMLElement, text: string) =>
      fireEvent.paste(el, {
        clipboardData: { getData: () => text },
      });

    it('pega desde la celda seleccionada y muestra "N celdas pegadas, M omitidas"', () => {
      const { cell, onApplyChanges } = setup();
      cell(INCOME, START).focus();
      paste(cell(INCOME, START), '1.000\t2.000\nabc\t3.000');
      expect(onApplyChanges).toHaveBeenCalledTimes(1);
      const [, changes] = onApplyChanges.mock.calls[0];
      // Bloque 2×2 desde Débito de Ingresos: el Crédito de ingresos se
      // descarta y "abc" es inválido; solo quedan Débito de ingresos y
      // Crédito de la fila de gasto.
      expect(changes).toEqual([
        {
          rowId: INCOME,
          monthKey: START,
          paymentType: 'debit',
          before: 1_000_000_000,
          after: 100_000,
        },
        {
          rowId: EXPENSE,
          monthKey: START,
          paymentType: 'credit',
          before: 0,
          after: 300_000,
        },
      ]);
      expect(screen.getByTestId('paste-result')).toHaveTextContent(
        '2 celdas pegadas, 2 omitidas'
      );
    });

    it('avisa cuando se saltaron filas ocultas', () => {
      const hidden = ROWS.map((r) =>
        r.id === EXPENSE ? { ...r, isHidden: true } : r
      );
      const { cell } = setup({ rows: hidden });
      cell(INCOME, START).focus();
      paste(cell(INCOME, START), '1\n2');
      expect(screen.getByTestId('paste-result')).toHaveTextContent(
        'Se saltaron filas ocultas o colapsadas'
      );
    });

    it('rechaza bloques de más de 200 filas', () => {
      const { cell, onApplyChanges } = setup();
      cell(INCOME, START).focus();
      paste(cell(INCOME, START), Array(201).fill('1').join('\n'));
      expect(onApplyChanges).not.toHaveBeenCalled();
      expect(screen.getByTestId('paste-result')).toHaveTextContent(/200 filas/);
    });
  });

  it('en móvil (< 768 px) no hay atajos ni pegado de bloques', () => {
    const original = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      value: 500,
    });
    try {
      const { cell, onApplyChanges, onUndo } = setup();
      cell(INCOME, START).focus();
      fireEvent.paste(cell(INCOME, START), {
        clipboardData: { getData: () => '1\t2' },
      });
      fireEvent.keyDown(cell(INCOME, START), { key: 'Delete' });
      fireEvent.keyDown(cell(INCOME, START), { key: 'z', ctrlKey: true });
      expect(onApplyChanges).not.toHaveBeenCalled();
      expect(onUndo).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(window, 'innerWidth', {
        configurable: true,
        value: original,
      });
    }
  });
});
