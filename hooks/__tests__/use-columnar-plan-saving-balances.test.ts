import { act, renderHook, waitFor } from '@testing-library/react';
import { useColumnarPlan } from '@/hooks/use-columnar-plan';
import * as api from '@/lib/columnar-plan/api-client';
import { toMonthKey } from '@/lib/columnar-plan/months';
import type { ColumnarRow } from '@/types/columnar-plan';

jest.mock('@/lib/columnar-plan/api-client', () => ({
  ...jest.requireActual('@/lib/columnar-plan/api-client'),
  fetchPlan: jest.fn(),
  patchPlan: jest.fn(),
  patchRow: jest.fn(),
}));

const JAN = toMonthKey(2027, 0);
const savingRow = (id: string): ColumnarRow => ({
  id,
  section: 'saving',
  name: id,
  categoryId: null,
  categoryDeleted: false,
  subgroupId: null,
  displayOrder: 0,
  isHidden: false,
  initialBalance: '0.00',
});

beforeEach(() => {
  jest.clearAllMocks();
  (api.patchPlan as jest.Mock).mockResolvedValue({});
  (api.fetchPlan as jest.Mock).mockResolvedValue({
    plan: {
      id: 'p1',
      name: 'Plan',
      startMonthKey: JAN,
      monthCount: 1,
      updatedAt: '',
      initialBalance: '0',
      viewState: {},
      revision: 3,
    },
    subgroups: [],
    rows: [savingRow('a'), savingRow('b')],
    cells: [],
  });
});

it('dos saldos seguidos se guardan en serie, cada uno con la revisión vigente', async () => {
  const resolvers: (() => void)[] = [];
  (api.patchRow as jest.Mock).mockImplementation(
    (_plan, rowId, { baseRevision, initialBalance }) =>
      new Promise((resolve) =>
        resolvers.push(() =>
          resolve({
            row: { ...savingRow(rowId), initialBalance },
            revision: baseRevision + 1,
            conflict: false,
          })
        )
      )
  );
  const { result } = renderHook(() => useColumnarPlan('p1'));
  await waitFor(() => expect(result.current.status).toBe('ready'));

  act(() => {
    void result.current.setRowInitialBalance('a', 100_50);
    void result.current.setRowInitialBalance('b', 200_00);
  });
  await waitFor(() => expect(resolvers).toHaveLength(1));
  await act(async () => resolvers[0]());
  await waitFor(() => expect(resolvers).toHaveLength(2));
  await act(async () => resolvers[1]());

  expect((api.patchRow as jest.Mock).mock.calls).toEqual([
    ['p1', 'a', { baseRevision: 3, initialBalance: '100.50' }],
    ['p1', 'b', { baseRevision: 4, initialBalance: '200' }],
  ]);
  await waitFor(() =>
    expect(result.current.totals?.cumulativeSavings).toEqual({
      [JAN]: BigInt(300_50),
    })
  );
  expect(result.current.totals?.net).toEqual({ [JAN]: BigInt(0) });
  expect(result.current.conflict).toBe(false);
});

it('abrir el panel conserva el resto de la vista', async () => {
  const { result } = renderHook(() => useColumnarPlan('p1'));
  await waitFor(() => expect(result.current.status).toBe('ready'));
  act(() => result.current.setPaymentView('total'));
  act(() => result.current.setSavingBalancesOpen(true));
  expect(result.current.viewState).toEqual({
    paymentView: 'total',
    savingBalancesOpen: true,
  });
});
