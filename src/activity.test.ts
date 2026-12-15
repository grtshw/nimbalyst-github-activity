import { describe, expect, it } from 'vitest';
import { badgeCount, byDay, readyToPull, timeline } from './activity';
import type { Commit, Pr, Snapshot } from './github';
import { load, parseCommits, parsePrs, shellLine } from './github';
import { allBrief, mainBrief, prBrief } from './brief';

const pr = (o: Partial<Pr>): Pr => ({
  number: 1, title: 'A change', author: 'alex', branch: 'b', isDraft: false, state: 'OPEN',
  createdAt: '2026-12-05T01:00:00Z', mergedAt: null, mergedBy: null, url: 'u', mergeCommit: null, commits: [], ...o,
});
const commit = (sha: string, author: string, at: string): Commit => ({ sha, message: `m ${sha}`, author, at, url: `c/${sha}` });
const snap = (o: Partial<Snapshot>): Snapshot => ({
  repo: 'o/r', defaultBranch: 'main', me: 'sam', prs: [], commits: [], behind: 0, currentBranch: 'main', ...o,
});

describe('timeline', () => {
  it('shows a PR opening and its merge, newest first', () => {
    const s = snap({ prs: [pr({ state: 'MERGED', mergedAt: '2026-12-05T02:00:00Z', mergedBy: 'alex', mergeCommit: 'x', commits: ['a'] })] });
    expect(timeline(s).map((e) => e.kind)).toEqual(['merged', 'opened']);
  });

  it('leaves out commits that came through a PR', () => {
    const s = snap({
      prs: [pr({ state: 'MERGED', mergedAt: '2026-12-05T02:00:00Z', mergeCommit: 'm', commits: ['a'] })],
      commits: [commit('m', 'alex', '2026-12-05T02:00:00Z'), commit('a', 'alex', '2026-12-05T01:30:00Z'), commit('d', 'alex', '2026-12-05T03:00:00Z')],
    });
    const pushes = timeline(s).filter((e) => e.kind === 'pushed');
    expect(pushes).toHaveLength(1);
    expect(pushes[0].commits!.map((c) => c.sha)).toEqual(['d']);
  });

  it('groups back-to-back direct pushes by one person on one day', () => {
    const s = snap({ commits: [commit('3', 'alex', '2026-12-05T03:00:00Z'), commit('2', 'alex', '2026-12-05T02:00:00Z'), commit('1', 'sam', '2026-12-05T01:00:00Z')] });
    const pushes = timeline(s);
    expect(pushes.map((e) => [e.actor, e.title])).toEqual([['alex', '2 commits to main'], ['sam', '1 commit to main']]);
  });

  it('credits a merge to whoever merged it', () => {
    const s = snap({ prs: [pr({ author: 'alex', state: 'MERGED', mergedAt: '2026-12-05T02:00:00Z', mergedBy: 'sam' })] });
    expect(timeline(s).find((e) => e.kind === 'merged')!.actor).toBe('sam');
  });
});

describe('readyToPull', () => {
  it('lists open, non-draft PRs by other people', () => {
    const s = snap({ prs: [pr({ number: 1 }), pr({ number: 2, isDraft: true }), pr({ number: 3, author: 'sam' }), pr({ number: 4, state: 'MERGED' }), pr({ number: 5, author: 'app/dependabot' })] });
    expect(readyToPull(s).map((p) => p.number)).toEqual([1]);
  });
});

describe('badgeCount', () => {
  const s = snap({
    prs: [pr({ number: 1, createdAt: '2026-12-05T05:00:00Z' }), pr({ number: 2, author: 'sam', createdAt: '2026-12-05T06:00:00Z' })],
    commits: [commit('d', 'alex', '2026-12-04T01:00:00Z')],
  });
  const events = timeline(s);

  it('counts other people\'s events since the last visit', () => {
    expect(badgeCount(events, 'sam', '2026-12-05T00:00:00Z')).toBe(1);
  });
  it('never counts bots', () => {
    const bot = timeline(snap({ prs: [pr({ author: 'dependabot[bot]', createdAt: '2026-12-05T05:00:00Z' })] }));
    expect(badgeCount(bot, 'sam', '2026-12-05T00:00:00Z')).toBe(0);
  });
  it('counts nothing before a first visit', () => {
    expect(badgeCount(events, 'sam', null)).toBe(0);
  });
  it('never counts my own work', () => {
    expect(badgeCount(events, 'sam', '2026-01-01T00:00:00Z')).toBe(2);
  });
});

describe('byDay', () => {
  it('labels today and yesterday', () => {
    const now = new Date('2026-12-05T12:00:00');
    const days = byDay(timeline(snap({ commits: [commit('b', 'e', new Date('2026-12-05T09:00:00').toISOString()), commit('a', 'g', new Date('2026-12-04T09:00:00').toISOString())] })), now);
    expect(days.map((d) => d.label)).toEqual(['Today', 'Yesterday']);
  });
});

describe('parsing gh output', () => {
  it('reads a PR list', () => {
    const [p] = parsePrs(JSON.stringify([{ number: 7, title: 't', author: { login: 'alex' }, headRefName: 'b', isDraft: false, state: 'MERGED', createdAt: 'c', mergedAt: 'm', mergedBy: { login: 'alex' }, url: 'u', mergeCommit: { oid: 'x' }, commits: [{ oid: 'a' }] }]));
    expect(p).toMatchObject({ number: 7, author: 'alex', mergedBy: 'alex', mergeCommit: 'x', commits: ['a'] });
  });
  it('reads commits, first line only, falling back to the git name', () => {
    const [c] = parseCommits(JSON.stringify([{ sha: 's', html_url: 'h', author: null, commit: { message: 'one\n\ntwo', author: { name: 'Alex', date: 'd' } } }]));
    expect(c).toEqual({ sha: 's', message: 'one', author: 'Alex', at: 'd', url: 'h' });
  });
});

describe('load', () => {
  it('reports a folder that is not on GitHub', async () => {
    await expect(load(async () => { throw new Error('no'); })).rejects.toThrow('not a GitHub repository');
  });
  it('builds a snapshot from gh and git', async () => {
    const run = async (cmd: string, args: string[]) => {
      const a = args.join(' ');
      if (a.startsWith('repo view')) return '{"nameWithOwner":"o/r","defaultBranchRef":{"name":"main"}}';
      if (a.startsWith('api user')) return 'sam\n';
      if (a.startsWith('pr list')) return '[]';
      if (a.startsWith('api repos/o/r/commits?sha=main')) return JSON.stringify([{ sha: 's', html_url: 'h', author: null, commit: { message: 'm', author: { name: 'GS', date: 'd' } } }]);
      if (a.startsWith('config user.name')) return 'GS\n';
      if (a.startsWith('branch')) return 'feature\n';
      if (a.startsWith('rev-list')) return '6\n';
      return '';
    };
    const s = await load(run);
    expect(s).toMatchObject({ repo: 'o/r', me: 'sam', behind: 6, currentBranch: 'feature' });
    expect(s.commits[0].author).toBe('sam');
  });
});

describe('shellLine', () => {
  it('quotes what needs it and adds Homebrew to PATH', () => {
    expect(shellLine('gh', ['api', 'repos/o/r/commits?sha=main', "it's"])).toBe(
      `PATH="/opt/homebrew/bin:/usr/local/bin:$PATH" gh api 'repos/o/r/commits?sha=main' 'it'\\''s'`,
    );
  });
});

describe('briefs', () => {
  it('names the PR and branch', () => {
    expect(prBrief(snap({}), pr({ number: 9, title: 'Fix', branch: 'fix/x' }))).toContain('#9 "Fix"');
  });
  it('says how far behind the checkout is', () => {
    expect(mainBrief(snap({ behind: 1, currentBranch: 'feat' }), [])).toContain('has 1 commit that my checkout (feat)');
  });
  it('lists every ready PR and main in one session', () => {
    const b = allBrief(snap({ behind: 3, currentBranch: 'main' }), [pr({ number: 1, title: 'One' }), pr({ number: 2, title: 'Two' })], []);
    expect(b).toContain('main has 3 commits');
    expect(b).toContain('#1 "One"');
    expect(b).toContain('#2 "Two"');
  });
});
