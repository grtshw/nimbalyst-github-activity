// Turns a Snapshot into the timeline, the ready-to-pull list and the badge count.
import type { Commit, Pr, Snapshot } from './github';

export type EventKind = 'opened' | 'merged' | 'pushed';

export interface Event {
  id: string;
  kind: EventKind;
  actor: string;
  at: string;
  title: string;
  url: string;
  pr?: Pr;
  commits?: Commit[];
}

// Commits on the default branch that did not arrive through a pull request.
function directPushes(snap: Snapshot): Commit[] {
  const viaPr = new Set<string>();
  for (const pr of snap.prs) {
    if (pr.mergeCommit) viaPr.add(pr.mergeCommit);
    for (const sha of pr.commits) viaPr.add(sha);
  }
  return snap.commits.filter((c) => !viaPr.has(c.sha));
}

const day = (iso: string) => iso.slice(0, 10);

// Back-to-back direct pushes by one person on one day read as one push.
function groupPushes(commits: Commit[], branch: string): Event[] {
  const out: Event[] = [];
  for (const c of commits) {
    const last = out[out.length - 1];
    if (last && last.actor === c.author && day(last.at) === day(c.at)) {
      last.commits!.push(c);
      last.title = `${last.commits!.length} commits to ${branch}`;
      continue;
    }
    out.push({ id: `push-${c.sha}`, kind: 'pushed', actor: c.author, at: c.at, title: `1 commit to ${branch}`, url: c.url, commits: [c] });
  }
  return out;
}

export function timeline(snap: Snapshot): Event[] {
  const events: Event[] = [];
  for (const pr of snap.prs) {
    events.push({ id: `open-${pr.number}`, kind: 'opened', actor: pr.author, at: pr.createdAt, title: pr.title, url: pr.url, pr });
    if (pr.mergedAt) {
      events.push({ id: `merge-${pr.number}`, kind: 'merged', actor: pr.mergedBy ?? pr.author, at: pr.mergedAt, title: pr.title, url: pr.url, pr });
    }
  }
  const pushes = directPushes(snap).sort((a, b) => b.at.localeCompare(a.at));
  events.push(...groupPushes(pushes, snap.defaultBranch));
  return events.sort((a, b) => b.at.localeCompare(a.at));
}

// Dependabot and other apps are not people pushing work.
export const isBot = (login: string) => login.startsWith('app/') || login.endsWith('[bot]');

export function readyToPull(snap: Snapshot): Pr[] {
  return snap.prs.filter((p) => p.state === 'OPEN' && !p.isDraft && p.author !== snap.me && !isBot(p.author));
}

export const isNew = (e: Event, me: string, lastSeen: string | null) =>
  e.actor !== me && !isBot(e.actor) && lastSeen !== null && e.at > lastSeen;

export function badgeCount(events: Event[], me: string, lastSeen: string | null): number {
  return events.filter((e) => isNew(e, me, lastSeen)).length;
}

export interface Day {
  label: string;
  events: Event[];
}

export function byDay(events: Event[], now = new Date()): Day[] {
  const days: Day[] = [];
  const key = (d: Date) => d.toLocaleDateString('en-AU');
  const today = key(now);
  const yesterday = key(new Date(now.getTime() - 86_400_000));
  for (const e of events) {
    const d = new Date(e.at);
    const k = key(d);
    const label = k === today ? 'Today' : k === yesterday ? 'Yesterday'
      : d.toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' });
    const last = days[days.length - 1];
    if (last && last.label === label) last.events.push(e);
    else days.push({ label, events: [e] });
  }
  return days;
}
