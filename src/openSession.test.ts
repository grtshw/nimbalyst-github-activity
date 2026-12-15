import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openSession } from './openSession';

describe('openSession', () => {
  const seen = vi.fn();
  beforeEach(() => {
    const target = new EventTarget();
    target.addEventListener('open-ai-session', (e) => seen((e as CustomEvent).detail));
    vi.stubGlobal('window', target);
  });
  afterEach(() => { vi.unstubAllGlobals(); seen.mockReset(); });

  it('asks Nimbalyst to open the new session', () => {
    expect(openSession({ sessionId: 'abc' })).toBe(true);
    expect(seen).toHaveBeenCalledWith({ sessionId: 'abc' });
  });

  it('does nothing without a session id', () => {
    expect(openSession(null)).toBe(false);
    expect(openSession({ sessionId: '' })).toBe(false);
    expect(seen).not.toHaveBeenCalled();
  });
});
