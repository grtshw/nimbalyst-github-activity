import { useCallback, useEffect, useState } from 'react';
import { byDay, Event, isNew, readyToPull, timeline } from '../activity';
import { allBrief, mainBrief, prBrief } from '../brief';
import { load, NotGitHubError, Pr, shellLine, Snapshot } from '../github';
import { openSession } from '../openSession';

// The parts of Nimbalyst's panel host this panel uses.
export interface Host {
  workspacePath: string;
  exec(command: string, options?: { timeout?: number }): Promise<{ success: boolean; stdout: string; stderr: string }>;
  storage: { get<T>(key: string): T | undefined; set<T>(key: string, value: T): Promise<void> };
  setGutterBadge?(value: number | null): void;
  callBackendTool?(name: string, args?: Record<string, unknown>): Promise<unknown>;
}

const SEEN_KEY = 'lastSeen';
const REFRESH_MS = 2 * 60_000;

function Icon({ name }: { name: string }) {
  return <span className="material-symbols-outlined gh-icon">{name}</span>;
}

const open = (url: string) => (e: React.MouseEvent) => { e.preventDefault(); window.open(url); };

const time = (iso: string) => new Date(iso).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' });

function ago(iso: string, now = Date.now()) {
  const mins = Math.round((now - new Date(iso).getTime()) / 60_000);
  if (mins < 60) return `${Math.max(mins, 1)}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

const VERB: Record<Event['kind'], string> = { opened: 'opened', merged: 'merged', pushed: 'pushed' };
const MARK: Record<Event['kind'], string> = { opened: 'call_split', merged: 'merge', pushed: 'commit' };

export function GitHubPanel({ host }: { host: Host }) {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  // When you last opened the panel before this visit: rows after it are new.
  const [since] = useState<string | null>(() => host.storage.get<string>(SEEN_KEY) ?? null);
  const [starting, setStarting] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const run = useCallback(async (cmd: string, args: string[]) => {
    const r = await host.exec(shellLine(cmd, args), { timeout: 60_000 });
    if (!r.success) throw new Error(r.stderr.trim() || `${cmd} failed`);
    return r.stdout;
  }, [host]);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setSnap(await load(run));
      setError(null);
    } catch (e) {
      setError(e instanceof NotGitHubError ? e.message : `Couldn't reach GitHub. ${(e as Error).message}`);
    } finally {
      setLoading(false);
    }
  }, [run]);

  // Opening the panel marks everything as read.
  useEffect(() => {
    void host.storage.set(SEEN_KEY, new Date().toISOString());
    host.setGutterBadge?.(null);
    host.callBackendTool?.('github.seen').catch(() => {});
    void refresh();
    const t = setInterval(() => void refresh(), REFRESH_MS);
    return () => clearInterval(t);
  }, [host, refresh]);

  async function start(key: string, name: string, prompt: string) {
    if (!host.callBackendTool) return;
    setStarting(key);
    setNotice(null);
    try {
      const started = await host.callBackendTool('github.start_session', { name, prompt });
      if (!openSession(started)) setNotice('Session started. It is in your session list.');
    } catch (e) {
      setNotice(`Couldn't start a session. ${(e as Error).message}`);
    } finally {
      setStarting(null);
    }
  }

  if (!snap) {
    return (
      <div className="gh-root gh-centre">
        {error ? <div className="gh-error">{error}</div> : 'Loading GitHub…'}
        {error && <button className="gh-outline" onClick={() => void refresh()}>Try again</button>}
      </div>
    );
  }

  const events = timeline(snap);
  const ready = readyToPull(snap);
  const others = events.filter((e) => e.actor !== snap.me);
  const newCount = events.filter((e) => isNew(e, snap.me, since)).length;
  // Main counts as one thing to pull when the checkout is behind.
  const waiting = ready.length + (snap.behind > 0 ? 1 : 0);

  return (
    <div className="gh-root">
      <div className="gh-main">
        <div className="gh-top">
          <Icon name="folder_code" />
          <span className="gh-repo">{snap.repo}</span>
          {newCount > 0 && <span className="gh-pill gh-pill-new">{newCount} new since your last look</span>}
          <span className="gh-spacer" />
          {loading && <span className="gh-muted">Checking…</span>}
          <button className="gh-ghost" title="Refresh" onClick={() => void refresh()}><Icon name="refresh" /></button>
          <button className="gh-ghost" title="Open on GitHub" onClick={open(`https://github.com/${snap.repo}`)}><Icon name="open_in_new" /></button>
        </div>

        <div className="gh-scroll">
          {error && <div className="gh-error gh-inline">{error}</div>}
          {notice && <div className="gh-notice">{notice}</div>}

          {snap.behind > 0 && (
            <section className="gh-behind">
              <Icon name="download" />
              <div className="gh-behind-text">
                <strong>{snap.defaultBranch} has {snap.behind} commit{snap.behind === 1 ? '' : 's'} you don't have</strong>
                <span className="gh-muted">Your checkout is on {snap.currentBranch || 'a detached head'}.</span>
              </div>
              <button className="gh-primary" disabled={starting !== null}
                onClick={() => void start('main', `Pull ${snap.defaultBranch}: ${snap.repo}`, mainBrief(snap, others))}>
                {starting === 'main' ? 'Starting…' : 'Start session'}
              </button>
            </section>
          )}

          <section>
            <div className="gh-label-row">
              <h2 className="gh-label">Ready to pull <span className="gh-count">{ready.length}</span></h2>
              <span className="gh-spacer" />
              {waiting > 1 && (
                <button className="gh-primary" disabled={starting !== null}
                  onClick={() => void start('all', `Pull all: ${snap.repo}`, allBrief(snap, ready, others))}>
                  {starting === 'all' ? 'Starting…' : 'Pull all'}
                </button>
              )}
            </div>
            {ready.length === 0 && <div className="gh-empty">No open pull requests from other people.</div>}
            {ready.map((pr) => <ReadyRow key={pr.number} pr={pr} starting={starting}
              onStart={() => void start(`pr-${pr.number}`, `Pull #${pr.number}: ${pr.title}`, prBrief(snap, pr))} />)}
          </section>

          <section>
            <h2 className="gh-label">Activity</h2>
            {events.length === 0 && <div className="gh-empty">Nothing pushed yet.</div>}
            {byDay(events).map((d) => (
              <div key={d.label} className="gh-day">
                <div className="gh-day-label">{d.label}</div>
                <ol className="gh-timeline">
                  {d.events.map((e) => <EventRow key={e.id} e={e} me={snap.me} fresh={isNew(e, snap.me, since)} />)}
                </ol>
              </div>
            ))}
          </section>
        </div>
      </div>
    </div>
  );
}

function ReadyRow({ pr, starting, onStart }: { pr: Pr; starting: string | null; onStart: () => void }) {
  return (
    <div className="gh-ready">
      <div className="gh-ready-text">
        <a className="gh-title" href={pr.url} onClick={open(pr.url)}>{pr.title}</a>
        <span className="gh-muted">#{pr.number} · {pr.author} · <code>{pr.branch}</code> · {ago(pr.createdAt)}</span>
      </div>
      <button className="gh-primary" disabled={starting !== null} onClick={onStart}>
        {starting === `pr-${pr.number}` ? 'Starting…' : 'Start session'}
      </button>
    </div>
  );
}

function EventRow({ e, me, fresh }: { e: Event; me: string; fresh: boolean }) {
  const [openCommits, setOpenCommits] = useState(false);
  const mine = e.actor === me;
  return (
    <li className={`gh-event gh-event-${e.kind} ${fresh ? 'gh-fresh' : ''} ${mine ? 'gh-mine' : ''}`}>
      <span className="gh-dot"><Icon name={MARK[e.kind]} /></span>
      <div className="gh-event-body">
        <div className="gh-event-line">
          <span className="gh-actor">{mine ? 'You' : e.actor}</span>
          <span className="gh-muted">{VERB[e.kind]}{e.pr?.isDraft && e.kind === 'opened' ? ' a draft' : ''}</span>
          {e.pr && <span className="gh-muted">#{e.pr.number}</span>}
          <a className="gh-title" href={e.url} onClick={open(e.url)}>{e.title}</a>
          {fresh && <span className="gh-pill gh-pill-new">New</span>}
          <span className="gh-spacer" />
          <span className="gh-muted gh-time">{time(e.at)}</span>
        </div>
        {e.pr && e.kind !== 'pushed' && <div className="gh-muted gh-sub"><code>{e.pr.branch}</code></div>}
        {e.commits && (
          <>
            <button className="gh-link" onClick={() => setOpenCommits(!openCommits)}>
              {openCommits ? 'Hide commits' : e.commits.length === 1 ? e.commits[0].message : 'Show commits'}
            </button>
            {openCommits && (
              <ul className="gh-commits">
                {e.commits.map((c) => (
                  <li key={c.sha}>
                    <a href={c.url} onClick={open(c.url)}><code>{c.sha.slice(0, 7)}</code></a> {c.message}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </li>
  );
}
