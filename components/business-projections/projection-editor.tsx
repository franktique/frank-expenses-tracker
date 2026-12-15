'use client';

import { Copy, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { CalendarFields } from '@/components/business-projections/calendar-fields';
import {
  ConflictDialog,
  DeletedDialog,
  DeleteScenarioDialog,
  UnsavedDialog,
} from '@/components/business-projections/conflict-dialogs';
import { SaveBar } from '@/components/business-projections/save-bar';
import { StreamsTable } from '@/components/business-projections/streams-table';
import { TargetField } from '@/components/business-projections/target-field';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from '@/hooks/use-toast';
import { useProjectionEditor } from '@/hooks/use-projection-editor';
import { useUnsavedChangesGuard } from '@/hooks/use-unsaved-changes-guard';
import {
  createScenario,
  deleteScenario,
  duplicateScenario,
  getScenario,
  saveScenario,
} from '@/lib/business-projections/api-client';
import type {
  ApiOutcome,
  ScenarioWithBreakdown,
} from '@/lib/business-projections/api-client';
import {
  createInitialDraft,
  draftFromScenario,
  isDirty,
  toScenarioInput,
} from '@/lib/business-projections/draft';
import type { ProjectionDraft } from '@/lib/business-projections/draft';
import { rememberUnsavedOnExpiry } from '@/lib/business-projections/expiry-notice';
import { copyName } from '@/lib/business-projections/names';
import {
  BUSINESS_PROJECTION_MESSAGES,
  type Scenario,
  type ScenarioInput,
} from '@/types/business-projections';

const LIST_PATH = '/simular-ingresos';

interface ProjectionEditorProps {
  /** The saved scenario to edit; omit for a new projection. */
  initialScenario?: Scenario;
}

function failureMessage(
  outcome: Exclude<
    ApiOutcome<unknown>,
    { kind: 'ok' | 'conflict' | 'notFound' | 'unauthorized' }
  >
): string {
  switch (outcome.kind) {
    case 'validation':
      return (
        outcome.fields[0]?.message ??
        BUSINESS_PROJECTION_MESSAGES.VALIDATION_ERROR
      );
    case 'migrationNeeded':
      return 'Falta preparar la base de datos';
    default:
      return outcome.message;
  }
}

export function ProjectionEditor({ initialScenario }: ProjectionEditorProps) {
  const router = useRouter();
  const rootRef = useRef<HTMLDivElement>(null);
  const [baseline, setBaseline] = useState<ProjectionDraft>(() =>
    initialScenario ? draftFromScenario(initialScenario) : createInitialDraft()
  );
  const editor = useProjectionEditor(baseline);
  const { draft, breakdown, validation } = editor;
  const { fieldErrors } = validation;

  const [savedId, setSavedId] = useState<string | null>(
    initialScenario?.id ?? null
  );
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [conflictOpen, setConflictOpen] = useState(false);
  const [confirmingReload, setConfirmingReload] = useState(false);
  const [deletedOpen, setDeletedOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const dirty = isDirty(draft, baseline);
  const guard = useUnsavedChangesGuard({ dirty, rootRef });

  const blockers = Array.from(
    new Set(validation.blockingReasons.map((reason) => reason.message))
  );

  const applySaved = (scenario: ScenarioWithBreakdown) => {
    const next = draftFromScenario(scenario);
    setBaseline(next);
    editor.replaceDraft(next);
    setSavedId(scenario.id);
  };

  /** Shared tail of every write: success, or the dialog/message it calls for. */
  const settle = (
    outcome: ApiOutcome<ScenarioWithBreakdown>,
    input: ScenarioInput
  ) => {
    switch (outcome.kind) {
      case 'ok':
        guard.disable();
        applySaved(outcome.data);
        setConflictOpen(false);
        setDeletedOpen(false);
        toast({ title: 'Escenario guardado' });
        if (outcome.data.id !== initialScenario?.id) {
          router.replace(`${LIST_PATH}/${outcome.data.id}`);
        }
        return;
      case 'conflict':
        setConfirmingReload(false);
        setConflictOpen(true);
        return;
      case 'notFound':
        setConflictOpen(false);
        setDeletedOpen(true);
        return;
      case 'unauthorized':
        guard.disable();
        rememberUnsavedOnExpiry(input.name);
        return;
      default:
        setConflictOpen(false);
        setSaveError(failureMessage(outcome));
    }
  };

  const write = async (
    send: (input: ScenarioInput) => Promise<ApiOutcome<ScenarioWithBreakdown>>,
    transform: (input: ScenarioInput) => ScenarioInput = (input) => input
  ) => {
    const base = toScenarioInput(draft);
    if (!base || busy) {
      return;
    }
    const input = transform(base);
    setBusy(true);
    setSaveError(null);
    const outcome = await send(input);
    setBusy(false);
    settle(outcome, input);
  };

  const handleSave = () =>
    write((input) =>
      savedId
        ? saveScenario(savedId, draft.revision ?? 0, input)
        : createScenario(input)
    );

  const handleSaveCopy = () =>
    write(createScenario, (input) => ({
      ...input,
      name: copyName(input.name),
    }));

  const handleSaveNew = () => write(createScenario);

  const handleReload = async () => {
    if (!savedId || busy) {
      return;
    }
    setBusy(true);
    const outcome = await getScenario(savedId);
    setBusy(false);
    if (outcome.kind === 'ok') {
      applySaved(outcome.data);
      setConflictOpen(false);
      setConfirmingReload(false);
    } else if (outcome.kind === 'notFound') {
      setConflictOpen(false);
      setDeletedOpen(true);
    } else if (outcome.kind !== 'unauthorized' && outcome.kind !== 'conflict') {
      setConflictOpen(false);
      setSaveError(failureMessage(outcome));
    }
  };

  const runDuplicate = async () => {
    if (!savedId) {
      return;
    }
    const outcome = await duplicateScenario(savedId);
    if (outcome.kind === 'ok') {
      guard.disable();
      router.push(`${LIST_PATH}/${outcome.data.id}`);
    } else if (outcome.kind === 'notFound') {
      setDeletedOpen(true);
    } else if (outcome.kind !== 'unauthorized' && outcome.kind !== 'conflict') {
      setSaveError(failureMessage(outcome));
    }
  };

  const runDelete = async () => {
    if (!savedId) {
      return;
    }
    setBusy(true);
    const outcome = await deleteScenario(savedId);
    setBusy(false);
    setDeleteOpen(false);
    if (outcome.kind === 'ok' || outcome.kind === 'notFound') {
      guard.disable();
      router.push(LIST_PATH);
    } else if (outcome.kind !== 'unauthorized' && outcome.kind !== 'conflict') {
      setSaveError(failureMessage(outcome));
    }
  };

  return (
    <div ref={rootRef} className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Meta y calendario de trabajo</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-2">
            <Label htmlFor="bp-name">Nombre del escenario</Label>
            <Input
              id="bp-name"
              data-testid="bp-name"
              autoComplete="off"
              value={draft.name}
              aria-invalid={fieldErrors.name ? true : undefined}
              aria-describedby={fieldErrors.name ? 'bp-name-error' : undefined}
              onChange={(event) => editor.changeName(event.target.value)}
              onBlur={() => editor.changeName(draft.name)}
            />
            {fieldErrors.name ? (
              <p
                id="bp-name-error"
                data-testid="bp-name-error"
                className="text-sm text-destructive dark:text-red-400"
              >
                {fieldErrors.name.message}
              </p>
            ) : null}
          </div>
          <TargetField
            value={draft.target}
            error={fieldErrors.target?.message}
            onChange={editor.changeTarget}
            onBlur={editor.blurTarget}
          />
          <CalendarFields
            values={{
              weeksPerMonth: draft.weeksPerMonth,
              daysPerWeek: draft.daysPerWeek,
              hoursPerDay: draft.hoursPerDay,
            }}
            errors={{
              weeksPerMonth: fieldErrors['calendar.weeksPerMonth']?.message,
              daysPerWeek: fieldErrors['calendar.daysPerWeek']?.message,
              hoursPerDay: fieldErrors['calendar.hoursPerDay']?.message,
            }}
            onChange={editor.changeCalendar}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Flujos de ingreso</CardTitle>
        </CardHeader>
        <CardContent>
          <StreamsTable
            draft={draft}
            breakdown={breakdown}
            validation={validation}
            onSplitModeChange={editor.changeSplitMode}
            onAddStream={editor.addStream}
            onRemoveStream={editor.removeStream}
            onRenameStream={editor.renameStream}
            onPercentageChange={editor.changePercentage}
            onOwnCalendarToggle={editor.toggleOwnCalendar}
            onStreamCalendarChange={editor.changeStreamCalendar}
          />
        </CardContent>
      </Card>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <SaveBar
          canSave={validation.canSave}
          saving={busy}
          blockers={blockers}
          error={saveError}
          onSave={handleSave}
        />
        {savedId ? (
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              data-testid="bp-duplicate"
              disabled={busy}
              onClick={() => guard.guard(runDuplicate)}
            >
              <Copy className="mr-2 h-4 w-4" aria-hidden="true" />
              Duplicar
            </Button>
            <Button
              type="button"
              variant="outline"
              data-testid="bp-delete"
              disabled={busy}
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />
              Eliminar
            </Button>
          </div>
        ) : null}
      </div>

      <UnsavedDialog
        open={guard.promptOpen}
        onLeave={guard.confirmLeave}
        onStay={guard.stay}
      />
      <ConflictDialog
        open={conflictOpen}
        confirmingReload={confirmingReload}
        busy={busy}
        onSaveCopy={handleSaveCopy}
        onAskReload={() => setConfirmingReload(true)}
        onConfirmReload={handleReload}
        onKeepEditing={() => setConflictOpen(false)}
      />
      <DeletedDialog
        open={deletedOpen}
        busy={busy}
        onSaveNew={handleSaveNew}
        onDismiss={() => setDeletedOpen(false)}
      />
      <DeleteScenarioDialog
        name={deleteOpen ? draft.name || baseline.name : null}
        busy={busy}
        onConfirm={runDelete}
        onCancel={() => setDeleteOpen(false)}
      />
    </div>
  );
}
