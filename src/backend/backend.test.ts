import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { check, seenStore, Services } from './index';

const run = async (_cmd: string, args: string[]) => {
  const a = args.join(' ');
  if (a.startsWith('repo view')) return '{"nameWithOwner":"o/r","defaultBranchRef":{"name":"main"}}';
  if (a.startsWith('api user')) return 'sam';
  if (a.startsWith('pr list')) return JSON.stringify([
    { number: 1, title: 't', author: { login: 'alex' }, headRefName: 'b', isDraft: false, state: 'OPEN', createdAt: '2026-12-05T05:00:00Z', mergedAt: null, mergedBy: null, url: 'u', mergeCommit: null, commits: [] },
  ]);
  if (a.startsWith('api repos')) return '[]';
  return '';
};

function services(badges: (number | null)[]): Services {
  return {
    workspacePath: '/w', dataDir: '', registerMcpTools: async () => {}, log: () => {},
    panels: { setGutterBadge: (_p, v) => { badges.push(v); } },
  };
}

describe('backend', () => {
  it('remembers the last visit per workspace', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'gh-'));
    const a = seenStore(dir, '/a');
    await a.set('2026-12-05T00:00:00Z');
    expect(await a.get()).toBe('2026-12-05T00:00:00Z');
    expect(await seenStore(dir, '/b').get()).toBeNull();
  });

  it('sets the badge to the count of new work by others, and clears it at zero', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'gh-'));
    const seen = seenStore(dir, '/w');
    const badges: (number | null)[] = [];
    await seen.set('2026-12-05T00:00:00Z');
    expect(await check(services(badges), run, seen)).toBe(1);
    await seen.set('2026-12-06T00:00:00Z');
    await check(services(badges), run, seen);
    expect(badges).toEqual([1, null]);
  });
});
