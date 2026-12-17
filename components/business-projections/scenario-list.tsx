'use client';

import { Copy, Pencil, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  ConflictDialog,
  DeleteScenarioDialog,
} from '@/components/business-projections/conflict-dialogs';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { toast } from '@/hooks/use-toast';
import {
  createScenario,
  deleteScenario,
  duplicateScenario,
  getScenario,
  listScenarios,
  renameScenario,
} from '@/lib/business-projections/api-client';
import { consumeUnsavedOnExpiry } from '@/lib/business-projections/expiry-notice';
import { copyName } from '@/lib/business-projections/names';
import { formatPesos } from '@/lib/business-projections/number-format';
import { validateScenarioName } from '@/lib/business-projections/validate';
import type { ScenarioSummary } from '@/types/business-projections';

const COMPARE_MAX = 4;
const LIST_PATH = '/simular-ingresos';

type LoadState = 'loading' | 'ready' | 'migration' | 'error';

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('es-CO', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function ScenarioList() {
  const router = useRouter();
  const [state, setState] = useState<LoadState>('loading');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [scenarios, setScenarios] = useState<ScenarioSummary[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [expiredName, setExpiredName] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<ScenarioSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState<ScenarioSummary | null>(null);
  const [confirmingReload, setConfirmingReload] = useState(false);
  const [deletedNotice, setDeletedNotice] = useState(false);

  const load = useCallback(async () => {
    const outcome = await listScenarios();
    if (outcome.kind === 'ok') {
      setScenarios(outcome.data.scenarios);
      setSelected((current) =>
        current.filter((id) =>
          outcome.data.scenarios.some((scenario) => scenario.id === id)
        )
      );
      setState('ready');
    } else if (outcome.kind === 'migrationNeeded') {
      setState('migration');
    } else if (outcome.kind !== 'unauthorized') {
      setLoadError(
        outcome.kind === 'error'
          ? outcome.message
          : 'No se pudieron cargar los escenarios'
      );
      setState('error');
    }
  }, []);

  useEffect(() => {
    const name = consumeUnsavedOnExpiry();
    if (name) {
      setExpiredName(name);
    }
    void load();
  }, [load]);

  const toggleCompare = (id: string, checked: boolean) => {
    if (!checked) {
      setSelected((current) => current.filter((item) => item !== id));
      return;
    }
    if (selected.length >= COMPARE_MAX) {
      toast({ title: 'Puedes comparar hasta 4 escenarios' });
      return;
    }
    setSelected((current) => [...current, id]);
  };

  const startRename = (scenario: ScenarioSummary) => {
    setRenamingId(scenario.id);
    setRenameText(scenario.name);
    setRenameError(null);
  };

  const submitRename = async (scenario: ScenarioSummary) => {
    const problem = validateScenarioName(renameText);
    if (problem) {
      setRenameError(problem);
      return;
    }
    setBusy(true);
    const outcome = await renameScenario(
      scenario.id,
      scenario.revision,
      renameText.trim()
    );
    setBusy(false);
    switch (outcome.kind) {
      case 'ok':
        setScenarios((current) =>
          current.map((item) =>
            item.id === scenario.id
              ? {
                  ...item,
                  name: outcome.data.name,
                  revision: outcome.data.revision,
                  updatedAt: outcome.data.updatedAt,
                }
              : item
          )
        );
        setRenamingId(null);
        return;
      case 'conflict':
        setConflict(scenario);
        setConfirmingReload(false);
        return;
      case 'notFound':
        setRenamingId(null);
        setScenarios((current) =>
          current.filter((item) => item.id !== scenario.id)
        );
        setSelected((current) => current.filter((id) => id !== scenario.id));
        setDeletedNotice(true);
        return;
      case 'unauthorized':
        return;
      case 'validation':
        setRenameError(outcome.fields[0]?.message ?? 'Nombre no válido');
        return;
      default:
        setRenameError(
          outcome.kind === 'error'
            ? outcome.message
            : 'Falta preparar la base de datos'
        );
    }
  };

  const closeConflict = () => {
    setConflict(null);
    setConfirmingReload(false);
  };

  const saveRenameAsCopy = async () => {
    if (!conflict) {
      return;
    }
    setBusy(true);
    const saved = await getScenario(conflict.id);
    if (saved.kind !== 'ok') {
      setBusy(false);
      closeConflict();
      if (saved.kind === 'notFound') {
        setRenamingId(null);
        setDeletedNotice(true);
        await load();
      } else if (saved.kind === 'error') {
        setRenameError(saved.message);
      }
      return;
    }
    const { id, revision, createdAt, updatedAt, breakdown, ...input } =
      saved.data;
    const created = await createScenario({
      ...input,
      name: copyName(renameText),
    });
    setBusy(false);
    closeConflict();
    if (created.kind === 'ok') {
      setRenamingId(null);
      await load();
    } else if (created.kind === 'validation') {
      setRenameError(created.fields[0]?.message ?? 'Nombre no válido');
    } else if (created.kind === 'error') {
      setRenameError(created.message);
    }
  };

  const reloadDiscardingRename = async () => {
    setBusy(true);
    await load();
    setBusy(false);
    setRenamingId(null);
    setRenameText('');
    setRenameError(null);
    closeConflict();
  };

  const duplicate = async (scenario: ScenarioSummary) => {
    setBusy(true);
    const outcome = await duplicateScenario(scenario.id);
    setBusy(false);
    if (outcome.kind === 'ok' || outcome.kind === 'notFound') {
      await load();
    } else if (outcome.kind === 'error') {
      toast({ title: outcome.message });
    }
  };

  const confirmDelete = async () => {
    if (!deleting) {
      return;
    }
    setBusy(true);
    const outcome = await deleteScenario(deleting.id);
    setBusy(false);
    if (outcome.kind === 'ok' || outcome.kind === 'notFound') {
      const removed = deleting.id;
      setScenarios((current) => current.filter((item) => item.id !== removed));
      setSelected((current) => current.filter((id) => id !== removed));
    } else if (outcome.kind === 'error') {
      toast({ title: outcome.message });
    }
    setDeleting(null);
  };

  if (state === 'loading') {
    return (
      <p role="status" className="text-muted-foreground">
        Cargando escenarios…
      </p>
    );
  }

  return (
    <div className="space-y-4">
      {expiredName ? (
        <p
          data-testid="bp-expired-notice"
          role="status"
          className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"
        >
          {`Tu último cambio en «${expiredName}» no se guardó porque la sesión terminó`}
        </p>
      ) : null}

      {deletedNotice ? (
        <p
          data-testid="bp-deleted-notice"
          role="status"
          className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"
        >
          Este escenario fue eliminado en otro dispositivo
        </p>
      ) : null}

      {state === 'migration' ? (
        <p
          data-testid="bp-migration-needed"
          role="alert"
          className="rounded-md border border-destructive/40 p-3 text-sm"
        >
          Falta preparar la base de datos
        </p>
      ) : null}

      {state === 'error' ? (
        <p role="alert" className="text-sm text-destructive dark:text-red-400">
          {loadError}
        </p>
      ) : null}

      {state === 'ready' && scenarios.length === 0 ? (
        <div
          data-testid="bp-empty"
          className="space-y-3 rounded-lg border border-dashed p-8 text-center"
        >
          <p className="text-muted-foreground">
            Aún no tienes escenarios guardados
          </p>
          <Button asChild>
            <Link href={`${LIST_PATH}/nuevo`}>Nueva proyección</Link>
          </Button>
        </div>
      ) : null}

      {state === 'ready' && scenarios.length > 0 ? (
        <>
          <div className="flex justify-end">
            <Button
              type="button"
              variant="outline"
              data-testid="bp-compare-go"
              disabled={selected.length < 2 || selected.length > COMPARE_MAX}
              onClick={() =>
                router.push(`${LIST_PATH}/comparar?ids=${selected.join(',')}`)
              }
            >
              {`Comparar (${selected.length})`}
            </Button>
          </div>
          <ul className="space-y-3">
            {scenarios.map((scenario) => {
              const renaming = renamingId === scenario.id;
              return (
                <li
                  key={scenario.id}
                  data-testid={`bp-row-${scenario.id}`}
                  className="flex flex-col gap-3 rounded-lg border p-4 sm:flex-row sm:items-center"
                >
                  <Checkbox
                    data-testid={`bp-compare-${scenario.id}`}
                    aria-label={`Comparar «${scenario.name}»`}
                    checked={selected.includes(scenario.id)}
                    onCheckedChange={(value) =>
                      toggleCompare(scenario.id, value === true)
                    }
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    {renaming ? (
                      <form
                        className="flex flex-wrap items-start gap-2"
                        onSubmit={(event) => {
                          event.preventDefault();
                          void submitRename(scenario);
                        }}
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <Input
                            data-testid={`bp-rename-input-${scenario.id}`}
                            aria-label="Nuevo nombre"
                            value={renameText}
                            aria-invalid={renameError ? true : undefined}
                            aria-describedby={
                              renameError
                                ? `bp-rename-error-${scenario.id}`
                                : undefined
                            }
                            onChange={(event) =>
                              setRenameText(event.target.value)
                            }
                          />
                          {renameError ? (
                            <p
                              id={`bp-rename-error-${scenario.id}`}
                              data-testid={`bp-rename-error-${scenario.id}`}
                              className="text-sm text-destructive dark:text-red-400"
                            >
                              {renameError}
                            </p>
                          ) : null}
                        </div>
                        <Button
                          type="submit"
                          size="sm"
                          data-testid={`bp-rename-save-${scenario.id}`}
                          disabled={busy}
                        >
                          Guardar
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          data-testid={`bp-rename-cancel-${scenario.id}`}
                          onClick={() => setRenamingId(null)}
                        >
                          Cancelar
                        </Button>
                      </form>
                    ) : (
                      <Link
                        href={`${LIST_PATH}/${scenario.id}`}
                        className="font-medium hover:underline"
                      >
                        {scenario.name}
                      </Link>
                    )}
                    <p className="text-sm text-muted-foreground">
                      {formatPesos(scenario.targetAmount)} ·{' '}
                      {scenario.streamCount}{' '}
                      {scenario.streamCount === 1 ? 'flujo' : 'flujos'} ·
                      Actualizado {formatDate(scenario.updatedAt)}
                    </p>
                  </div>
                  <div className="flex gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      data-testid={`bp-rename-${scenario.id}`}
                      aria-label={`Renombrar «${scenario.name}»`}
                      onClick={() => startRename(scenario)}
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      data-testid={`bp-duplicate-${scenario.id}`}
                      aria-label={`Duplicar «${scenario.name}»`}
                      disabled={busy}
                      onClick={() => void duplicate(scenario)}
                    >
                      <Copy className="h-4 w-4" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      data-testid={`bp-delete-${scenario.id}`}
                      aria-label={`Eliminar «${scenario.name}»`}
                      onClick={() => setDeleting(scenario)}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      ) : null}

      <ConflictDialog
        open={conflict !== null}
        confirmingReload={confirmingReload}
        busy={busy}
        onSaveCopy={() => void saveRenameAsCopy()}
        onAskReload={() => setConfirmingReload(true)}
        onConfirmReload={() => void reloadDiscardingRename()}
        onKeepEditing={closeConflict}
      />

      <DeleteScenarioDialog
        name={deleting?.name ?? null}
        busy={busy}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
