import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  hasOurHooks,
  HOOK_MARK,
  hookHandler,
  withOurHooks,
  withoutOurHooks,
} from './claude-hooks.js';
import { fakeIo, type FakeIo } from './cli.test-support.js';
import { runCli } from './main.js';

const made: FakeIo[] = [];
afterEach(async () => {
  await Promise.all(made.splice(0).map((io) => io.remove()));
});

function machine(settings?: string, env: Record<string, string> = {}) {
  const io = fakeIo({ env });
  made.push(io);
  const file = path.join(io.dir, '.claude', 'settings.json');
  if (settings !== undefined) io.written.set(file, settings);
  const text = () => {
    const content = io.written.get(file);
    return content === undefined ? null : Buffer.from(content).toString('utf8');
  };
  return { io, file, backup: `${file}.before-repo-pulse`, text };
}

/** Settings a user might have: a hook of their own on an event repo-pulse uses too, and other settings. */
const THEIRS = {
  model: 'opus',
  permissions: { allow: ['Bash(git status)'] },
  hooks: {
    PostToolUse: [
      { matcher: 'Edit|Write', hooks: [{ type: 'command', command: 'prettier --write' }] },
    ],
    PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: './check.sh' }] }],
  },
};
const THEIRS_TEXT = `${JSON.stringify(THEIRS, null, 4)}\n`;

describe('repo-pulse claude install-hooks', () => {
  it('creates the settings with four hooks that start the hook program without a shell', async () => {
    const { io, file, backup, text } = machine();
    expect(await runCli(['claude', 'install-hooks'], io)).toBe(0);
    const ours = {
      type: 'command',
      command: io.programs.node,
      args: [io.programs.hook, '--repo-pulse', '4242'],
      async: true,
      timeout: 1,
    };
    expect(JSON.parse(text() ?? '')).toEqual({
      hooks: {
        SessionStart: [{ hooks: [ours] }],
        Stop: [{ hooks: [ours] }],
        PostToolUse: [{ matcher: 'Bash|PowerShell', hooks: [ours] }],
        Notification: [{ hooks: [ours] }],
      },
    });
    expect(io.written.has(backup)).toBe(false);
    expect(io.lines).toEqual([
      'Claude Code now tells repo-pulse when a session starts, runs a command, waits for you or stops.',
      `Created ${file}`,
      'Sessions that are open now pick this up when they are started again.',
      'To undo this: repo-pulse claude uninstall-hooks',
    ]);
  });

  it('copies the file first, and adds its hooks after the user’s without touching them', async () => {
    const { io, file, backup, text } = machine(THEIRS_TEXT);
    expect(await runCli(['claude', 'install-hooks'], io)).toBe(0);
    expect(Buffer.from(io.written.get(backup) ?? '').toString()).toBe(THEIRS_TEXT);

    const settings = JSON.parse(text() ?? '') as Omit<typeof THEIRS, 'hooks'> & {
      hooks: Record<string, unknown[] | undefined>;
    };
    expect(settings.model).toBe('opus');
    expect(settings.permissions).toEqual(THEIRS.permissions);
    expect(settings.hooks['PreToolUse']).toEqual(THEIRS.hooks.PreToolUse);
    expect(settings.hooks['PostToolUse']?.[0]).toEqual(THEIRS.hooks.PostToolUse[0]);
    expect(settings.hooks['PostToolUse']).toHaveLength(2);
    expect(Object.keys(settings.hooks)).toEqual([
      'PostToolUse',
      'PreToolUse',
      'SessionStart',
      'Stop',
      'Notification',
    ]);
    // The file keeps its own indentation.
    expect(text()).toContain('\n    "model": "opus"');
    expect(io.lines[1]).toBe(
      `Added four hooks to ${file}, and kept the file as it was at ${backup}`,
    );
  });

  it('installed twice, changes nothing more and keeps the first copy', async () => {
    const { io, backup, text } = machine(THEIRS_TEXT);
    await runCli(['claude', 'install-hooks'], io);
    const once = text();
    expect(await runCli(['claude', 'install-hooks'], io)).toBe(0);
    expect(text()).toBe(once);
    expect(Buffer.from(io.written.get(backup) ?? '').toString()).toBe(THEIRS_TEXT);
    expect(io.lines.at(-3)).toMatch(/^Added four hooks to .*settings\.json$/);
  });

  it('writes the port repo-pulse is set to, and follows where Claude Code keeps its settings', async () => {
    const { io } = machine(undefined, {
      REPO_PULSE_PORT: '5151',
      CLAUDE_CONFIG_DIR: '~/claude-work',
    });
    const moved = path.join(io.dir, 'claude-work');
    expect(await runCli(['claude', 'install-hooks'], io)).toBe(0);
    const text = Buffer.from(io.written.get(path.join(moved, 'settings.json')) ?? '').toString();
    expect(text).toContain('"5151"');
  });

  it('leaves alone a file it cannot understand', async () => {
    for (const broken of [
      '{ "model": ',
      '[1, 2]',
      '"text"',
      '{"hooks": []}',
      '{"hooks": {"Stop": {}}}',
      '{"hooks": {"Stop": ["x"]}}',
    ]) {
      const { io, backup, text } = machine(broken);
      expect(await runCli(['claude', 'install-hooks'], io), broken).toBe(1);
      expect(text()).toBe(broken);
      expect(io.written.has(backup)).toBe(false);
      expect(io.errors.join(' ')).toContain('Nothing was changed.');
      expect(await runCli(['claude', 'uninstall-hooks'], io), broken).toBe(1);
      expect(text()).toBe(broken);
    }
  });

  it('reads a file that starts with a byte order mark', async () => {
    const { io, text } = machine(`\uFEFF${THEIRS_TEXT}`);
    expect(await runCli(['claude', 'install-hooks'], io)).toBe(0);
    expect(hasOurHooks(JSON.parse(text() ?? '{}') as Record<string, unknown>)).toBe(true);
  });

  it('says how to use it when the command is incomplete, and what is wrong with the configuration', async () => {
    const { io } = machine();
    expect(await runCli(['claude'], io)).toBe(2);
    expect(await runCli(['claude', 'hooks'], io)).toBe(2);
    expect(io.errors[0]).toContain('repo-pulse claude install-hooks');

    const bad = machine(undefined, { REPO_PULSE_PORT: 'eighty' });
    expect(await runCli(['claude', 'install-hooks'], bad.io)).toBe(2);
    expect(await runCli(['claude', 'uninstall-hooks'], bad.io)).toBe(2);
    expect(bad.io.errors[0]).toContain('REPO_PULSE_PORT');
  });
});

describe('repo-pulse claude uninstall-hooks', () => {
  it('puts the file back exactly as it was, byte for byte', async () => {
    const { io, file, backup, text } = machine(THEIRS_TEXT);
    await runCli(['claude', 'install-hooks'], io);
    expect(await runCli(['claude', 'uninstall-hooks'], io)).toBe(0);
    expect(text()).toBe(THEIRS_TEXT);
    expect(io.written.has(backup)).toBe(false);
    expect(io.lines.at(-1)).toBe(
      `Removed repo-pulse's hooks. ${file} is exactly as it was before.`,
    );
  });

  it('removes the file it created, when nothing else is in it', async () => {
    const { io, file, text } = machine();
    await runCli(['claude', 'install-hooks'], io);
    expect(await runCli(['claude', 'uninstall-hooks'], io)).toBe(0);
    expect(text()).toBeNull();
    expect(io.lines.at(-1)).toBe(
      `Removed repo-pulse's hooks, and ${file} with them: nothing else was in it.`,
    );
  });

  it('takes out only its own hooks when the file was changed since', async () => {
    const { io, file, backup, text } = machine(THEIRS_TEXT);
    await runCli(['claude', 'install-hooks'], io);
    // The user adds a setting, and a hook of their own next to repo-pulse's.
    const changed = JSON.parse(text() ?? '') as Record<string, unknown> & {
      hooks: Record<string, { hooks: unknown[] }[]>;
    };
    changed['theme'] = 'dark';
    changed.hooks['Stop']?.[0]?.hooks.push({ type: 'command', command: 'say done' });
    io.written.set(file, JSON.stringify(changed, null, 4));

    expect(await runCli(['claude', 'uninstall-hooks'], io)).toBe(0);
    expect(JSON.parse(text() ?? '')).toEqual({
      ...THEIRS,
      theme: 'dark',
      hooks: { ...THEIRS.hooks, Stop: [{ hooks: [{ type: 'command', command: 'say done' }] }] },
    });
    expect(text()).toContain('\n    "theme": "dark"');
    expect(io.written.has(backup)).toBe(false);
    expect(io.lines.at(-1)).toBe(
      `Removed repo-pulse's hooks from ${file}. Everything else in it is untouched.`,
    );
  });

  it('keeps a file it created when the user put something into it since', async () => {
    const { io, file, text } = machine();
    await runCli(['claude', 'install-hooks'], io);
    io.written.set(
      file,
      JSON.stringify({ ...(JSON.parse(text() ?? '') as object), model: 'opus' }),
    );
    expect(await runCli(['claude', 'uninstall-hooks'], io)).toBe(0);
    expect(JSON.parse(text() ?? '')).toEqual({ model: 'opus' });
  });

  it('does nothing where its hooks are not installed', async () => {
    const none = machine();
    expect(await runCli(['claude', 'uninstall-hooks'], none.io)).toBe(0);
    expect(none.io.lines).toEqual(['No hooks of repo-pulse are installed in Claude Code.']);

    const theirs = machine(THEIRS_TEXT);
    expect(await runCli(['claude', 'uninstall-hooks'], theirs.io)).toBe(0);
    expect(theirs.text()).toBe(THEIRS_TEXT);
    expect(theirs.io.lines).toEqual(['No hooks of repo-pulse are installed in Claude Code.']);
  });

  it('does not trust a copy it cannot read', async () => {
    const { io, backup, text } = machine(THEIRS_TEXT);
    await runCli(['claude', 'install-hooks'], io);
    io.written.set(backup, 'not json');
    expect(await runCli(['claude', 'uninstall-hooks'], io)).toBe(0);
    expect(JSON.parse(text() ?? '')).toEqual(THEIRS);
  });
});

describe('merging hooks', () => {
  const handler = hookHandler(
    { node: 'node', repoPulse: 'rp.js', rp: 'rp.js', hook: 'hook.js' },
    4242,
  );

  it('finds its own hooks by their mark, wherever repo-pulse was installed then', () => {
    const elsewhere = {
      type: 'command',
      command: '/old/node',
      args: ['/old/hook.js', HOOK_MARK, '4242'],
    };
    const settings = { hooks: { Stop: [{ hooks: [elsewhere] }], Custom: [] } };
    expect(hasOurHooks(settings)).toBe(true);
    expect(withoutOurHooks(settings)).toEqual({ hooks: { Custom: [] } });
    // Installing again replaces the hooks of the earlier install.
    const again = withOurHooks(settings, handler) as { hooks: Record<string, unknown[]> };
    expect(again.hooks['Stop']).toEqual([{ hooks: [handler] }]);
  });

  it('leaves groups it does not understand as they are', () => {
    const odd = { hooks: { Stop: [{ hooks: 'not a list' }, { matcher: 'x' }] } };
    expect(hasOurHooks(odd)).toBe(false);
    expect(withoutOurHooks(odd)).toEqual(odd);
    expect(hasOurHooks({})).toBe(false);
    expect(withoutOurHooks({ model: 'opus' })).toEqual({ model: 'opus' });
  });
});
