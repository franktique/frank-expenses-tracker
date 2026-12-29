// Replaces `global.fetch` so that a test decides when and in which order each
// request is answered.
import { act } from '@testing-library/react';

export interface FetchDouble {
  /** Requested URLs, in order. */
  calls: string[];
  /** URLs of the requests that were aborted while pending. */
  aborted: string[];
  /** Answers the oldest pending request for `url` with a 200 and `body`. */
  resolve(url: string, body: unknown): Promise<void>;
  /** Fails it with that status, or as a network error without one. */
  fail(url: string, status?: number): Promise<void>;
  restore(): void;
}

interface PendingRequest {
  url: string;
  aborted: boolean;
  respond(response: Response): void;
  reject(error: Error): void;
}

// jsdom has no `Response`; only what the callers read.
const jsonResponse = (status: number, body: unknown) =>
  ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  }) as Response;

export function installFetchDouble(): FetchDouble {
  const original = global.fetch;
  const calls: string[] = [];
  const aborted: string[] = [];
  const requests: PendingRequest[] = [];

  global.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push(url);
    return new Promise<Response>((respond, reject) => {
      const request = { url, aborted: false, respond, reject };
      requests.push(request);
      const abort = () => {
        if (!requests.includes(request)) return;
        request.aborted = true;
        aborted.push(url);
        const error = new Error('The operation was aborted.');
        error.name = 'AbortError';
        reject(error);
      };
      if (init?.signal?.aborted) abort();
      else init?.signal?.addEventListener('abort', abort);
    });
  }) as typeof fetch;

  // Answering an aborted request does nothing, as with a real server.
  const answer = async (
    url: string,
    settle: (request: PendingRequest) => void
  ) => {
    let index = requests.findIndex((r) => r.url === url && !r.aborted);
    if (index < 0) index = requests.findIndex((r) => r.url === url);
    if (index < 0) throw new Error(`No pending request for ${url}`);
    const [request] = requests.splice(index, 1);
    await act(async () => {
      if (!request.aborted) settle(request);
      // Lets the caller's promise chain finish, also with fake timers.
      for (let i = 0; i < 20; i++) await Promise.resolve();
    });
  };

  return {
    calls,
    aborted,
    resolve: (url, body) =>
      answer(url, (request) => request.respond(jsonResponse(200, body))),
    fail: (url, status) =>
      answer(url, (request) => {
        if (status === undefined) {
          request.reject(new TypeError('Failed to fetch'));
        } else {
          request.respond(jsonResponse(status, {}));
        }
      }),
    restore: () => {
      global.fetch = original;
    },
  };
}
