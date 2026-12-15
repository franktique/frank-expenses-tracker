'use client';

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

interface UnsavedDialogProps {
  open: boolean;
  onLeave: () => void;
  onStay: () => void;
}

export function UnsavedDialog({ open, onLeave, onStay }: UnsavedDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && onStay()}>
      <AlertDialogContent data-testid="bp-unsaved-dialog">
        <AlertDialogHeader>
          <AlertDialogTitle>Cambios sin guardar</AlertDialogTitle>
          <AlertDialogDescription>
            Tienes cambios sin guardar. ¿Salir sin guardar?
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel data-testid="bp-unsaved-stay">
            Seguir editando
          </AlertDialogCancel>
          <AlertDialogAction data-testid="bp-unsaved-leave" onClick={onLeave}>
            Salir sin guardar
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

interface ConflictDialogProps {
  open: boolean;
  /** Reload asks for confirmation first; this tracks that second step. */
  confirmingReload: boolean;
  busy: boolean;
  onSaveCopy: () => void;
  onAskReload: () => void;
  onConfirmReload: () => void;
  onKeepEditing: () => void;
}

export function ConflictDialog({
  open,
  confirmingReload,
  busy,
  onSaveCopy,
  onAskReload,
  onConfirmReload,
  onKeepEditing,
}: ConflictDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && onKeepEditing()}>
      <AlertDialogContent data-testid="bp-conflict-dialog">
        <AlertDialogHeader>
          <AlertDialogTitle>Conflicto al guardar</AlertDialogTitle>
          <AlertDialogDescription>
            {confirmingReload
              ? 'Se descartarán tus cambios y verás la versión guardada.'
              : 'Este escenario cambió desde que lo abriste.'}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel data-testid="bp-conflict-keep">
            Seguir editando
          </AlertDialogCancel>
          {confirmingReload ? (
            <AlertDialogAction
              data-testid="bp-conflict-reload-confirm"
              disabled={busy}
              onClick={(event) => {
                event.preventDefault();
                onConfirmReload();
              }}
            >
              Recargar y descartar
            </AlertDialogAction>
          ) : (
            <>
              <AlertDialogAction
                data-testid="bp-conflict-reload"
                onClick={(event) => {
                  event.preventDefault();
                  onAskReload();
                }}
              >
                Recargar
              </AlertDialogAction>
              <AlertDialogAction
                data-testid="bp-conflict-copy"
                disabled={busy}
                onClick={(event) => {
                  event.preventDefault();
                  onSaveCopy();
                }}
              >
                Guardar como copia
              </AlertDialogAction>
            </>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

interface DeletedDialogProps {
  open: boolean;
  busy: boolean;
  onSaveNew: () => void;
  onDismiss: () => void;
}

export function DeletedDialog({
  open,
  busy,
  onSaveNew,
  onDismiss,
}: DeletedDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && onDismiss()}>
      <AlertDialogContent data-testid="bp-deleted-dialog">
        <AlertDialogHeader>
          <AlertDialogTitle>Escenario eliminado</AlertDialogTitle>
          <AlertDialogDescription>
            Este escenario fue eliminado en otro dispositivo.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel data-testid="bp-deleted-dismiss">
            Seguir editando
          </AlertDialogCancel>
          <AlertDialogAction
            data-testid="bp-deleted-save-new"
            disabled={busy}
            onClick={(event) => {
              event.preventDefault();
              onSaveNew();
            }}
          >
            Guardar como nuevo
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

interface DeleteDialogProps {
  /** Name of the scenario to delete; `null` keeps the dialog closed. */
  name: string | null;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function DeleteScenarioDialog({
  name,
  busy = false,
  onConfirm,
  onCancel,
}: DeleteDialogProps) {
  return (
    <AlertDialog
      open={name !== null}
      onOpenChange={(next) => !next && onCancel()}
    >
      <AlertDialogContent data-testid="bp-delete-dialog">
        <AlertDialogHeader>
          <AlertDialogTitle>{`¿Eliminar «${name ?? ''}»?`}</AlertDialogTitle>
          <AlertDialogDescription>
            Esta acción no se puede deshacer.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel data-testid="bp-delete-cancel">
            Cancelar
          </AlertDialogCancel>
          <AlertDialogAction
            data-testid="bp-delete-confirm"
            disabled={busy}
            onClick={(event) => {
              event.preventDefault();
              onConfirm();
            }}
          >
            Eliminar
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
