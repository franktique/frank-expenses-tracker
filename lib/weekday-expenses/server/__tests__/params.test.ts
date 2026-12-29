/**
 * @jest-environment node
 */
import { internalError, validationError } from '../api-errors';
import {
  parseCalendarParams,
  parseItemsParams,
  parseSummaryParams,
} from '../params';

const ID_A = '11111111-1111-4111-8111-111111111111';
const ID_B = 'abcdefab-2222-4222-8222-abcdefabcdef';

const query = (text: string) => new URLSearchParams(text);

const uuid = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const required = (path: string) => ({
  path,
  code: 'REQUIRED',
  message: 'Este parámetro es obligatorio',
});
const invalid = (path: string) => ({
  path,
  code: 'INVALID_FORMAT',
  message: 'El valor no es válido',
});
const notAllowed = (path: string) => ({
  path,
  code: 'NOT_ALLOWED',
  message: 'Este parámetro no corresponde a la consulta',
});
const failure = (...fields: object[]) => ({ ok: false, fields });
const success = (value: object) => ({ ok: true, value });

describe('parseSummaryParams', () => {
  it('returns the ids once each, in lower case, ignoring unknown names', () => {
    expect(
      parseSummaryParams(
        query(`periodIds=${ID_A},${ID_B.toUpperCase()},${ID_A}&other=1`)
      )
    ).toEqual(success({ periodIds: [ID_A, ID_B], excludedCategoryIds: [] }));
  });

  it.each(['', 'periodIds='])('requires periodIds (%p)', (text) => {
    expect(parseSummaryParams(query(text))).toEqual(
      failure(required('periodIds'))
    );
  });

  it.each(['nope', `${ID_A},`, `${ID_A},123`, `${ID_A} `])(
    'rejects the list %p',
    (value) => {
      expect(
        parseSummaryParams(new URLSearchParams({ periodIds: value }))
      ).toEqual(failure(invalid('periodIds')));
    }
  );

  it('accepts 240 distinct periods, however many times they repeat', () => {
    const ids = Array.from({ length: 240 }, (_, i) => uuid(i));
    expect(
      parseSummaryParams(query(`periodIds=${[...ids, ...ids].join(',')}`))
    ).toEqual(success({ periodIds: ids, excludedCategoryIds: [] }));
  });

  it('rejects 241 distinct periods', () => {
    const ids = Array.from({ length: 241 }, (_, i) => uuid(i));
    expect(parseSummaryParams(query(`periodIds=${ids.join(',')}`))).toEqual(
      failure({
        path: 'periodIds',
        code: 'TOO_MANY',
        message: 'Se permiten 240 periodos como máximo',
      })
    );
  });
});

describe('parseCalendarParams', () => {
  it.each(['2000-01', '2026-08', '9998-12'])('accepts %s', (month) => {
    expect(parseCalendarParams(query(`month=${month}`))).toEqual(
      success({ month, excludedCategoryIds: [] })
    );
  });

  it('requires month', () => {
    expect(parseCalendarParams(query(''))).toEqual(failure(required('month')));
  });

  it.each([
    '2026-00',
    '2026-13',
    '2026-8',
    '1999-12',
    '9999-01',
    '2026-08-01',
    'agosto',
  ])('rejects %s', (month) => {
    expect(parseCalendarParams(query(`month=${month}`))).toEqual(
      failure(invalid('month'))
    );
  });
});

describe('parseItemsParams', () => {
  const weekday = `scope=weekday&periodIds=${ID_A}&weekday=5`;

  it('reads a weekday query with total', () => {
    expect(parseItemsParams(query(`${weekday}&measure=total`))).toEqual(
      success({
        periodIds: [ID_A],
        weekday: 5,
        date: null,
        asOf: null,
        offset: 0,
        excludedCategoryIds: [],
      })
    );
  });

  it('reads a weekday query with average and an offset', () => {
    expect(
      parseItemsParams(
        query(`${weekday}&measure=average&asOf=2028-02-29&offset=200`)
      )
    ).toEqual(
      success({
        periodIds: [ID_A],
        weekday: 5,
        date: null,
        asOf: '2028-02-29',
        offset: 200,
        excludedCategoryIds: [],
      })
    );
  });

  it('reads a date query', () => {
    expect(
      parseItemsParams(query('scope=date&date=2026-08-31&offset=100&x=1'))
    ).toEqual(
      success({
        periodIds: null,
        weekday: null,
        date: '2026-08-31',
        asOf: null,
        offset: 100,
        excludedCategoryIds: [],
      })
    );
  });

  it.each([
    ['', required('scope')],
    ['scope=month', invalid('scope')],
  ])('only reports the scope for %p', (text, issue) => {
    expect(parseItemsParams(query(text))).toEqual(failure(issue));
  });

  it('reports every missing weekday parameter', () => {
    expect(parseItemsParams(query('scope=weekday'))).toEqual(
      failure(required('periodIds'), required('weekday'), required('measure'))
    );
  });

  it('requires asOf with average', () => {
    expect(parseItemsParams(query(`${weekday}&measure=average`))).toEqual(
      failure(required('asOf'))
    );
  });

  it('requires date with the date scope', () => {
    expect(parseItemsParams(query('scope=date'))).toEqual(
      failure(required('date'))
    );
  });

  it.each(['0', '8', '1.5', '05', 'lunes'])('rejects weekday %s', (value) => {
    expect(
      parseItemsParams(
        query(`scope=weekday&periodIds=${ID_A}&weekday=${value}&measure=total`)
      )
    ).toEqual(failure(invalid('weekday')));
  });

  it('rejects an unknown measure and an impossible asOf', () => {
    expect(
      parseItemsParams(query(`${weekday}&measure=max&asOf=2026-02-29`))
    ).toEqual(failure(invalid('measure'), invalid('asOf')));
  });

  it.each(['2026-02-30', '1999-12-31', '9999-01-01', '2026-8-1', ''])(
    'rejects the date %p',
    (value) => {
      expect(parseItemsParams(query(`scope=date&date=${value}`))).toEqual(
        failure(value === '' ? required('date') : invalid('date'))
      );
    }
  );

  it.each(['50', '-100', '1e2', '', '100000000000000000000'])(
    'rejects offset %p',
    (value) => {
      expect(
        parseItemsParams(query(`scope=date&date=2026-08-31&offset=${value}`))
      ).toEqual(failure(invalid('offset')));
    }
  );

  it('rejects asOf and date with a total weekday query', () => {
    expect(
      parseItemsParams(
        query(`${weekday}&measure=total&asOf=2026-08-31&date=2026-08-31`)
      )
    ).toEqual(failure(notAllowed('asOf'), notAllowed('date')));
  });

  it('rejects weekday parameters with a date query', () => {
    expect(
      parseItemsParams(
        query(
          `scope=date&date=2026-08-31&periodIds=${ID_A}&weekday=1&measure=total&asOf=`
        )
      )
    ).toEqual(
      failure(
        notAllowed('periodIds'),
        notAllowed('weekday'),
        notAllowed('measure'),
        notAllowed('asOf')
      )
    );
  });
});

describe('error responses', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('lists the invalid fields with status 400', async () => {
    const response = validationError([
      { path: 'month', code: 'REQUIRED', message: 'x' },
    ]);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      errorCode: 'VALIDATION_ERROR',
      message: 'Los parámetros de la consulta no son válidos',
      errorDetails: {
        fields: [{ path: 'month', code: 'REQUIRED', message: 'x' }],
      },
    });
  });

  it('keeps the original error in the log only', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    const error = new Error('password authentication failed');

    const response = internalError(error);

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      errorCode: 'INTERNAL_ERROR',
      message: 'No se pudieron cargar los gastos',
      errorDetails: {},
    });
    expect(log.mock.calls).toEqual([
      ['Error loading weekday expenses:', error],
    ]);
  });
});

describe('excludedCategoryIds', () => {
  const parsers = [
    ['summary', parseSummaryParams, `periodIds=${ID_A}`],
    ['calendar', parseCalendarParams, 'month=2026-08'],
    ['items', parseItemsParams, 'scope=date&date=2026-08-03'],
  ] as const;
  const issue = (code: string, message: string) =>
    failure({ path: 'excludedCategoryIds', code, message });

  describe.each(parsers)('%s', (_, parse, base) => {
    const excludedOf = (value: string) => {
      const parsed = parse(query(`${base}&excludedCategoryIds=${value}`));
      return parsed.ok ? parsed.value.excludedCategoryIds : parsed;
    };

    it('takes each id once, in lower case, and may be empty', () => {
      expect(excludedOf(`${ID_A},${ID_B.toUpperCase()},${ID_A}`)).toEqual([
        ID_A,
        ID_B,
      ]);
      expect(excludedOf('')).toEqual([]);
    });

    it('rejects a malformed list', () => {
      expect(excludedOf(`${ID_A},nope`)).toEqual(
        issue('INVALID_FORMAT', 'El valor no es válido')
      );
    });

    it('accepts 100 ids and rejects 101', () => {
      const ids = Array.from({ length: 101 }, (_, i) => uuid(i));

      expect(excludedOf(ids.slice(0, 100).join(','))).toEqual(
        ids.slice(0, 100)
      );
      expect(excludedOf(ids.join(','))).toEqual(
        issue('TOO_MANY', 'Se permiten 100 categorías excluidas como máximo')
      );
    });
  });
});
