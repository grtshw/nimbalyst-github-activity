// Nimbalyst switches to its agent view and opens a session when the window
// receives this event. SDK 0.8.0 has no call for it; the app's own panels
// (git commit, comments, actions) send the same event.
export function openSession(result: unknown): boolean {
  const id = (result as { sessionId?: unknown } | null)?.sessionId;
  if (typeof id !== 'string' || id === '') return false;
  window.dispatchEvent(new CustomEvent('open-ai-session', { detail: { sessionId: id } }));
  return true;
}
