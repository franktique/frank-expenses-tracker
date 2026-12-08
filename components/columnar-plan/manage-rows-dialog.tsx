'use client';

import { useId, useState, type KeyboardEvent } from 'react';
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  availableCategories,
  type ActionResult,
  type CategoryOption,
} from '@/lib/columnar-plan/api-client';
import { normalizeName, validateName } from '@/lib/columnar-plan/names';
import { canMoveRow, displayRows } from '@/lib/columnar-plan/row-order';
import type { ColumnarRow, ColumnarSubgroup } from '@/types/columnar-plan';

export interface ManageRowsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  rows: ColumnarRow[];
  subgroups: ColumnarSubgroup[];
  /** Todas las categorías; el diálogo solo ofrece las que aún no están. */
  categories: CategoryOption[];
  categoriesLoading?: boolean;
  categoriesError?: string | null;
  busy?: boolean;
  onAddCategory: (
    categoryId: string,
    subgroupId: string | null
  ) => Promise<ActionResult>;
  onAddConcept: (
    section: 'income' | 'saving',
    name: string
  ) => Promise<ActionResult>;
  onRenameRow: (rowId: string, name: string) => Promise<ActionResult>;
  onMoveRow: (rowId: string, direction: 'up' | 'down') => void;
  onAssignSubgroup: (
    rowId: string,
    subgroupId: string | null
  ) => Promise<ActionResult>;
  onAddSubgroup: (name: string) => Promise<ActionResult>;
  onRenameSubgroup: (id: string, name: string) => Promise<ActionResult>;
  onDeleteSubgroup: (id: string) => Promise<ActionResult>;
}

const NAME_ERRORS = {
  empty: 'El nombre es obligatorio',
  too_long: 'El nombre admite máximo 60 caracteres',
} as const;
const DUPLICATE_ERROR = 'Ya existe un elemento con ese nombre';

/** Valida el nombre (1–60, único normalizado entre `existing`). `null` = válido. */
function checkName(
  kind: 'row' | 'subgroup',
  value: string,
  existing: string[]
): string | null {
  const v = validateName(kind, value);
  if (!v.ok) return NAME_ERRORS[v.reason];
  const taken = new Set(existing.map(normalizeName));
  return taken.has(normalizeName(v.name)) ? DUPLICATE_ERROR : null;
}

function FieldError({ id, message }: { id: string; message: string | null }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="mt-1 text-xs text-destructive">
      {message}
    </p>
  );
}

/** Campo "nuevo nombre" + botón; la validación aparece en el mismo campo. */
function AddNameField({
  label,
  buttonLabel,
  existing,
  kind,
  disabled,
  onAdd,
}: {
  label: string;
  buttonLabel: string;
  existing: string[];
  kind: 'row' | 'subgroup';
  disabled?: boolean;
  onAdd: (name: string) => Promise<ActionResult>;
}) {
  const uid = useId();
  const errorId = `${uid}-err`;
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const submit = async () => {
    const problem = checkName(kind, value, existing);
    if (problem) return setError(problem);
    setPending(true);
    const result = await onAdd(value.trim());
    setPending(false);
    if (result.ok) {
      setValue('');
      setError(null);
    } else {
      setError(result.message);
    }
  };

  return (
    <div>
      <Label htmlFor={uid} className="sr-only">
        {label}
      </Label>
      <div className="flex gap-2">
        <Input
          id={uid}
          value={value}
          placeholder={label}
          maxLength={80}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          onChange={(e) => {
            setValue(e.target.value);
            setError(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void submit();
            }
          }}
        />
        <Button
          type="button"
          variant="secondary"
          disabled={disabled || pending}
          onClick={() => void submit()}
        >
          {buttonLabel}
        </Button>
      </div>
      <FieldError id={errorId} message={error} />
    </div>
  );
}

/** Nombre editable en línea: confirma con Enter o al salir del campo. */
function EditableName({
  name,
  label,
  siblings,
  kind,
  onRename,
}: {
  name: string;
  label: string;
  siblings: string[];
  kind: 'row' | 'subgroup';
  onRename: (name: string) => Promise<ActionResult>;
}) {
  const uid = useId();
  const [value, setValue] = useState(name);
  const [error, setError] = useState<string | null>(null);
  const [synced, setSynced] = useState(name);
  if (synced !== name) {
    setSynced(name);
    setValue(name);
  }

  const commit = async () => {
    if (value.trim() === name) return setError(null);
    const problem = checkName(
      kind,
      value,
      siblings.filter((s) => s !== name)
    );
    if (problem) return setError(problem);
    const result = await onRename(value.trim());
    if (result.ok) setError(null);
    else setError(result.message);
  };

  return (
    <div className="min-w-0 flex-1">
      <Input
        aria-label={label}
        value={value}
        maxLength={80}
        className="h-8"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${uid}-err` : undefined}
        onChange={(e) => {
          setValue(e.target.value);
          setError(null);
        }}
        onBlur={() => void commit()}
        onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            void commit();
          } else if (e.key === 'Escape') {
            setValue(name);
            setError(null);
          }
        }}
      />
      <FieldError id={`${uid}-err`} message={error} />
    </div>
  );
}

function MoveButtons({
  name,
  rows,
  rowId,
  onMove,
  disabled,
}: {
  name: string;
  rows: ColumnarRow[];
  rowId: string;
  onMove: (rowId: string, dir: 'up' | 'down') => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex shrink-0">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="h-8 w-8"
        aria-label={`Subir ${name}`}
        disabled={disabled || !canMoveRow(rows, rowId, 'up')}
        onClick={() => onMove(rowId, 'up')}
      >
        <ArrowUp className="h-4 w-4" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="h-8 w-8"
        aria-label={`Bajar ${name}`}
        disabled={disabled || !canMoveRow(rows, rowId, 'down')}
        onClick={() => onMove(rowId, 'down')}
      >
        <ArrowDown className="h-4 w-4" />
      </Button>
    </div>
  );
}

const CONCEPT_COPY = {
  income: {
    title: 'Ingresos',
    add: 'Nuevo ingreso',
    button: 'Agregar ingreso',
  },
  saving: {
    title: 'Ahorros',
    add: 'Nuevo ahorro',
    button: 'Agregar ahorro',
  },
} as const;

export function ManageRowsDialog(props: ManageRowsDialogProps) {
  const {
    open,
    onOpenChange,
    rows,
    subgroups,
    categories,
    categoriesLoading,
    categoriesError,
    busy,
    onAddCategory,
    onAddConcept,
    onRenameRow,
    onMoveRow,
    onAssignSubgroup,
    onAddSubgroup,
    onRenameSubgroup,
    onDeleteSubgroup,
  } = props;

  const [categoryId, setCategoryId] = useState('');
  const [targetSubgroup, setTargetSubgroup] = useState('');
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const available = availableCategories(categories, rows);
  const expenseRows = displayRows(rows, subgroups, 'expense');
  const sortedSubgroups = [...subgroups].sort(
    (a, b) => a.displayOrder - b.displayOrder
  );

  const addCategory = async () => {
    if (!categoryId) return setCategoryError('Elige una categoría');
    const result = await onAddCategory(categoryId, targetSubgroup || null);
    if (result.ok) {
      setCategoryId('');
      setCategoryError(null);
    } else {
      setCategoryError(result.message);
    }
  };

  const conceptSection = (section: 'income' | 'saving') => {
    const copy = CONCEPT_COPY[section];
    const list = displayRows(rows, subgroups, section);
    const names = list.map((r) => r.name);
    return (
      <section aria-labelledby={`mr-${section}`} className="space-y-2">
        <h3 id={`mr-${section}`} className="text-sm font-semibold">
          {copy.title}
        </h3>
        <ul className="space-y-1">
          {list.map((r) => (
            <li key={r.id} className="flex items-start gap-1">
              <EditableName
                name={r.name}
                label={`Nombre de ${r.name}`}
                kind="row"
                siblings={names}
                onRename={(n) => onRenameRow(r.id, n)}
              />
              <MoveButtons
                name={r.name}
                rows={rows}
                rowId={r.id}
                onMove={onMoveRow}
                disabled={busy}
              />
            </li>
          ))}
        </ul>
        <AddNameField
          label={copy.add}
          buttonLabel={copy.button}
          kind="row"
          existing={names}
          disabled={busy}
          onAdd={(n) => onAddConcept(section, n)}
        />
      </section>
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Gestionar conceptos</DialogTitle>
          <DialogDescription>
            Agrega, renombra, agrupa y ordena las filas del plan.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          {conceptSection('income')}

          <section aria-labelledby="mr-expense" className="space-y-2">
            <h3 id="mr-expense" className="text-sm font-semibold">
              Gastos
            </h3>
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-[10rem] flex-1">
                <Label htmlFor="mr-category" className="sr-only">
                  Categoría a agregar
                </Label>
                <select
                  id="mr-category"
                  value={categoryId}
                  onChange={(e) => {
                    setCategoryId(e.target.value);
                    setCategoryError(null);
                  }}
                  disabled={categoriesLoading}
                  aria-invalid={categoryError ? true : undefined}
                  aria-describedby={
                    categoryError ? 'mr-category-err' : undefined
                  }
                  className="h-10 w-full rounded-md border border-input bg-background px-2 text-sm"
                >
                  <option value="">
                    {categoriesLoading
                      ? 'Cargando categorías…'
                      : available.length === 0
                        ? 'No hay categorías por agregar'
                        : 'Elige una categoría…'}
                  </option>
                  {available.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              {sortedSubgroups.length > 0 && (
                <div>
                  <Label htmlFor="mr-target-subgroup" className="sr-only">
                    Subgrupo destino
                  </Label>
                  <select
                    id="mr-target-subgroup"
                    value={targetSubgroup}
                    onChange={(e) => setTargetSubgroup(e.target.value)}
                    className="h-10 rounded-md border border-input bg-background px-2 text-sm"
                  >
                    <option value="">Sin subgrupo</option>
                    {sortedSubgroups.map((sg) => (
                      <option key={sg.id} value={sg.id}>
                        {sg.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <Button
                type="button"
                variant="secondary"
                disabled={busy || categoriesLoading}
                onClick={() => void addCategory()}
              >
                Agregar categoría
              </Button>
            </div>
            <FieldError id="mr-category-err" message={categoryError} />
            {categoriesError && (
              <p role="alert" className="text-xs text-destructive">
                {categoriesError}
              </p>
            )}
            <ul className="space-y-1">
              {expenseRows.map((r) => (
                <li key={r.id} className="flex items-center gap-1">
                  <span className="min-w-0 flex-1 truncate text-sm">
                    {r.name}
                    {r.categoryDeleted && (
                      <span className="ml-1 text-xs text-muted-foreground">
                        (categoría eliminada)
                      </span>
                    )}
                  </span>
                  <select
                    aria-label={`Subgrupo de ${r.name}`}
                    value={r.subgroupId ?? ''}
                    disabled={busy}
                    onChange={(e) =>
                      void onAssignSubgroup(r.id, e.target.value || null)
                    }
                    className="h-8 max-w-[9rem] rounded-md border border-input bg-background px-1 text-xs"
                  >
                    <option value="">Sin subgrupo</option>
                    {sortedSubgroups.map((sg) => (
                      <option key={sg.id} value={sg.id}>
                        {sg.name}
                      </option>
                    ))}
                  </select>
                  <MoveButtons
                    name={r.name}
                    rows={rows}
                    rowId={r.id}
                    onMove={onMoveRow}
                    disabled={busy}
                  />
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="mr-subgroups" className="space-y-2">
            <h3 id="mr-subgroups" className="text-sm font-semibold">
              Subgrupos de Gastos
            </h3>
            <ul className="space-y-1">
              {sortedSubgroups.map((sg) => (
                <li key={sg.id} className="flex items-start gap-1">
                  <EditableName
                    name={sg.name}
                    label={`Nombre del subgrupo ${sg.name}`}
                    kind="subgroup"
                    siblings={subgroups.map((s) => s.name)}
                    onRename={(n) => onRenameSubgroup(sg.id, n)}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    aria-label={`Eliminar subgrupo ${sg.name}`}
                    disabled={busy}
                    onClick={() => void onDeleteSubgroup(sg.id)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </li>
              ))}
            </ul>
            <AddNameField
              label="Nuevo subgrupo"
              buttonLabel="Agregar subgrupo"
              kind="subgroup"
              existing={subgroups.map((s) => s.name)}
              disabled={busy}
              onAdd={onAddSubgroup}
            />
          </section>

          {conceptSection('saving')}
        </div>
      </DialogContent>
    </Dialog>
  );
}
