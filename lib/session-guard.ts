import { SESSION_REQUIRED_HEADER } from '@/lib/session-header';

let installed = false;

/**
 * Sends the browser to /login when the API says the session ended. Wraps
 * window.fetch for the same reason as installPeriodHeaderFetch: the app has
 * hundreds of raw fetch calls.
 */
export function installSessionGuard(): void {
  if (installed || typeof window === 'undefined' || !window.fetch) return;
  installed = true;
  const originalFetch = window.fetch.bind(window);

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const response = await originalFetch(input, init);
    if (
      response?.status === 401 &&
      response.headers?.get(SESSION_REQUIRED_HEADER)
    ) {
      try {
        localStorage.removeItem('auth');
      } catch {
        // Storage unavailable: the redirect is what matters.
      }
      // A full load also drops the data still in memory.
      if (window.location.pathname !== '/login') {
        window.location.replace('/login');
      }
    }
    return response;
  };
}
