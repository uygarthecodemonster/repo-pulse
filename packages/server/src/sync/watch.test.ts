import { EventEmitter } from 'node:events';
import type { watch as fsWatch } from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { TempRepos } from '../git/temp-repo.test-support.js';
import { CloneWatcher } from './watch.js';

const repos = new TempRepos();
afterAll(() => {
  repos.remove();
});
afterEach(() => {
  vi.useRealTimers();
});

/** A stand-in for the system's file watching, which the test fires by hand. */
function fakeWatch() {
  const open = new Map<string, EventEmitter & { close: () => void; options: unknown }>();
  const watch = ((folder: string, options: unknown) => {
    const watcher = Object.assign(new EventEmitter(), {
      options,
      close: () => {
        open.delete(folder);
      },
    });
    open.set(folder, watcher);
    return watcher;
  }) as unknown as typeof fsWatch;
  return {
    watch,
    open,
    change: (clone: string, file: string | null) =>
      open.get(path.join(clone, '.git'))?.emit('change', 'change', file),
  };
}

describe('CloneWatcher', () => {
  it('tells when git changes a clone, once the changes have settled', () => {
    vi.useFakeTimers();
    const clone = repos.init('settle');
    const fake = fakeWatch();
    const onChange = vi.fn();
    const watcher = new CloneWatcher({ onChange, watch: fake.watch });
    watcher.update([clone]);
    expect(watcher.watched).toEqual([clone]);

    // One commit touches several files in a row.
    fake.change(clone, 'index');
    vi.advanceTimersByTime(300);
    fake.change(clone, 'COMMIT_EDITMSG');
    fake.change(clone, path.join('refs', 'heads', 'main'));
    vi.advanceTimersByTime(399);
    expect(onChange).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onChange).toHaveBeenCalledOnce();
    watcher.close();
  });

  it('ignores what git writes while it works and where it keeps file contents', () => {
    vi.useFakeTimers();
    const clone = repos.init('noise');
    const fake = fakeWatch();
    const onChange = vi.fn();
    const watcher = new CloneWatcher({ onChange, watch: fake.watch });
    watcher.update([clone]);

    fake.change(clone, 'index.lock');
    fake.change(clone, 'objects');
    fake.change(clone, 'objects\\ab\\cdef');
    fake.change(clone, 'objects/pack/pack-1.pack');
    fake.change(clone, path.join('refs', 'heads', 'main.lock'));
    vi.advanceTimersByTime(10_000);
    expect(onChange).not.toHaveBeenCalled();

    // A system that does not say which file changed is believed.
    fake.change(clone, null);
    vi.advanceTimersByTime(400);
    expect(onChange).toHaveBeenCalledOnce();
    watcher.close();
  });

  it('does not call more often than every few seconds, however busy a repository is', () => {
    vi.useFakeTimers();
    const clone = repos.init('busy');
    const fake = fakeWatch();
    const onChange = vi.fn();
    const watcher = new CloneWatcher({ onChange, watch: fake.watch });
    watcher.update([clone]);

    fake.change(clone, 'index');
    vi.advanceTimersByTime(400);
    expect(onChange).toHaveBeenCalledTimes(1);

    fake.change(clone, 'index');
    vi.advanceTimersByTime(4999);
    expect(onChange).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(onChange).toHaveBeenCalledTimes(2);
    watcher.close();
  });

  it('follows the list of clones as it changes', () => {
    const [a, b, c] = [repos.init('list-a'), repos.init('list-b'), repos.init('list-c')];
    const fake = fakeWatch();
    const watcher = new CloneWatcher({ onChange: vi.fn(), watch: fake.watch });

    watcher.update([a, b]);
    watcher.update([b, c]);
    expect(watcher.watched).toEqual([b, c]);
    expect([...fake.open.keys()]).toEqual([path.join(b, '.git'), path.join(c, '.git')]);

    watcher.close();
    expect(watcher.watched).toEqual([]);
    expect(fake.open.size).toBe(0);
  });

  it('watches everything below .git where that costs one handle, and only its top elsewhere', () => {
    const clone = repos.init('depth');
    for (const [platform, recursive] of [
      ['win32', true],
      ['darwin', true],
      ['linux', false],
    ] as const) {
      const fake = fakeWatch();
      const watcher = new CloneWatcher({ onChange: vi.fn(), watch: fake.watch, platform });
      watcher.update([clone]);
      expect(fake.open.get(path.join(clone, '.git'))?.options).toEqual({
        recursive,
        persistent: false,
      });
      watcher.close();
    }
  });

  it('watches no more clones than it is allowed to', () => {
    const clones = [repos.init('max-a'), repos.init('max-b'), repos.init('max-c')];
    const fake = fakeWatch();
    const watcher = new CloneWatcher({ onChange: vi.fn(), watch: fake.watch, max: 2 });
    watcher.update(clones);
    expect(watcher.watched).toEqual(clones.slice(0, 2));
    watcher.close();
  });

  it('leaves to the scan what cannot be watched', () => {
    const clone = repos.init('unwatchable');
    const worktree = path.join(repos.root, 'worktree');
    repos.write(worktree, '.git', 'gitdir: elsewhere\n');
    const refusing = (() => {
      throw new Error('ENOSPC: no more handles');
    }) as unknown as typeof fsWatch;

    const watcher = new CloneWatcher({ onChange: vi.fn(), watch: refusing });
    expect(() => {
      watcher.update([clone, worktree, path.join(repos.root, 'gone')]);
    }).not.toThrow();
    expect(watcher.watched).toEqual([]);
  });

  it('lets go of a clone whose watching fails later', () => {
    const clone = repos.init('fails-later');
    const fake = fakeWatch();
    const watcher = new CloneWatcher({ onChange: vi.fn(), watch: fake.watch });
    watcher.update([clone]);
    fake.open.get(path.join(clone, '.git'))?.emit('error', new Error('EPERM'));
    expect(watcher.watched).toEqual([]);
    expect(fake.open.size).toBe(0);
  });

  it('hears a real commit', async () => {
    const clone = repos.init('real');
    const heard = new Promise<void>((resolve) => {
      const watcher = new CloneWatcher({
        onChange: () => {
          watcher.close();
          resolve();
        },
        settleMs: 50,
      });
      watcher.update([clone]);
    });
    // The system needs a moment before it reports changes for a new watch.
    await new Promise((resolve) => setTimeout(resolve, 200));
    repos.commit(clone, 'notes.md', 'one\n', 'Add notes');
    await heard;
  });
});
