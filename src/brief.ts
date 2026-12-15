// The first prompt of a session started from the panel.
import type { Event } from './activity';
import type { Pr, Snapshot } from './github';

export function prBrief(snap: Snapshot, pr: Pr): string {
  return [
    `${pr.author} has a pull request ready in ${snap.repo}: #${pr.number} "${pr.title}".`,
    `Branch: ${pr.branch}. ${pr.url}`,
    '',
    'Pull it in so I can see it locally. Then summarise what it changes and what I should look at before it merges.',
  ].join('\n');
}

export function mainBrief(snap: Snapshot, recent: Event[]): string {
  const lines = recent.slice(0, 15).map((e) => `- ${e.actor} ${e.kind} ${e.pr ? `#${e.pr.number} ` : ''}${e.title}`);
  return [
    `${snap.defaultBranch} in ${snap.repo} has ${snap.behind} commit${snap.behind === 1 ? '' : 's'} that my checkout (${snap.currentBranch || 'detached'}) does not have.`,
    '',
    'Recent work by other people:',
    ...lines,
    '',
    `Pull ${snap.defaultBranch} in, then summarise what changed.`,
  ].join('\n');
}

// One session for everything waiting: each ready PR, and main if it has moved.
export function allBrief(snap: Snapshot, prs: Pr[], recent: Event[]): string {
  const lines: string[] = [`Pull in everything other people have ready in ${snap.repo}.`, ''];
  if (snap.behind > 0) {
    lines.push(`${snap.defaultBranch} has ${snap.behind} commit${snap.behind === 1 ? '' : 's'} that my checkout (${snap.currentBranch || 'detached'}) does not have.`, '');
  }
  if (prs.length > 0) {
    lines.push('Pull requests ready to pull:');
    for (const pr of prs) lines.push(`- #${pr.number} "${pr.title}" by ${pr.author}, branch ${pr.branch}. ${pr.url}`);
    lines.push('');
  }
  const others = recent.slice(0, 15).map((e) => `- ${e.actor} ${e.kind} ${e.pr ? `#${e.pr.number} ` : ''}${e.title}`);
  if (others.length > 0) lines.push('Recent work by other people:', ...others, '');
  lines.push('Pull each one in, then summarise what changed and what I should look at.');
  return lines.join('\n');
}
