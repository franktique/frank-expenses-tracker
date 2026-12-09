import { createHash, timingSafeEqual } from 'crypto';
import { NextResponse } from 'next/server';
import { clearAttempts, registerAttempt } from '@/lib/login-attempts';
import {
  SESSION_COOKIE,
  SESSION_SECONDS,
  createSession,
  isSessionConfigured,
} from '@/lib/session';

const sha256 = (text: string) => createHash('sha256').update(text).digest();

// Vercel sets both headers itself, so a visitor cannot choose them there.
const ipOf = (request: Request) =>
  request.headers.get('x-real-ip') ??
  request.headers.get('x-forwarded-for')?.split(',')[0].trim() ??
  'unknown';

const refuse = (status: number, message: string) =>
  NextResponse.json({ success: false, message }, { status });

export async function POST(request: Request) {
  try {
    if (!isSessionConfigured()) {
      console.error('SESSION_SECRET (32+ characters) or FRANK_PWD is not set');
      return refuse(
        503,
        'Falta configurar SESSION_SECRET o FRANK_PWD en el servidor.'
      );
    }

    const body = await request.json().catch(() => null);
    const password: unknown = body?.password;
    if (typeof password !== 'string') {
      return refuse(400, 'Escribe la contraseña.');
    }

    const ip = ipOf(request);
    if (!(await registerAttempt(ip))) {
      return refuse(429, 'Demasiados intentos. Espera 15 minutos.');
    }
    // Hashing first gives both sides the same length.
    if (!timingSafeEqual(sha256(password), sha256(process.env.FRANK_PWD!))) {
      return refuse(401, 'La contraseña es incorrecta.');
    }
    await clearAttempts(ip);

    const token = await createSession();
    // The mobile app keeps the token itself; a page must never see it.
    if (request.headers.get('x-client') === 'mobile') {
      return NextResponse.json({ success: true, token });
    }
    const response = NextResponse.json({ success: true });
    response.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      // Strict: no other site can call the API with this session.
      sameSite: 'strict',
      path: '/',
      maxAge: SESSION_SECONDS,
    });
    return response;
  } catch (error) {
    console.error('Login error:', error);
    return refuse(500, 'No se pudo iniciar sesión.');
  }
}
