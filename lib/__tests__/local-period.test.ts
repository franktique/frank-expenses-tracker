import {
  applyLocalPeriodSelection,
  getSelectedPeriodId,
  installPeriodHeaderFetch,
  setSelectedPeriodId,
} from '@/lib/local-period';

const serverPeriods = [
  { id: 'a', name: 'Enero', month: 0, year: 2026, is_open: false },
  { id: 'b', name: 'Febrero', month: 1, year: 2026, is_open: true },
];

describe('local-period', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  describe('applyLocalPeriodSelection', () => {
    it('adopts and persists the server default when the tab has no selection', () => {
      const { activePeriod, periods } =
        applyLocalPeriodSelection(serverPeriods);
      expect(activePeriod?.id).toBe('b');
      expect(getSelectedPeriodId()).toBe('b');
      expect(periods.find((p) => p.id === 'b')).toMatchObject({
        is_open: true,
        isOpen: true,
        is_default: true,
      });
    });

    it('keeps the local selection over the server default', () => {
      setSelectedPeriodId('a');
      const { activePeriod, periods } =
        applyLocalPeriodSelection(serverPeriods);
      expect(activePeriod?.id).toBe('a');
      expect(periods.find((p) => p.id === 'a')).toMatchObject({
        is_open: true,
        is_default: false,
      });
      expect(periods.find((p) => p.id === 'b')).toMatchObject({
        is_open: false,
        isOpen: false,
        is_default: true,
      });
    });

    it('falls back to the default when the selected period no longer exists', () => {
      setSelectedPeriodId('deleted');
      const { activePeriod } = applyLocalPeriodSelection(serverPeriods);
      expect(activePeriod?.id).toBe('b');
      expect(getSelectedPeriodId()).toBe('b');
    });

    it('returns null and clears the selection when nothing applies', () => {
      setSelectedPeriodId('deleted');
      const { activePeriod } = applyLocalPeriodSelection([
        { ...serverPeriods[0] },
      ]);
      expect(activePeriod).toBeNull();
      expect(getSelectedPeriodId()).toBeNull();
    });
  });

  describe('installPeriodHeaderFetch', () => {
    const baseFetch = jest.fn(() => Promise.resolve({ ok: true }));

    beforeAll(() => {
      window.fetch = baseFetch as unknown as typeof fetch;
      installPeriodHeaderFetch();
    });

    beforeEach(() => baseFetch.mockClear());

    function sentHeaders(): Headers {
      const calls = baseFetch.mock.calls as unknown as [
        RequestInfo,
        RequestInit?,
      ][];
      return new Headers(calls[0][1]?.headers);
    }

    it('adds X-Period-Id to same-origin /api/ requests', async () => {
      setSelectedPeriodId('a');
      await window.fetch('/api/dashboard', {
        headers: { 'Content-Type': 'application/json' },
      });
      expect(sentHeaders().get('X-Period-Id')).toBe('a');
      expect(sentHeaders().get('Content-Type')).toBe('application/json');
    });

    it('does not override an explicit X-Period-Id', async () => {
      setSelectedPeriodId('a');
      await window.fetch('/api/dashboard', {
        headers: { 'X-Period-Id': 'b' },
      });
      expect(sentHeaders().get('X-Period-Id')).toBe('b');
    });

    it('leaves non-API and cross-origin requests untouched', async () => {
      setSelectedPeriodId('a');
      await window.fetch('https://example.com/api/x');
      expect(sentHeaders().get('X-Period-Id')).toBeNull();
    });

    it('sends nothing when the tab has no selection', async () => {
      await window.fetch('/api/dashboard');
      expect(sentHeaders().get('X-Period-Id')).toBeNull();
    });
  });
});
