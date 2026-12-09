import { NextResponse, type NextRequest } from 'next/server';
import {
  SESSION_COOKIE,
  isSessionConfigured,
  isValidSession,
} from '@/lib/session';
import { SESSION_REQUIRED_HEADER } from '@/lib/session-header';

/** The only routes that answer without a session. /api/mcp checks its own key. */
const PUBLIC_ROUTES = new Set([
  '/api/auth/login',
  '/api/auth/logout',
  '/api/mcp',
]);

/**
 * The single gate for the API: every route is private unless listed above, so
 * a new route is protected without doing anything.
 */
export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (PUBLIC_ROUTES.has(pathname)) return NextResponse.next();

  if (!isSessionConfigured()) {
    return NextResponse.json(
      { error: 'Falta configurar SESSION_SECRET o FRANK_PWD en el servidor.' },
      { status: 503 }
    );
  }

  // The mobile app sends the token as a header; the browser, as a cookie.
  const authorization = request.headers.get('authorization');
  const token = authorization?.startsWith('Bearer ')
    ? authorization.slice('Bearer '.length)
    : request.cookies.get(SESSION_COOKIE)?.value;

  if (!(await isValidSession(token))) {
    return NextResponse.json(
      { error: 'Tu sesión terminó. Ingresa de nuevo.' },
      { status: 401, headers: { [SESSION_REQUIRED_HEADER]: '1' } }
    );
  }

  // Migration rollbacks drop tables: never in production by accident.
  if (
    request.method === 'DELETE' &&
    pathname.startsWith('/api/migrate-') &&
    process.env.NODE_ENV === 'production' &&
    process.env.ALLOW_MIGRATION_ROLLBACK !== 'true'
  ) {
    return NextResponse.json(
      { error: 'Deshacer migraciones está apagado en producción.' },
      { status: 403 }
    );
  }

  return NextResponse.next();
}

export const config = { matcher: ['/api/:path*'] };
