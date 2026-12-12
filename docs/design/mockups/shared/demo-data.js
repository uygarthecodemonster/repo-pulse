/*
 * Synthetic demo data shared by every mockup.
 *
 * Every user, organisation, repository, pull request and comment in this file
 * is invented. Nothing here comes from a real account. Ages are minutes
 * relative to "now" so the mockups never show a stale absolute date.
 */
(function () {
  const H = 60;
  const D = 24 * H;

  const me = { login: 'rowan-vale', name: 'Rowan Vale' };

  const sync = {
    lastSyncSecondsAgo: 12,
    rateLimit: { remaining: 4312, limit: 5000, resetsInMin: 38 },
  };

  /* Ranked: the order of this array is the order the product would show. */
  const needs = [
    {
      id: 'n1',
      kind: 'secret',
      severity: 'critical',
      source: 'preflight',
      title: 'Secret in uncommitted work',
      reason: 'preflight found an AWS access key in .env.local, not yet committed',
      repo: 'tidewater/harbor-api',
      ref: '.env.local:4',
      ageMin: 26,
    },
    {
      id: 'n2',
      kind: 'agent-waiting',
      severity: 'critical',
      source: 'agent',
      title: 'Agent is waiting for you',
      reason: 'Claude Code paused for permission on feat/sync-engine',
      repo: 'rowan-vale/notes-engine',
      ref: 'session 3f9a',
      ageMin: 4,
    },
    {
      id: 'n3',
      kind: 'review-requested',
      severity: 'high',
      source: 'github',
      title: 'Migrate checkout form to server actions',
      reason: 'imani-o requested your review 2 days ago, checks passing',
      repo: 'tidewater/harbor-web',
      ref: '#482',
      actor: 'imani-o',
      ageMin: 2 * D + 3 * H,
    },
    {
      id: 'n4',
      kind: 'checks-failing',
      severity: 'high',
      source: 'github',
      title: 'Add idempotency keys to payment webhooks',
      reason: 'Your PR: the integration job has failed on the last 2 pushes',
      repo: 'tidewater/harbor-api',
      ref: '#913',
      actor: 'rowan-vale',
      ageMin: 5 * H,
    },
    {
      id: 'n5',
      kind: 'conflict',
      severity: 'high',
      source: 'github',
      title: 'Streaming parser for nested block quotes',
      reason: 'Your PR conflicts with main in src/parser/block.rs',
      repo: 'fernhill-labs/quillmark',
      ref: '#207',
      actor: 'rowan-vale',
      ageMin: 1 * D + 2 * H,
    },
    {
      id: 'n6',
      kind: 'review-requested',
      severity: 'medium',
      source: 'github',
      title: 'Cache compiled templates between renders',
      reason: 'kasper-lund requested your review 5 hours ago',
      repo: 'fernhill-labs/quillmark',
      ref: '#211',
      actor: 'kasper-lund',
      ageMin: 5 * H + 12,
    },
    {
      id: 'n7',
      kind: 'unanswered',
      severity: 'medium',
      source: 'github',
      title: 'Support config profiles per workspace',
      reason: 'yuki-tan asked a question on your PR yesterday, no reply yet',
      repo: 'rowan-vale/atlas-cli',
      ref: '#58',
      actor: 'yuki-tan',
      ageMin: 1 * D + 6 * H,
    },
    {
      id: 'n8',
      kind: 'unpushed',
      severity: 'medium',
      source: 'local',
      title: '7 unpushed commits on feat/csv-import',
      reason: 'Only on this machine for 9 days, no upstream branch',
      repo: 'rowan-vale/ledger-lite',
      ref: 'feat/csv-import',
      ageMin: 9 * D,
    },
    {
      id: 'n9',
      kind: 'uncommitted',
      severity: 'medium',
      source: 'local',
      title: '14 changed files, uncommitted',
      reason: 'Working tree has been dirty for 12 days on main',
      repo: 'rowan-vale/homelab',
      ref: 'main',
      ageMin: 12 * D,
    },
    {
      id: 'n10',
      kind: 'ci-default',
      severity: 'medium',
      source: 'github',
      title: 'CI failing on main',
      reason: 'terraform-plan has failed since the last merge 3 hours ago',
      repo: 'tidewater/infra',
      ref: 'main',
      ageMin: 3 * H + 8,
    },
    {
      id: 'n11',
      kind: 'unanswered',
      severity: 'low',
      source: 'github',
      title: 'Jobs skip a tick across DST changes',
      reason: 'leo-marchetti replied on your issue 3 days ago',
      repo: 'rowan-vale/tinycron',
      ref: '#31',
      actor: 'leo-marchetti',
      ageMin: 3 * D + 1 * H,
    },
    {
      id: 'n12',
      kind: 'stale-pr',
      severity: 'low',
      source: 'github',
      title: 'Export timeline as iCalendar',
      reason: 'Your PR has had no activity for 34 days',
      repo: 'rowan-vale/paper-trail',
      ref: '#12',
      actor: 'rowan-vale',
      ageMin: 34 * D,
    },
  ];

  const repo = (o) => Object.assign(
    { private: false, fork: null, stars: null, agent: null, needs: 0, local: null },
    o,
  );

  const repos = [
    repo({
      owner: 'tidewater', name: 'harbor-api', private: true, language: 'TypeScript',
      health: { score: 38, reasons: ['Secret in uncommitted work', 'PR #913 failing checks', '3 dirty files'] },
      spark: [9, 14, 11, 18, 22, 16, 12, 19, 24, 21, 17, 26],
      prs: 6, issues: 14, needs: 2,
      ci: { state: 'fail', branch: 'feat/idempotency', ageMin: 5 * H },
      local: { state: 'dirty', branch: 'feat/idempotency', dirty: 3, untracked: 1, ahead: 0, behind: 2, stashes: 1 },
      lastActivityMin: 26,
    }),
    repo({
      owner: 'rowan-vale', name: 'notes-engine', private: true, language: 'Rust',
      health: { score: 86, reasons: ['CI passing', 'Agent session open on feat/sync-engine'] },
      spark: [3, 5, 2, 8, 12, 9, 14, 11, 16, 13, 18, 21],
      prs: 1, issues: 4, needs: 1, agent: 'waiting',
      ci: { state: 'pass', branch: 'main', ageMin: 2 * H },
      local: { state: 'dirty', branch: 'feat/sync-engine', dirty: 6, untracked: 2, ahead: 3, behind: 0, stashes: 0 },
      lastActivityMin: 4,
    }),
    repo({
      owner: 'tidewater', name: 'harbor-web', private: true, language: 'TypeScript',
      health: { score: 74, reasons: ['CI passing', 'Review requested from you for 2 days'] },
      spark: [12, 10, 15, 13, 9, 14, 18, 16, 11, 13, 15, 12],
      prs: 4, issues: 9, needs: 1, agent: 'working',
      ci: { state: 'pass', branch: 'main', ageMin: 48 },
      local: { state: 'clean', branch: 'main', dirty: 0, untracked: 0, ahead: 0, behind: 0, stashes: 0 },
      lastActivityMin: 9,
    }),
    repo({
      owner: 'fernhill-labs', name: 'quillmark', language: 'Rust', stars: 2184,
      health: { score: 61, reasons: ['PR #207 has conflicts', 'Review requested from you'] },
      spark: [22, 19, 25, 28, 21, 17, 23, 26, 30, 24, 27, 29],
      prs: 11, issues: 37, needs: 2,
      ci: { state: 'running', branch: 'main', ageMin: 3 },
      local: { state: 'clean', branch: 'stream-blockquote', dirty: 0, untracked: 0, ahead: 0, behind: 14, stashes: 0 },
      lastActivityMin: 3,
    }),
    repo({
      owner: 'tidewater', name: 'infra', private: true, language: 'HCL',
      health: { score: 52, reasons: ['CI failing on main for 3 hours'] },
      spark: [2, 4, 1, 3, 0, 5, 2, 3, 6, 2, 4, 3],
      prs: 2, issues: 5, needs: 1,
      ci: { state: 'fail', branch: 'main', ageMin: 3 * H + 8 },
      lastActivityMin: 3 * H + 8,
    }),
    repo({
      owner: 'rowan-vale', name: 'atlas-cli', language: 'Go', stars: 412,
      health: { score: 82, reasons: ['CI passing', 'Unanswered question on PR #58'] },
      spark: [6, 4, 7, 5, 9, 8, 3, 6, 10, 7, 5, 8],
      prs: 2, issues: 11, needs: 1,
      ci: { state: 'pass', branch: 'main', ageMin: 1 * D },
      local: { state: 'clean', branch: 'main', dirty: 0, untracked: 0, ahead: 0, behind: 0, stashes: 0 },
      lastActivityMin: 1 * D + 6 * H,
    }),
    repo({
      owner: 'rowan-vale', name: 'ledger-lite', private: true, language: 'Python',
      health: { score: 57, reasons: ['7 commits unpushed for 9 days', 'No upstream for feat/csv-import'] },
      spark: [0, 2, 5, 8, 4, 0, 0, 1, 6, 9, 7, 0],
      prs: 0, issues: 2, needs: 1,
      ci: { state: 'pass', branch: 'main', ageMin: 16 * D },
      local: { state: 'unpushed', branch: 'feat/csv-import', dirty: 0, untracked: 0, ahead: 7, behind: 0, stashes: 2 },
      lastActivityMin: 9 * D,
    }),
    repo({
      owner: 'rowan-vale', name: 'homelab', private: true, language: 'Nix',
      health: { score: 64, reasons: ['14 files uncommitted for 12 days'] },
      spark: [1, 0, 3, 2, 0, 0, 4, 1, 0, 2, 0, 0],
      prs: 0, issues: 1, needs: 1,
      ci: { state: 'none' },
      local: { state: 'dirty', branch: 'main', dirty: 14, untracked: 5, ahead: 0, behind: 0, stashes: 0 },
      lastActivityMin: 12 * D,
    }),
    repo({
      owner: 'rowan-vale', name: 'tinycron', language: 'Go', stars: 96,
      health: { score: 88, reasons: ['CI passing', 'Reply waiting on issue #31'] },
      spark: [1, 0, 2, 0, 0, 3, 1, 0, 0, 2, 1, 0],
      prs: 0, issues: 6, needs: 1,
      ci: { state: 'pass', branch: 'main', ageMin: 6 * D },
      local: { state: 'clean', branch: 'main', dirty: 0, untracked: 0, ahead: 0, behind: 0, stashes: 0 },
      lastActivityMin: 3 * D + 1 * H,
    }),
    repo({
      owner: 'rowan-vale', name: 'paper-trail', language: 'TypeScript', stars: 38,
      health: { score: 70, reasons: ['PR #12 stale for 34 days'] },
      spark: [4, 6, 3, 0, 0, 0, 1, 0, 0, 0, 0, 0],
      prs: 1, issues: 3, needs: 1,
      ci: { state: 'pass', branch: 'main', ageMin: 34 * D },
      lastActivityMin: 34 * D,
    }),
    repo({
      owner: 'tidewater', name: 'design-tokens', private: true, language: 'TypeScript',
      health: { score: 95, reasons: ['CI passing', 'Nothing open for you'] },
      spark: [2, 3, 1, 4, 2, 5, 3, 2, 4, 6, 3, 4],
      prs: 1, issues: 2,
      ci: { state: 'pass', branch: 'main', ageMin: 7 * H },
      local: { state: 'clean', branch: 'main', dirty: 0, untracked: 0, ahead: 0, behind: 3, stashes: 0 },
      lastActivityMin: 7 * H,
    }),
    repo({
      owner: 'rowan-vale', name: 'pixel-forge', language: 'C++',
      fork: 'glyphworks/pixel-forge',
      health: { score: 79, reasons: ['Fork is 212 commits behind upstream'] },
      spark: [0, 0, 1, 3, 2, 0, 0, 0, 1, 0, 0, 2],
      prs: 0, issues: 0,
      ci: { state: 'pass', branch: 'fix-hidpi', ageMin: 4 * D },
      local: { state: 'clean', branch: 'fix-hidpi', dirty: 0, untracked: 0, ahead: 0, behind: 0, stashes: 0 },
      lastActivityMin: 4 * D,
    }),
    repo({
      owner: 'fernhill-labs', name: 'docs-site', language: 'MDX', stars: 57,
      health: { score: 91, reasons: ['CI passing'] },
      spark: [5, 3, 4, 6, 2, 3, 5, 4, 7, 3, 4, 5],
      prs: 3, issues: 8,
      ci: { state: 'pass', branch: 'main', ageMin: 11 * H },
      lastActivityMin: 11 * H,
    }),
    repo({
      owner: 'rowan-vale', name: 'advent-2026', private: true, language: 'Python',
      health: { score: 93, reasons: ['Pushed and clean'] },
      spark: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 9, 14],
      prs: 0, issues: 0, agent: 'working',
      ci: { state: 'none' },
      local: { state: 'clean', branch: 'main', dirty: 0, untracked: 0, ahead: 0, behind: 0, stashes: 0 },
      lastActivityMin: 2,
    }),
    repo({
      owner: 'rowan-vale', name: 'dotfiles', language: 'Shell', stars: 23,
      health: { score: 84, reasons: ['2 commits unpushed since yesterday'] },
      spark: [1, 2, 0, 1, 1, 0, 2, 1, 0, 1, 3, 2],
      prs: 0, issues: 0,
      ci: { state: 'none' },
      local: { state: 'unpushed', branch: 'main', dirty: 0, untracked: 0, ahead: 2, behind: 0, stashes: 0 },
      lastActivityMin: 1 * D + 2 * H,
    }),
    repo({
      owner: null, name: 'scratch-experiments', language: 'TypeScript',
      health: { score: 68, reasons: ['Local only: no remote, nothing is backed up'] },
      spark: [0, 0, 0, 2, 5, 1, 0, 0, 3, 0, 1, 0],
      prs: null, issues: null,
      ci: { state: 'none' },
      local: { state: 'local-only', branch: 'main', dirty: 2, untracked: 9, ahead: 0, behind: 0, stashes: 0 },
      lastActivityMin: 6 * D,
    }),
  ];

  const agents = [
    { repo: 'rowan-vale/notes-engine', branch: 'feat/sync-engine', state: 'waiting', startedMin: 47, lastMin: 4, toolCalls: 62 },
    { repo: 'tidewater/harbor-web', branch: 'main', state: 'working', startedMin: 18, lastMin: 0, toolCalls: 23 },
    { repo: 'rowan-vale/advent-2026', branch: 'main', state: 'working', startedMin: 71, lastMin: 2, toolCalls: 140 },
  ];

  const activity = [
    { kind: 'ci', state: 'running', repo: 'fernhill-labs/quillmark', text: 'CI started on main', actor: 'kasper-lund', ageMin: 3 },
    { kind: 'push', repo: 'tidewater/harbor-web', text: 'Pushed 2 commits to main', actor: 'imani-o', ageMin: 9 },
    { kind: 'comment', repo: 'tidewater/harbor-api', text: 'Commented on #913', actor: 'dev-priya', ageMin: 41 },
    { kind: 'ci', state: 'pass', repo: 'tidewater/harbor-web', text: 'CI passed on main', actor: 'imani-o', ageMin: 48 },
    { kind: 'review', repo: 'tidewater/design-tokens', text: 'Approved #77', actor: 'yuki-tan', ageMin: 2 * H },
    { kind: 'ci', state: 'fail', repo: 'tidewater/infra', text: 'CI failed on main', actor: 'leo-marchetti', ageMin: 3 * H + 8 },
    { kind: 'release', repo: 'fernhill-labs/quillmark', text: 'Released v0.19.0', actor: 'kasper-lund', ageMin: 6 * H },
    { kind: 'merge', repo: 'fernhill-labs/docs-site', text: 'Merged #140', actor: 'dev-priya', ageMin: 11 * H },
  ];

  const summary = {
    needs: needs.length,
    critical: needs.filter((n) => n.severity === 'critical').length,
    reviews: needs.filter((n) => n.kind === 'review-requested').length,
    ciFailing: repos.filter((r) => r.ci.state === 'fail').length,
    atRisk: repos.filter((r) => r.local && (r.local.state === 'unpushed' || r.local.dirty > 0)).length,
    agentsActive: agents.length,
    agentsWaiting: agents.filter((a) => a.state === 'waiting').length,
  };

  /* Formats minutes as the shortest honest age: 4m, 5h, 2d, 5w. */
  function age(min) {
    if (min < 1) return 'now';
    if (min < H) return Math.round(min) + 'm';
    if (min < D) return Math.floor(min / H) + 'h';
    if (min < 14 * D) return Math.floor(min / D) + 'd';
    return Math.floor(min / (7 * D)) + 'w';
  }

  window.DEMO = { me, sync, needs, repos, agents, activity, summary, age };
})();
