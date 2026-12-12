/*
 * Concept 1, Lanes. The page is three zones, left to right: what needs you,
 * what is moving, what is done. The zone a thing sits in is its state.
 */
(function () {
  const D = window.DEMO;
  const { glyph, esc, kindIcon, howIcon, counts, URGENCY_WORD } = window.mock;
  const icon = window.icon;
  const C = counts();
  const short = (full) => full.split('/').pop();
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);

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

  /* ---- Headline: the three counts as one sentence and one bar ---- */
  function headline() {
    const seg = (cls, n, label) => n
      ? '<span class="bal-seg ' + cls + '" style="flex-grow:' + n + '" title="' + label + '"></span>' : '';
    const say = C.needs === 0
      ? '<strong class="t-done">Nothing needs you.</strong> '
      : '<strong class="t-needs">' + (C.now ? plural(C.now, 'thing', 'things') + ' can\'t wait' : plural(C.needs, 'thing needs', 'things need') + ' you') + '.</strong> ';
    return (
      '<section class="head" aria-label="Summary">' +
      '<p class="head-date">Saturday 12 December, 14:18</p>' +
      '<h1>' + say + '<span class="t-moving">' + C.moving + ' are moving.</span> ' +
      '<span class="t-done">' + C.done + ' done this week.</span></h1>' +
      '<div class="balance" role="img" aria-label="' + C.needs + ' need you, ' + C.moving + ' are moving, ' + C.done + ' done this week">' +
      (C.needs ? '<span class="bal-group" style="flex-grow:' + C.needs + '">' +
      seg('now', C.now, C.now + ' now') + seg('soon', C.soon, C.soon + ' soon') + seg('later', C.later, C.later + ' can wait') + '</span>' : '') +
      '<span class="bal-group" style="flex-grow:' + C.moving + '">' + seg('moving', C.moving, C.moving + ' moving') + '</span>' +
      '<span class="bal-group" style="flex-grow:' + C.done + '">' + seg('done', C.done, C.done + ' done') + '</span>' +
      '</div></section>'
    );
  }

  /* ---- Lane: needs you ---- */
  const btn = (n, primary) =>
    '<button class="btn' + (primary ? ' btn-primary' : '') + '" data-act="' + n.id + ':p">' +
    howIcon(n.primary.how, { size: 14 }) + '<span>' + esc(n.primary.label) + '</span></button>';

  function bigCard(n, first) {
    return (
      '<li class="card card-now" data-row aria-selected="' + first + '">' +
      '<span class="disc disc-now">' + kindIcon(n.kind, { size: 18 }) + '</span>' +
      '<div class="card-body">' +
      '<p class="card-kicker"><span class="tag tag-now">Now</span><span class="mono">' + esc(short(n.repo)) + '</span><span class="muted">' + D.age(n.ageMin) + '</span></p>' +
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
  function needsLane() {
    if (!C.needs) {
      return (
        '<section class="lane lane-clear" aria-labelledby="l-needs">' +
        '<header class="lane-head">' + glyph('ok', null, 40) + '<div><h2 id="l-needs">Need you</h2>' +
        '<p>Nothing is waiting on you</p></div></header>' +
        '<div class="clear">' +
        '<p class="clear-title">All clear.</p>' +
        '<p class="muted">Reviews answered, branches pushed, checks passing. Checked ' +
        '<span data-sync></span>.</p></div></section>'
      );
    }
    const now = D.needs.filter((n) => n.urgency === 'now');
    const rest = D.needs.filter((n) => n.urgency !== 'now');
    const parts = [C.now && C.now + ' now', C.soon && C.soon + ' soon', C.later && C.later + ' can wait'].filter(Boolean).join(', ');
    return (
      '<section class="lane lane-needs' + (C.now ? ' has-now' : '') + '" aria-labelledby="l-needs">' +
      '<header class="lane-head"><span class="lane-n">' + C.needs + '</span><div><h2 id="l-needs">Need you</h2>' +
      '<p>' + parts + '</p></div></header>' +
      '<ul class="cards">' + now.map((n, i) => bigCard(n, i === 0)).join('') + '</ul>' +
      '<ul class="items">' + rest.map(row).join('') + '</ul></section>'
    );
  }

  /* ---- Lane: moving ---- */
  const MOVING_WORD = { agent: 'Agent working', ci: 'CI running', ready: 'Ready to merge', 'in-review': 'In review', branch: 'In progress', draft: 'Draft' };
  function trace(seed) {
    /* A short activity trace: tool calls per minute for the last quarter hour. */
    let a = seed;
    const bars = [];
    for (let i = 0; i < 16; i++) { a = (a * 9301 + 49297) % 233280; bars.push(2 + Math.round((a / 233280) * 10)); }
    return '<svg class="trace" width="64" height="14" viewBox="0 0 64 14" aria-hidden="true">' +
      bars.map((h, i) => '<rect x="' + i * 4 + '" y="' + (14 - h) + '" width="2.5" height="' + h + '" rx="1"/>').join('') + '</svg>';
  }
  function movingRow(p, i) {
    const live = p.kind === 'agent' || p.kind === 'ci';
    const extra = p.kind === 'agent' ? trace(7 + i * 13)
      : p.kind === 'ci' ? '<span class="bar" role="img" aria-label="Step 4 of 7"><span style="width:' + Math.round(p.progress * 100) + '%"></span></span>'
        : '';
    return (
      '<li class="item item-moving' + (live ? ' is-live' : '') + '">' +
      '<span class="disc disc-moving' + (live ? '' : ' disc-soft') + '">' + (live ? glyph('run', null, 16) : kindIcon(p.kind, { size: 15 })) + '</span>' +
      '<div class="item-text"><p class="item-title truncate">' + (live ? MOVING_WORD[p.kind] : esc(p.title)) + '</p>' +
      '<p class="item-sub truncate"><span class="mono">' + esc(short(p.repo)) + '</span> ' +
      esc(p.detail) + '</p></div>' +
      '<span class="item-end">' + extra + '<span class="muted since">' + D.age(p.sinceMin) + '</span></span></li>'
    );
  }
  function movingLane() {
    const agents = D.inProgress.filter((p) => p.kind === 'agent').length;
    const others = D.inProgress.filter((p) => p.kind === 'in-review' || p.kind === 'ready').length;
    return (
      '<section class="lane lane-moving" aria-labelledby="l-moving">' +
      '<header class="lane-head"><span class="lane-n">' + C.moving + '</span><div><h2 id="l-moving">Moving</h2>' +
      '<p>' + plural(agents, 'agent', 'agents') + ' working, ' + others + ' with other people</p></div></header>' +
      '<ul class="items">' + D.inProgress.map(movingRow).join('') + '</ul></section>'
    );
  }

  /* ---- Lane: done. The week as stacks of bricks, one brick per thing done. ---- */
  function bricks() {
    const days = D.days.slice(-6); /* Monday to today, a Saturday */
    const names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const size = 10, gap = 2, perRow = 4, colW = perRow * (size + gap) - gap, colGap = 12;
    const sum = (k) => days.reduce((a, d) => a + d[k], 0);
    const stacks = days.map((day) => [].concat(
      Array(day.merged).fill('merged'), Array(day.reviews).fill('review'),
      Array(day.resolved).fill('cleared'), Array(day.commits).fill('commit')));
    const rows = Math.max(...stacks.map((m) => Math.ceil(m.length / perRow)));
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
      '<span class="muted">' + (more > 0 ? more + ' more cleared than last week' : 'About the same as last week') + '</span></figcaption>' +
      '<svg class="bricks" viewBox="0 0 ' + W + ' ' + (base + 20) + '" role="img" aria-label="' +
      sum('commits') + ' commits, ' + sum('merged') + ' pull requests merged, ' + sum('reviews') + ' reviews and ' + sum('resolved') + ' problems cleared since Monday">' + out + '</svg>' +
      '<ul class="legend">' +
      '<li><span class="key brick-merged"></span>' + sum('merged') + ' merged</li>' +
      '<li><span class="key brick-review"></span>' + sum('reviews') + ' reviews</li>' +
      '<li><span class="key brick-cleared" style="border-radius:50%"></span>' + sum('resolved') + ' cleared</li>' +
      '<li><span class="key brick-commit"></span>' + sum('commits') + ' commits</li></ul></figure>'
    );
  }
  function doneLane() {
    return (
      '<section class="lane lane-done" aria-labelledby="l-done">' +
      '<header class="lane-head"><span class="lane-n">' + C.done + '</span><div><h2 id="l-done">Done this week</h2>' +
      '<p>Across ' + new Set(D.done.map((d) => d.repo)).size + ' repositories</p></div></header>' +
      bricks() +
      '<ul class="items items-done">' + D.done.map((d) =>
        '<li class="item item-done">' + glyph('ok', null, 16) +
        '<p class="item-title truncate">' + esc(d.title) + '</p>' +
        '<span class="mono muted">' + esc(short(d.repo)) + '</span><span class="muted since">' + D.age(d.ageMin) + '</span></li>').join('') +
      '</ul></section>'
    );
  }

  document.getElementById('main').innerHTML =
    headline() + '<div class="lanes">' + needsLane() + movingLane() + doneLane() + '</div>';

  window.mock.startClock();
  window.mock.startKeys();
  window.mock.startPalette();
})();
