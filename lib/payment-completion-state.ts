export interface PaymentCompletionState {
  displayed: Set<string>;
  confirmed: Map<string, boolean>;
  // Una entrada significa "petición en curso" para esa categoría.
  latestSeq: Map<string, number>;
}

export type PaymentCompletionAction =
  | { type: 'request'; categoryId: string; completed: boolean; seq: number }
  | { type: 'success'; categoryId: string; completed: boolean; seq: number }
  | { type: 'failure'; categoryId: string; seq: number }
  | { type: 'reset'; ids: readonly string[] }
  | { type: 'resetPeriod'; ids: readonly string[] };

export function createPaymentCompletionState(
  ids: readonly string[]
): PaymentCompletionState {
  return {
    displayed: new Set(ids),
    confirmed: new Map(ids.map((id) => [id, true])),
    latestSeq: new Map(),
  };
}

export function paymentCompletionReducer(
  state: PaymentCompletionState,
  action: PaymentCompletionAction
): PaymentCompletionState {
  switch (action.type) {
    case 'request': {
      const displayed = new Set(state.displayed);
      if (action.completed) displayed.add(action.categoryId);
      else displayed.delete(action.categoryId);
      const latestSeq = new Map(state.latestSeq);
      latestSeq.set(action.categoryId, action.seq);
      return { ...state, displayed, latestSeq };
    }
    case 'success': {
      if (state.latestSeq.get(action.categoryId) !== action.seq) return state;
      const confirmed = new Map(state.confirmed);
      confirmed.set(action.categoryId, action.completed);
      const latestSeq = new Map(state.latestSeq);
      latestSeq.delete(action.categoryId);
      return { ...state, confirmed, latestSeq };
    }
    case 'failure': {
      if (state.latestSeq.get(action.categoryId) !== action.seq) return state;
      const displayed = new Set(state.displayed);
      if (state.confirmed.get(action.categoryId)) {
        displayed.add(action.categoryId);
      } else {
        displayed.delete(action.categoryId);
      }
      const latestSeq = new Map(state.latestSeq);
      latestSeq.delete(action.categoryId);
      return { ...state, displayed, latestSeq };
    }
    case 'reset': {
      const fresh = createPaymentCompletionState(action.ids);
      for (const categoryId of state.latestSeq.keys()) {
        if (state.displayed.has(categoryId)) fresh.displayed.add(categoryId);
        else fresh.displayed.delete(categoryId);
      }
      return { ...fresh, latestSeq: new Map(state.latestSeq) };
    }
    case 'resetPeriod':
      return createPaymentCompletionState(action.ids);
  }
}
