import { sql } from '@/lib/db';
import {
  getPeriodIdFromHeaders,
  isValidPeriodId,
  resolveRequestPeriod,
} from '@/lib/period-resolver';

jest.mock('@/lib/db', () => ({
  sql: jest.fn(),
}));

const mockSql = sql as unknown as jest.Mock;

const LOCAL_ID = '11111111-1111-4111-8111-111111111111';
const DEFAULT_ID = '22222222-2222-4222-8222-222222222222';
const localPeriod = { id: LOCAL_ID, name: 'Local', month: 0, year: 2026 };
const defaultPeriod = { id: DEFAULT_ID, name: 'Default', month: 1, year: 2026 };

function requestWith(headers: Record<string, string> = {}) {
  return { headers: new Headers(headers) };
}

describe('period-resolver', () => {
  beforeEach(() => {
    mockSql.mockReset();
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  it('validates UUID period ids', () => {
    expect(isValidPeriodId(LOCAL_ID)).toBe(true);
    expect(isValidPeriodId('abc')).toBe(false);
    expect(isValidPeriodId(null)).toBe(false);
  });

  it('reads the X-Period-Id header case-insensitively', () => {
    expect(
      getPeriodIdFromHeaders(new Headers({ 'x-period-id': ` ${LOCAL_ID} ` }))
    ).toBe(LOCAL_ID);
    expect(getPeriodIdFromHeaders(new Headers())).toBeNull();
  });

  it('uses the X-Period-Id period when it exists', async () => {
    mockSql.mockResolvedValueOnce([localPeriod]);
    const period = await resolveRequestPeriod(
      requestWith({ 'X-Period-Id': LOCAL_ID })
    );
    expect(period).toEqual(localPeriod);
    expect(mockSql).toHaveBeenCalledTimes(1);
  });

  it('falls back to is_open when the header is absent', async () => {
    mockSql.mockResolvedValueOnce([defaultPeriod]);
    const period = await resolveRequestPeriod(requestWith());
    expect(period).toEqual(defaultPeriod);
  });

  it('falls back to is_open when the header names a missing period', async () => {
    mockSql.mockResolvedValueOnce([]).mockResolvedValueOnce([defaultPeriod]);
    const period = await resolveRequestPeriod(
      requestWith({ 'X-Period-Id': LOCAL_ID })
    );
    expect(period).toEqual(defaultPeriod);
    expect(mockSql).toHaveBeenCalledTimes(2);
  });

  it('ignores a malformed header without querying it', async () => {
    mockSql.mockResolvedValueOnce([defaultPeriod]);
    const period = await resolveRequestPeriod(
      requestWith({ 'X-Period-Id': 'not-a-uuid' })
    );
    expect(period).toEqual(defaultPeriod);
    expect(mockSql).toHaveBeenCalledTimes(1);
  });

  it('returns null when there is neither selection nor default', async () => {
    mockSql.mockResolvedValueOnce([]);
    expect(await resolveRequestPeriod(requestWith())).toBeNull();
  });
});
