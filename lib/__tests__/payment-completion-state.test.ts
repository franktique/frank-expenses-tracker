import {
  createPaymentCompletionState,
  paymentCompletionReducer as reduce,
  PaymentCompletionState,
} from '../payment-completion-state';

const init = (ids: string[] = []) => createPaymentCompletionState(ids);

describe('payment-completion-state', () => {
  it('resetPeriod empties everything and initialises from ids', () => {
    let s = init(['a']);
    s = reduce(s, {
      type: 'request',
      categoryId: 'b',
      completed: true,
      seq: 1,
    });
    s = reduce(s, { type: 'resetPeriod', ids: ['c'] });
    expect([...s.displayed]).toEqual(['c']);
    expect(s.confirmed.get('c')).toBe(true);
    expect(s.confirmed.has('a')).toBe(false);
    expect(s.latestSeq.size).toBe(0);
  });

  it('request updates displayed and latestSeq', () => {
    let s = init();
    s = reduce(s, {
      type: 'request',
      categoryId: 'a',
      completed: true,
      seq: 1,
    });
    expect(s.displayed.has('a')).toBe(true);
    expect(s.latestSeq.get('a')).toBe(1);
    s = reduce(s, {
      type: 'request',
      categoryId: 'a',
      completed: false,
      seq: 2,
    });
    expect(s.displayed.has('a')).toBe(false);
    expect(s.latestSeq.get('a')).toBe(2);
  });

  it('success with current seq confirms and clears latestSeq', () => {
    let s = init();
    s = reduce(s, {
      type: 'request',
      categoryId: 'a',
      completed: true,
      seq: 1,
    });
    s = reduce(s, {
      type: 'success',
      categoryId: 'a',
      completed: true,
      seq: 1,
    });
    expect(s.confirmed.get('a')).toBe(true);
    expect(s.latestSeq.has('a')).toBe(false);
  });

  it('success with stale seq (or no entry) is ignored', () => {
    let s = init();
    s = reduce(s, {
      type: 'request',
      categoryId: 'a',
      completed: true,
      seq: 1,
    });
    s = reduce(s, {
      type: 'request',
      categoryId: 'a',
      completed: false,
      seq: 2,
    });
    const after = reduce(s, {
      type: 'success',
      categoryId: 'a',
      completed: true,
      seq: 1,
    });
    expect(after).toBe(s);
    const none = reduce(init(), {
      type: 'success',
      categoryId: 'a',
      completed: true,
      seq: 9,
    });
    expect(none.confirmed.has('a')).toBe(false);
  });

  it('failure with current seq reverts displayed to confirmed', () => {
    let s = init(['a']);
    s = reduce(s, {
      type: 'request',
      categoryId: 'a',
      completed: false,
      seq: 1,
    });
    s = reduce(s, { type: 'failure', categoryId: 'a', seq: 1 });
    expect(s.displayed.has('a')).toBe(true);
    expect(s.latestSeq.has('a')).toBe(false);
  });

  it('failure with stale seq is ignored', () => {
    let s = init();
    s = reduce(s, {
      type: 'request',
      categoryId: 'a',
      completed: true,
      seq: 1,
    });
    s = reduce(s, {
      type: 'request',
      categoryId: 'a',
      completed: false,
      seq: 2,
    });
    const after = reduce(s, { type: 'failure', categoryId: 'a', seq: 1 });
    expect(after).toBe(s);
  });

  it('reset takes server state but keeps in-flight categories', () => {
    let s = init(['a']);
    s = reduce(s, {
      type: 'request',
      categoryId: 'b',
      completed: true,
      seq: 1,
    });
    s = reduce(s, { type: 'reset', ids: ['c'] });
    expect(s.displayed.has('a')).toBe(false);
    expect(s.displayed.has('c')).toBe(true);
    expect(s.displayed.has('b')).toBe(true);
    expect(s.latestSeq.get('b')).toBe(1);
    expect(s.confirmed.get('c')).toBe(true);
    expect(s.confirmed.has('b')).toBe(false);
  });

  it('refetch during in-flight PUT + later success keeps it marked', () => {
    let s = init();
    s = reduce(s, {
      type: 'request',
      categoryId: 'a',
      completed: true,
      seq: 1,
    });
    s = reduce(s, { type: 'reset', ids: [] });
    s = reduce(s, {
      type: 'success',
      categoryId: 'a',
      completed: true,
      seq: 1,
    });
    expect(s.displayed.has('a')).toBe(true);
    expect(s.confirmed.get('a')).toBe(true);
  });

  it('refetch during in-flight PUT + later failure reverts to refetched confirmed', () => {
    let s = init(['a']);
    s = reduce(s, {
      type: 'request',
      categoryId: 'a',
      completed: false,
      seq: 1,
    });
    s = reduce(s, { type: 'reset', ids: ['a'] });
    expect(s.displayed.has('a')).toBe(false);
    s = reduce(s, { type: 'failure', categoryId: 'a', seq: 1 });
    expect(s.displayed.has('a')).toBe(true);
  });

  it('1 success + 2 failure leaves the state confirmed by 1', () => {
    let s: PaymentCompletionState = init();
    s = reduce(s, {
      type: 'request',
      categoryId: 'a',
      completed: true,
      seq: 1,
    });
    s = reduce(s, {
      type: 'success',
      categoryId: 'a',
      completed: true,
      seq: 1,
    });
    s = reduce(s, {
      type: 'request',
      categoryId: 'a',
      completed: false,
      seq: 2,
    });
    s = reduce(s, { type: 'failure', categoryId: 'a', seq: 2 });
    expect(s.displayed.has('a')).toBe(true);
    expect(s.confirmed.get('a')).toBe(true);
  });

  it('categories are independent', () => {
    let s = init();
    s = reduce(s, {
      type: 'request',
      categoryId: 'a',
      completed: true,
      seq: 1,
    });
    s = reduce(s, {
      type: 'request',
      categoryId: 'b',
      completed: true,
      seq: 2,
    });
    s = reduce(s, { type: 'failure', categoryId: 'a', seq: 1 });
    expect(s.displayed.has('a')).toBe(false);
    expect(s.displayed.has('b')).toBe(true);
    expect(s.latestSeq.get('b')).toBe(2);
  });
});
