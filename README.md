# GitHub activity for Nimbalyst

A [Nimbalyst](https://nimbalyst.com) panel that shows what other people have pushed to the project you have open, so you notice your teammates' work without checking GitHub.

## What it does

- The badge on its icon counts what other people did since you last opened the panel: PRs opened, PRs merged, and commits pushed straight to main. Your own work and bots never count. Opening the panel clears it.
- "main has N commits you don't have" when your checkout is behind. Start session opens an agent session that pulls main in and summarises what changed.
- Ready to pull: open PRs from other people, not drafts. Start session opens an agent session that checks the PR out and summarises it. When two or more things are waiting, Pull all starts one session for all of them.
- Activity: a timeline by day of PRs opened, PRs merged, and direct pushes. Rows since your last visit are marked New. Click a row to open it on GitHub.

## Install

You need Node.js and the GitHub CLI (`gh`), signed in once with `gh auth login`. There is no key to paste.

```sh
git clone https://github.com/grtshw/nimbalyst-github-activity.git
cd nimbalyst-github-activity
./install.sh
```

Then:

1. Quit Nimbalyst with Cmd+Q and reopen it. It only loads extensions when it starts.
2. Click the GitHub logo in the left strip. If it isn't there, right-click the strip, choose Customize gutter, and turn on GitHub activity.
3. The first time it opens, Nimbalyst asks to allow the panel's background module. Allow it. It checks GitHub every 5 minutes so the badge updates while the panel is closed, and it starts sessions.

To update: `git pull`, run `./install.sh` again, then quit and reopen Nimbalyst.

## Files

- `src/github.ts`: reading GitHub through `gh` and git.
- `src/activity.ts`: the timeline, the ready list, and the badge count.
- `src/ui/`: the panel.
- `src/backend/`: the 5-minute check and starting sessions.

Tests: `npm test`.

## Licence

MIT
