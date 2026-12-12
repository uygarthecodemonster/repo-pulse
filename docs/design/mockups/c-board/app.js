/* Mockup C, "Board": a status board. Home is grouped by repository, and each
   group header is tinted by the worst state among its items. */
(function () {
  const D = window.DEMO;
  const { glyph, strip, fullName, healthKind, healthWord, esc } = window.mock;
  const icon = window.icon;
  const repoByName = Object.fromEntries(D.repos.map((r) => [fullName(r), r]));

  const STATE = {
    'secret': 'fail', 'checks-failing': 'fail', 'ci-default': 'fail',
    'conflict': 'warn', 'unpushed': 'warn', 'uncommitted': 'warn', 'stale-pr': 'warn',
    'agent-waiting': 'wait', 'review-requested': 'wait', 'unanswered': 'wait',
  };
  const WORD = { fail: 'Broken', warn: 'At risk', wait: 'Waiting for you' };
  const ORDER = ['fail', 'warn', 'wait'];
  const CI = { pass: ['ok', 'Passing'], fail: ['fail', 'Failing'], running: ['run', 'Running'], none: ['none', 'No CI'] };
  let only = null;
  let query = '';

  /* ---- Top bar ---- */
  const NAV = [
    { id: 'home', label: 'Needs you', count: D.summary.needs },
    { id: 'repos', label: 'Repositories' },
    { id: 'activity', label: 'Activity' },
    { id: 'stats', label: 'Statistics' },
    { id: 'agents', label: 'Agents', count: D.summary.agentsActive },
    { id: 'weekly', label: 'Weekly review' },
  ];
  document.getElementById('nav').innerHTML = NAV.map((n) => {
    const live = n.id === 'home' || n.id === 'repos';
    const inner = n.label + (n.count != null ? '<span class="nav-count">' + n.count + '</span>' : '');
    return live
      ? '<a class="nav-item" href="#' + n.id + '" data-nav="' + n.id + '">' + inner + '</a>'
      : '<span class="nav-item is-inert" title="Not part of this mockup">' + inner + '</span>';
  }).join('');
  const rl = D.sync.rateLimit;
  document.getElementById('top-right').innerHTML =
    '<span class="sync">Synced ' + D.sync.lastSyncSecondsAgo + 's ago, GitHub ' + rl.remaining.toLocaleString('en') + ' of ' + rl.limit.toLocaleString('en') + ' left</span>' +
    '<button class="icon-btn" aria-label="Sync now">' + icon('refresh-cw') + '</button>' +
    '<button class="jump" data-palette>' + icon('search', { size: 14 }) + '<span>Jump to</span><kbd>Ctrl</kbd><kbd>K</kbd></button>' +
    '<button class="icon-btn" id="theme" aria-label="Switch theme">' + icon('sun') + '</button>';
  document.getElementById('theme').addEventListener('click', window.mock.toggleTheme);

  const lock = (r) => (r && r.private ? icon('lock', { size: 12, label: 'Private' }) : '');
  function localWords(r) {
    const l = r.local;
    if (!l) return 'Not cloned';
    const bits = [];
    if (l.state === 'local-only') bits.push('local only');
    if (l.dirty) bits.push(l.dirty + ' changed');
    if (l.ahead) bits.push(l.ahead + ' ahead');
    if (l.behind) bits.push(l.behind + ' behind');
    return bits.join(', ') || 'Clean';
  }

  /* ---- Home: grouped by repository ---- */
  function home() {
    const groups = [];
    D.needs.forEach((n) => {
      let g = groups.find((x) => x.repo === n.repo);
      if (!g) { g = { repo: n.repo, items: [] }; groups.push(g); }
      g.items.push(n);
    });
    const counts = ORDER.map((s) => [s, D.needs.filter((n) => STATE[n.kind] === s).length]);

    const board = groups.map((g) => {
      const items = g.items.filter((n) => !only || STATE[n.kind] === only);
      if (!items.length) return '';
      const r = repoByName[g.repo];
      const worst = ORDER.find((s) => g.items.some((n) => STATE[n.kind] === s));
      const [cg, cw] = CI[r.ci.state];
      return '<section class="group" aria-label="' + esc(g.repo) + '">' +
        '<header class="group-head tint-' + worst + '"><span class="group-name">' +
        (r.owner ? '<span class="owner">' + esc(r.owner) + '/</span>' : '') + esc(r.name) + lock(r) + '</span>' +
        '<span class="group-meta"><span class="meta">' + glyph(healthKind(r.health.score), healthWord(r.health.score), 14) + 'Health ' + r.health.score + '</span>' +
        '<span class="meta hide-sm">' + glyph(cg, cw, 14) + (r.ci.state === 'none' ? cw : 'CI ' + cw.toLowerCase()) + '</span>' +
        '<span class="meta hide-sm">' + icon('hard-drive', { size: 14 }) + localWords(r) + '</span></span></header>' +
        '<ul>' + items.map((n) => {
          const s = STATE[n.kind];
          return '<li class="item" data-row tabindex="0" aria-selected="false">' + glyph(s, WORD[s]) +
            '<span class="item-title truncate">' + esc(n.title) + '</span>' +
            '<span class="item-reason truncate">' + esc(n.reason) + '</span>' +
            '<span class="item-ref mono truncate">' + esc(n.ref) + '</span><span class="item-age num">' + D.age(n.ageMin) + '</span></li>';
        }).join('') + '</ul></section>';
    }).join('');

    const agents = D.agents.map((a) => {
      const waiting = a.state === 'waiting';
      return '<li class="side-row">' + glyph(waiting ? 'wait' : 'run', waiting ? 'Waiting for you' : 'Working') +
        '<div class="side-main"><div class="truncate"><strong>' + esc(a.repo.split('/')[1]) + '</strong> <span class="mono muted">' + esc(a.branch) + '</span></div>' +
        '<div class="muted side-sub">' + (waiting ? 'Waiting for you for ' + D.age(a.lastMin) : 'Working for ' + D.age(a.startedMin)) + ', ' + a.toolCalls + ' tool calls</div></div></li>';
    }).join('');
    const ICONS = { ci: 'activity', push: 'arrow-up-from-line', comment: 'message-square', review: 'eye', release: 'tag', merge: 'git-merge' };
    const activity = D.activity.map((e) =>
      '<li class="side-row">' + icon(ICONS[e.kind]) + '<div class="side-main"><div class="truncate">' + esc(e.text) + '</div>' +
      '<div class="muted side-sub truncate">' + esc(e.repo) + ', ' + esc(e.actor) + '</div></div><span class="muted num side-sub">' + D.age(e.ageMin) + '</span></li>').join('');

    return '<div class="summary"><h1>' + D.needs.length + ' things need you, in ' + groups.length + ' repositories</h1>' +
      '<div class="counts" role="group" aria-label="Filter by state">' + counts.map(([s, c]) =>
        '<button class="count" aria-pressed="' + (only === s) + '" data-only="' + s + '">' + glyph(s, '') + '<span><strong>' + c + '</strong> ' + WORD[s].toLowerCase() + '</span></button>').join('') +
      '</div></div>' +
      '<div class="cols"><div class="board">' + board + '</div>' +
      '<aside class="side" aria-label="Context"><section><h2>Agents now</h2><ul>' + agents + '</ul></section>' +
      '<section><h2>Recent activity</h2><ul>' + activity + '</ul></section></aside></div>';
  }

  /* ---- Repos: a status matrix in two groups ---- */
  function repos() {
    const match = (r) => fullName(r).toLowerCase().includes(query.toLowerCase());
    const sorted = D.repos.filter(match).sort((a, b) => a.health.score - b.health.score);
    const parts = [
      ['Needs you', sorted.filter((r) => r.needs > 0)],
      ['Quiet', sorted.filter((r) => !r.needs)],
    ];
    const row = (r) => {
      const [cg, cw] = CI[r.ci.state];
      const agent = r.agent === 'waiting' ? glyph('wait', 'Waiting for you') + '<span>Waiting</span>'
        : r.agent ? glyph('run', 'Working') + '<span>Working</span>' : '<span class="muted">—</span>';
      return '<tr data-row tabindex="0" aria-selected="false" title="' + esc(healthWord(r.health.score) + ': ' + r.health.reasons.join('; ')) + '">' +
        '<td><div class="repo-cell"><span class="repo-name">' + (r.owner ? '<span class="owner">' + esc(r.owner) + '/</span>' : '') + '<strong>' + esc(r.name) + '</strong>' + lock(r) +
        (r.fork ? icon('git-fork', { size: 12, label: 'Fork of ' + r.fork }) : '') + '</span>' +
        '<span class="repo-why truncate">' + esc(r.health.reasons[0]) + '</span></div></td>' +
        '<td><span class="cell">' + glyph(healthKind(r.health.score), healthWord(r.health.score)) + r.health.score + '</span></td>' +
        '<td class="hide-sm">' + strip(r.spark) + '</td>' +
        '<td><span class="cell">' + glyph(cg, cw) + '<span class="hide-sm">' + cw + '</span></span></td>' +
        '<td class="num hide-sm">' + (r.prs == null ? '<span class="muted">—</span>' : r.prs) + '</td>' +
        '<td class="num hide-sm">' + (r.issues == null ? '<span class="muted">—</span>' : r.issues) + '</td>' +
        '<td class="hide-md"><span class="local">' + (r.local ? '<span class="mono truncate">' + esc(r.local.branch) + '</span>' : '') + '<span class="' + (r.local && localWords(r) !== 'Clean' ? '' : 'muted') + '">' + localWords(r) + '</span></span></td>' +
        '<td class="hide-md"><span class="cell">' + agent + '</span></td>' +
        '<td class="num muted hide-sm">' + D.age(r.lastActivityMin) + '</td></tr>';
    };
    const body = parts.map(([title, list]) => (list.length
      ? '<tbody><tr class="band"><th colspan="9" scope="rowgroup">' + title + '<span class="band-count">' + list.length + '</span></th></tr>' + list.map(row).join('') + '</tbody>'
      : '')).join('');

    return '<div class="summary"><h1>' + D.repos.length + ' repositories, ' + D.repos.filter((r) => r.needs > 0).length + ' need you</h1>' +
      '<label class="filter">' + icon('search', { size: 14 }) + '<span class="sr-only">Filter repositories</span>' +
      '<input id="q" type="text" placeholder="Filter repositories" value="' + esc(query) + '" autocomplete="off" spellcheck="false"></label></div>' +
      '<div class="table-wrap"><table><thead><tr><th scope="col">Repository</th><th scope="col">Health</th><th scope="col" class="hide-sm">12 weeks</th>' +
      '<th scope="col">CI</th><th scope="col" class="num hide-sm">Pull requests</th><th scope="col" class="num hide-sm">Issues</th>' +
      '<th scope="col" class="hide-md">Local clone</th><th scope="col" class="hide-md">Agent</th><th scope="col" class="num hide-sm">Updated</th></tr></thead>' +
      (body || '<tbody><tr><td colspan="9" class="muted">No repository matches “' + esc(query) + '”. Clear the filter to see all ' + D.repos.length + '.</td></tr></tbody>') +
      '</table></div>';
  }

  /* ---- Wiring ---- */
  const main = document.getElementById('main');
  const render = (view) => { main.innerHTML = view === 'repos' ? repos() : home(); };
  window.mock.startRouter(render);
  window.mock.startKeys();
  window.mock.startPalette();
  main.addEventListener('click', (e) => {
    const b = e.target.closest('[data-only]');
    if (b) { only = only === b.dataset.only ? null : b.dataset.only; render('home'); }
  });
  main.addEventListener('input', (e) => {
    if (e.target.id !== 'q') return;
    query = e.target.value;
    render('repos');
    const q = document.getElementById('q');
    q.focus(); q.setSelectionRange(query.length, query.length);
  });
})();
