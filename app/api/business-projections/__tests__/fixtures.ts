export const ID = '3f1c2d4e-5a6b-4c7d-8e9f-0a1b2c3d4e5f';
export const ID_B = '4a2d3e5f-6b7c-4d8e-9fa0-1b2c3d4e5f60';
export const ID_C = '5b3e4f60-7c8d-4e9f-a0b1-2c3d4e5f6071';
export const NOW = '2026-12-15T14:00:00.000Z';

export const BODY = {
  name: 'Meta agresiva',
  targetAmount: 20_000_000,
  calendar: { weeksPerMonth: 4, daysPerWeek: 5, hoursPerDay: 8 },
  splitMode: 'percentage',
  streams: [
    {
      name: 'Consultoría',
      percentage: 70,
      calendar: { daysPerWeek: 3, hoursPerDay: 4 },
    },
    { name: 'Tienda online', percentage: 30, calendar: null },
  ],
};

export function dbRow(overrides: Record<string, unknown> = {}) {
  return {
    id: ID,
    name: BODY.name,
    target_amount: '20000000',
    weeks_per_month: '4.00',
    days_per_week: '5.00',
    hours_per_day: '8.00',
    split_mode: 'percentage',
    streams: BODY.streams,
    revision: 0,
    created_at: new Date(NOW),
    updated_at: new Date(NOW),
    ...overrides,
  };
}

export const SAVED = {
  id: ID,
  ...BODY,
  revision: 0,
  createdAt: NOW,
  updatedAt: NOW,
};

export const BREAKDOWN = {
  totals: {
    monthly: 20_000_000,
    weekly: 5_000_000,
    daily: 1_000_000,
    hourly: 125_000,
  },
  streams: [
    {
      monthly: 14_000_000,
      weekly: 3_500_000,
      daily: 1_166_667,
      hourly: 291_667,
    },
    {
      monthly: 6_000_000,
      weekly: 1_500_000,
      daily: 300_000,
      hourly: 37_500,
    },
  ],
  split: { complete: true, totalPercentage: 100, gap: 0 },
};

export const jsonRequest = (
  method: string,
  body: unknown,
  url = 'http://x/api'
) =>
  new Request(url, {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

export const idContext = (id: string) => ({ params: Promise.resolve({ id }) });
