import type { NeedItem } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import {
  agent,
  clone,
  cloneFindings,
  daysAgo,
  finding,
  issue,
  NOW,
  pr,
  repo,
  run,
  VIEWER,
} from './data.test-support.js';
import {
  buildNeeds,
  cloneRepoId,
  editorLink,
  failingWorkflows,
  rankNeeds,
  type NeedsInput,
} from './needs.js';

const needs = (input: Partial<NeedsInput>) =>
  buildNeeds({
    viewer: VIEWER,
    pullRequests: [],
    issues: [],
    clones: [],
    repos: [],
    runs: [],
    now: NOW,
    ...input,
  });
const only = (input: Partial<NeedsInput>): NeedItem => {
  const [first, ...rest] = needs(input);
  if (first === undefined || rest.length > 0) throw new Error('expected exactly one need');
  return first;
};
const comment = (author: string, typename = 'User') => ({
  totalCount: 3,
  nodes: [
    {
      author: { login: author, __typename: typename },
      createdAt: daysAgo(2),
      url: 'https://github.com/tidewater/harbor-web/pull/482#issuecomment-7',
      bodyText: 'Should this also cover refunds?',
    },
  ],
});
const url = 'https://github.com/tidewater/harbor-web/pull/482';

describe('a secret in uncommitted work', () => {
  const checkedAt = new Date(NOW.getTime() - 2 * 60_000).toISOString();

  it('needs the user now, and leads to the line it is on', () => {
    expect(only({ findings: [cloneFindings()] })).toEqual({
      id: 'secret:C:\\code\\atlas-cli',
      kind: 'secret',
      urgency: 'now',
      repo: 'rowan-vale/atlas-cli',
      title: 'Secret in config/deploy.env',
      evidence:
        'AWS access key ID detected in config/deploy.env, line 3. Found by preflight in changes that are not committed yet.',
      risk: 'Once it is committed and pushed it cannot be taken back. Remove it, and rotate it if it is real.',
      since: checkedAt,
      primary: {
        label: 'Open in editor',
        method: 'editor',
        target: 'vscode://file/C:/code/atlas-cli/config/deploy.env:3',
      },
      more: [{ label: 'Copy preflight command', method: 'copy', target: 'preflight check --all' }],
    });
  });

  it('is one item for a clone, however many secrets it holds', () => {
    const need = only({
      findings: [
        cloneFindings([
          finding(),
          finding({ rule: 'PF002', name: 'secret-assignment', path: 'src/db.py', line: null }),
          finding({ path: 'src/db.py', line: 40 }),
        ]),
      ],
    });
    expect(need.title).toBe('3 secrets in uncommitted work');
    expect(need.evidence).toBe(
      'AWS access key ID detected in config/deploy.env, line 3, and 2 more in 2 files. Found by preflight in changes that are not committed yet.',
    );
    expect(need.primary.target).toBe('vscode://file/C:/code/atlas-cli/config/deploy.env:3');
  });

  it('names a file without a line when preflight gave none', () => {
    const need = only({ findings: [cloneFindings([finding({ line: null })])] });
    expect(need.evidence).toContain('detected in config/deploy.env. Found');
    expect(need.primary.target).toBe('vscode://file/C:/code/atlas-cli/config/deploy.env');
  });

  it('is only about secrets: other findings are on the repository’s page', () => {
    expect(
      needs({
        findings: [
          cloneFindings([
            finding({ rule: 'PF004', name: 'debugger-statement', secret: false }),
            finding({ rule: 'PF003', name: 'secret-entropy', severity: 'warning', secret: false }),
          ]),
          cloneFindings([], { clone: '/code/other' }),
        ],
      }),
    ).toEqual([]);
  });

  it('comes before everything, an agent that waits included', () => {
    const ranked = needs({
      findings: [cloneFindings()],
      agents: [agent({ state: 'waiting', waitingSince: daysAgo(1) })],
      clones: [clone({ conflicted: 2 })],
    });
    expect(ranked.map((need) => need.kind).slice(0, 2)).toEqual(['secret', 'agent-waiting']);
    expect(ranked.length).toBeGreaterThan(2);
  });
});

describe('an agent waiting for the user', () => {
  const since = new Date(NOW.getTime() - 4 * 60_000).toISOString();

  it('needs the user now, and leads to where the session runs', () => {
    expect(only({ agents: [agent({ state: 'waiting', waitingSince: since })] })).toEqual({
      id: 'agent-waiting:session-1',
      kind: 'agent-waiting',
      urgency: 'now',
      repo: 'rowan-vale/atlas-cli',
      title: 'Agent waiting in atlas-cli',
      evidence:
        'A Claude Code session on feature/search stopped to ask for a permission or an answer.',
      risk: 'It does nothing until you answer.',
      since,
      primary: {
        label: 'Open in editor',
        method: 'editor',
        target: 'vscode://file/C:/code/atlas-cli',
      },
      more: [{ label: 'Copy resume command', method: 'copy', target: 'claude --resume session-1' }],
    });
  });

  it('is filed under its folder when it is in no known clone, and shows its title when titles are on', () => {
    const need = only({
      agents: [
        agent({
          state: 'waiting',
          waitingSince: since,
          repo: null,
          name: 'scratch',
          folder: '/tmp/scratch',
          branch: null,
          title: 'Tidy the notes',
        }),
      ],
    });
    expect(need).toMatchObject({
      repo: 'local:/tmp/scratch',
      title: 'Tidy the notes',
      evidence: 'A Claude Code session stopped to ask for a permission or an answer.',
    });
    const nowhere = only({
      agents: [agent({ state: 'waiting', waitingSince: since, folder: '', editor: null })],
    });
    expect(nowhere.primary).toEqual({
      label: 'Copy resume command',
      method: 'copy',
      target: 'claude --resume session-1',
    });
    expect(nowhere.more).toEqual([]);
  });

  it('leads a team’s session that waits on its own to its mission, when there is a Conductor to link to', () => {
    const mission = { id: 'm-1', agent: null, parent: null, name: 'helper', depth: null };
    const page = 'http://127.0.0.1:3000/missions/m-1';
    const marked = agent({ state: 'waiting', waitingSince: since, mission });
    expect(only({ agents: [marked], missionLinks: new Map([['m-1', page]]) }).more).toEqual([
      { label: 'Copy resume command', method: 'copy', target: 'claude --resume session-1' },
      { label: 'Open mission', method: 'link', target: page },
    ]);
    // With no Conductor configured there is no page for it, and the user's own session has no mission.
    expect(only({ agents: [marked], missionLinks: new Map() }).more).toEqual([
      { label: 'Copy resume command', method: 'copy', target: 'claude --resume session-1' },
    ]);
    const own = agent({ state: 'waiting', waitingSince: since });
    expect(only({ agents: [own], missionLinks: new Map([['m-1', page]]) }).more).toHaveLength(1);
  });

  it('is not a need while the agent works, is done, or went quiet', () => {
    expect(
      needs({
        agents: [
          agent({ state: 'working' }),
          agent({ state: 'done' }),
          agent({ state: 'unknown' }),
          agent({ state: 'failed' }),
          agent({ state: 'waiting', waitingSince: null }),
        ],
      }),
    ).toEqual([]);
  });

  it('comes before everything else that needs the user now', () => {
    const ranked = needs({
      agents: [agent({ state: 'waiting', waitingSince: since })],
      pullRequests: [pr({ mergeable: 'CONFLICTING' })],
    });
    expect(ranked[0]?.kind).toBe('agent-waiting');
    expect(ranked.length).toBeGreaterThan(1);
  });
});

describe('a review requested from the user', () => {
  const requested = (days: number) =>
    pr(
      {
        timelineItems: {
          nodes: [
            { createdAt: daysAgo(9), requestedReviewer: { login: 'yuki-tan' } },
            { createdAt: daysAgo(days), requestedReviewer: { login: 'Rowan-Vale' } },
          ],
        },
      },
      { reviewRequested: true },
    );

  it('needs the user soon, with the facts and the way to the changes', () => {
    expect(only({ pullRequests: [requested(1)] })).toEqual({
      id: 'review-requested:PR_kwDOexample482',
      kind: 'review-requested',
      urgency: 'soon',
      repo: 'tidewater/harbor-web',
      title: 'Migrate checkout form to server actions',
      evidence: 'imani-o asked for your review. 214 added, 96 removed in 9 files. Checks passing.',
      risk: 'imani-o cannot merge without it.',
      since: daysAgo(1),
      primary: { label: 'Review changes', method: 'link', target: `${url}/files` },
      more: [{ label: 'Open pull request', method: 'link', target: url }],
    });
  });

  it('cannot wait once the author has waited three days', () => {
    expect(only({ pullRequests: [requested(2.9)] }).urgency).toBe('soon');
    expect(only({ pullRequests: [requested(3)] }).urgency).toBe('now');
  });

  it('falls back to the newest request, then to the last update, for when it began', () => {
    const team = pr(
      {
        timelineItems: {
          nodes: [{ createdAt: daysAgo(4), requestedReviewer: { name: 'platform' } }],
        },
      },
      { reviewRequested: true },
    );
    expect(only({ pullRequests: [team] }).since).toBe(daysAgo(4));
    expect(
      only({ pullRequests: [pr({ updatedAt: daysAgo(5) }, { reviewRequested: true })] }).since,
    ).toBe(daysAgo(5));
  });

  it('is not about the user’s own checks or comments', () => {
    const other = pr(
      { mergeable: 'CONFLICTING', comments: comment('kasper-lund') },
      { reviewRequested: true },
    );
    expect(needs({ pullRequests: [other] }).map((need) => need.kind)).toEqual(['review-requested']);
  });
});

describe('the user’s own pull request', () => {
  it('needs nothing when it is in good shape, merged, or still a draft', () => {
    expect(needs({ pullRequests: [pr()] })).toEqual([]);
    expect(
      needs({
        pullRequests: [pr({ state: 'MERGED', mergedAt: daysAgo(1), mergeable: 'CONFLICTING' })],
      }),
    ).toEqual([]);
    const draft = pr({
      isDraft: true,
      mergeable: 'CONFLICTING',
      commits: { nodes: [{ commit: { statusCheckRollup: { state: 'FAILURE' } } }] },
    });
    expect(needs({ pullRequests: [draft] })).toEqual([]);
  });

  it('needs the user when its checks fail, and links to the failing run when it is known', () => {
    const failing = pr({
      commits: { nodes: [{ commit: { statusCheckRollup: { state: 'FAILURE' } } }] },
    });
    expect(only({ pullRequests: [failing] })).toMatchObject({
      kind: 'checks-failing',
      urgency: 'soon',
      evidence: 'Checks are failing on feat/server-actions.',
      since: daysAgo(1),
      primary: { label: 'Open failing checks', target: `${url}/checks` },
    });

    const failed = run(
      {
        id: 7,
        head_branch: 'feat/server-actions',
        conclusion: 'failure',
        run_started_at: daysAgo(0.5),
      },
      'tidewater/harbor-web',
    );
    const elsewhere = run(
      { id: 8, head_branch: 'feat/server-actions', conclusion: 'failure' },
      'other/repo',
    );
    expect(only({ pullRequests: [failing], runs: [elsewhere, failed] })).toMatchObject({
      evidence: 'CI failed on feat/server-actions.',
      since: daysAgo(0.5),
      primary: { label: 'Open failing run', target: failed.url },
    });
  });

  it('needs the user when it conflicts, with the command that starts the merge', () => {
    expect(only({ pullRequests: [pr({ mergeable: 'CONFLICTING' })] })).toMatchObject({
      kind: 'conflict',
      evidence: 'Conflicts with main.',
      primary: { label: 'Open conflicts', target: `${url}/conflicts` },
      more: [
        {
          label: 'Copy merge command',
          method: 'copy',
          target: 'git fetch origin && git merge origin/main',
        },
        { label: 'Open pull request' },
      ],
    });
  });

  it('needs the user when changes were requested, and that covers the comments', () => {
    const reviews = {
      nodes: [
        { author: { login: 'yuki-tan' }, state: 'CHANGES_REQUESTED', submittedAt: daysAgo(2) },
        { author: { login: 'dev-priya' }, state: 'APPROVED', submittedAt: daysAgo(3) },
      ],
    };
    const blocked = pr({
      reviewDecision: 'CHANGES_REQUESTED',
      latestReviews: reviews,
      comments: comment('yuki-tan'),
    });
    expect(only({ pullRequests: [blocked] })).toMatchObject({
      kind: 'changes-requested',
      evidence: 'yuki-tan requested changes.',
      since: daysAgo(2),
      primary: { label: 'Open review' },
    });
    const unnamed = pr({ reviewDecision: 'CHANGES_REQUESTED', updatedAt: daysAgo(4) });
    expect(only({ pullRequests: [unnamed] })).toMatchObject({
      evidence: 'A reviewer requested changes.',
      since: daysAgo(4),
    });
  });

  it('needs the user when someone else had the last word', () => {
    expect(only({ pullRequests: [pr({ comments: comment('kasper-lund') })] })).toMatchObject({
      kind: 'unanswered-comment',
      urgency: 'soon',
      evidence: 'kasper-lund commented: Should this also cover refunds?',
      since: daysAgo(2),
      primary: { label: 'Open comment', target: `${url}#issuecomment-7` },
    });
  });

  it('does not count the user’s own comment, or a bot’s', () => {
    expect(needs({ pullRequests: [pr({ comments: comment('ROWAN-VALE') })] })).toEqual([]);
    expect(needs({ pullRequests: [pr({ comments: comment('deploy-preview', 'Bot') })] })).toEqual(
      [],
    );
  });

  it('needs the user while review threads are open', () => {
    const threads = pr({
      reviewThreads: { nodes: [{ isResolved: false }] },
      comments: comment(VIEWER),
    });
    expect(only({ pullRequests: [threads] })).toMatchObject({
      kind: 'unanswered-comment',
      evidence: '1 review thread still open.',
      primary: { label: 'Open review threads' },
    });
  });

  it('is stale after two quiet weeks, but only when nothing else is wrong with it', () => {
    expect(needs({ pullRequests: [pr({ updatedAt: daysAgo(13.9) })] })).toEqual([]);
    expect(only({ pullRequests: [pr({ updatedAt: daysAgo(14) })] })).toMatchObject({
      kind: 'stale-pr',
      urgency: 'later',
      evidence: 'No activity for more than 14 days.',
      more: [],
    });
    const both = pr({ updatedAt: daysAgo(30), mergeable: 'CONFLICTING' });
    expect(needs({ pullRequests: [both] }).map((need) => need.kind)).toEqual(['conflict']);
  });

  it('can need the user for several reasons at once', () => {
    const bad = pr({
      mergeable: 'CONFLICTING',
      comments: comment('kasper-lund'),
      commits: { nodes: [{ commit: { statusCheckRollup: { state: 'ERROR' } } }] },
    });
    expect(needs({ pullRequests: [bad] }).map((need) => need.kind)).toEqual([
      'checks-failing',
      'conflict',
      'unanswered-comment',
    ]);
  });
});

describe('an issue', () => {
  it('needs the user when someone else had the last word on their issue', () => {
    const asked = issue({ comments: comment('leo-marchetti') });
    expect(only({ issues: [asked] })).toMatchObject({
      id: 'unanswered-comment:I_kwDOexample57',
      kind: 'unanswered-comment',
      urgency: 'later',
      title: 'Support config profiles per workspace',
      more: [{ label: 'Open issue' }],
    });
    expect(
      only({ issues: [issue({ comments: comment('leo-marchetti') }, { assigned: true })] }).kind,
    ).toBe('unanswered-comment');
  });

  it('needs nothing otherwise', () => {
    const cases = [
      issue(),
      issue({ comments: comment(VIEWER) }),
      issue({ comments: comment('stale-bot', 'Bot') }),
      issue({ comments: comment('leo-marchetti'), state: 'CLOSED', closedAt: daysAgo(1) }),
      issue({ comments: comment('leo-marchetti') }, { mentioned: true }),
    ];
    expect(needs({ issues: cases })).toEqual([]);
  });
});

describe('a local clone', () => {
  it('needs nothing while its work is fresh', () => {
    const working = clone({
      changed: 3,
      untracked: 1,
      dirtySince: daysAgo(2.9),
      ahead: 2,
      unpushedSince: daysAgo(0.9),
    });
    expect(needs({ clones: [working, clone()] })).toEqual([]);
  });

  it('needs the user when commits have been only on this machine for a day', () => {
    const ahead = clone({
      ahead: 7,
      unpushedSince: daysAgo(1),
      branch: 'feat/csv-import',
      upstream: 'origin/feat/csv-import',
    });
    expect(only({ clones: [ahead] })).toEqual({
      id: 'unpushed:C:\\code\\atlas-cli',
      kind: 'unpushed',
      urgency: 'later',
      repo: 'rowan-vale/atlas-cli',
      title: '7 unpushed commits on feat/csv-import',
      evidence: 'Only on this machine.',
      risk: 'A failed disk would take this work with it.',
      since: daysAgo(1),
      primary: {
        label: 'Copy push command',
        method: 'copy',
        target: 'git -C "C:\\code\\atlas-cli" push',
      },
      more: [
        { label: 'Open in editor', method: 'editor', target: 'vscode://file/C:/code/atlas-cli' },
      ],
    });
    expect(only({ clones: [{ ...ahead, unpushedSince: daysAgo(3) }] }).urgency).toBe('soon');
  });

  it('names the branches that were never pushed', () => {
    const current = clone({
      ahead: 1,
      upstream: null,
      branch: 'feat/a',
      unpushedBranches: ['feat/a', 'feat/b'],
      unpushedSince: daysAgo(2),
    });
    expect(only({ clones: [current] })).toMatchObject({
      title: '1 unpushed commit on feat/a',
      evidence: 'Only on this machine. 1 branch never pushed: feat/b.',
      primary: { target: 'git -C "C:\\code\\atlas-cli" push -u origin feat/a' },
    });

    const others = clone({ unpushedBranches: ['feat/b', 'feat/c'], unpushedSince: daysAgo(2) });
    expect(only({ clones: [others] })).toMatchObject({
      title: '2 branches never pushed',
      evidence: 'Only on this machine. feat/b, feat/c.',
      primary: { target: 'git -C "C:\\code\\atlas-cli" push -u origin feat/b' },
    });
  });

  it('needs the user when work has been uncommitted for three days', () => {
    const dirty = clone({
      changed: 14,
      untracked: 5,
      stashes: 2,
      dirtySince: daysAgo(3),
      repoId: null,
      hasRemote: false,
    });
    expect(only({ clones: [dirty] })).toMatchObject({
      id: 'uncommitted:C:\\code\\atlas-cli',
      kind: 'uncommitted',
      urgency: 'later',
      repo: 'local:C:\\code\\atlas-cli',
      title: '14 changed files, 5 untracked, uncommitted',
      evidence: 'On main, with 2 stashes.',
      primary: { label: 'Open in editor', method: 'editor' },
      more: [{ label: 'Copy folder path', method: 'copy', target: 'C:\\code\\atlas-cli' }],
    });
    const older = clone({ untracked: 1, dirtySince: daysAgo(7), branch: null });
    expect(only({ clones: [older] })).toMatchObject({
      urgency: 'soon',
      title: '1 untracked, uncommitted',
      evidence: 'On a detached HEAD.',
    });
    expect(
      only({ clones: [clone({ changed: 1, stashes: 1, dirtySince: daysAgo(4) })] }),
    ).toMatchObject({
      title: '1 changed file, uncommitted',
      evidence: 'On main, with 1 stash.',
    });
  });

  it('needs the user at once when a merge stopped half-way', () => {
    const stuck = clone({ conflicted: 2, changed: 5, dirtySince: daysAgo(0.1) });
    expect(only({ clones: [stuck] })).toMatchObject({
      id: 'conflict:clone:C:\\code\\atlas-cli',
      kind: 'conflict',
      urgency: 'soon',
      title: '2 files with merge conflicts',
      since: daysAgo(0.1),
    });
    expect(only({ clones: [clone({ conflicted: 1, branch: null })] })).toMatchObject({
      evidence: 'A merge stopped half-way on a detached HEAD.',
      since: NOW.toISOString(),
    });
  });
});

describe('a failing default branch', () => {
  const failed = (id: number, days: number, workflow = 'CI') =>
    run({ id, name: workflow, conclusion: 'failure', run_started_at: daysAgo(days) });
  const passed = (id: number, days: number, workflow = 'CI') =>
    run({ id, name: workflow, run_started_at: daysAgo(days) });

  it('needs the owner, from the first failure of the current run of failures', () => {
    const runs = [
      failed(5, 0.1),
      failed(4, 0.5),
      passed(3, 1),
      failed(2, 2),
      run({ id: 6, head_branch: 'feat/x', conclusion: 'failure' }),
    ];
    expect(only({ repos: [repo()], runs })).toEqual({
      id: 'ci-failing:rowan-vale/atlas-cli',
      kind: 'ci-failing',
      urgency: 'soon',
      repo: 'rowan-vale/atlas-cli',
      title: 'CI failing on main',
      evidence: 'CI failed.',
      risk: 'Every new branch starts from a broken main.',
      since: daysAgo(0.5),
      primary: { label: 'Open failing run', method: 'link', target: runs[0]?.url },
      more: [
        {
          label: 'Open all runs',
          method: 'link',
          target: 'https://github.com/rowan-vale/atlas-cli/actions',
        },
      ],
    });
  });

  it('names every failing workflow, and ignores runs that are cancelled or still running', () => {
    const runs = [
      run({ id: 9, status: 'in_progress', conclusion: null }),
      run({ id: 8, conclusion: 'cancelled' }),
      failed(7, 1),
      failed(6, 3, 'Deploy'),
      passed(5, 2, 'Lint'),
    ];
    expect(only({ repos: [repo()], runs })).toMatchObject({
      evidence: 'CI, Deploy failed.',
      since: daysAgo(3),
    });
  });

  it('is not the user’s to fix in someone else’s repository, and needs a default branch', () => {
    const runs = [failed(1, 1)];
    const org = { ...repo('tidewater/infra'), id: 'rowan-vale/atlas-cli' };
    expect(needs({ repos: [org], runs })).toEqual([]);
    expect(
      needs({ repos: [repo('rowan-vale/atlas-cli', { defaultBranchRef: null })], runs }),
    ).toEqual([]);
    expect(needs({ repos: [repo()], runs: [passed(2, 0.5), failed(1, 1)] })).toEqual([]);
  });
});

describe('ranking', () => {
  it('puts the most urgent first, then the kind, then the one that has waited longest', () => {
    const item = (
      id: string,
      kind: NeedItem['kind'],
      urgency: NeedItem['urgency'],
      since: string,
    ): NeedItem => ({
      id,
      kind,
      urgency,
      since,
      repo: 'a/b',
      title: '',
      evidence: '',
      risk: '',
      primary: { label: '', method: 'link', target: '' },
      more: [],
    });
    const ranked = rankNeeds([
      // A project gone quiet comes after everything else that can wait, however long ago.
      item('quiet', 'project-quiet', 'later', daysAgo(90)),
      item('stale', 'stale-pr', 'later', daysAgo(40)),
      item('conflict', 'conflict', 'soon', daysAgo(1)),
      item('review-new', 'review-requested', 'soon', daysAgo(1)),
      item('review-old', 'review-requested', 'soon', daysAgo(2)),
      item('agent', 'agent-waiting', 'now', daysAgo(0)),
      item('review-late', 'review-requested', 'now', daysAgo(4)),
      item('b-twin', 'unpushed', 'later', daysAgo(5)),
      item('a-twin', 'unpushed', 'later', daysAgo(5)),
    ]);
    expect(ranked.map((need) => need.id)).toEqual([
      'agent',
      'review-late',
      'review-old',
      'review-new',
      'conflict',
      'a-twin',
      'b-twin',
      'stale',
      'quiet',
    ]);
  });
});

describe('helpers', () => {
  it('files a clone under its repository, or under its folder', () => {
    expect(cloneRepoId({ repoId: 'a/b', path: '/code/b' })).toBe('a/b');
    expect(cloneRepoId({ repoId: null, path: '/code/b' })).toBe('local:/code/b');
  });

  it('links to a folder in the editor, on Windows and elsewhere', () => {
    expect(editorLink('C:\\Users\\sam\\my code\\atlas')).toBe(
      'vscode://file/C:/Users/sam/my%20code/atlas',
    );
    expect(editorLink('/home/sam/code/atlas')).toBe('vscode://file//home/sam/code/atlas');
    expect(editorLink('/home/sam/code/atlas/', 'src/my app.py', 12)).toBe(
      'vscode://file//home/sam/code/atlas/src/my%20app.py:12',
    );
    expect(editorLink('C:\\code\\atlas', 'README.md')).toBe(
      'vscode://file/C:/code/atlas/README.md',
    );
  });

  it('finds no failing workflow in an empty history', () => {
    expect(failingWorkflows([], 'a/b', 'main')).toEqual([]);
  });
});
