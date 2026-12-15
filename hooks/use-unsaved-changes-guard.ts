'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';

interface GuardOptions {
  dirty: boolean;
  /** Clicks inside this element are the editor's own and never intercepted. */
  rootRef?: RefObject<HTMLElement | null>;
}

const SENTINEL_KEY = 'bpUnsavedGuard';

function sentinelState(): unknown {
  return { ...(window.history.state ?? {}), [SENTINEL_KEY]: true };
}

/** The element that would navigate away from the editor, if any. */
function navigatingElement(target: Element, event: MouseEvent): Element | null {
  const tab = target.closest('[role="tab"]');
  if (tab) {
    return tab.getAttribute('aria-selected') === 'true' ? null : tab;
  }
  const anchor = target.closest('a[href]');
  if (!anchor || event.button !== 0) {
    return null;
  }
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
    return null;
  }
  const href = anchor.getAttribute('href') ?? '';
  const newTab = anchor.getAttribute('target') === '_blank';
  return newTab || href.startsWith('#') ? null : anchor;
}

/**
 * Warns before the user leaves a dirty editor: reload/close (`beforeunload`),
 * links and in-app tab bar items outside the editor (capture-phase click) and
 * the browser Back button (history sentinel). `guard(action)` puts any
 * programmatic navigation behind the same prompt.
 */
export function useUnsavedChangesGuard({ dirty, rootRef }: GuardOptions) {
  const [promptOpen, setPromptOpen] = useState(false);
  const disabledRef = useRef(false);
  const pendingRef = useRef<(() => void) | null>(null);

  const ask = useCallback((action: () => void) => {
    pendingRef.current = action;
    setPromptOpen(true);
  }, []);

  useEffect(() => {
    if (!dirty) {
      disabledRef.current = false;
      return undefined;
    }

    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (disabledRef.current) {
        return;
      }
      event.preventDefault();
      event.returnValue = '';
    };

    const onClick = (event: MouseEvent) => {
      const target = event.target;
      if (disabledRef.current || !(target instanceof Element)) {
        return;
      }
      if (rootRef?.current?.contains(target)) {
        return;
      }
      const element = navigatingElement(target, event);
      if (!element) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      ask(() => (element as HTMLElement).click());
    };

    const onPopState = () => {
      if (disabledRef.current) {
        return;
      }
      window.history.pushState(sentinelState(), '');
      ask(() => window.history.go(-2));
    };

    window.history.pushState(sentinelState(), '');
    window.addEventListener('beforeunload', onBeforeUnload);
    window.addEventListener('popstate', onPopState);
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      window.removeEventListener('popstate', onPopState);
      document.removeEventListener('click', onClick, true);
    };
  }, [dirty, rootRef, ask]);

  const disable = useCallback(() => {
    disabledRef.current = true;
  }, []);

  const guard = useCallback(
    (action: () => void) => {
      if (dirty && !disabledRef.current) {
        ask(action);
      } else {
        action();
      }
    },
    [dirty, ask]
  );

  const confirmLeave = useCallback(() => {
    disabledRef.current = true;
    setPromptOpen(false);
    const action = pendingRef.current;
    pendingRef.current = null;
    action?.();
  }, []);

  const stay = useCallback(() => {
    pendingRef.current = null;
    setPromptOpen(false);
  }, []);

  return { promptOpen, confirmLeave, stay, disable, guard };
}
