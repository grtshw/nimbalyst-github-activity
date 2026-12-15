// Reads the open project's GitHub activity through the gh CLI and git.
// Everything takes a Run, so the panel (host.exec) and the backend module
// (child_process) share this file.

export type Run = (cmd: string, args: string[]) => Promise<string>;

// Nimbalyst is started from the Dock, so its PATH has no Homebrew.
export const EXTRA_PATH = '/opt/homebrew/bin:/usr/local/bin';

export interface Pr {
  number: number;
  title: string;
  author: string;
  branch: string;
  isDraft: boolean;
  state: 'OPEN' | 'CLOSED' | 'MERGED';
  createdAt: string;
  mergedAt: string | null;
  mergedBy: string | null;
  url: string;
  mergeCommit: string | null;
  commits: string[];
}

export interface Commit {
  sha: string;
  message: string;
  author: string;
  at: string;
  url: string;
}

export interface Snapshot {
  repo: string;
  defaultBranch: string;
  me: string;
  prs: Pr[];
  commits: Commit[];
  // Commits on the default branch that the checked-out branch does not have.
  behind: number;
  currentBranch: string;
}

export class NotGitHubError extends Error {
  constructor() {
    super('This project is not a GitHub repository.');
    this.name = 'NotGitHubError';
  }
}

interface RawPr {
  number: number;
  title: string;
  author: { login: string } | null;
  headRefName: string;
  isDraft: boolean;
  state: Pr['state'];
  createdAt: string;
  mergedAt: string | null;
  mergedBy: { login: string } | null;
  url: string;
  mergeCommit: { oid: string } | null;
  commits: { oid: string }[] | null;
}

interface RawCommit {
  sha: string;
  html_url: string;
  author: { login: string } | null;
  commit: { message: string; author: { name: string; date: string } };
}

export function parsePrs(json: string): Pr[] {
  return (JSON.parse(json) as RawPr[]).map((p) => ({
    number: p.number,
    title: p.title,
    author: p.author?.login ?? 'someone',
    branch: p.headRefName,
    isDraft: p.isDraft,
    state: p.state,
    createdAt: p.createdAt,
    mergedAt: p.mergedAt,
    mergedBy: p.mergedBy?.login ?? null,
    url: p.url,
    mergeCommit: p.mergeCommit?.oid ?? null,
    commits: (p.commits ?? []).map((c) => c.oid),
  }));
}

export function parseCommits(json: string): Commit[] {
  return (JSON.parse(json) as RawCommit[]).map((c) => ({
    sha: c.sha,
    message: c.commit.message.split('\n')[0],
    author: c.author?.login ?? c.commit.author.name,
    at: c.commit.author.date,
    url: c.html_url,
  }));
}

const PR_FIELDS = 'number,title,author,headRefName,isDraft,state,createdAt,mergedAt,mergedBy,url,mergeCommit,commits';

export async function load(run: Run): Promise<Snapshot> {
  let repoJson: string;
  try {
    repoJson = await run('gh', ['repo', 'view', '--json', 'nameWithOwner,defaultBranchRef']);
  } catch {
    throw new NotGitHubError();
  }
  const info = JSON.parse(repoJson) as { nameWithOwner: string; defaultBranchRef: { name: string } };
  const repo = info.nameWithOwner;
  const defaultBranch = info.defaultBranchRef.name;

  const [me, prs, rawCommits, currentBranch, gitName] = await Promise.all([
    run('gh', ['api', 'user', '-q', '.login']).then((s) => s.trim()),
    run('gh', ['pr', 'list', '--state', 'all', '--limit', '40', '--json', PR_FIELDS]).then(parsePrs),
    run('gh', ['api', `repos/${repo}/commits?sha=${defaultBranch}&per_page=50`]).then(parseCommits),
    run('git', ['branch', '--show-current']).then((s) => s.trim()).catch(() => ''),
    run('git', ['config', 'user.name']).then((s) => s.trim()).catch(() => ''),
    // Fetch only updates origin/*. It never touches the checkout.
    run('git', ['fetch', '--quiet', 'origin', defaultBranch]).catch(() => ''),
  ]);
  const behind = await run('git', ['rev-list', '--count', `HEAD..origin/${defaultBranch}`])
    .then((s) => Number(s.trim()) || 0)
    .catch(() => 0);

  // A commit with no linked GitHub account carries the git name. Yours is you.
  const commits = rawCommits.map((c) => (gitName && c.author === gitName ? { ...c, author: me } : c));

  return { repo, defaultBranch, me, prs, commits, behind, currentBranch };
}

// One shell-safe string, for host.exec, which takes a command line.
export function shellLine(cmd: string, args: string[]): string {
  const q = (a: string) => (/^[\w@%+=:,./-]+$/.test(a) ? a : `'${a.replace(/'/g, `'\\''`)}'`);
  return [`PATH="${EXTRA_PATH}:$PATH"`, cmd, ...args.map(q)].join(' ');
}
