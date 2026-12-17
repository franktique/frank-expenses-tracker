import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as api from '@/lib/business-projections/api-client';
import type { Comparison } from '@/lib/business-projections/compare';
import { ComparisonView } from '../comparison-view';

const mockRouter = { push: jest.fn(), replace: jest.fn() };

jest.mock('next/navigation', () => ({ useRouter: () => mockRouter }));
jest.mock('@/lib/business-projections/api-client');

const client = jest.mocked(api);

const COMPARISON: Comparison = {
  referenceId: 'x',
  scenarios: [
    {
      id: 'x',
      name: 'Base',
      isReference: true,
      updatedAt: '2026-03-05T12:00:00.000Z',
      targetAmount: 10_000_000,
      totals: {
        monthly: 10_000_000,
        weekly: 2_500_000,
        daily: 500_000,
        hourly: 125_000,
      },
      streams: [
        {
          name: 'Tienda',
          monthly: 10_000_000,
          weekly: 2_500_000,
          daily: 500_000,
          hourly: 125_000,
        },
      ],
      differences: null,
    },
    {
      id: 'y',
      name: 'Ambiciosa',
      isReference: false,
      updatedAt: '2026-03-06T12:00:00.000Z',
      targetAmount: 20_000_000,
      totals: {
        monthly: 20_000_000,
        weekly: 5_000_000,
        daily: 1_000_000,
        hourly: 62_500,
      },
      streams: [
        {
          name: 'Clases',
          monthly: 20_000_000,
          weekly: 5_000_000,
          daily: 1_000_000,
          hourly: 62_500,
        },
      ],
      differences: {
        target: { pesos: 10_000_000, percent: 100 },
        monthly: { pesos: 10_000_000, percent: 100 },
        weekly: { pesos: 2_500_000, percent: 100 },
        daily: { pesos: 500_000, percent: 100 },
        hourly: { pesos: -62_500, percent: -50 },
      },
    },
  ],
};

function setViewport(width: number) {
  Object.defineProperty(window, 'innerWidth', {
    value: width,
    configurable: true,
    writable: true,
  });
  window.matchMedia = jest.fn().mockImplementation(() => ({
    matches: width < 768,
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
  }));
}

beforeAll(() => {
  Element.prototype.hasPointerCapture = jest.fn(() => false);
  Element.prototype.releasePointerCapture = jest.fn();
  Element.prototype.setPointerCapture = jest.fn();
});

beforeEach(() => {
  mockRouter.replace.mockReset();
  client.compareScenarios.mockResolvedValue({ kind: 'ok', data: COMPARISON });
});

describe('ComparisonView', () => {
  it('requests the comparison for the ids and reference', async () => {
    setViewport(1024);
    render(<ComparisonView ids={['x', 'y']} referenceId="x" />);
    await screen.findByTestId('bp-cmp-x');
    expect(client.compareScenarios).toHaveBeenCalledTimes(1);
    expect(client.compareScenarios).toHaveBeenCalledWith(['x', 'y'], 'x');
  });

  describe('from 768 px', () => {
    beforeEach(() => setViewport(768));

    it('lays the scenarios side by side, reference first', async () => {
      render(<ComparisonView ids={['x', 'y']} referenceId="x" />);
      const grid = await screen.findByTestId('bp-cmp-grid');
      expect(grid).toHaveAttribute('data-layout', 'side-by-side');
      expect(
        within(grid)
          .getAllByTestId(/^bp-cmp-[xy]$/)
          .map((card) => card.getAttribute('data-testid'))
      ).toEqual(['bp-cmp-x', 'bp-cmp-y']);
    });

    it('shows name, target and totals of each scenario', async () => {
      render(<ComparisonView ids={['x', 'y']} referenceId="x" />);
      const card = await screen.findByTestId('bp-cmp-y');
      expect(card).toHaveTextContent('Ambiciosa');
      expect(screen.getByTestId('bp-cmp-y-target')).toHaveTextContent(
        '$ 20.000.000'
      );
      expect(screen.getByTestId('bp-cmp-y-monthly')).toHaveTextContent(
        '$ 20.000.000'
      );
      expect(screen.getByTestId('bp-cmp-y-weekly')).toHaveTextContent(
        '$ 5.000.000'
      );
      expect(screen.getByTestId('bp-cmp-y-daily')).toHaveTextContent(
        '$ 1.000.000'
      );
      expect(screen.getByTestId('bp-cmp-y-hourly')).toHaveTextContent(
        '$ 62.500'
      );
    });

    it('keeps streams visible with no toggle', async () => {
      render(<ComparisonView ids={['x', 'y']} referenceId="x" />);
      expect(await screen.findByTestId('bp-cmp-y-streams')).toHaveTextContent(
        'ClasesMensual $ 20.000.000 · Semanal $ 5.000.000 · Diario $ 1.000.000 · Hora $ 62.500'
      );
      expect(screen.getByTestId('bp-cmp-x-streams')).toHaveTextContent(
        'TiendaMensual $ 10.000.000 · Semanal $ 2.500.000 · Diario $ 500.000 · Hora $ 125.000'
      );
      expect(
        screen.queryByTestId('bp-cmp-y-streams-toggle')
      ).not.toBeInTheDocument();
    });
  });

  it('shows a dash for a stream amount that cannot be derived', async () => {
    setViewport(1024);
    const first = COMPARISON.scenarios[0];
    client.compareScenarios.mockResolvedValue({
      kind: 'ok',
      data: {
        ...COMPARISON,
        scenarios: [
          {
            ...first,
            streams: [{ ...first.streams[0], daily: null, hourly: null }],
          },
          COMPARISON.scenarios[1],
        ],
      },
    });
    render(<ComparisonView ids={['x', 'y']} referenceId="x" />);
    expect(await screen.findByTestId('bp-cmp-x-streams')).toHaveTextContent(
      'TiendaMensual $ 10.000.000 · Semanal $ 2.500.000 · Diario — · Hora —'
    );
  });

  describe('below 768 px', () => {
    beforeEach(() => setViewport(500));

    it('stacks cards with the reference first, labeled and without differences', async () => {
      render(<ComparisonView ids={['y', 'x']} referenceId="x" />);
      const grid = await screen.findByTestId('bp-cmp-grid');
      expect(grid).toHaveAttribute('data-layout', 'stacked');
      expect(
        within(grid)
          .getAllByTestId(/^bp-cmp-[xy]$/)
          .map((card) => card.getAttribute('data-testid'))
      ).toEqual(['bp-cmp-x', 'bp-cmp-y']);
      expect(screen.getByTestId('bp-cmp-x-reference')).toHaveTextContent(
        'Referencia'
      );
      expect(
        screen.queryByTestId('bp-cmp-y-reference')
      ).not.toBeInTheDocument();
      for (const period of ['target', 'monthly', 'weekly', 'daily', 'hourly']) {
        expect(
          screen.queryByTestId(`bp-cmp-x-diff-${period}`)
        ).not.toBeInTheDocument();
      }
    });

    it('collapses streams behind a toggle', async () => {
      const user = userEvent.setup();
      render(<ComparisonView ids={['x', 'y']} referenceId="x" />);
      const toggle = await screen.findByTestId('bp-cmp-y-streams-toggle');
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByTestId('bp-cmp-y-streams')).not.toBeInTheDocument();

      await user.click(toggle);
      expect(toggle).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByTestId('bp-cmp-y-streams')).toHaveTextContent(
        'Clases'
      );
    });
  });

  describe('differences', () => {
    beforeEach(() => setViewport(1024));

    it('formats signed pesos with the percentage', async () => {
      render(<ComparisonView ids={['x', 'y']} referenceId="x" />);
      await screen.findByTestId('bp-cmp-y');
      expect(screen.getByTestId('bp-cmp-y-diff-weekly')).toHaveTextContent(
        '+$ 2.500.000 (+100 %)'
      );
      expect(screen.getByTestId('bp-cmp-y-diff-hourly')).toHaveTextContent(
        '−$ 62.500 (−50 %)'
      );
      expect(screen.getByTestId('bp-cmp-y-diff-target')).toHaveTextContent(
        '+$ 10.000.000 (+100 %)'
      );
    });

    it('formats decimals with a comma and zero without a sign', async () => {
      const first = COMPARISON.scenarios[0];
      const second = COMPARISON.scenarios[1];
      client.compareScenarios.mockResolvedValue({
        kind: 'ok',
        data: {
          ...COMPARISON,
          scenarios: [
            first,
            {
              ...second,
              differences: {
                ...(second.differences as NonNullable<
                  typeof second.differences
                >),
                daily: { pesos: 0, percent: 0 },
                weekly: { pesos: 1_250, percent: 12.5 },
              },
            },
          ],
        },
      });
      render(<ComparisonView ids={['x', 'y']} referenceId="x" />);
      await screen.findByTestId('bp-cmp-y');
      expect(screen.getByTestId('bp-cmp-y-diff-daily')).toHaveTextContent(
        '$ 0 (0 %)'
      );
      expect(screen.getByTestId('bp-cmp-y-diff-weekly')).toHaveTextContent(
        '+$ 1.250 (+12,5 %)'
      );
    });
  });

  describe('reference selector', () => {
    beforeEach(() => setViewport(1024));

    it('lists the scenarios and changes ref in the URL', async () => {
      const user = userEvent.setup();
      render(<ComparisonView ids={['x', 'y']} referenceId="x" />);
      const selector = await screen.findByTestId('bp-reference');
      expect(selector).toHaveTextContent('Base');

      await user.click(selector);
      await user.click(
        await screen.findByRole('option', { name: 'Ambiciosa' })
      );
      expect(mockRouter.replace).toHaveBeenCalledTimes(1);
      expect(mockRouter.replace).toHaveBeenCalledWith(
        '/simular-ingresos/comparar?ids=x,y&ref=y'
      );
    });
  });

  describe('missing scenario', () => {
    beforeEach(() => setViewport(1024));

    it('says so and links back to the list', async () => {
      client.compareScenarios.mockResolvedValue({
        kind: 'notFound',
        missingIds: ['y'],
      });
      render(<ComparisonView ids={['x', 'y']} referenceId="x" />);
      const missing = await screen.findByTestId('bp-cmp-missing');
      expect(missing).toHaveTextContent('Uno de los escenarios ya no existe');
      expect(
        within(missing).getByRole('link', { name: 'Volver a mis escenarios' })
      ).toHaveAttribute('href', '/simular-ingresos');
      expect(screen.queryByTestId('bp-cmp-grid')).not.toBeInTheDocument();
    });
  });
});
