/*
 * The chosen overview: Lanes, with the fleet strip and the river grafted in.
 *
 * The page is three zones, left to right: what needs you, what is moving,
 * what is done. The zone a thing sits in is its state. Above them, one small
 * tile per repository shows where the trouble is and filters the zones.
 * Below, twelve weeks of work give progress a longer horizon.
 */
(function () {
  const D = window.DEMO;
  const { glyph, esc, kindIcon, howIcon, fullName, URGENCY_WORD } = window.mock;
  const icon = window.icon;
  const short = (full) => full.split('/').pop();
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  const RANK = { now: 0, soon: 1, later: 2 };
  const isLive = (p) => p.kind === 'agent' || p.kind === 'ci' || p.kind === 'mission';
  let filter = null; /* a repository's full name, or null for everything */

  /* ---- Top bar ---- */
  const nav = [['Overview', true], ['Repositories'], ['Activity'], ['Statistics'], ['Agents']];
  document.getElementById('top').innerHTML =
    '<a class="brand" href="#"><span class="brand-mark" aria-hidden="true"></span>repo-pulse</a>' +
    '<nav class="nav" aria-label="Views">' + nav.map(([n, on]) =>
      '<a href="#"' + (on ? ' aria-current="page"' : '') + '>' + n + '</a>').join('') + '</nav>' +
    '<button class="search" data-palette>' + icon('search', { size: 14 }) + '<span>Do something, or find a repository</span><kbd>Ctrl K</kbd></button>' +
    '<span class="sync" title="GitHub budget: 4,312 of 5,000 requests left">' +
    '<span class="live-dot" aria-hidden="true"></span>Synced <span data-sync></span></span>' +
    '<button class="icon-btn" id="theme" aria-label="Switch theme">' + icon('sun', { size: 16 }) + '</button>';
  document.getElementById('theme').addEventListener('click', window.mock.toggleTheme);

  /* ---- What is in view, given the filter ---- */
  function view() {
    const keep = (x) => !filter || x.repo === filter;
    const needs = D.needs.filter(keep), moving = D.inProgress.filter(keep), done = D.done.filter(keep);
    const by = (u) => needs.filter((n) => n.urgency === u).length;
    return { needs, moving, done, now: by('now'), soon: by('soon'), later: by('later') };
  }

  /* ---- Headline: the three counts as one sentence ---- */
  function headline(v) {
    const say = v.needs.length === 0
      ? '<strong class="t-done">Nothing needs you.</strong> '
      : '<strong class="t-needs' + (v.now ? '' : ' is-soon') + '">' + (v.now ? plural(v.now, 'thing', 'things') + ' can\'t wait'
        : plural(v.needs.length, 'thing needs', 'things need') + ' you') + '.</strong> ';
    return (
      '<p class="head-date">' + (filter
        ? '<span class="mono">' + esc(filter) + '</span><button class="btn btn-quiet" id="unfilter">' + icon('x', { size: 14 }) + '<span>Show everything</span></button>'
        : 'Saturday 12 December, 14:18') + '</p>' +
      '<h1>' + say + '<span class="t-moving">' + (v.moving.length === 1 ? '1 is moving.' : v.moving.length + ' are moving.') + '</span> ' +
      '<span class="t-done">' + v.done.length + ' done this week.</span></h1>'
    );
  }

  /* ---- The fleet: one small tile per repository, coloured by its worst state ---- */
  const fleet = D.repos.map((r) => {
    const name = fullName(r);
    const needs = D.needs.filter((n) => n.repo === name);
    const live = D.inProgress.find((p) => p.repo === name && isLive(p));
    const top = needs[0];
    /* A project set aside on purpose raises nothing, whatever is open in it. */
    const state = r.setAside ? 'aside' : top ? top.urgency : live ? 'moving' : r.lastActivityMin > 20 * 24 * 60 ? 'asleep' : 'ok';
    const order = { now: 0, soon: 1, later: 2, moving: 3, ok: 4, asleep: 5, aside: 6 }[state];
    return { r, name, needs, live, top, state, order };
  }).sort((a, b) => a.order - b.order || D.needs.indexOf(a.top) - D.needs.indexOf(b.top) || a.r.lastActivityMin - b.r.lastActivityMin);
  const STATE_WORD = { now: 'needs you now', soon: 'needs you soon', later: 'can wait', moving: 'moving', ok: 'all good', asleep: 'quiet', aside: 'set aside' };
  function fleetHtml() {
    return (
      '<ul class="fleet" aria-label="Repositories, most urgent first">' + fleet.map((t) => {
        const mark = t.state === 'aside' ? icon('pause', { size: 14 }) : t.top ? '<span class="disc disc-sm disc-' + t.state + '">' + kindIcon(t.top.kind, { size: 12 }) + '</span>'
          : t.live ? glyph('run', null, 16) : glyph(t.state === 'ok' ? 'ok' : 'none', null, 16);
        return (
          '<li><button class="chip c-' + t.state + '" data-repo="' + esc(t.name) + '" aria-pressed="' + (filter === t.name) + '" aria-label="' +
          esc(t.r.name) + ', ' + STATE_WORD[t.state] + (t.r.setAside ? ' ' + t.r.setAside : '') + '"' +
          (t.r.setAside ? ' title="Set aside ' + esc(t.r.setAside) + '"' : '') + '>' + mark + '<span class="truncate">' + esc(t.r.name) + '</span>' +
          (t.needs.length > 1 ? '<span class="chip-n">' + t.needs.length + '</span>' : '') +
          (t.top && t.live ? glyph('run', null, 12) : '') + '</button></li>'
        );
      }).join('') + '</ul>'
    );
  }

  /* ---- Lane: needs you ---- */
  const btn = (n, primary) =>
    '<button class="btn' + (primary ? ' btn-primary' : '') + '" data-act="' + n.id + ':p">' +
    howIcon(n.primary.how, { size: 14 }) + '<span>' + esc(n.primary.label) + '</span></button>';

  function bigCard(n, first) {
    return (
      '<li class="card card-' + n.urgency + '" data-row aria-selected="' + first + '">' +
      '<span class="disc disc-lg disc-' + n.urgency + '">' + kindIcon(n.kind, { size: 18 }) + '</span>' +
      '<div class="card-body">' +
      '<p class="card-kicker"><span class="tag tag-' + n.urgency + '">' + URGENCY_WORD[n.urgency] + '</span><span class="mono">' + esc(short(n.repo)) + '</span><span class="muted">' + D.age(n.ageMin) + '</span></p>' +
      '<h3>' + esc(n.title) + '</h3>' +
      '<p class="evidence">' + esc(n.evidence) + '</p>' +
      '<p class="risk">' + esc(n.risk) + '</p>' +
      '<div class="card-actions">' + btn(n, first) +
      n.more.map((m, i) => '<button class="btn btn-quiet" data-act="' + n.id + ':' + i + '">' + howIcon(m.how, { size: 14 }) + '<span>' + esc(m.label) + '</span></button>').join('') +
      '</div></div></li>'
    );
  }
  function row(n) {
    return (
      '<li class="item item-' + n.urgency + '" data-row aria-selected="false">' +
      '<span class="disc disc-' + n.urgency + '" title="' + URGENCY_WORD[n.urgency] + '">' + kindIcon(n.kind, { size: 15 }) + '</span>' +
      '<div class="item-text"><p class="item-title truncate">' + esc(n.title) + '</p>' +
      '<p class="item-sub truncate"><span class="mono">' + esc(short(n.repo)) + '</span> ' + esc(n.risk) + '</p></div>' +
      btn(n, false) + '</li>'
    );
  }
  function needsLane(v) {
    if (!v.needs.length) {
      return (
        '<section class="lane lane-clear" aria-labelledby="l-needs">' +
        '<header class="lane-head">' + glyph('ok', null, 40) + '<div><h2 id="l-needs">Need you</h2>' +
        '<p>Nothing is waiting on you' + (filter ? ' here' : '') + '</p></div></header>' +
        '<div class="clear"><p class="clear-title">All clear.</p>' +
        '<p class="muted">Reviews answered, branches pushed, checks passing. Checked <span data-sync></span>.</p></div></section>'
      );
    }
    /* What cannot wait gets a card. With nothing that urgent, the first thing in the queue does. */
    const cards = v.now ? v.needs.filter((n) => n.urgency === 'now') : v.needs.slice(0, 1);
    const rest = v.needs.filter((n) => !cards.includes(n));
    const parts = [v.now && v.now + ' now', v.soon && v.soon + ' soon', v.later && v.later + ' can wait'].filter(Boolean).join(', ');
    return (
      '<section class="lane lane-needs' + (v.now ? ' has-now' : '') + '" aria-labelledby="l-needs">' +
      '<header class="lane-head"><span class="lane-n">' + v.needs.length + '</span><div><h2 id="l-needs">' + (v.needs.length === 1 ? 'Needs you' : 'Need you') + '</h2>' +
      '<p>' + parts + '</p></div></header>' +
      '<ul class="cards">' + cards.map((n, i) => bigCard(n, i === 0)).join('') + '</ul>' +
      '<ul class="items">' + rest.map(row).join('') + '</ul></section>'
    );
  }

  /* ---- Lane: moving ---- */
  const MOVING_WORD = { agent: 'Agent working', ci: 'CI running' };
  function trace(seed) {
    /* A short activity trace: tool calls per minute for the last quarter hour. */
    let a = seed;
    const bars = [];
    for (let i = 0; i < 16; i++) { a = (a * 9301 + 49297) % 233280; bars.push(2 + Math.round((a / 233280) * 10)); }
    return '<svg class="trace" width="64" height="14" viewBox="0 0 64 14" aria-hidden="true">' +
      bars.map((h, i) => '<rect x="' + i * 4 + '" y="' + (14 - h) + '" width="2.5" height="' + h + '" rx="1"/>').join('') + '</svg>';
  }
  function movingRow(p, i) {
    const live = isLive(p);
    const extra = p.kind === 'agent' ? trace(7 + i * 13)
      : p.progress ? '<span class="bar" role="img" aria-label="' + Math.round(p.progress * 100) + ' percent"><span style="width:' + Math.round(p.progress * 100) + '%"></span></span>' : '';
    return (
      '<li class="item item-moving' + (live ? ' is-live' : '') + '">' +
      '<span class="disc disc-moving' + (live ? '' : ' disc-soft') + '">' + (live ? glyph('run', null, 16) : kindIcon(p.kind, { size: 15 })) + '</span>' +
      '<div class="item-text"><p class="item-title truncate">' + (MOVING_WORD[p.kind] || esc(p.title)) + '</p>' +
      '<p class="item-sub truncate"><span class="mono">' + esc(short(p.repo)) + '</span> ' + esc(p.detail) + '</p></div>' +
      '<span class="item-end">' + extra + '<span class="muted since">' + D.age(p.sinceMin) + '</span></span></li>'
    );
  }
  function movingLane(v) {
    const count = (...kinds) => v.moving.filter((p) => kinds.includes(p.kind)).length;
    const agents = count('agent'), teams = count('mission'), runs = count('ci'), others = count('in-review', 'ready');
    const parts = [agents && plural(agents, 'agent', 'agents'), teams && plural(teams, 'team', 'teams'), runs && plural(runs, 'CI run', 'CI runs'),
      others && others + ' with other people'].filter(Boolean).join(', ');
    return (
      '<section class="lane lane-moving" aria-labelledby="l-moving">' +
      '<header class="lane-head"><span class="lane-n">' + v.moving.length + '</span><div><h2 id="l-moving">Moving</h2>' +
      '<p>' + (v.moving.length ? parts || 'Your own work in progress' : 'Nothing in flight') + '</p></div></header>' +
      '<ul class="items">' + v.moving.map(movingRow).join('') + '</ul></section>'
    );
  }

  /* ---- Lane: done. The week as stacks of bricks, one brick per thing done. ---- */
  function bricks() {
    const key = filter;
    const days = D.days.slice(-6).map((d, i) => key
      ? { commits: D.repoDays[key][D.days.length - 6 + i], merged: 0, reviews: 0, resolved: 0 } : d); /* Monday to today, a Saturday */
    const names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const size = 10, gap = 2, perRow = 4, colW = perRow * (size + gap) - gap, colGap = 12;
    const sum = (k) => days.reduce((a, d) => a + d[k], 0);
    const stacks = days.map((day) => [].concat(
      Array(day.merged).fill('merged'), Array(day.reviews).fill('review'),
      Array(day.resolved).fill('cleared'), Array(day.commits).fill('commit')));
    const rows = Math.max(2, ...stacks.map((m) => Math.ceil(m.length / perRow)));
    const base = rows * (size + gap);
    let out = '';
    for (let d = 0; d < 7; d++) {
      const x0 = d * (colW + colGap);
      (stacks[d] || []).forEach((m, i) => {
        const x = x0 + (i % perRow) * (size + gap);
        const y = base - size - Math.floor(i / perRow) * (size + gap);
        out += '<rect class="brick brick-' + m + '" x="' + x + '" y="' + y + '" width="' + size + '" height="' + size +
          '" rx="' + (m === 'cleared' ? size / 2 : 2) + '"/>';
      });
      if (!stacks[d]) out += '<rect class="brick-ghost" x="' + (x0 + 0.5) + '" y="' + (base - size + 0.5) + '" width="' + (colW - 1) + '" height="' + (size - 1) + '" rx="2"/>';
      out += '<text class="brick-day' + (d === days.length - 1 ? ' is-today' : '') + '" x="' + (x0 + colW / 2) + '" y="' + (base + 15) + '" text-anchor="middle">' + names[d] + '</text>';
    }
    const W = 7 * (colW + colGap) - colGap;
    const more = D.week.resolved - D.week.resolvedBefore;
    return (
      '<figure class="week">' +
      '<figcaption><span class="week-title">Built this week</span>' +
      '<span class="muted">' + (key ? sum('commits') + ' commits of yours' : more > 0 ? more + ' more cleared than last week' : 'About the same as last week') + '</span></figcaption>' +
      '<svg class="bricks" viewBox="0 0 ' + W + ' ' + (base + 20) + '" role="img" aria-label="' +
      sum('commits') + ' commits, ' + sum('merged') + ' pull requests merged, ' + sum('reviews') + ' reviews and ' + sum('resolved') + ' problems cleared since Monday">' + out + '</svg>' +
      (key ? '' : '<ul class="legend">' +
      '<li><span class="key brick-merged"></span>' + sum('merged') + ' merged</li>' +
      '<li><span class="key brick-review"></span>' + sum('reviews') + ' reviews</li>' +
      '<li><span class="key brick-cleared" style="border-radius:50%"></span>' + sum('resolved') + ' cleared</li>' +
      '<li><span class="key brick-commit"></span>' + sum('commits') + ' commits</li></ul>') + '</figure>'
    );
  }
  function doneLane(v) {
    const shown = v.done.slice(0, 6);
    return (
      '<section class="lane lane-done" aria-labelledby="l-done">' +
      '<header class="lane-head"><span class="lane-n">' + v.done.length + '</span><div><h2 id="l-done">Done this week</h2>' +
      '<p>' + (filter ? 'In this repository' : 'Across ' + new Set(v.done.map((d) => d.repo)).size + ' repositories') + '</p></div></header>' +
      bricks() +
      (shown.length ? '<ul class="items items-done">' + shown.map((d) =>
        '<li class="item item-done">' + glyph('ok', null, 16) +
        '<p class="item-title truncate">' + esc(d.title) + '</p>' +
        '<span class="mono muted">' + esc(short(d.repo)) + '</span><span class="muted since">' + D.age(d.ageMin) + '</span></li>').join('') +
        (v.done.length > shown.length ? '<li class="item item-done item-more"><a href="#">All ' + v.done.length + ' this week</a></li>' : '') + '</ul>' : '') +
      '</section>'
    );
  }

  /* ---- The river: twelve weeks of your own commits, one band per repository ---- */
  function river() {
    const W = 800, H = 104, mid = 44, n = D.days.length;
    const totals = D.repos.map((r) => ({ name: fullName(r), days: D.repoDays[fullName(r)], sum: D.repoDays[fullName(r)].reduce((a, b) => a + b, 0) }))
      .sort((a, b) => b.sum - a.sum);
    const top = totals.slice(0, 5);
    const other = { name: 'Everything else', days: D.days.map((_, i) => totals.slice(5).reduce((a, t) => a + t.days[i], 0)) };
    /* The biggest band runs down the middle; smaller ones stack outwards. */
    const mine = filter && totals.find((t) => t.name === filter);
    const rest = mine && { name: 'Everything else', days: D.days.map((_, i) => totals.reduce((a, t) => a + (t === mine ? 0 : t.days[i]), 0)) };
    const layers = mine ? [mine, rest] : [top[4], top[2], top[0], top[1], top[3], other];
    const shade = mine ? [0, 'rest'] : [3, 1, 0, 2, 4, 5];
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
      for (let k = 0; k < (mine ? 0 : d.merged); k++) marks += '<circle class="merged" cx="' + x(i).toFixed(1) + '" cy="' + (H - 20 - k * 7) + '" r="2.5"/>';
    });
    let weeks = '';
    for (let w = 0; w < 12; w++) {
      const i = w * 7 + 1; /* Mondays */
      weeks += '<line class="week-line" x1="' + x(i).toFixed(1) + '" y1="0" x2="' + x(i).toFixed(1) + '" y2="' + (H - 14) + '"/>';
      if (w % 3 === 2) weeks += '<text class="week-label" x="' + (x(i) + 4).toFixed(1) + '" y="' + (H - 2) + '">' + (w === 11 ? 'This week' : (11 - w) + ' weeks ago') + '</text>';
    }
    const sum = (k) => D.days.reduce((a, d) => a + d[k], 0);
    return (
      '<section class="river" aria-labelledby="h-river">' +
      '<header class="river-head"><h2 id="h-river">Twelve weeks</h2>' +
      '<p class="muted">' + (mine ? mine.sum + ' commits of yours here, against everything else'
        : sum('commits') + ' commits of yours. Each dot is one of ' + sum('merged') + ' merges.') + '</p>' +
      '<ul class="river-key">' + (mine ? [mine] : [top[0], top[1], top[2]]).map((t, i) =>
        '<li><i class="band-' + i + '"></i>' + esc(short(t.name)) + '</li>').join('') + '</ul></header>' +
      '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="Your commits per day over twelve weeks, a band per repository, with a dot for each merged pull request">' +
      weeks + paths + marks + '</svg></section>'
    );
  }

  /* ---- Page ---- */
  function render() {
    const v = view();
    document.getElementById('main').innerHTML =
      '<section class="head" aria-label="Summary">' + headline(v) + fleetHtml() + '</section>' +
      '<div class="lanes">' + needsLane(v) + movingLane(v) + doneLane(v) + river() + '</div>';
    document.querySelectorAll('[data-sync]').forEach((el) => { el.textContent = clock + 's ago'; });
  }
  let clock = D.sync.lastSyncSecondsAgo;
  setInterval(() => { clock = clock >= 29 ? 0 : clock + 1; }, 1000);
  document.addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (chip) { filter = filter === chip.dataset.repo ? null : chip.dataset.repo; render(); }
    if (e.target.closest('#unfilter')) { filter = null; render(); }
  });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && filter) { filter = null; render(); } });

  render();
  window.mock.startClock();
  window.mock.startKeys();
  window.mock.startPalette();
})();
