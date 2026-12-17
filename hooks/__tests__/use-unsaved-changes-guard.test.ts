import { act, renderHook } from '@testing-library/react';
import { useUnsavedChangesGuard } from '../use-unsaved-changes-guard';

function mountLink(href: string) {
  const link = document.createElement('a');
  link.href = href;
  link.textContent = 'link';
  const clicks: boolean[] = [];
  link.addEventListener('click', (event) => {
    clicks.push(event.defaultPrevented);
    event.preventDefault();
  });
  document.body.appendChild(link);
  return { link, clicks };
}

function click(element: Element, init: MouseEventInit = {}) {
  const event = new MouseEvent('click', {
    bubbles: true,
    cancelable: true,
    ...init,
  });
  act(() => {
    element.dispatchEvent(event);
  });
  return event;
}

function beforeUnload() {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event;
}

afterEach(() => {
  document.body.innerHTML = '';
  jest.restoreAllMocks();
});

describe('useUnsavedChangesGuard', () => {
  describe('beforeunload', () => {
    it('asks for confirmation only while dirty', () => {
      const { rerender } = renderHook(
        ({ dirty }) => useUnsavedChangesGuard({ dirty }),
        { initialProps: { dirty: false } }
      );
      expect(beforeUnload().defaultPrevented).toBe(false);

      rerender({ dirty: true });
      expect(beforeUnload().defaultPrevented).toBe(true);

      rerender({ dirty: false });
      expect(beforeUnload().defaultPrevented).toBe(false);
    });

    it('stops asking once disabled', () => {
      const { result } = renderHook(() =>
        useUnsavedChangesGuard({ dirty: true })
      );
      expect(beforeUnload().defaultPrevented).toBe(true);
      act(() => result.current.disable());
      expect(beforeUnload().defaultPrevented).toBe(false);
    });
  });

  describe('link clicks outside the editor', () => {
    it('lets every click through while clean', () => {
      const { result } = renderHook(() =>
        useUnsavedChangesGuard({ dirty: false })
      );
      const { link, clicks } = mountLink('/somewhere');
      click(link);
      expect(clicks).toEqual([false]);
      expect(result.current.promptOpen).toBe(false);
    });

    it('intercepts the click and opens the prompt while dirty', () => {
      const { result } = renderHook(() =>
        useUnsavedChangesGuard({ dirty: true })
      );
      const { link, clicks } = mountLink('/somewhere');
      click(link);
      expect(clicks).toEqual([]);
      expect(result.current.promptOpen).toBe(true);
    });

    it('re-clicks the original element once the user confirms', () => {
      const { result } = renderHook(() =>
        useUnsavedChangesGuard({ dirty: true })
      );
      const { link, clicks } = mountLink('/somewhere');
      click(link);
      act(() => result.current.confirmLeave());
      expect(clicks).toEqual([false]);
      expect(result.current.promptOpen).toBe(false);
    });

    it('does nothing when the user keeps editing', () => {
      const { result } = renderHook(() =>
        useUnsavedChangesGuard({ dirty: true })
      );
      const { link, clicks } = mountLink('/somewhere');
      click(link);
      act(() => result.current.stay());
      expect(clicks).toEqual([]);
      expect(result.current.promptOpen).toBe(false);

      click(link);
      expect(result.current.promptOpen).toBe(true);
    });

    it('ignores links inside the editor root', () => {
      const root = document.createElement('div');
      document.body.appendChild(root);
      const inside = document.createElement('a');
      inside.href = '/inside';
      root.appendChild(inside);
      const clicks: boolean[] = [];
      inside.addEventListener('click', (event) => {
        clicks.push(event.defaultPrevented);
        event.preventDefault();
      });
      const { result } = renderHook(() =>
        useUnsavedChangesGuard({ dirty: true, rootRef: { current: root } })
      );
      click(inside);
      expect(clicks).toEqual([false]);
      expect(result.current.promptOpen).toBe(false);
    });

    it('ignores modified clicks, new-tab links and same-page anchors', () => {
      const { result } = renderHook(() =>
        useUnsavedChangesGuard({ dirty: true })
      );
      const { link: modified } = mountLink('/a');
      click(modified, { ctrlKey: true });
      const { link: blank } = mountLink('/b');
      blank.target = '_blank';
      click(blank);
      const { link: anchor } = mountLink('#section');
      click(anchor);
      expect(result.current.promptOpen).toBe(false);
    });

    it('does not intercept once disabled', () => {
      const { result } = renderHook(() =>
        useUnsavedChangesGuard({ dirty: true })
      );
      act(() => result.current.disable());
      const { link, clicks } = mountLink('/somewhere');
      click(link);
      expect(clicks).toEqual([false]);
      expect(result.current.promptOpen).toBe(false);
    });
  });

  describe('tab bar items', () => {
    function mountTab(selected: boolean) {
      const tab = document.createElement('div');
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-selected', String(selected));
      const clicks: boolean[] = [];
      tab.addEventListener('click', (event) =>
        clicks.push(event.defaultPrevented)
      );
      document.body.appendChild(tab);
      return { tab, clicks };
    }

    it('intercepts another tab and re-clicks it on confirm', () => {
      const { result } = renderHook(() =>
        useUnsavedChangesGuard({ dirty: true })
      );
      const { tab, clicks } = mountTab(false);
      click(tab);
      expect(clicks).toEqual([]);
      expect(result.current.promptOpen).toBe(true);

      act(() => result.current.confirmLeave());
      expect(clicks).toEqual([false]);
    });

    it('lets the already selected tab through', () => {
      const { result } = renderHook(() =>
        useUnsavedChangesGuard({ dirty: true })
      );
      const { tab, clicks } = mountTab(true);
      click(tab);
      expect(clicks).toEqual([false]);
      expect(result.current.promptOpen).toBe(false);
    });
  });

  describe('browser back button', () => {
    it('pushes a sentinel entry only while dirty', () => {
      const push = jest.spyOn(window.history, 'pushState');
      const { rerender } = renderHook(
        ({ dirty }) => useUnsavedChangesGuard({ dirty }),
        { initialProps: { dirty: false } }
      );
      expect(push).not.toHaveBeenCalled();

      rerender({ dirty: true });
      expect(push).toHaveBeenCalledTimes(1);
    });

    it('re-pushes the sentinel and asks on popstate, then goes back two entries', () => {
      const push = jest.spyOn(window.history, 'pushState');
      const go = jest.spyOn(window.history, 'go').mockImplementation(() => {});
      const { result } = renderHook(() =>
        useUnsavedChangesGuard({ dirty: true })
      );
      expect(push).toHaveBeenCalledTimes(1);

      act(() => {
        window.dispatchEvent(new PopStateEvent('popstate'));
      });
      expect(push).toHaveBeenCalledTimes(2);
      expect(result.current.promptOpen).toBe(true);
      expect(go).not.toHaveBeenCalled();

      act(() => result.current.confirmLeave());
      expect(go).toHaveBeenCalledWith(-2);
    });

    it('ignores popstate when clean', () => {
      const { result } = renderHook(() =>
        useUnsavedChangesGuard({ dirty: false })
      );
      act(() => {
        window.dispatchEvent(new PopStateEvent('popstate'));
      });
      expect(result.current.promptOpen).toBe(false);
    });
  });

  describe('guard(action)', () => {
    it('runs the action right away while clean', () => {
      const action = jest.fn();
      const { result } = renderHook(() =>
        useUnsavedChangesGuard({ dirty: false })
      );
      act(() => result.current.guard(action));
      expect(action).toHaveBeenCalledTimes(1);
      expect(result.current.promptOpen).toBe(false);
    });

    it('holds the action behind the prompt while dirty', () => {
      const action = jest.fn();
      const { result } = renderHook(() =>
        useUnsavedChangesGuard({ dirty: true })
      );
      act(() => result.current.guard(action));
      expect(action).not.toHaveBeenCalled();
      expect(result.current.promptOpen).toBe(true);

      act(() => result.current.confirmLeave());
      expect(action).toHaveBeenCalledTimes(1);
    });

    it('drops the held action when the user keeps editing', () => {
      const action = jest.fn();
      const { result } = renderHook(() =>
        useUnsavedChangesGuard({ dirty: true })
      );
      act(() => result.current.guard(action));
      act(() => result.current.stay());
      act(() => result.current.confirmLeave());
      expect(action).not.toHaveBeenCalled();
    });
  });

  it('guards again after the draft goes clean and dirty once more', () => {
    const { result, rerender } = renderHook(
      ({ dirty }) => useUnsavedChangesGuard({ dirty }),
      { initialProps: { dirty: true } }
    );
    act(() => result.current.disable());
    expect(beforeUnload().defaultPrevented).toBe(false);

    rerender({ dirty: false });
    rerender({ dirty: true });
    expect(beforeUnload().defaultPrevented).toBe(true);
  });
});
