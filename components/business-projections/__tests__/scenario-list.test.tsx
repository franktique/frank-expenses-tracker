import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from '@/hooks/use-toast';
import * as api from '@/lib/business-projections/api-client';
import type { ScenarioSummary } from '@/types/business-projections';
import { ScenarioList } from '../scenario-list';

const mockRouter = { push: jest.fn(), replace: jest.fn() };

jest.mock('next/navigation', () => ({ useRouter: () => mockRouter }));
jest.mock('@/hooks/use-toast', () => ({ toast: jest.fn() }));
jest.mock('@/lib/business-projections/api-client');

const client = jest.mocked(api);

const summary = (
  id: string,
  name: string,
  over: Partial<ScenarioSummary> = {}
): ScenarioSummary => ({
  id,
  name,
  targetAmount: 10_000_000,
  streamCount: 2,
  revision: 1,
  createdAt: '2026-03-05T12:00:00.000Z',
  updatedAt: '2026-03-05T12:00:00.000Z',
  ...over,
});

const listOf = (...scenarios: ScenarioSummary[]) =>
  client.listScenarios.mockResolvedValue({
    kind: 'ok',
    data: { scenarios },
  });

beforeEach(() => {
  mockRouter.push.mockReset();
});

describe('ScenarioList', () => {
  it('renders one row per scenario with name, target, streams and date', async () => {
    listOf(
      summary('a', 'Plan A', { revision: 3 }),
      summary('b', 'Plan B', { targetAmount: 5_000_000, streamCount: 1 })
    );
    render(<ScenarioList />);

    const rowA = await screen.findByTestId('bp-row-a');
    expect(within(rowA).getByRole('link', { name: 'Plan A' })).toHaveAttribute(
      'href',
      '/simular-ingresos/a'
    );
    expect(rowA).toHaveTextContent('$ 10.000.000');
    expect(rowA).toHaveTextContent('2 flujos');
    expect(rowA).toHaveTextContent(/Actualizado .*2026/);

    const rowB = screen.getByTestId('bp-row-b');
    expect(rowB).toHaveTextContent('$ 5.000.000');
    expect(rowB).toHaveTextContent('1 flujo');
    expect(rowB).not.toHaveTextContent('1 flujos');
  });

  it('shows the empty state with a way to create one', async () => {
    listOf();
    render(<ScenarioList />);
    const empty = await screen.findByTestId('bp-empty');
    expect(empty).toHaveTextContent('Aún no tienes escenarios guardados');
    expect(
      within(empty).getByRole('link', { name: 'Nueva proyección' })
    ).toHaveAttribute('href', '/simular-ingresos/nuevo');
  });

  it('asks to prepare the database on a missing table', async () => {
    client.listScenarios.mockResolvedValue({ kind: 'migrationNeeded' });
    render(<ScenarioList />);
    expect(await screen.findByTestId('bp-migration-needed')).toHaveTextContent(
      'Falta preparar la base de datos'
    );
  });

  describe('session-expiry notice', () => {
    it('shows once after re-login and clears the key', async () => {
      window.sessionStorage.setItem(
        'business-projections:unsaved-on-expiry',
        'Plan A'
      );
      listOf();
      const { unmount } = render(<ScenarioList />);
      expect(await screen.findByTestId('bp-expired-notice')).toHaveTextContent(
        'Tu último cambio en «Plan A» no se guardó porque la sesión terminó'
      );
      expect(
        window.sessionStorage.getItem('business-projections:unsaved-on-expiry')
      ).toBeNull();
      unmount();

      render(<ScenarioList />);
      await screen.findByTestId('bp-empty');
      expect(screen.queryByTestId('bp-expired-notice')).not.toBeInTheDocument();
    });

    it('is absent without a remembered name', async () => {
      listOf();
      render(<ScenarioList />);
      await screen.findByTestId('bp-empty');
      expect(screen.queryByTestId('bp-expired-notice')).not.toBeInTheDocument();
    });
  });

  describe('rename', () => {
    it('renames inline sending the list revision', async () => {
      listOf(summary('a', 'Plan A', { revision: 3 }));
      client.renameScenario.mockResolvedValue({
        kind: 'ok',
        data: {
          id: 'a',
          name: 'Plan Z',
          revision: 4,
          updatedAt: '2026-03-06T12:00:00.000Z',
        },
      });
      const user = userEvent.setup();
      render(<ScenarioList />);
      await user.click(await screen.findByTestId('bp-rename-a'));

      const input = screen.getByTestId('bp-rename-input-a');
      expect(input).toHaveValue('Plan A');
      await user.clear(input);
      await user.type(input, 'Plan Z');
      await user.click(screen.getByTestId('bp-rename-save-a'));

      await waitFor(() =>
        expect(client.renameScenario).toHaveBeenCalledWith('a', 3, 'Plan Z')
      );
      expect(
        await within(screen.getByTestId('bp-row-a')).findByRole('link', {
          name: 'Plan Z',
        })
      ).toBeInTheDocument();
      expect(screen.queryByTestId('bp-rename-input-a')).not.toBeInTheDocument();
    });

    it('applies the name rules without calling the API', async () => {
      listOf(summary('a', 'Plan A'));
      const user = userEvent.setup();
      render(<ScenarioList />);
      await user.click(await screen.findByTestId('bp-rename-a'));
      const input = screen.getByTestId('bp-rename-input-a');
      await user.clear(input);
      await user.click(screen.getByTestId('bp-rename-save-a'));
      expect(screen.getByTestId('bp-rename-error-a')).toHaveTextContent(
        'Escribe un nombre'
      );
      expect(input).toHaveAttribute('aria-invalid', 'true');

      await user.click(input);
      await user.paste('a'.repeat(101));
      await user.click(screen.getByTestId('bp-rename-save-a'));
      expect(screen.getByTestId('bp-rename-error-a')).toHaveTextContent(
        'Máximo 100 caracteres'
      );
      expect(client.renameScenario).not.toHaveBeenCalled();
    });

    it('cancels without changes', async () => {
      listOf(summary('a', 'Plan A'));
      const user = userEvent.setup();
      render(<ScenarioList />);
      await user.click(await screen.findByTestId('bp-rename-a'));
      await user.click(screen.getByTestId('bp-rename-cancel-a'));
      expect(screen.queryByTestId('bp-rename-input-a')).not.toBeInTheDocument();
      expect(client.renameScenario).not.toHaveBeenCalled();
    });

    describe('stale revision', () => {
      const conflictOnRename = async () => {
        listOf(summary('a', 'Plan A', { revision: 1 }));
        client.renameScenario.mockResolvedValue({
          kind: 'conflict',
          currentRevision: 2,
        });
        const user = userEvent.setup();
        render(<ScenarioList />);
        await user.click(await screen.findByTestId('bp-rename-a'));
        const input = screen.getByTestId('bp-rename-input-a');
        await user.clear(input);
        await user.type(input, 'Plan Z');
        await user.click(screen.getByTestId('bp-rename-save-a'));
        await screen.findByTestId('bp-conflict-dialog');
        return user;
      };

      it('offers both choices without reloading or writing again', async () => {
        await conflictOnRename();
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
        expect(client.listScenarios).toHaveBeenCalledTimes(1);
        expect(client.renameScenario).toHaveBeenCalledTimes(1);
        expect(client.renameScenario).toHaveBeenCalledWith('a', 1, 'Plan Z');
        expect(client.createScenario).not.toHaveBeenCalled();
      });

      it('saves a copy of the saved version named after the typed name', async () => {
        const user = await conflictOnRename();
        const { id, revision, createdAt, updatedAt, breakdown, ...input } = {
          id: 'a',
          revision: 2,
          createdAt: '2026-03-05T12:00:00.000Z',
          updatedAt: '2026-03-06T12:00:00.000Z',
          breakdown: {} as never,
          name: 'Plan A remoto',
          targetAmount: 7_000_000,
          calendar: {
            daysPerWeek: 5,
            hoursPerDay: 8,
            weeksPerMonth: 4,
          } as never,
          splitMode: 'percent' as never,
          streams: [],
        };
        client.getScenario.mockResolvedValue({
          kind: 'ok',
          data: {
            id,
            revision,
            createdAt,
            updatedAt,
            breakdown,
            ...input,
          },
        });
        client.createScenario.mockResolvedValue({
          kind: 'ok',
          data: {} as never,
        });
        await user.click(screen.getByTestId('bp-conflict-copy'));

        await waitFor(() =>
          expect(client.createScenario).toHaveBeenCalledWith({
            ...input,
            name: 'Plan Z (copia)',
          })
        );
        expect(client.getScenario).toHaveBeenCalledWith('a');
        await waitFor(() =>
          expect(client.listScenarios).toHaveBeenCalledTimes(2)
        );
        expect(client.renameScenario).toHaveBeenCalledTimes(1);
        expect(
          screen.queryByTestId('bp-rename-input-a')
        ).not.toBeInTheDocument();
      });

      it('asks to discard before reloading and drops the typed name', async () => {
        const user = await conflictOnRename();
        await user.click(screen.getByTestId('bp-conflict-reload'));
        expect(screen.getByTestId('bp-conflict-dialog')).toHaveTextContent(
          'Se descartarán tus cambios y verás la versión guardada.'
        );
        expect(client.listScenarios).toHaveBeenCalledTimes(1);

        await user.click(screen.getByTestId('bp-conflict-reload-confirm'));
        await waitFor(() =>
          expect(client.listScenarios).toHaveBeenCalledTimes(2)
        );
        await waitFor(() =>
          expect(
            screen.queryByTestId('bp-rename-input-a')
          ).not.toBeInTheDocument()
        );
        expect(client.createScenario).not.toHaveBeenCalled();
        expect(client.renameScenario).toHaveBeenCalledTimes(1);
      });

      it('keeps the typed name when choosing to keep editing', async () => {
        const user = await conflictOnRename();
        await user.click(screen.getByTestId('bp-conflict-keep'));
        await waitFor(() =>
          expect(
            screen.queryByTestId('bp-conflict-dialog')
          ).not.toBeInTheDocument()
        );
        expect(screen.getByTestId('bp-rename-input-a')).toHaveValue('Plan Z');
        expect(client.listScenarios).toHaveBeenCalledTimes(1);
      });
    });

    it('removes the row and says so when it was deleted elsewhere', async () => {
      listOf(summary('a', 'Plan A'), summary('b', 'Plan B'));
      client.renameScenario.mockResolvedValue({ kind: 'notFound' });
      const user = userEvent.setup();
      render(<ScenarioList />);
      await user.click(await screen.findByTestId('bp-rename-a'));
      await user.click(screen.getByTestId('bp-rename-save-a'));

      expect(await screen.findByTestId('bp-deleted-notice')).toHaveTextContent(
        'Este escenario fue eliminado en otro dispositivo'
      );
      expect(screen.queryByTestId('bp-row-a')).not.toBeInTheDocument();
      expect(screen.getByTestId('bp-row-b')).toBeInTheDocument();
    });
  });

  describe('duplicate and delete', () => {
    it('duplicates and shows the new row', async () => {
      client.listScenarios
        .mockResolvedValueOnce({
          kind: 'ok',
          data: { scenarios: [summary('a', 'Plan A')] },
        })
        .mockResolvedValueOnce({
          kind: 'ok',
          data: {
            scenarios: [summary('a', 'Plan A'), summary('c', 'Plan A (copia)')],
          },
        });
      client.duplicateScenario.mockResolvedValue({
        kind: 'ok',
        data: {} as never,
      });
      const user = userEvent.setup();
      render(<ScenarioList />);
      await user.click(await screen.findByTestId('bp-duplicate-a'));

      expect(await screen.findByTestId('bp-row-c')).toHaveTextContent(
        'Plan A (copia)'
      );
      expect(client.duplicateScenario).toHaveBeenCalledWith('a');
    });

    it('asks before deleting and removes the row', async () => {
      listOf(summary('a', 'Plan A'), summary('b', 'Plan B'));
      client.deleteScenario.mockResolvedValue({
        kind: 'ok',
        data: { deletedId: 'a' },
      });
      const user = userEvent.setup();
      render(<ScenarioList />);
      await user.click(await screen.findByTestId('bp-delete-a'));

      expect(await screen.findByRole('alertdialog')).toHaveTextContent(
        '¿Eliminar «Plan A»?'
      );
      expect(client.deleteScenario).not.toHaveBeenCalled();

      await user.click(screen.getByTestId('bp-delete-confirm'));
      await waitFor(() =>
        expect(screen.queryByTestId('bp-row-a')).not.toBeInTheDocument()
      );
      expect(client.deleteScenario).toHaveBeenCalledWith('a');
      expect(screen.getByTestId('bp-row-b')).toBeInTheDocument();
    });

    it('keeps the row when the user cancels', async () => {
      listOf(summary('a', 'Plan A'));
      const user = userEvent.setup();
      render(<ScenarioList />);
      await user.click(await screen.findByTestId('bp-delete-a'));
      await user.click(await screen.findByTestId('bp-delete-cancel'));
      expect(screen.getByTestId('bp-row-a')).toBeInTheDocument();
      expect(client.deleteScenario).not.toHaveBeenCalled();
    });
  });

  describe('compare selection', () => {
    const five = () =>
      listOf(
        summary('a', 'A'),
        summary('b', 'B'),
        summary('c', 'C'),
        summary('d', 'D'),
        summary('e', 'E')
      );

    it('enables the button for two to four scenarios, in selection order', async () => {
      five();
      const user = userEvent.setup();
      render(<ScenarioList />);
      const go = await screen.findByTestId('bp-compare-go');
      expect(go).toBeDisabled();
      expect(go).toHaveTextContent('Comparar (0)');

      await user.click(screen.getByTestId('bp-compare-c'));
      expect(go).toBeDisabled();
      await user.click(screen.getByTestId('bp-compare-a'));
      expect(go).toBeEnabled();
      expect(go).toHaveTextContent('Comparar (2)');

      await user.click(go);
      expect(mockRouter.push).toHaveBeenCalledWith(
        '/simular-ingresos/comparar?ids=c,a'
      );
    });

    it('refuses a fifth selection with a toast', async () => {
      five();
      const user = userEvent.setup();
      render(<ScenarioList />);
      await screen.findByTestId('bp-compare-go');
      for (const id of ['a', 'b', 'c', 'd']) {
        await user.click(screen.getByTestId(`bp-compare-${id}`));
      }
      expect(toast).not.toHaveBeenCalled();
      await user.click(screen.getByTestId('bp-compare-e'));

      expect(toast).toHaveBeenCalledTimes(1);
      expect(toast).toHaveBeenCalledWith({
        title: 'Puedes comparar hasta 4 escenarios',
      });
      expect(screen.getByTestId('bp-compare-e')).toHaveAttribute(
        'aria-checked',
        'false'
      );
      expect(screen.getByTestId('bp-compare-go')).toHaveTextContent(
        'Comparar (4)'
      );
      expect(screen.getByTestId('bp-compare-go')).toBeEnabled();
    });

    it('lets a selected scenario be unselected', async () => {
      five();
      const user = userEvent.setup();
      render(<ScenarioList />);
      await screen.findByTestId('bp-compare-go');
      await user.click(screen.getByTestId('bp-compare-a'));
      await user.click(screen.getByTestId('bp-compare-b'));
      await user.click(screen.getByTestId('bp-compare-a'));
      expect(screen.getByTestId('bp-compare-go')).toBeDisabled();
      expect(screen.getByTestId('bp-compare-go')).toHaveTextContent(
        'Comparar (1)'
      );
    });
  });
});
