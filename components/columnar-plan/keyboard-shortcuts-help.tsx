'use client';

import { Keyboard } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';

export const KEYBOARD_SHORTCUTS: { keys: string; effect: string }[] = [
  {
    keys: '← / →',
    effect: 'Posición anterior / siguiente (Débito, Crédito, mes)',
  },
  { keys: '↑ / ↓', effect: 'Misma posición en la fila vecina' },
  { keys: 'Shift + flechas', effect: 'Extiende la selección' },
  { keys: 'Shift + clic', effect: 'Selecciona un rango' },
  { keys: 'Enter / F2 / un dígito', effect: 'Edita la celda' },
  { keys: 'Enter', effect: 'Confirma y baja' },
  { keys: 'Shift + Enter', effect: 'Confirma y sube' },
  {
    keys: 'Tab / Shift + Tab',
    effect: 'Confirma y mueve a la derecha / izquierda',
  },
  { keys: 'Esc', effect: 'Cancela la edición' },
  { keys: 'Supr / Retroceso', effect: 'Pone la selección en 0' },
  { keys: 'Ctrl + V / ⌘ + V', effect: 'Pega un bloque desde Excel' },
  { keys: 'Ctrl + Z / ⌘ + Z', effect: 'Deshace' },
  { keys: 'Ctrl + Shift + Z / ⌘ + Shift + Z', effect: 'Rehace' },
  {
    keys: 'Ctrl + Shift + → / ⌘ + Shift + →',
    effect: 'Rellena la selección hasta el último mes',
  },
  { keys: 'Esc (durante el arrastre)', effect: 'Cancela el relleno' },
  {
    keys: 'Esc (con un mes seleccionado)',
    effect: 'Quita la selección del mes',
  },
  {
    keys: 'Enter / Espacio en "Seleccionar <mes>"',
    effect: 'Selecciona el mes completo',
  },
];

export function KeyboardShortcutsHelp() {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm">
          <Keyboard className="mr-1 h-4 w-4" aria-hidden />
          Atajos de teclado
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-[28rem]"
        data-testid="keyboard-shortcuts-help"
      >
        <table className="w-full text-sm">
          <tbody>
            {KEYBOARD_SHORTCUTS.map(({ keys, effect }) => (
              <tr key={keys} className="align-top">
                <th
                  scope="row"
                  className="whitespace-nowrap py-1 pr-3 text-left font-medium"
                >
                  {keys}
                </th>
                <td className="py-1 text-muted-foreground">{effect}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </PopoverContent>
    </Popover>
  );
}
