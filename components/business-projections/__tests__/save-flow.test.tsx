import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as api from '@/lib/business-projections/api-client';
import type { Scenario } from '@/types/business-projections';
import { ProjectionEditor } from '../projection-editor';

const mockRouter = { push: jest.fn(), replace: jest.fn() };

jest.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
}));
jest.mock('@/lib/business-projections/api-client');

const client = jest.mocked(api);

const SAVED: Scenario = {
  id: 'sc-1',
  revision: 2,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z',
  name: 'Plan base',
  targetAmount: 10_000_000,
  calendar: { weeksPerMonth: 4, daysPerWeek: 5, hoursPerDay: 8 },
  splitMode: 'equal',
  streams: [{ name: 'Flujo 1', percentage: null, calendar: null }],
};

const BREAKDOWN = {
  totals: { monthly: 0, weekly: 0, daily: 0, hourly: 0 },
  streams: [],
  split: { complete: true, totalPercentage: null, gap: null },
};

const withBreakdown = (scenario: Scenario) => ({
  ...scenario,
  breakdown: BREAKDOWN,
});

const ok = <T,>(data: T) => ({ kind: 'ok' as const, data });

async function fillNew(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByTestId('bp-name'), 'Plan base');
  await user.type(screen.getByTestId('bp-target'), '10.000.000');
}

async function changeTarget(
  user: ReturnType<typeof userEvent.setup>,
  text = '12.000.000'
) {
  const target = screen.getByTestId('bp-target');
  await user.clear(target);
  await user.type(target, text);
}

beforeEach(() => {
  mockRouter.push.mockReset();
  mockRouter.replace.mockReset();
});

describe('save button and blockers', () => {
  it('is disabled for a new empty projection and lists the reasons', () => {
    render(<ProjectionEditor />);
    expect(screen.getByTestId('bp-save')).toBeDisabled();
    const blockers = screen.getByTestId('bp-save-blockers');
    expect(blockers).toHaveAttribute('aria-live', 'polite');
    expect(within(blockers).getByText('Ingresa la meta')).toBeInTheDocument();
    expect(within(blockers).getByText('Escribe un nombre')).toBeInTheDocument();
  });

  it('enables once name and target are valid and clears the reasons', async () => {
    const user = userEvent.setup();
    render(<ProjectionEditor />);
    await fillNew(user);
    expect(screen.getByTestId('bp-save')).toBeEnabled();
    expect(screen.getByTestId('bp-save-blockers')).toHaveTextContent('');
  });

  it('lists an incomplete split as a blocker', async () => {
    const user = userEvent.setup();
    render(<ProjectionEditor />);
    await fillNew(user);
    await user.click(screen.getByTestId('bp-split-percentage'));
    const pct = screen.getByTestId('bp-stream-0-pct');
    await user.clear(pct);
    await user.type(pct, '50');
    expect(screen.getByTestId('bp-save')).toBeDisabled();
    expect(screen.getByTestId('bp-save-blockers')).toHaveTextContent(
      'Reparto incompleto'
    );
  });

  it('shows the name error inline and blocks a name over 100 characters', async () => {
    const user = userEvent.setup();
    render(<ProjectionEditor />);
    await user.type(screen.getByTestId('bp-target'), '10.000.000');
    const name = screen.getByTestId('bp-name');
    await user.click(name);
    await user.tab();
    expect(screen.getByTestId('bp-name-error')).toHaveTextContent(
      'Escribe un nombre'
    );
    expect(name).toHaveAttribute('aria-invalid', 'true');
    expect(name).toHaveAttribute('aria-describedby', 'bp-name-error');

    await user.click(name);
    await user.paste('a'.repeat(101));
    expect(screen.getByTestId('bp-name-error')).toHaveTextContent(
      'Máximo 100 caracteres'
    );
    expect(screen.getByTestId('bp-save')).toBeDisabled();
  });

  it('does not block on warnings', async () => {
    const user = userEvent.setup();
    render(<ProjectionEditor />);
    await fillNew(user);
    await user.click(screen.getByTestId('bp-add-stream'));
    const second = screen.getByTestId('bp-stream-1-name');
    await user.clear(second);
    await user.type(second, 'Flujo 1');
    expect(
      screen.getByTestId('bp-warning-duplicate-names')
    ).toBeInTheDocument();
    expect(screen.getByTestId('bp-save')).toBeEnabled();
  });

  it('offers no overwrite option anywhere', async () => {
    client.saveScenario.mockResolvedValue({
      kind: 'conflict',
      currentRevision: 5,
    });
    const user = userEvent.setup();
    render(<ProjectionEditor initialScenario={SAVED} />);
    await changeTarget(user);
    await user.click(screen.getByTestId('bp-save'));
    await screen.findByTestId('bp-conflict-dialog');
    expect(screen.queryByText(/sobrescribir/i)).not.toBeInTheDocument();
  });
});

describe('saving', () => {
  it('creates a new scenario and replaces the URL with its id', async () => {
    client.createScenario.mockResolvedValue(
      ok(withBreakdown({ ...SAVED, id: 'created', revision: 1 }))
    );
    const user = userEvent.setup();
    render(<ProjectionEditor />);
    await fillNew(user);
    await user.click(screen.getByTestId('bp-save'));

    await waitFor(() =>
      expect(mockRouter.replace).toHaveBeenCalledWith(
        '/simular-ingresos/created'
      )
    );
    expect(client.createScenario).toHaveBeenCalledTimes(1);
    expect(client.createScenario).toHaveBeenCalledWith({
      name: 'Plan base',
      targetAmount: 10_000_000,
      calendar: { weeksPerMonth: 4, daysPerWeek: 5, hoursPerDay: 8 },
      splitMode: 'equal',
      streams: [{ name: 'Flujo 1', percentage: null, calendar: null }],
    });
    expect(client.saveScenario).not.toHaveBeenCalled();
  });

  it('updates a saved scenario with the expected revision', async () => {
    client.saveScenario.mockResolvedValue(
      ok(withBreakdown({ ...SAVED, revision: 3, targetAmount: 12_000_000 }))
    );
    const user = userEvent.setup();
    render(<ProjectionEditor initialScenario={SAVED} />);
    await changeTarget(user);
    await user.click(screen.getByTestId('bp-save'));

    await waitFor(() => expect(client.saveScenario).toHaveBeenCalledTimes(1));
    expect(client.saveScenario).toHaveBeenCalledWith('sc-1', 2, {
      name: 'Plan base',
      targetAmount: 12_000_000,
      calendar: { weeksPerMonth: 4, daysPerWeek: 5, hoursPerDay: 8 },
      splitMode: 'equal',
      streams: [{ name: 'Flujo 1', percentage: null, calendar: null }],
    });
    expect(client.createScenario).not.toHaveBeenCalled();
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it('uses the new revision for the next save', async () => {
    client.saveScenario
      .mockResolvedValueOnce(ok(withBreakdown({ ...SAVED, revision: 3 })))
      .mockResolvedValueOnce(ok(withBreakdown({ ...SAVED, revision: 4 })));
    const user = userEvent.setup();
    render(<ProjectionEditor initialScenario={SAVED} />);
    await changeTarget(user, '11.000.000');
    await user.click(screen.getByTestId('bp-save'));
    await waitFor(() => expect(client.saveScenario).toHaveBeenCalledTimes(1));
    await changeTarget(user, '12.000.000');
    await user.click(screen.getByTestId('bp-save'));
    await waitFor(() => expect(client.saveScenario).toHaveBeenCalledTimes(2));
    expect(client.saveScenario.mock.calls.map((call) => call[1])).toEqual([
      2, 3,
    ]);
  });
});

describe('conflict (409)', () => {
  beforeEach(() => {
    client.saveScenario.mockResolvedValue({
      kind: 'conflict',
      currentRevision: 5,
    });
  });

  async function openConflict() {
    const user = userEvent.setup();
    render(<ProjectionEditor initialScenario={SAVED} />);
    await changeTarget(user);
    await user.click(screen.getByTestId('bp-save'));
    await screen.findByTestId('bp-conflict-dialog');
    return user;
  }

  it('explains the conflict and offers copy and reload', async () => {
    await openConflict();
    const dialog = screen.getByTestId('bp-conflict-dialog');
    expect(dialog).toHaveTextContent(
      'Este escenario cambió desde que lo abriste.'
    );
    expect(screen.getByTestId('bp-conflict-copy')).toHaveTextContent(
      'Guardar como copia'
    );
    expect(screen.getByTestId('bp-conflict-reload')).toHaveTextContent(
      'Recargar'
    );
  });

  it('saves the local version as a copy named "<name> (copia)"', async () => {
    client.createScenario.mockResolvedValue(
      ok(withBreakdown({ ...SAVED, id: 'copy-1', revision: 1 }))
    );
    const user = await openConflict();
    await user.click(screen.getByTestId('bp-conflict-copy'));

    await waitFor(() =>
      expect(mockRouter.replace).toHaveBeenCalledWith(
        '/simular-ingresos/copy-1'
      )
    );
    expect(client.createScenario).toHaveBeenCalledWith({
      name: 'Plan base (copia)',
      targetAmount: 12_000_000,
      calendar: { weeksPerMonth: 4, daysPerWeek: 5, hoursPerDay: 8 },
      splitMode: 'equal',
      streams: [{ name: 'Flujo 1', percentage: null, calendar: null }],
    });
  });

  it('asks before reloading and then shows the server version', async () => {
    client.getScenario.mockResolvedValue(
      ok(withBreakdown({ ...SAVED, revision: 5, targetAmount: 15_000_000 }))
    );
    const user = await openConflict();
    await user.click(screen.getByTestId('bp-conflict-reload'));
    expect(screen.getByTestId('bp-conflict-dialog')).toHaveTextContent(
      'Se descartarán tus cambios'
    );
    expect(client.getScenario).not.toHaveBeenCalled();

    await user.click(screen.getByTestId('bp-conflict-reload-confirm'));
    await waitFor(() =>
      expect(screen.queryByTestId('bp-conflict-dialog')).not.toBeInTheDocument()
    );
    expect(client.getScenario).toHaveBeenCalledWith('sc-1');
    expect(screen.getByTestId('bp-target')).toHaveValue('$ 15.000.000');
  });

  it('keeps the local edits when the user dismisses the dialog', async () => {
    const user = await openConflict();
    await user.click(screen.getByTestId('bp-conflict-keep'));
    expect(screen.queryByTestId('bp-conflict-dialog')).not.toBeInTheDocument();
    expect(screen.getByTestId('bp-target')).toHaveValue('$ 12.000.000');
  });
});

describe('deleted elsewhere (404)', () => {
  async function openDeleted() {
    client.saveScenario.mockResolvedValue({ kind: 'notFound' });
    const user = userEvent.setup();
    render(<ProjectionEditor initialScenario={SAVED} />);
    await changeTarget(user);
    await user.click(screen.getByTestId('bp-save'));
    await screen.findByTestId('bp-deleted-dialog');
    return user;
  }

  it('offers to save as new, keeping the name without a suffix', async () => {
    client.createScenario.mockResolvedValue(
      ok(withBreakdown({ ...SAVED, id: 'fresh', revision: 1 }))
    );
    const user = await openDeleted();
    expect(screen.getByTestId('bp-deleted-dialog')).toHaveTextContent(
      'Este escenario fue eliminado en otro dispositivo.'
    );
    await user.click(screen.getByTestId('bp-deleted-save-new'));

    await waitFor(() =>
      expect(mockRouter.replace).toHaveBeenCalledWith('/simular-ingresos/fresh')
    );
    expect(client.createScenario).toHaveBeenCalledWith({
      name: 'Plan base',
      targetAmount: 12_000_000,
      calendar: { weeksPerMonth: 4, daysPerWeek: 5, hoursPerDay: 8 },
      splitMode: 'equal',
      streams: [{ name: 'Flujo 1', percentage: null, calendar: null }],
    });
  });
});

describe('session expired (401)', () => {
  it('remembers the scenario name and stops guarding the redirect', async () => {
    client.saveScenario.mockResolvedValue({ kind: 'unauthorized' });
    const user = userEvent.setup();
    render(<ProjectionEditor initialScenario={SAVED} />);
    await changeTarget(user);

    const before = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(before);
    expect(before.defaultPrevented).toBe(true);

    await user.click(screen.getByTestId('bp-save'));
    await waitFor(() =>
      expect(
        window.sessionStorage.getItem('business-projections:unsaved-on-expiry')
      ).toBe('Plan base')
    );
    const after = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(after);
    expect(after.defaultPrevented).toBe(false);
  });
});

describe('other save failures', () => {
  it('shows the migration message', async () => {
    client.createScenario.mockResolvedValue({ kind: 'migrationNeeded' });
    const user = userEvent.setup();
    render(<ProjectionEditor />);
    await fillNew(user);
    await user.click(screen.getByTestId('bp-save'));
    expect(await screen.findByTestId('bp-save-error')).toHaveTextContent(
      'Falta preparar la base de datos'
    );
  });

  it('shows the server message on a generic error', async () => {
    client.createScenario.mockResolvedValue({
      kind: 'error',
      message: 'No se pudo conectar con el servidor',
    });
    const user = userEvent.setup();
    render(<ProjectionEditor />);
    await fillNew(user);
    await user.click(screen.getByTestId('bp-save'));
    expect(await screen.findByTestId('bp-save-error')).toHaveTextContent(
      'No se pudo conectar con el servidor'
    );
  });
});

describe('duplicate and delete', () => {
  it('shows duplicate and delete only for a saved scenario', () => {
    const { unmount } = render(<ProjectionEditor />);
    expect(screen.queryByTestId('bp-duplicate')).not.toBeInTheDocument();
    expect(screen.queryByTestId('bp-delete')).not.toBeInTheDocument();
    unmount();
    render(<ProjectionEditor initialScenario={SAVED} />);
    expect(screen.getByTestId('bp-duplicate')).toBeInTheDocument();
    expect(screen.getByTestId('bp-delete')).toBeInTheDocument();
  });

  it('duplicates the saved version straight away when clean', async () => {
    client.duplicateScenario.mockResolvedValue(
      ok(withBreakdown({ ...SAVED, id: 'dup', name: 'Plan base (copia)' }))
    );
    const user = userEvent.setup();
    render(<ProjectionEditor initialScenario={SAVED} />);
    await user.click(screen.getByTestId('bp-duplicate'));
    await waitFor(() =>
      expect(mockRouter.push).toHaveBeenCalledWith('/simular-ingresos/dup')
    );
    expect(client.duplicateScenario).toHaveBeenCalledWith('sc-1');
    expect(screen.queryByTestId('bp-unsaved-dialog')).not.toBeInTheDocument();
  });

  it('asks first when there are unsaved changes', async () => {
    client.duplicateScenario.mockResolvedValue(
      ok(withBreakdown({ ...SAVED, id: 'dup' }))
    );
    const user = userEvent.setup();
    render(<ProjectionEditor initialScenario={SAVED} />);
    await changeTarget(user);
    await user.click(screen.getByTestId('bp-duplicate'));

    const dialog = await screen.findByTestId('bp-unsaved-dialog');
    expect(dialog).toHaveTextContent(
      'Tienes cambios sin guardar. ¿Salir sin guardar?'
    );
    expect(client.duplicateScenario).not.toHaveBeenCalled();

    await user.click(screen.getByTestId('bp-unsaved-leave'));
    await waitFor(() =>
      expect(client.duplicateScenario).toHaveBeenCalledWith('sc-1')
    );
    await waitFor(() =>
      expect(mockRouter.push).toHaveBeenCalledWith('/simular-ingresos/dup')
    );
  });

  it('does not duplicate when the user keeps editing', async () => {
    const user = userEvent.setup();
    render(<ProjectionEditor initialScenario={SAVED} />);
    await changeTarget(user);
    await user.click(screen.getByTestId('bp-duplicate'));
    await user.click(await screen.findByTestId('bp-unsaved-stay'));
    expect(screen.queryByTestId('bp-unsaved-dialog')).not.toBeInTheDocument();
    expect(client.duplicateScenario).not.toHaveBeenCalled();
  });

  it('deletes after confirming and goes back to the list', async () => {
    client.deleteScenario.mockResolvedValue(ok({ deletedId: 'sc-1' }));
    const user = userEvent.setup();
    render(<ProjectionEditor initialScenario={SAVED} />);
    await user.click(screen.getByTestId('bp-delete'));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('¿Eliminar «Plan base»?');
    expect(client.deleteScenario).not.toHaveBeenCalled();

    await user.click(screen.getByTestId('bp-delete-confirm'));
    await waitFor(() =>
      expect(mockRouter.push).toHaveBeenCalledWith('/simular-ingresos')
    );
    expect(client.deleteScenario).toHaveBeenCalledWith('sc-1');
  });
});

describe('unsaved-changes guard wiring', () => {
  it('warns on reload only while the draft differs from the saved one', async () => {
    const user = userEvent.setup();
    render(<ProjectionEditor initialScenario={SAVED} />);
    const clean = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(clean);
    expect(clean.defaultPrevented).toBe(false);

    await changeTarget(user);
    const dirty = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(dirty);
    expect(dirty.defaultPrevented).toBe(true);
  });

  it('opens the unsaved dialog for a link outside the editor', async () => {
    const user = userEvent.setup();
    render(
      <>
        <a href="/elsewhere" data-testid="outside-link">
          fuera
        </a>
        <ProjectionEditor initialScenario={SAVED} />
      </>
    );
    await changeTarget(user);
    act(() => {
      screen.getByTestId('outside-link').click();
    });
    expect(await screen.findByTestId('bp-unsaved-dialog')).toBeInTheDocument();
  });
});
