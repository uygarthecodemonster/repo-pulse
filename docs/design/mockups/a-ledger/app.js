/* Mockup A, "Ledger": an inbox. Items are sectioned by the action required. */
(function () {
  const D = window.DEMO;
  const { glyph, spark, fullName, healthKind, healthWord, esc } = window.mock;
  const icon = window.icon;
  const repoByName = Object.fromEntries(D.repos.map((r) => [fullName(r), r]));

  /* What the left glyph means: broken, at risk, or waiting on you. */
  const GLYPH = {
    'secret': ['fail', 'Broken'], 'checks-failing': ['fail', 'Broken'], 'ci-default': ['fail', 'Broken'],
    'conflict': ['warn', 'At risk'], 'unpushed': ['warn', 'At risk'], 'uncommitted': ['warn', 'At risk'], 'stale-pr': ['warn', 'At risk'],
    'agent-waiting': ['wait', 'Waiting for you'], 'review-requested': ['wait', 'Waiting for you'], 'unanswered': ['wait', 'Waiting for you'],
  };

  const SECTIONS = [
    { id: 'now', title: 'Act now', kinds: ['secret', 'agent-waiting'] },
    { id: 'review', title: 'Review', kinds: ['review-requested'] },
    { id: 'fix', title: 'Fix your pull requests', kinds: ['checks-failing', 'conflict'] },
    { id: 'reply', title: 'Reply', kinds: ['unanswered'] },
    { id: 'local', title: 'Protect local work', kinds: ['unpushed', 'uncommitted'] },
    { id: 'watch', title: 'Keep an eye on', kinds: ['ci-default', 'stale-pr'] },
  ];

  const FILTERS = [
    { id: 'all', label: 'All', kinds: null },
    { id: 'review', label: 'Reviews', kinds: ['review-requested'] },
    { id: 'mine', label: 'My pull requests', kinds: ['checks-failing', 'conflict', 'stale-pr'] },
    { id: 'reply', label: 'Replies', kinds: ['unanswered'] },
    { id: 'local', label: 'Local work', kinds: ['secret', 'unpushed', 'uncommitted'] },
    { id: 'agents', label: 'Agents', kinds: ['agent-waiting'] },
  ];
  let filter = 'all';
  let repoFilter = 'all';

  /* ---- Sidebar ---- */
  const NAV = [
    { id: 'home', label: 'Needs you', icon: 'inbox', count: D.summary.needs },
    { id: 'repos', label: 'Repositories', icon: 'table-2', count: D.repos.length },
    { id: 'activity', label: 'Activity', icon: 'activity' },
    { id: 'stats', label: 'Statistics', icon: 'chart-column' },
    { id: 'agents', label: 'Agents', icon: 'square-terminal', count: D.summary.agentsActive },
    { id: 'weekly', label: 'Weekly review', icon: 'calendar-range' },
    { id: 'settings', label: 'Settings', icon: 'settings-2' },
  ];
  document.getElementById('nav').innerHTML = NAV.map((n) => {
    const live = n.id === 'home' || n.id === 'repos';
    const inner = icon(n.icon) + '<span class="nav-label">' + n.label + '</span>' +
      (n.count != null ? '<span class="nav-count">' + n.count + '</span>' : '');
    return '<li>' + (live
      ? '<a class="nav-item" href="#' + n.id + '" data-nav="' + n.id + '">' + inner + '</a>'
      : '<span class="nav-item is-inert" title="Not part of this mockup">' + inner + '</span>') + '</li>';
  }).join('');

  const rl = D.sync.rateLimit;
  document.getElementById('side-foot').innerHTML =
    '<div class="sync"><div><div class="sync-line">Synced ' + D.sync.lastSyncSecondsAgo + 's ago</div>' +
    '<div class="muted sync-sub">GitHub ' + rl.remaining.toLocaleString('en') + ' of ' + rl.limit.toLocaleString('en') + ' left</div></div>' +
    '<button class="icon-btn" aria-label="Sync now">' + icon('refresh-cw') + '</button></div>' +
    '<button class="theme-btn" id="theme">' + icon('sun') + '<span>Switch theme</span><kbd>T</kbd></button>';
  document.getElementById('theme').addEventListener('click', window.mock.toggleTheme);

  /* ---- Shared bits ---- */
  const repoLabel = (name) => {
    const r = repoByName[name];
    return (r && r.private ? icon('lock', { size: 12, label: 'Private' }) : '') + '<span class="truncate">' + esc(name) + '</span>';
  };
  const jump = '<button class="jump" data-palette>' + icon('search') + '<span>Jump to</span><kbd>Ctrl</kbd><kbd>K</kbd></button>';

  /* ---- Home ---- */
  function home() {
    const f = FILTERS.find((x) => x.id === filter);
    const items = D.needs.filter((n) => !f.kinds || f.kinds.includes(n.kind));
    const repos = new Set(D.needs.map((n) => n.repo)).size;

    const sections = SECTIONS.map((s) => {
      const rows = items.filter((n) => s.kinds.includes(n.kind));
      if (!rows.length) return '';
      return '<section class="group" aria-labelledby="g-' + s.id + '">' +
        '<h2 class="group-head" id="g-' + s.id + '">' + s.title + '<span class="group-count">' + rows.length + '</span></h2>' +
        '<ul class="items">' + rows.map((n) => {
          const [g, word] = GLYPH[n.kind];
          return '<li class="item" data-row tabindex="0" aria-selected="false">' +
            '<span class="item-glyph">' + glyph(g, word) + '</span>' +
            '<div class="item-main"><div class="item-title truncate">' + esc(n.title) + '</div>' +
            '<div class="item-reason truncate">' + esc(n.reason) + '</div></div>' +
            '<div class="item-repo">' + repoLabel(n.repo) + '<span class="mono item-ref">' + esc(n.ref) + '</span></div>' +
            '<div class="item-age num">' + D.age(n.ageMin) + '</div></li>';
        }).join('') + '</ul></section>';
      }).join('');

    const agents = D.agents.map((a) => {
      const waiting = a.state === 'waiting';
      return '<li class="rail-row">' + glyph(waiting ? 'wait' : 'run', waiting ? 'Waiting for you' : 'Working') +
        '<div class="rail-main"><div class="truncate">' + esc(a.repo.split('/')[1]) +
        ' <span class="mono muted">' + esc(a.branch) + '</span></div>' +
        '<div class="muted rail-sub">' + (waiting ? 'Waiting for you' : 'Working') + ', started ' + D.age(a.startedMin) + ' ago</div></div></li>';
    }).join('');

    const ICONS = { ci: 'activity', push: 'arrow-up-from-line', comment: 'message-square', review: 'eye', release: 'tag', merge: 'git-merge' };
    const activity = D.activity.slice(0, 7).map((e) =>
      '<li class="rail-row">' + icon(ICONS[e.kind]) + '<div class="rail-main"><div class="truncate">' + esc(e.text) + '</div>' +
      '<div class="muted rail-sub truncate">' + esc(e.repo) + '</div></div><span class="muted num rail-age">' + D.age(e.ageMin) + '</span></li>').join('');

    return '<header class="page-head"><div><h1>Needs you</h1>' +
      '<p class="lede">' + D.needs.length + ' items in ' + repos + ' repositories. ' + D.summary.critical +
      ' are urgent: a secret in uncommitted work, and an agent waiting for you.</p></div>' + jump + '</header>' +
      '<div class="filters" role="group" aria-label="Filter the list">' + FILTERS.map((x) => {
        const c = D.needs.filter((n) => !x.kinds || x.kinds.includes(n.kind)).length;
        return '<button class="chip" aria-pressed="' + (x.id === filter) + '" data-filter="' + x.id + '">' + x.label +
          '<span class="chip-count">' + c + '</span></button>';
      }).join('') + '</div>' +
      '<div class="cols"><div class="list">' + sections + '</div>' +
      '<aside class="rail" aria-label="Context"><section><h2 class="rail-head">Agents<span class="group-count">' + D.agents.length +
      '</span></h2><ul>' + agents + '</ul></section><section><h2 class="rail-head">Recent activity</h2><ul>' + activity + '</ul></section></aside></div>';
  }

  /* ---- Repos ---- */
  const CI = { pass: ['ok', 'Passing'], fail: ['fail', 'Failing'], running: ['run', 'Running'], none: ['none', 'No CI'] };
  const REPO_FILTERS = [
    { id: 'all', label: 'All', test: () => true },
    { id: 'needs', label: 'Needs you', test: (r) => r.needs > 0 },
    { id: 'local', label: 'Local changes', test: (r) => r.local && (r.local.dirty > 0 || r.local.ahead > 0) },
    { id: 'ci', label: 'CI failing', test: (r) => r.ci.state === 'fail' },
  ];

  function localCell(r) {
    const l = r.local;
    if (!l) return '<span class="muted">Not cloned</span>';
    const bits = [];
    if (l.state === 'local-only') bits.push('<span>Local only</span>');
    if (l.dirty) bits.push('<span>' + l.dirty + ' changed</span>');
    if (l.ahead) bits.push('<span class="updown" aria-label="' + l.ahead + ' ahead">' + icon('arrow-up', { size: 12 }) + l.ahead + '</span>');
    if (l.behind) bits.push('<span class="updown" aria-label="' + l.behind + ' behind">' + icon('arrow-down', { size: 12 }) + l.behind + '</span>');
    if (!bits.length) bits.push('<span class="muted">Clean</span>');
    return '<span class="local"><span class="mono truncate local-branch">' + esc(l.branch) + '</span>' + bits.join('') + '</span>';
  }

  function repos() {
    const f = REPO_FILTERS.find((x) => x.id === repoFilter);
    const sorted = D.repos.slice().sort((a, b) => (b.needs > 0) - (a.needs > 0) || a.health.score - b.health.score);
    const rows = sorted.filter(f.test);
    const atRisk = D.repos.filter((r) => r.local && (r.local.dirty > 0 || r.local.ahead > 0)).length;

    const body = rows.map((r, i) => {
      const [cg, cw] = CI[r.ci.state];
      const hk = healthKind(r.health.score);
      const agent = r.agent
        ? '<span class="agent-tag">' + icon('square-terminal', { size: 12 }) + (r.agent === 'waiting' ? 'Agent waiting' : 'Agent working') + '</span>' : '';
      return '<tr data-row tabindex="0" aria-selected="' + (i === 0) + '">' +
        '<td class="c-repo"><span class="repo-name">' + (r.owner ? '<span class="muted">' + esc(r.owner) + '/</span>' : '') +
        '<span class="repo-leaf">' + esc(r.name) + '</span>' +
        (r.private ? icon('lock', { size: 12, label: 'Private' }) : '') +
        (r.fork ? icon('git-fork', { size: 12, label: 'Fork of ' + r.fork }) : '') + agent + '</span></td>' +
        '<td class="c-health"><span class="cell">' + glyph(hk, healthWord(r.health.score)) + '<span>' + r.health.score + '</span></span></td>' +
        '<td class="c-spark hide-sm">' + spark(r.spark) + '</td>' +
        '<td class="num hide-sm">' + (r.prs == null ? '<span class="muted">—</span>' : r.prs) + '</td>' +
        '<td class="num hide-sm">' + (r.issues == null ? '<span class="muted">—</span>' : r.issues) + '</td>' +
        '<td class="c-ci"><span class="cell">' + glyph(cg, cw) + '<span class="hide-sm">' + cw + '</span></span></td>' +
        '<td class="c-local hide-md">' + localCell(r) + '</td>' +
        '<td class="num muted hide-sm">' + D.age(r.lastActivityMin) + '</td></tr>' +
        '<tr class="why"><td colspan="8"><div class="why-inner"><span class="why-lead">' + healthWord(r.health.score) + ', ' +
        r.health.score + ' of 100, because</span><ul>' + r.health.reasons.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul></div></td></tr>';
    }).join('');

    return '<header class="page-head"><div><h1>Repositories</h1>' +
      '<p class="lede">' + D.repos.length + ' repositories. ' + D.repos.filter((r) => r.needs > 0).length + ' need you, ' +
      D.summary.ciFailing + ' have failing CI, and ' + atRisk + ' hold work that exists only on this machine.</p></div>' + jump + '</header>' +
      '<div class="toolbar"><div class="filters" role="group" aria-label="Filter repositories">' + REPO_FILTERS.map((x) =>
        '<button class="chip" aria-pressed="' + (x.id === repoFilter) + '" data-repo-filter="' + x.id + '">' + x.label +
        '<span class="chip-count">' + D.repos.filter(x.test).length + '</span></button>').join('') + '</div>' +
      '<button class="sort">' + icon('list-filter') + '<span>Sorted by needs you, then health</span>' + icon('chevron-down', { size: 12 }) + '</button></div>' +
      '<div class="table-wrap"><table><thead><tr><th scope="col">Repository</th><th scope="col">Health</th>' +
      '<th scope="col" class="hide-sm">12 weeks</th><th scope="col" class="num hide-sm">Pull requests</th>' +
      '<th scope="col" class="num hide-sm">Issues</th><th scope="col">CI</th><th scope="col" class="hide-md">Local clone</th>' +
      '<th scope="col" class="num hide-sm">Updated</th></tr></thead><tbody>' + body + '</tbody></table></div>';
  }

  /* ---- Wiring ---- */
  const main = document.getElementById('main');
  const render = (view) => { main.innerHTML = view === 'repos' ? repos() : home(); };
  window.mock.startRouter(render);
  window.mock.startKeys();
  window.mock.startPalette();
  main.addEventListener('click', (e) => {
    const f = e.target.closest('[data-filter]');
    const rf = e.target.closest('[data-repo-filter]');
    if (f) { filter = f.dataset.filter; render('home'); }
    if (rf) { repoFilter = rf.dataset.repoFilter; render('repos'); }
  });
})();
