import { assertTestDatabase } from '../test-db-guard';

const REAL =
  'postgresql://user:pw@ep-real-123.us-east-2.aws.neon.tech/neondb?sslmode=require';

describe('assertTestDatabase', () => {
  it('throws when both URLs share host and database name', () => {
    expect(() =>
      assertTestDatabase(
        'postgresql://other:pw@ep-real-123.us-east-2.aws.neon.tech/neondb',
        REAL
      )
    ).toThrow(
      'TEST_DATABASE_URL points at the same database as DATABASE_URL_NEW. Use a dedicated test branch.'
    );
  });

  it('ignores query strings when comparing', () => {
    expect(() =>
      assertTestDatabase(
        'postgresql://user:pw@ep-real-123.us-east-2.aws.neon.tech/neondb?sslmode=disable&x=1',
        REAL
      )
    ).toThrow('same database');
  });

  it('treats the -pooler host as the same endpoint as the direct host', () => {
    expect(() =>
      assertTestDatabase(
        'postgresql://user:pw@ep-real-123-pooler.us-east-2.aws.neon.tech/neondb',
        REAL
      )
    ).toThrow('same database');
    expect(() =>
      assertTestDatabase(
        REAL,
        'postgresql://user:pw@ep-real-123-pooler.us-east-2.aws.neon.tech/neondb'
      )
    ).toThrow('same database');
  });

  it('accepts a different branch host with the same database name', () => {
    expect(() =>
      assertTestDatabase(
        'postgresql://user:pw@ep-test-456.us-east-2.aws.neon.tech/neondb',
        REAL
      )
    ).not.toThrow();
  });

  it('accepts the same host with a different database name', () => {
    expect(() =>
      assertTestDatabase(
        'postgresql://user:pw@ep-real-123.us-east-2.aws.neon.tech/testdb',
        REAL
      )
    ).not.toThrow();
  });

  it.each([undefined, '', '   '])(
    'throws when TEST_DATABASE_URL is %p',
    (value) => {
      expect(() => assertTestDatabase(value, REAL)).toThrow(
        'TEST_DATABASE_URL is not set. Point it at a dedicated Neon test branch, never at real data.'
      );
    }
  );

  it('throws when TEST_DATABASE_URL is not a URL', () => {
    expect(() => assertTestDatabase('not a url', REAL)).toThrow(
      'TEST_DATABASE_URL is not a valid database URL.'
    );
  });

  it('accepts a test URL when the real URL is unset', () => {
    expect(() =>
      assertTestDatabase(
        'postgresql://user:pw@ep-test-456.us-east-2.aws.neon.tech/neondb',
        undefined
      )
    ).not.toThrow();
  });
});
