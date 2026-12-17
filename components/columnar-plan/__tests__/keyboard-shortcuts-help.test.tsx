import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  KeyboardShortcutsHelp,
  KEYBOARD_SHORTCUTS,
} from '@/components/columnar-plan/keyboard-shortcuts-help';

describe('KeyboardShortcutsHelp', () => {
  it('no muestra la tabla hasta hacer clic en "Atajos de teclado"', async () => {
    render(<KeyboardShortcutsHelp />);
    expect(
      screen.queryByTestId('keyboard-shortcuts-help')
    ).not.toBeInTheDocument();
    await userEvent.click(
      screen.getByRole('button', { name: 'Atajos de teclado' })
    );
    expect(screen.getByTestId('keyboard-shortcuts-help')).toBeInTheDocument();
  });

  it('lista cada atajo con su efecto', async () => {
    render(<KeyboardShortcutsHelp />);
    await userEvent.click(
      screen.getByRole('button', { name: 'Atajos de teclado' })
    );
    const shown = screen
      .getAllByRole('row')
      .map((tr) => [
        tr.querySelector('th')?.textContent,
        tr.querySelector('td')?.textContent,
      ]);
    expect(shown).toEqual(KEYBOARD_SHORTCUTS.map((s) => [s.keys, s.effect]));
  });

  it('incluye Ctrl+Shift+→ y ⌘+Shift+→ para rellenar hasta el último mes', async () => {
    render(<KeyboardShortcutsHelp />);
    await userEvent.click(
      screen.getByRole('button', { name: 'Atajos de teclado' })
    );
    const row = screen
      .getByRole('rowheader', { name: 'Ctrl + Shift + → / ⌘ + Shift + →' })
      .closest('tr')!;
    expect(row).toHaveTextContent('Rellena la selección hasta el último mes');
    expect(screen.getByText('Esc (durante el arrastre)')).toBeInTheDocument();
    expect(
      screen.getByText('Esc (con un mes seleccionado)')
    ).toBeInTheDocument();
    expect(
      screen.getByText('Enter / Espacio en "Seleccionar <mes>"')
    ).toBeInTheDocument();
  });
});
