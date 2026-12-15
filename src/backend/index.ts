// Backend module, bound to one workspace. It checks GitHub every few minutes
// and sets the panel's badge, so the badge moves while the panel is closed.
// It also starts sessions, which a panel cannot do.
import { execFile } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { badgeCount, timeline } from '../activity';
import { EXTRA_PATH, load, Run } from '../github';

interface Sessions {
  create(o: { ownerKey: string; name: string; provider: string; model: string; prompt?: string }): Promise<{ sessionId: string }>;
}
export interface Services {
  workspacePath: string;
  dataDir: string;
  sessions?: Sessions;
  panels: { setGutterBadge(panelId: string, value: number | null): Promise<void> | void };
  registerMcpTools(tools: unknown[]): Promise<void>;
  log(level: string, message: string, data?: unknown): void;
}

export const PROVIDER = 'claude-code';
export const MODEL = 'claude-code:opus';
export const PANEL = 'activity';
export const EVERY_MS = 5 * 60_000;

export function nodeRun(cwd: string): Run {
  return (cmd, args) => new Promise((resolve, reject) => {
    execFile(cmd, args, { cwd, timeout: 60_000, maxBuffer: 10_000_000, env: { ...process.env, PATH: `${EXTRA_PATH}:${process.env.PATH ?? ''}` } },
      (err, stdout) => (err ? reject(err) : resolve(stdout)));
  });
}

// When the panel was last opened, per workspace.
export function seenStore(dataDir: string, workspace: string) {
  const file = join(dataDir, 'last-seen.json');
  const readAll = async () => JSON.parse(await readFile(file, 'utf8').catch(() => '{}')) as Record<string, string>;
  return {
    async get(): Promise<string | null> { return (await readAll())[workspace] ?? null; },
    async set(at: string) {
      const all = await readAll();
      all[workspace] = at;
      await mkdir(dataDir, { recursive: true });
      await writeFile(file, JSON.stringify(all));
    },
  };
}

export async function check(s: Services, run: Run, seen: ReturnType<typeof seenStore>): Promise<number> {
  const snap = await load(run);
  const n = badgeCount(timeline(snap), snap.me, await seen.get());
  await s.panels.setGutterBadge(PANEL, n > 0 ? n : null);
  return n;
}

export async function activate(ctx: { services: Services }) {
  const s = ctx.services;
  const run = nodeRun(s.workspacePath);
  const seen = seenStore(s.dataDir, s.workspacePath);
  if ((await seen.get()) === null) await seen.set(new Date().toISOString());

  const tick = () => check(s, run, seen).catch((e) => s.log('info', `[github] check skipped: ${String(e?.message ?? e)}`));
  void tick();
  const timer = setInterval(tick, EVERY_MS);
  timer.unref?.();

  await s.registerMcpTools([
    { name: 'seen', description: 'Mark the GitHub panel as read.', scope: 'global', panelOnly: true, inputSchema: { type: 'object', properties: {} } },
    {
      name: 'start_session',
      description: 'Start an agent session to pull in work from GitHub.',
      scope: 'global',
      panelOnly: true,
      inputSchema: { type: 'object', properties: { name: { type: 'string' }, prompt: { type: 'string' } }, required: ['name', 'prompt'] },
    },
  ]);

  return {
    methods: {
      async seen() {
        const previous = await seen.get();
        await seen.set(new Date().toISOString());
        await s.panels.setGutterBadge(PANEL, null);
        return { previous };
      },
      async start_session(params: { name?: string; prompt?: string }) {
        if (!s.sessions) throw new Error('Nimbalyst did not grant session access.');
        if (!params.name || !params.prompt) throw new Error('A session needs a name and a prompt.');
        const { sessionId } = await s.sessions.create({ ownerKey: 'github', name: params.name, provider: PROVIDER, model: MODEL, prompt: params.prompt });
        s.log('info', `[github] started session ${sessionId}`);
        return { sessionId };
      },
    },
  };
}
