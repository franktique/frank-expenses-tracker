'use client';

import { useState, type ReactNode } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

export interface RowActionsMenuProps {
  rowName: string;
  onFillRight: () => void;
  onCopyToMonths: () => void;
  onIncrease: () => void;
  /** Atajo "Duplicar mes…": actúa sobre todas las filas (FR-007a). */
  onDuplicateMonth: () => void;
  isHidden?: boolean;
  /** Ocultar/Mostrar: conserva los montos (FR-010). */
  onToggleHidden?: () => void;
  /** Quitar la fila y sus montos; se pide confirmación (FR-011). */
  onRemove?: () => void;
  /** Acciones adicionales. */
  extra?: ReactNode;
}

/** Botón "⋯" por fila. Solo emite callbacks; la lógica vive en el hook. */
export function RowActionsMenu({
  rowName,
  onFillRight,
  onCopyToMonths,
  onIncrease,
  onDuplicateMonth,
  isHidden = false,
  onToggleHidden,
  onRemove,
  extra,
}: RowActionsMenuProps) {
  const [confirmRemove, setConfirmRemove] = useState(false);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            aria-label={`Acciones de ${rowName}`}
          >
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuItem onSelect={onFillRight}>
            Rellenar hacia la derecha
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onCopyToMonths}>
            Copiar a los meses…
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onIncrease}>
            Incremento %…
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={onDuplicateMonth}>
            Duplicar mes…
          </DropdownMenuItem>
          {(onToggleHidden || onRemove) && <DropdownMenuSeparator />}
          {onToggleHidden && (
            <DropdownMenuItem onSelect={onToggleHidden}>
              {isHidden ? 'Mostrar' : 'Ocultar'}
            </DropdownMenuItem>
          )}
          {onRemove && (
            <DropdownMenuItem
              className="text-destructive focus:text-destructive"
              onSelect={() => setConfirmRemove(true)}
            >
              Quitar
            </DropdownMenuItem>
          )}
          {extra}
        </DropdownMenuContent>
      </DropdownMenu>
      {onRemove && (
        <AlertDialog open={confirmRemove} onOpenChange={setConfirmRemove}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Quitar {rowName}</AlertDialogTitle>
              <AlertDialogDescription>
                Se eliminarán sus montos de todos los meses. Si solo quieres
                dejar de verla, usa Ocultar.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              <AlertDialogAction onClick={onRemove}>Quitar</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </>
  );
}
