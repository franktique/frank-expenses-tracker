import {
  UNSAVED_ON_EXPIRY_KEY,
  consumeUnsavedOnExpiry,
  rememberUnsavedOnExpiry,
} from '../expiry-notice';

describe('expiry notice', () => {
  it('stores the scenario name under the documented key', () => {
    rememberUnsavedOnExpiry('Plan base');
    expect(window.sessionStorage.getItem(UNSAVED_ON_EXPIRY_KEY)).toBe(
      'Plan base'
    );
    expect(UNSAVED_ON_EXPIRY_KEY).toBe(
      'business-projections:unsaved-on-expiry'
    );
  });

  it('returns the name once and clears it', () => {
    rememberUnsavedOnExpiry('Plan base');
    expect(consumeUnsavedOnExpiry()).toBe('Plan base');
    expect(consumeUnsavedOnExpiry()).toBeNull();
  });
});
