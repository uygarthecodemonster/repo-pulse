/* Mockup B, "Workbench": one ranked list, an inspector that explains the
   selected row, and a bar that shows which keys act on it. */
(function () {
  const D = window.DEMO;
  const { glyph, spark, fullName, healthKind, healthWord, esc } = window.mock;
  const icon = window.icon;
  const repoByName = Object.fromEntries(D.repos.map((r) => [fullName(r), r]));

  const KIND = {
    'secret': ['fail', 'Secret found'], 'agent-waiting': ['wait', 'Agent waiting'],
    'review-requested': ['wait', 'Review requested'], 'checks-failing': ['fail', 'Checks failing'],
    'conflict': ['warn', 'Conflict'], 'unanswered': ['wait', 'Unanswered'],
    'unpushed': ['warn', 'Unpushed'], 'uncommitted': ['warn', 'Uncommitted'],
    'ci-default': ['fail', 'CI failing'], 'stale-pr': ['warn', 'Stale'],
  };

  /* Facts shown in the inspector: the evidence behind each reason. */
  const FACTS = {
    n1: [['Finding', 'AWS access key'], ['File', '<span class="mono">.env.local</span>, line 4'], ['Found by', 'preflight, 26 minutes ago'], ['Committed', 'No, working tree only']],
    n2: [['Session', '<span class="mono">3f9a</span>'], ['Branch', '<span class="mono">feat/sync-engine</span>'], ['Waiting', '4 minutes'], ['Running', '47 minutes, 62 tool calls']],
    n3: [['Author', 'imani-o'], ['Checks', '7 of 7 passing'], ['Changes', '+412 −188 in 14 files'], ['Other reviews', 'kasper-lund approved']],
    n4: [['Checks', '5 of 7 passing'], ['Failing', '<span class="mono">integration</span>, 2 runs in a row'], ['Last push', '5 hours ago'], ['Reviews', 'dev-priya approved']],
    n5: [['Conflict in', '<span class="mono">src/parser/block.rs</span>'], ['Base', '<span class="mono">main</span>, 14 commits ahead of your branch'], ['Checks', 'Not run while conflicted']],
    n6: [['Author', 'kasper-lund'], ['Checks', 'Running'], ['Changes', '+96 −31 in 4 files']],
    n7: [['Asked by', 'yuki-tan'], ['Comments', '6, the last one is a question'], ['Checks', 'Passing']],
    n8: [['Branch', '<span class="mono">feat/csv-import</span>'], ['Unpushed', '7 commits'], ['Upstream', 'None'], ['Oldest commit', '9 days ago']],
    n9: [['Branch', '<span class="mono">main</span>'], ['Changed', '14 files'], ['Untracked', '5 files'], ['Dirty since', '12 days ago']],
    n10: [['Workflow', '<span class="mono">terraform-plan</span>'], ['Failing since', '3 hours ago, after a merge by leo-marchetti'], ['Last passing', '1 day ago']],
    n11: [['Replied by', 'leo-marchetti'], ['Comments', '4'], ['Labels', 'bug, scheduling']],
    n12: [['Opened', '34 days ago'], ['Checks', 'Passing'], ['Reviews', 'None requested']],
  };

  const CI = { pass: ['ok', 'Passing'], fail: ['fail', 'Failing'], running: ['run', 'Running'], none: ['none', 'No CI'] };
  const POSITIVE = /^(CI passing|Pushed and clean|Nothing open)/;

  /* ---- Top bar ---- */
  const TABS = [
    { id: 'home', label: 'Needs you', count: D.summary.needs },
    { id: 'repos', label: 'Repositories', count: D.repos.length },
    { id: 'activity', label: 'Activity' },
    { id: 'stats', label: 'Statistics' },
    { id: 'agents', label: 'Agents', count: D.summary.agentsActive },
    { id: 'weekly', label: 'Weekly review' },
  ];
  document.getElementById('tabs').innerHTML = TABS.map((t) => {
    const live = t.id === 'home' || t.id === 'repos';
    const inner = t.label + (t.count != null ? '<span class="tab-count">' + t.count + '</span>' : '');
    return live
      ? '<a class="tab" href="#' + t.id + '" data-nav="' + t.id + '">' + inner + '</a>'
      : '<span class="tab is-inert" title="Not part of this mockup">' + inner + '</span>';
  }).join('');
  document.getElementById('top-right').innerHTML =
    '<button class="jump" data-palette>' + icon('search', { size: 14 }) + '<span>Search or jump to</span><kbd>Ctrl</kbd><kbd>K</kbd></button>' +
    '<button class="icon-btn" aria-label="Sync now">' + icon('refresh-cw') + '</button>' +
    '<button class="icon-btn" id="theme" aria-label="Switch theme">' + icon('sun') + '</button>';
  document.getElementById('theme').addEventListener('click', window.mock.toggleTheme);

  /* ---- Key bar ---- */
  const rl = D.sync.rateLimit;
  const status = 'Synced ' + D.sync.lastSyncSecondsAgo + 's ago <span class="sep"></span> GitHub ' +
    rl.remaining.toLocaleString('en') + ' of ' + rl.limit.toLocaleString('en') + ' left <span class="sep"></span> ' +
    D.summary.agentsActive + ' agents, ' + D.summary.agentsWaiting + ' waiting';
  const keys = document.getElementById('keys');
  function drawKeys(note) {
    keys.innerHTML = '<div class="keys-status">' + (note || status) + '</div><div class="keys-hints">' +
      '<span><kbd>Enter</kbd> Open</span><span><kbd>J</kbd><kbd>K</kbd> Move</span>' +
      '<span><kbd>G</kbd><kbd>' + (window.mock.currentView() === 'home' ? 'R' : 'H') + '</kbd> ' +
      (window.mock.currentView() === 'home' ? 'Repositories' : 'Needs you') + '</span>' +
      '<span><kbd>T</kbd> Theme</span></div>';
  }

  /* ---- Inspector ---- */
  const insp = document.getElementById('insp');
  function facts(rows) {
    return '<dl class="facts">' + rows.map((r) => '<div><dt>' + r[0] + '</dt><dd>' + r[1] + '</dd></div>').join('') + '</dl>';
  }
  function breakdown(r) {
    const bad = r.health.reasons.filter((x) => !POSITIVE.test(x));
    const deficit = 100 - r.health.score;
    /* The first reason is the main one and carries half of the missing points. */
    const first = bad.length > 1 ? Math.ceil(deficit / 2) : deficit;
    const each = bad.length > 1 ? Math.floor((deficit - first) / (bad.length - 1)) : 0;
    return '<ul class="signals">' + r.health.reasons.map((x) => {
      const neg = !POSITIVE.test(x);
      const at = bad.indexOf(x);
      const pts = !neg ? 0 : at === 0 ? first : at === bad.length - 1 ? deficit - first - each * (bad.length - 2) : each;
      return '<li>' + glyph(neg ? (pts >= 25 ? 'fail' : 'warn') : 'ok', neg ? 'Lowers the score' : 'Good') +
        '<span>' + esc(x) + '</span><span class="num pts">' + (neg ? '−' + pts : '0') + '</span></li>';
    }).join('') + '</ul>';
  }
  function healthBlock(r) {
    return '<section><h3>Repository health</h3><div class="score">' + glyph(healthKind(r.health.score), healthWord(r.health.score)) +
      '<span class="score-n">' + r.health.score + '</span><span class="muted">of 100, ' + healthWord(r.health.score).toLowerCase() +
      '</span></div>' + breakdown(r) + '</section>';
  }
  function localBlock(r) {
    const l = r.local;
    if (!l) return '<section><h3>Local clone</h3><p class="muted">Not cloned on this machine.</p></section>';
    return '<section><h3>Local clone</h3>' + facts([
      ['Branch', '<span class="mono">' + esc(l.branch) + '</span>'],
      ['Working tree', l.dirty ? l.dirty + ' changed, ' + l.untracked + ' untracked' : 'Clean'],
      ['Upstream', l.state === 'local-only' ? 'No remote' : l.ahead + ' ahead, ' + l.behind + ' behind'],
      ['Stashes', String(l.stashes)],
    ]) + '</section>';
  }
  function inspectItem(n) {
    const [g, word] = KIND[n.kind];
    const r = repoByName[n.repo];
    const local = n.source === 'local' || n.source === 'preflight' || n.source === 'agent';
    insp.innerHTML =
      '<div class="insp-kind">' + glyph(g, word) + '<span>' + word + '</span><span class="muted insp-age">' + D.age(n.ageMin) + ' ago</span></div>' +
      '<h2>' + esc(n.title) + '</h2><p class="insp-reason">' + esc(n.reason) + '.</p>' +
      '<div class="actions"><button class="btn btn-primary" data-open>' + (local ? 'Open repository' : 'Open on GitHub') +
      '<kbd>Enter</kbd></button></div>' +
      '<section><h3>Why it is here</h3>' + facts([['Repository', esc(n.repo) + (r && r.private ? ' (private)' : '')]].concat(FACTS[n.id] || [])) + '</section>' +
      (r ? healthBlock(r) : '');
  }
  function inspectRepo(r) {
    const [cg, cw] = CI[r.ci.state];
    const mine = D.needs.filter((n) => n.repo === fullName(r));
    insp.innerHTML =
      '<div class="insp-kind">' + (r.private ? icon('lock', { size: 14 }) + '<span>Private repository</span>' : '<span>' + (r.owner ? 'Public repository' : 'Local only, no remote') + '</span>') +
      (r.fork ? '<span class="muted insp-age">Fork of ' + esc(r.fork) + '</span>' : '') + '</div>' +
      '<h2>' + esc(fullName(r)) + '</h2>' +
      '<div class="actions"><button class="btn btn-primary" data-open>Open repository<kbd>Enter</kbd></button></div>' +
      healthBlock(r) +
      '<section><h3>Needs you</h3>' + (mine.length
        ? '<ul class="signals">' + mine.map((n) => '<li>' + glyph(KIND[n.kind][0], KIND[n.kind][1]) + '<span>' + esc(n.title) + '</span><span class="muted num pts">' + D.age(n.ageMin) + '</span></li>').join('') + '</ul>'
        : '<p class="muted">Nothing in this repository needs you.</p>') + '</section>' +
      '<section><h3>CI</h3><div class="score">' + glyph(cg, cw) + '<span>' + cw + '</span>' +
      (r.ci.branch ? '<span class="muted">on <span class="mono">' + esc(r.ci.branch) + '</span>, ' + D.age(r.ci.ageMin) + ' ago</span>' : '') + '</div></section>' +
      localBlock(r);
  }

  /* ---- Home: one ranked list ---- */
  function home() {
    return '<div class="list-head" aria-hidden="true"><span class="num">Rank</span><span></span><span>Why</span><span>What</span><span>Repository</span><span>Reference</span><span class="num">Age</span></div>' +
      '<ul class="rows" aria-label="Needs you, ranked">' + D.needs.map((n, i) => {
        const [g, word] = KIND[n.kind];
        const r = repoByName[n.repo];
        return '<li class="row" data-row data-id="' + n.id + '" tabindex="0" aria-selected="' + (i === 0) + '">' +
          '<span class="c-rank num">' + (i + 1) + '</span><span class="c-glyph">' + glyph(g, word) + '</span>' +
          '<span class="c-kind truncate">' + word + '</span>' +
          '<span class="c-what"><span class="what-title truncate">' + esc(n.title) + '</span><span class="what-reason truncate">' + esc(n.reason) + '</span></span>' +
          '<span class="c-repo truncate">' + (r && r.private ? icon('lock', { size: 12, label: 'Private' }) : '') + '<span class="truncate">' + esc(n.repo) + '</span></span>' +
          '<span class="c-ref mono truncate">' + esc(n.ref) + '</span><span class="c-age num">' + D.age(n.ageMin) + '</span></li>';
      }).join('') + '</ul>';
  }

  /* ---- Repos: a compact table ---- */
  let sorted = [];
  function localCell(r) {
    const l = r.local;
    if (!l) return '<span class="muted">Not cloned</span>';
    const bits = [];
    if (l.state === 'local-only') bits.push('Local only');
    if (l.dirty) bits.push(l.dirty + ' changed');
    if (l.ahead) bits.push(l.ahead + ' ahead');
    if (l.behind) bits.push(l.behind + ' behind');
    return '<span class="local"><span class="mono truncate">' + esc(l.branch) + '</span><span class="' + (bits.length ? '' : 'muted') + '">' + (bits.join(', ') || 'Clean') + '</span></span>';
  }
  function repos() {
    sorted = D.repos.slice().sort((a, b) => (b.needs > 0) - (a.needs > 0) || a.health.score - b.health.score);
    return '<table><thead><tr><th scope="col">Repository</th><th scope="col" class="num">Health</th><th scope="col" class="hide-sm">12 weeks</th>' +
      '<th scope="col" class="num hide-sm">PRs</th><th scope="col" class="num hide-sm">Issues</th><th scope="col">CI</th>' +
      '<th scope="col" class="hide-md">Local clone</th><th scope="col" class="num hide-sm">Updated</th></tr></thead><tbody>' +
      sorted.map((r, i) => {
        const [cg, cw] = CI[r.ci.state];
        return '<tr data-row data-i="' + i + '" tabindex="0" aria-selected="' + (i === 0) + '">' +
          '<td class="c-name"><span class="repo-name">' + (r.owner ? '<span class="muted">' + esc(r.owner) + '/</span>' : '') +
          '<span class="repo-leaf">' + esc(r.name) + '</span>' + (r.private ? icon('lock', { size: 12, label: 'Private' }) : '') +
          (r.fork ? icon('git-fork', { size: 12, label: 'Fork of ' + r.fork }) : '') +
          (r.agent ? '<span class="agent">' + glyph(r.agent === 'waiting' ? 'wait' : 'run', r.agent === 'waiting' ? 'Agent waiting for you' : 'Agent working', 12) + 'Agent</span>' : '') +
          '</span></td>' +
          '<td class="num"><span class="cell cell-r">' + glyph(healthKind(r.health.score), healthWord(r.health.score), 14) + '<span class="score-cell">' + r.health.score + '</span></span></td>' +
          '<td class="hide-sm">' + spark(r.spark, { w: 64, h: 16 }) + '</td>' +
          '<td class="num hide-sm">' + (r.prs == null ? '<span class="muted">—</span>' : r.prs) + '</td>' +
          '<td class="num hide-sm">' + (r.issues == null ? '<span class="muted">—</span>' : r.issues) + '</td>' +
          '<td><span class="cell">' + glyph(cg, cw, 14) + '<span class="hide-sm">' + cw + '</span></span></td>' +
          '<td class="hide-md">' + localCell(r) + '</td><td class="num muted hide-sm">' + D.age(r.lastActivityMin) + '</td></tr>';
      }).join('') + '</tbody></table>';
  }

  /* ---- Wiring ---- */
  const main = document.getElementById('main');
  function select(row) {
    if (!row) return;
    if (row.dataset.id) inspectItem(D.needs.find((n) => n.id === row.dataset.id));
    else inspectRepo(sorted[Number(row.dataset.i)]);
  }
  window.mock.startRouter((view) => {
    main.innerHTML = view === 'repos' ? repos() : home();
    select(main.querySelector('[data-row]'));
    drawKeys();
  });
  window.mock.startKeys(select);
  window.mock.startPalette();

  /* Enter and the primary button would leave for GitHub or the repo page. */
  function open() {
    const row = main.querySelector('[data-row][aria-selected="true"]');
    if (!row) return;
    const what = row.dataset.id ? D.needs.find((n) => n.id === row.dataset.id) : sorted[Number(row.dataset.i)];
    drawKeys('Mockup: this would open ' + esc(what.repo ? what.repo + ' ' + what.ref : fullName(what)));
    setTimeout(drawKeys, 2400);
  }
  addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !/^(INPUT|BUTTON)$/.test(document.activeElement.tagName)) open();
  });
  insp.addEventListener('click', (e) => { if (e.target.closest('[data-open]')) open(); });
})();
