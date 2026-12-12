/*
 * Concept 2, Wall. One tile per repository. A tile is quiet when all is well
 * and lit when something is wrong or moving, so the wall is read by colour
 * before any text. The console on the right always holds the next action.
 */
(function () {
  const D = window.DEMO;
  const { glyph, esc, kindIcon, howIcon, counts, fullName, spark } = window.mock;
  const icon = window.icon;
  const C = counts();
  const short = (full) => full.split('/').pop();
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  const RANK = { now: 0, soon: 1, later: 2 };

  /* ---- Top bar ---- */
  const nav = [['Overview', true], ['Repositories'], ['Activity'], ['Statistics'], ['Agents']];
  document.getElementById('top').innerHTML =
    '<a class="brand" href="#"><span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i><i></i></span>repo-pulse</a>' +
    '<nav class="nav" aria-label="Views">' + nav.map(([n, on]) =>
      '<a href="#"' + (on ? ' aria-current="page"' : '') + '>' + n + '</a>').join('') + '</nav>' +
    '<button class="search" data-palette>' + icon('search', { size: 14 }) + '<span>Do something, or find a repository</span><kbd>Ctrl K</kbd></button>' +
    '<span class="sync"><span class="live-dot" aria-hidden="true"></span>Synced <span data-sync></span></span>' +
    '<button class="icon-btn" id="theme" aria-label="Switch theme">' + icon('sun', { size: 16 }) + '</button>';
  document.getElementById('theme').addEventListener('click', window.mock.toggleTheme);

  /* ---- Readouts: a big count on a state-coloured ground, one pip per item ---- */
  const pips = (list) => '<span class="pips" aria-hidden="true">' + list.map((c) => '<i class="pip ' + c + '"></i>').join('') + '</span>';
  function readouts() {
    const agents = D.inProgress.filter((p) => p.kind === 'agent').length;
    const live = D.inProgress.filter((p) => p.kind === 'agent' || p.kind === 'ci').length;
    const kinds = {};
    D.done.forEach((d) => { kinds[d.kind] = (kinds[d.kind] || 0) + 1; });
    const needsState = C.now ? 'now' : C.needs ? 'soon' : 'clear';
    return (
      '<section class="readouts" aria-label="Summary">' +
      '<div class="readout r-' + needsState + '">' +
      (C.needs ? '<span class="r-n">' + C.needs + '</span>' : glyph('ok', null, 44)) +
      '<div><h2>' + (C.needs ? 'Need you' : 'All clear') + '</h2><p>' +
      (C.needs ? [C.now && C.now + ' now', C.soon && C.soon + ' soon', C.later && C.later + ' can wait'].filter(Boolean).join(', ')
        : 'Nothing is waiting on you') + '</p>' +
      pips(D.needs.map((n) => 'pip-' + n.urgency)) + '</div></div>' +
      '<div class="readout r-moving"><span class="r-n">' + C.moving + '</span><div><h2>Moving</h2><p>' +
      plural(agents, 'agent', 'agents') + ' working, ' + (live - agents) + ' CI run, ' + (C.moving - live) + ' with you or others</p>' +
      pips(D.inProgress.map((p) => 'pip-moving' + (p.kind === 'agent' || p.kind === 'ci' ? ' is-live' : ''))) + '</div></div>' +
      '<div class="readout r-done"><span class="r-n">' + C.done + '</span><div><h2>Done this week</h2><p>' +
      [kinds.merged && kinds.merged + ' merged', kinds.review && plural(kinds.review, 'review', 'reviews'),
        kinds.resolved && kinds.resolved + ' cleared', kinds.release && plural(kinds.release, 'release', 'releases')].filter(Boolean).join(', ') + '</p>' +
      pips(D.done.map(() => 'pip-done')) + '</div></div></section>'
    );
  }

  /* ---- The wall ---- */
  const REASON = {
    'secret': () => 'Secret in uncommitted work',
    'agent-waiting': () => 'Agent is waiting for you',
    'review-requested': (n) => 'Review requested on ' + n.ref,
    'checks-failing': (n) => 'Checks failing on ' + n.ref,
    'conflict': (n) => 'Conflicts on ' + n.ref,
    'unanswered': (n) => 'Reply waiting on ' + n.ref,
    'unpushed': () => '7 commits not pushed',
    'uncommitted': () => '14 files not committed',
    'ci-default': () => 'CI failing on main',
    'stale-pr': (n) => 'Stale pull request ' + n.ref,
  };
  const tiles = D.repos.map((r) => {
    const name = fullName(r);
    const needs = D.needs.filter((n) => n.repo === name);
    const moving = D.inProgress.filter((p) => p.repo === name);
    const live = moving.find((p) => p.kind === 'agent' || p.kind === 'ci');
    const top = needs[0];
    const state = top ? top.urgency : live ? 'moving' : r.lastActivityMin > 20 * 24 * 60 ? 'asleep' : 'ok';
    const order = top ? RANK[top.urgency] : live ? 3 : state === 'ok' ? 4 : 5;
    return { r, name, needs, moving, live, top, state, order };
  }).sort((a, b) => a.order - b.order || D.needs.indexOf(a.top) - D.needs.indexOf(b.top) || a.r.lastActivityMin - b.r.lastActivityMin);

  function tile(t) {
    const r = t.r;
    const line = t.top ? REASON[t.top.kind](t.top)
      : t.live ? (t.live.kind === 'agent' ? 'Agent working' : 'CI running')
        : t.state === 'asleep' ? 'Quiet for ' + D.age(r.lastActivityMin) : r.health.reasons[0];
    const sub = t.top ? (t.needs.length > 1 ? 'and ' + (t.needs.length - 1) + ' more' : t.top.risk)
      : t.live ? t.live.detail : 'Active ' + D.age(r.lastActivityMin) + ' ago';
    const mark = t.top ? '<span class="disc disc-' + t.state + '">' + kindIcon(t.top.kind, { size: 14 }) + '</span>'
      : t.live ? glyph('run', null, 18) : glyph(t.state === 'ok' ? 'ok' : 'none', null, 18);
    const word = { now: 'Needs you now', soon: 'Needs you soon', later: 'Can wait', moving: 'Moving', ok: 'All good', asleep: 'Quiet' }[t.state];
    return (
      '<li><button class="tile t-' + t.state + '" data-repo="' + esc(t.name) + '" aria-pressed="false" aria-label="' +
      esc(r.name) + ': ' + word + '. ' + esc(line) + '">' +
      '<span class="tile-top">' + mark + '<span class="tile-name truncate">' + esc(r.name) + '</span>' +
      (r.private ? icon('lock', { size: 12, label: 'Private' }) : '') +
      (t.top && t.live ? '<span class="tile-live" title="' + (t.live.kind === 'agent' ? 'Agent working' : 'CI running') + '">' + glyph('run', null, 14) + '</span>' : '') +
      '</span>' +
      '<span class="tile-line truncate">' + esc(line) + '</span>' +
      '<span class="tile-foot"><span class="tile-sub truncate">' + esc(sub) + '</span>' + spark(r.spark, { w: 56, h: 16 }) + '</span>' +
      '</button></li>'
    );
  }
  function wall() {
    const lit = tiles.filter((t) => t.order < 4).length;
    return (
      '<section class="wall" aria-labelledby="h-wall">' +
      '<header class="sec-head"><h2 id="h-wall">' + tiles.length + ' repositories</h2>' +
      '<p class="muted">' + (lit ? lit + ' lit, ' + (tiles.length - lit) + ' quiet. A quiet tile needs nothing.' : 'All quiet.') + '</p></header>' +
      '<ul class="tiles">' + tiles.map(tile).join('') + '</ul></section>'
    );
  }

  /* ---- The console: the next action, then the queue ---- */
  const btn = (n, primary) =>
    '<button class="btn' + (primary ? ' btn-primary' : '') + '" data-act="' + n.id + ':p">' +
    howIcon(n.primary.how, { size: 14 }) + '<span>' + esc(n.primary.label) + '</span></button>';
  function nextCard(n) {
    return (
      '<div class="next n-' + n.urgency + '" data-row aria-selected="true">' +
      '<p class="next-kicker"><span class="disc disc-' + n.urgency + '">' + kindIcon(n.kind, { size: 14 }) + '</span>' +
      '<span class="mono">' + esc(short(n.repo)) + '</span><span class="muted">' + D.age(n.ageMin) + '</span></p>' +
      '<h3>' + esc(n.title) + '</h3>' +
      '<p class="evidence">' + esc(n.evidence) + '</p>' +
      '<p class="risk">' + esc(n.risk) + '</p>' +
      '<div class="next-actions">' + btn(n, true) +
      n.more.map((m, i) => '<button class="btn btn-quiet" data-act="' + n.id + ':' + i + '">' + howIcon(m.how, { size: 14 }) + '<span>' + esc(m.label) + '</span></button>').join('') +
      '</div></div>'
    );
  }
  const queueRow = (n) =>
    '<li class="q" data-row aria-selected="false"><span class="disc disc-' + n.urgency + '">' + kindIcon(n.kind, { size: 14 }) + '</span>' +
    '<div class="q-text"><p class="q-title truncate">' + esc(REASON[n.kind](n)) + '</p>' +
    '<p class="q-sub truncate"><span class="mono">' + esc(short(n.repo)) + '</span> ' + esc(n.risk) + '</p></div>' + btn(n, false) + '</li>';

  function consoleHtml(repoName) {
    if (repoName) {
      const t = tiles.find((x) => x.name === repoName);
      const done = D.done.filter((d) => d.repo === repoName);
      return (
        '<header class="sec-head"><h2 id="h-console" class="mono">' + esc(repoName) + '</h2>' +
        '<button class="btn btn-quiet" id="back">' + icon('x', { size: 14 }) + '<span>Show the queue</span></button></header>' +
        (t.needs.length ? nextCard(t.needs[0]) + '<ul class="queue">' + t.needs.slice(1).map(queueRow).join('') + '</ul>'
          : '<p class="calm">' + glyph('ok', null, 16) + 'Nothing here needs you.</p>') +
        (t.moving.length ? '<h3 class="sub-h">Moving</h3><ul class="plain">' + t.moving.map((p) =>
          '<li>' + glyph(p.kind === 'agent' || p.kind === 'ci' ? 'run' : 'info', null, 14) + '<span class="truncate">' + esc(p.title) + ', ' + esc(p.detail.charAt(0).toLowerCase() + p.detail.slice(1)) + '</span></li>').join('') + '</ul>' : '') +
        (done.length ? '<h3 class="sub-h">Done this week</h3><ul class="plain">' + done.map((d) =>
          '<li>' + glyph('ok', null, 14) + '<span class="truncate">' + esc(d.title) + '</span><span class="muted">' + D.age(d.ageMin) + '</span></li>').join('') + '</ul>' : '')
      );
    }
    if (!C.needs) {
      return (
        '<header class="sec-head"><h2 id="h-console">Next</h2></header>' +
        '<div class="next n-clear"><h3>Nothing to do here.</h3>' +
        '<p class="muted">Reviews answered, branches pushed, checks passing. The wall lights up when that changes.</p></div>'
      );
    }
    const rest = D.needs.slice(1);
    const shown = rest.slice(0, 6);
    return (
      '<header class="sec-head"><h2 id="h-console">Next</h2>' +
      '<p class="muted keys"><kbd>J</kbd><kbd>K</kbd> move <kbd>Enter</kbd> act</p></header>' +
      nextCard(D.needs[0]) +
      '<ul class="queue">' + shown.map(queueRow).join('') + '</ul>' +
      (rest.length > shown.length ? '<p class="more muted">' + (rest.length - shown.length) + ' more in the queue</p>' : '')
    );
  }

  /* ---- The river: twelve weeks of your own commits, one band per repository ---- */
  function river() {
    const W = 1392, H = 112, mid = 50, n = D.days.length;
    const totals = D.repos.map((r) => ({ name: fullName(r), days: D.repoDays[fullName(r)], sum: D.repoDays[fullName(r)].reduce((a, b) => a + b, 0) }))
      .sort((a, b) => b.sum - a.sum);
    const top = totals.slice(0, 5);
    const other = { name: 'Everything else', days: D.days.map((_, i) => totals.slice(5).reduce((a, t) => a + t.days[i], 0)) };
    /* Centre the big bands: smaller ones stack outwards on both sides. */
    const layers = [top[4], top[2], top[0], top[1], top[3], other];
    const shade = [3, 1, 0, 2, 4, 5];
    const smooth = (arr) => arr.map((_, i) => (0.25 * (arr[i - 1] ?? arr[i]) + 0.5 * arr[i] + 0.25 * (arr[i + 1] ?? arr[i])));
    const vals = layers.map((l) => smooth(l.days));
    const total = D.days.map((_, i) => vals.reduce((a, v) => a + v[i], 0));
    const scale = (mid * 2 - 12) / Math.max(...total);
    const x = (i) => (i / (n - 1)) * W;
    const edge = (pts, back) => {
      const p = back ? pts.slice().reverse() : pts;
      let d = '';
      for (let i = 0; i < p.length; i++) {
        if (i === 0) { d += (back ? 'L' : 'M') + p[0][0].toFixed(1) + ' ' + p[0][1].toFixed(1); continue; }
        const mx = (p[i - 1][0] + p[i][0]) / 2;
        d += 'C' + mx.toFixed(1) + ' ' + p[i - 1][1].toFixed(1) + ' ' + mx.toFixed(1) + ' ' + p[i][1].toFixed(1) + ' ' + p[i][0].toFixed(1) + ' ' + p[i][1].toFixed(1);
      }
      return d;
    };
    let acc = total.map((t) => mid - (t * scale) / 2);
    let paths = '';
    vals.forEach((v, li) => {
      const upper = acc.map((y, i) => [x(i), y]);
      acc = acc.map((y, i) => y + v[i] * scale);
      const lower = acc.map((y, i) => [x(i), y]);
      paths += '<path class="band band-' + shade[li] + '" d="' + edge(upper, false) + edge(lower, true) + 'Z"><title>' + esc(layers[li].name) + '</title></path>';
    });
    let marks = '';
    D.days.forEach((d, i) => {
      for (let k = 0; k < d.merged; k++) marks += '<circle class="merged" cx="' + x(i).toFixed(1) + '" cy="' + (H - 22 - k * 7) + '" r="2.5"/>';
    });
    let weeks = '';
    for (let w = 0; w < 12; w++) {
      const i = w * 7 + 1; /* Mondays */
      weeks += '<line class="week-line" x1="' + x(i).toFixed(1) + '" y1="0" x2="' + x(i).toFixed(1) + '" y2="' + (H - 14) + '"/>';
      if (w % 2 === 1 || w === 11) weeks += '<text class="week-label" x="' + (x(i) + 4).toFixed(1) + '" y="' + (H - 2) + '">' + (w === 11 ? 'This week' : (11 - w) + ' weeks ago') + '</text>';
    }
    const sum = (k) => D.days.reduce((a, d) => a + d[k], 0);
    return (
      '<section class="river" aria-labelledby="h-river">' +
      '<header class="sec-head"><h2 id="h-river">Twelve weeks</h2>' +
      '<p class="muted">' + sum('commits') + ' commits of yours, ' + sum('merged') + ' pull requests merged, ' + sum('reviews') + ' reviews. Band width is commits per day; each dot is a merge.</p>' +
      '<ul class="river-key">' + [top[0], top[1], top[2]].map((t, i) =>
        '<li><i class="band-' + i + '"></i>' + esc(short(t.name)) + '</li>').join('') + '</ul></header>' +
      '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="Your commits per day over twelve weeks, by repository">' +
      weeks + paths + marks +
      '<circle class="today" cx="' + (W - 3) + '" cy="' + mid + '" r="3"/></svg></section>'
    );
  }

  /* ---- Page ---- */
  document.getElementById('main').innerHTML =
    readouts() + '<div class="deck">' + wall() +
    '<aside class="console" aria-labelledby="h-console" id="console">' + consoleHtml(null) + '</aside></div>' + river();

  const consoleEl = document.getElementById('console');
  function show(repoName) {
    consoleEl.innerHTML = consoleHtml(repoName);
    document.querySelectorAll('.tile').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.repo === repoName)));
  }
  document.addEventListener('click', (e) => {
    const t = e.target.closest('.tile');
    if (t) show(t.getAttribute('aria-pressed') === 'true' ? null : t.dataset.repo);
    if (e.target.closest('#back')) show(null);
  });

  window.mock.startClock();
  window.mock.startKeys();
  window.mock.startPalette();
})();
