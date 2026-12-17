'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  FileText,
  Loader2,
  Lock,
  Plus,
  TriangleAlert,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatPesos } from '@/lib/card-statements/format';
import { cn } from '@/lib/utils';
import { BANK_LABELS, type Bank } from '@/types/card-statements';

export interface UploadResult {
  id: string;
  bank: Bank;
  lastFour: string;
  minimumPayment: number;
  lines: number;
  matches: boolean;
  replaced: boolean;
  month: number;
  year: number;
  cutoff: string;
  totalBalance: number;
  totalBalanceSource: 'printed' | 'computed';
}

/** El extracto es de otra tarjeta: el archivo y la clave siguen en memoria. */
export interface CardMismatch {
  uploadId: number;
  file: File;
  password?: string;
  bank: Bank;
  lastFour: string;
  expectedLastFour: string;
}

export interface UploadOptions {
  /** Tarjeta a la que debe pertenecer cada extracto; sin ella no se compara. */
  expectedCardId?: string | null;
  onMismatch?: (mismatch: CardMismatch) => void;
  onResult?: (result: UploadResult) => void;
}

type Phase =
  | { type: 'waiting' }
  | { type: 'reading' }
  | { type: 'ready'; parsed: UploadResult }
  | { type: 'mismatch' }
  | { type: 'password'; bad: boolean }
  | { type: 'error'; text: string };

interface Upload {
  id: number;
  file: File;
  phase: Phase;
}

let next = 1;

export function useUploads(onDone: () => void, options: UploadOptions = {}) {
  const [uploads, setUploads] = useState<Upload[]>([]);
  const isBusy = useRef(false);
  const finish = useRef(onDone);
  finish.current = onDone;
  const config = useRef(options);
  config.current = options;

  const put = useCallback((id: number, phase: Phase) => {
    setUploads((xs) => xs.map((x) => (x.id === id ? { ...x, phase } : x)));
  }, []);

  const submit = useCallback(
    async (
      s: Pick<Upload, 'id' | 'file'>,
      password?: string,
      confirmCardId?: string
    ): Promise<boolean> => {
      put(s.id, { type: 'reading' });
      const form = new FormData();
      form.append('file', s.file);
      if (password) form.append('password', password);
      const { expectedCardId } = config.current;
      if (expectedCardId) form.append('expectedCardId', expectedCardId);
      if (confirmCardId) form.append('confirmCardId', confirmCardId);
      try {
        const res = await fetch('/api/card-statements/upload', {
          method: 'POST',
          body: form,
        });
        const body = await res.json().catch(() => ({}));
        if (res.ok) {
          put(s.id, { type: 'ready', parsed: body });
          config.current.onResult?.(body);
          return true;
        }
        if (body.code === 'card_mismatch') {
          put(s.id, { type: 'mismatch' });
          config.current.onMismatch?.({
            uploadId: s.id,
            file: s.file,
            password,
            bank: body.bank,
            lastFour: body.lastFour,
            expectedLastFour: body.expectedLastFour,
          });
          return false;
        }
        if (body.code === 'needs_password' || body.code === 'wrong_password') {
          put(s.id, { type: 'password', bad: body.code === 'wrong_password' });
          return false;
        }
        put(s.id, {
          type: 'error',
          text: body.error ?? 'No se pudo subir este archivo.',
        });
      } catch {
        put(s.id, { type: 'error', text: 'Se cortó la conexión.' });
      }
      return false;
    },
    [put]
  );

  // Uno a la vez: el orden de llegada es el orden en que se lee.
  useEffect(() => {
    const nextStatement = uploads.find((s) => s.phase.type === 'waiting');
    if (!nextStatement || isBusy.current) return;
    isBusy.current = true;
    const last = uploads.filter((s) => s.phase.type === 'waiting').length === 1;
    void submit(nextStatement).then(() => {
      isBusy.current = false;
      if (last) finish.current();
      else setUploads((xs) => [...xs]);
    });
  }, [uploads, submit]);

  return {
    uploads,
    addFiles: (fileList: File[]) =>
      setUploads((xs) => [
        ...xs.filter(
          (x) => x.phase.type !== 'ready' && x.phase.type !== 'error'
        ),
        ...fileList.map((file) => ({
          id: next++,
          file,
          phase: { type: 'waiting' } as Phase,
        })),
      ]),
    withPassword: async (s: Upload, password: string) => {
      if (await submit(s, password)) finish.current();
    },
    /** El dueño confirmó: guarda el mismo archivo en esa tarjeta. */
    associate: async (mismatch: CardMismatch, cardId: string) => {
      const saved = await submit(
        { id: mismatch.uploadId, file: mismatch.file },
        mismatch.password,
        cardId
      );
      if (saved) finish.current();
    },
    /** El dueño no confirmó: el archivo se olvida y no se guarda nada. */
    dismiss: (mismatch: CardMismatch) =>
      setUploads((xs) => xs.filter((x) => x.id !== mismatch.uploadId)),
    close: () => setUploads([]),
  };
}

export type Uploads = ReturnType<typeof useUploads>;

/** Los PDF se pueden soltar en cualquier parte de la página. */
export function DropZone({
  uploads,
  children,
  className,
}: {
  uploads: Uploads;
  children: React.ReactNode;
  className?: string;
}) {
  const [isOver, setIsOver] = useState(false);
  const hasFiles = (e: React.DragEvent) =>
    e.dataTransfer.types.includes('Files');
  return (
    <div
      className={cn('relative', className)}
      onDragOver={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        setIsOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node))
          setIsOver(false);
      }}
      onDrop={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        setIsOver(false);
        uploads.addFiles(Array.from(e.dataTransfer.files));
      }}
    >
      {children}
      {isOver && (
        <div className="pointer-events-none absolute inset-0 z-20 !mt-0 rounded-lg border-2 border-dashed border-primary bg-background/95 duration-150 animate-in fade-in motion-reduce:animate-none">
          <p className="sticky top-1/3 py-16 text-center text-2xl font-semibold">
            Suelta los extractos aquí
          </p>
        </div>
      )}
    </div>
  );
}

export function StatementPicker({
  uploads,
  compact,
}: {
  uploads: Uploads;
  compact: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);

  const pick = (
    <input
      ref={input}
      type="file"
      accept="application/pdf,.pdf"
      multiple
      className="sr-only"
      tabIndex={-1}
      aria-label="Elegir extractos en PDF"
      data-testid="statement-files"
      onChange={(e) => {
        uploads.addFiles(Array.from(e.target.files ?? []));
        e.target.value = '';
      }}
    />
  );
  if (compact) {
    return (
      <div>
        {pick}
        <Button
          variant="outline"
          className="h-11 gap-2"
          onClick={() => input.current?.click()}
        >
          <Plus aria-hidden />
          <span>
            Subir<span className="sr-only sm:not-sr-only"> extractos</span>
          </span>
        </Button>
      </div>
    );
  }
  return (
    <div className="rounded-lg border border-dashed border-foreground/25 px-6 py-14 text-center">
      {pick}
      <FileText
        className="mx-auto h-10 w-10 text-muted-foreground"
        strokeWidth={1.25}
        aria-hidden
      />
      <p className="mt-4 text-xl font-semibold">
        Suelta aquí los extractos de tus tarjetas
      </p>
      <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
        Puedes soltar varios a la vez. Leo los PDF de Nu, Banco Falabella y
        Davivienda. El archivo no se guarda, solo sus movimientos.
      </p>
      <Button className="mt-6 h-11" onClick={() => input.current?.click()}>
        Elegir archivos
      </Button>
    </div>
  );
}

export function UploadList({
  uploads,
  currentMonth,
  onMonthChange,
}: {
  uploads: Uploads;
  currentMonth: { month: number; year: number } | null;
  onMonthChange: (month: number, year: number) => React.ReactNode;
}) {
  const [showAll, setShowAll] = useState(false);
  const parsedOk = uploads.uploads.flatMap((s) =>
    s.phase.type === 'ready' ? [s.phase.parsed] : []
  );
  const total = Array.from(
    new Map(
      parsedOk.map((l) => [
        `${l.bank} ${l.lastFour} ${l.month} ${l.year}`,
        Math.round(l.minimumPayment),
      ])
    ).values()
  ).reduce((a, b) => a + b, 0);
  const cleanCards =
    parsedOk.length === uploads.uploads.length &&
    parsedOk.every(
      (l) =>
        l.matches &&
        (!currentMonth ||
          (l.month === currentMonth.month && l.year === currentMonth.year))
    );
  // Si todo salió bien, la lista se recoge y deja ver la respuesta.
  const { close } = uploads;
  const [collapsed, setCollapsed] = useState(false);
  const box = useRef<HTMLElement>(null);
  const isOver = useRef(false);
  const last = uploads.uploads[uploads.uploads.length - 1]?.id;
  useEffect(() => {
    if (last !== undefined) box.current?.scrollIntoView({ block: 'nearest' });
  }, [last]);
  useEffect(() => {
    setCollapsed(false);
    setShowAll(false);
    if (!cleanCards || !parsedOk.length) return;
    // Nada se mueve si ya empezó a tocar la página.
    const still = () => clearTimeout(t);
    const t = setTimeout(() => {
      if (!isOver.current) setCollapsed(true);
    }, 2500);
    window.addEventListener('pointerdown', still);
    window.addEventListener('wheel', still, { passive: true });
    return () => {
      clearTimeout(t);
      window.removeEventListener('pointerdown', still);
      window.removeEventListener('wheel', still);
    };
  }, [cleanCards, parsedOk.length]);

  if (!uploads.uploads.length) return null;
  const activeCards = uploads.uploads.some(
    (s) => s.phase.type === 'waiting' || s.phase.type === 'reading'
  );
  const failed = uploads.uploads.filter((s) => s.phase.type === 'error').length;
  return (
    <section
      ref={box}
      onPointerEnter={() => (isOver.current = true)}
      onPointerLeave={() => (isOver.current = false)}
      aria-label="Extractos subidos"
      aria-live="polite"
      className="scroll-mt-4 rounded-lg border border-foreground/10"
    >
      <div
        className={cn(
          'grid transition-[grid-template-rows,visibility] duration-300 ease-out motion-reduce:transition-none',
          collapsed && !showAll
            ? 'invisible grid-rows-[0fr]'
            : 'grid-rows-[1fr]'
        )}
      >
        <ul className="min-h-0 divide-y divide-foreground/10 overflow-hidden">
          {uploads.uploads.map((s) => (
            <li
              key={s.id}
              className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 text-sm"
            >
              <PhaseIcon phase={s.phase} />
              <UploadRow s={s} uploads={uploads} />
              {s.phase.type === 'ready' &&
                currentMonth &&
                (s.phase.parsed.month !== currentMonth.month ||
                  s.phase.parsed.year !== currentMonth.year) &&
                onMonthChange(s.phase.parsed.month, s.phase.parsed.year)}
            </li>
          ))}
        </ul>
      </div>
      <div
        className={cn(
          'flex min-h-14 flex-wrap items-center gap-x-3 px-4 py-1 text-sm',
          !(collapsed && !showAll) && 'border-t border-foreground/10'
        )}
      >
        {activeCards ? (
          <span className="text-muted-foreground">
            {parsedOk.length} de {uploads.uploads.length}
          </span>
        ) : (
          <>
            {collapsed && (
              <Check
                className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                aria-hidden
              />
            )}
            <span className="font-medium">
              {parsedOk.length === 1
                ? '1 extracto leído'
                : `${parsedOk.length} extractos leídos`}
              {failed > 0 && (
                <span className="text-red-700 dark:text-red-400">
                  ,{' '}
                  {failed === 1
                    ? '1 no se pudo leer'
                    : `${failed} no se pudieron leer`}
                </span>
              )}
            </span>
            {collapsed && (
              <Button
                variant="ghost"
                className="h-11 px-2 text-muted-foreground hover:bg-foreground/5 hover:text-foreground"
                aria-expanded={showAll}
                onClick={() => setShowAll(!showAll)}
              >
                {showAll ? 'Ocultar' : 'Ver cada uno'}
              </Button>
            )}
            <Button
              variant="ghost"
              className="h-11 px-2 text-muted-foreground hover:bg-foreground/5 hover:text-foreground"
              onClick={close}
            >
              Cerrar
            </Button>
          </>
        )}
        <span className="ml-auto text-base font-semibold tabular-nums">
          {total > 0 && formatPesos(total)}
        </span>
      </div>
    </section>
  );
}

function PhaseIcon({ phase }: { phase: Phase }) {
  const base = 'h-4 w-4 shrink-0';
  switch (phase.type) {
    case 'reading':
      return (
        <Loader2
          className={cn(base, 'animate-spin text-primary')}
          aria-hidden
        />
      );
    case 'ready':
      return phase.parsed.matches ? (
        <Check
          className={cn(
            base,
            'text-emerald-600 duration-300 animate-in zoom-in-0 motion-reduce:animate-none dark:text-emerald-400'
          )}
          aria-hidden
        />
      ) : (
        <TriangleAlert
          className={cn(base, 'text-red-600 dark:text-red-400')}
          aria-hidden
        />
      );
    case 'password':
      return (
        <Lock
          className={cn(base, 'text-amber-600 dark:text-amber-400')}
          aria-hidden
        />
      );
    case 'error':
      return (
        <TriangleAlert
          className={cn(base, 'text-red-600 dark:text-red-400')}
          aria-hidden
        />
      );
    default:
      return (
        <FileText className={cn(base, 'text-muted-foreground')} aria-hidden />
      );
  }
}

function UploadRow({ s, uploads }: { s: Upload; uploads: Uploads }) {
  const [password, setPassword] = useState('');
  const { phase } = s;
  if (phase.type === 'ready') {
    const { parsed } = phase;
    return (
      <>
        <span className="font-medium">
          {BANK_LABELS[parsed.bank]}{' '}
          <span className="tabular-nums text-muted-foreground">
            {parsed.lastFour}
          </span>
        </span>
        <span className="text-muted-foreground">
          {parsed.matches
            ? `${parsed.lines} movimientos, suma exacta`
            : 'La suma no da. Revisa este extracto a mano.'}
          {parsed.replaced && ' (ya estaba, lo actualicé)'}
        </span>
        <span className="ml-auto font-medium tabular-nums">
          {formatPesos(parsed.minimumPayment)}
        </span>
      </>
    );
  }
  return (
    <>
      <span className="min-w-0 max-w-[calc(100%-2rem)] truncate">
        {s.file.name}
      </span>
      {phase.type === 'waiting' && (
        <span className="text-muted-foreground">En espera</span>
      )}
      {phase.type === 'reading' && (
        <span className="text-muted-foreground">Leyendo…</span>
      )}
      {phase.type === 'mismatch' && (
        <span className="text-muted-foreground">Esperando tu respuesta</span>
      )}
      {phase.type === 'error' && (
        <span className="text-red-700 dark:text-red-400">{phase.text}</span>
      )}
      {phase.type === 'password' && (
        <form
          className="flex w-full items-center gap-2 sm:ml-auto sm:w-auto"
          onSubmit={(e) => {
            e.preventDefault();
            if (password) void uploads.withPassword(s, password);
          }}
        >
          <Input
            type="password"
            autoComplete="off"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Clave del PDF"
            aria-label={`Clave de ${s.file.name}`}
            aria-invalid={phase.bad}
            className="h-11 sm:w-40"
          />
          <Button type="submit" variant="outline" className="h-11">
            Abrir
          </Button>
          {phase.bad && (
            <span className="text-red-700 dark:text-red-400">
              Esa clave no abre el PDF
            </span>
          )}
        </form>
      )}
    </>
  );
}
