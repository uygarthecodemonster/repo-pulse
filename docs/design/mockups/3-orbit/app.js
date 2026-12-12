/*
 * Concept 3, Orbit. One picture of everything. You are at the centre.
 * Distance from the centre is the state: what needs you sits closest, what
 * is moving circles in the middle, what is done this week settles in the
 * outer ring, and earlier weeks spread outwards as ripples.
 * Each spoke is a repository, so a repository's problems, its work in
 * flight and its finished work line up.
 */
(function () {
  const D = window.DEMO;
  const { glyph, esc, kindIcon, howIcon, counts, fullName } = window.mock;
  const icon = window.icon;
  const C = counts();
  const short = (full) => full.split('/').pop();
  const RANK = { now: 0, soon: 1, later: 2 };

  /* ---- Top bar ---- */
  const nav = [['Overview', true], ['Repositories'], ['Activity'], ['Statistics'], ['Agents']];
  document.getElementById('top').innerHTML =
    '<a class="brand" href="#"><span class="brand-mark" aria-hidden="true"></span>repo-pulse</a>' +
    '<nav class="nav" aria-label="Views">' + nav.map(([n, on]) =>
      '<a href="#"' + (on ? ' aria-current="page"' : '') + '>' + n + '</a>').join('') + '</nav>' +
    '<button class="search" data-palette>' + icon('search', { size: 14 }) + '<span>Do something, or find a repository</span><kbd>Ctrl K</kbd></button>' +
    '<span class="sync"><span class="live-dot" aria-hidden="true"></span>Synced <span data-sync></span></span>' +
    '<button class="icon-btn" id="theme" aria-label="Switch theme">' + icon('sun', { size: 16 }) + '</button>';
  document.getElementById('theme').addEventListener('click', window.mock.toggleTheme);

  /* ---- Geometry ---- */
  const W = 960, H = 800, cx = 480, cy = 400;
  const R = { core: 46, needsIn: 58, needsOut: 170, movingOut: 240, doneOut: 302, ripple0: 310, label: 370 };
  const NEED_R = { now: 88, soon: 124, later: 156 };
  const MARK_R = { now: 15, soon: 11.5, later: 9 };

  const repos = D.repos.map((r) => {
    const name = fullName(r);
    const needs = D.needs.filter((n) => n.repo === name);
    const moving = D.inProgress.filter((p) => p.repo === name);
    const done = D.done.filter((d) => d.repo === name);
    const commits = D.repoDays[name].slice(-6).reduce((a, b) => a + b, 0);
    const live = moving.some((p) => p.kind === 'agent' || p.kind === 'ci');
    const order = needs.length ? RANK[needs[0].urgency] : live ? 3 : moving.length || done.length || commits ? 4 : 5;
    return { r, name, needs, moving, done, commits, order };
  }).sort((a, b) => a.order - b.order || D.needs.indexOf(a.needs[0]) - D.needs.indexOf(b.needs[0]) || b.commits - a.commits);
  const N = repos.length;
  const step = (Math.PI * 2) / N;
  const ang = (i) => -Math.PI / 2 + i * step;
  const pt = (a, r) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  const f = (n) => n.toFixed(1);

  function rng(seed) {
    let a = seed >>> 0;
    return () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; };
  }
  const nested = (svg, x, y, size) => '<g transform="translate(' + f(x - size / 2) + ' ' + f(y - size / 2) + ')">' + svg + '</g>';

  function orbit() {
    let spokes = '', labels = '', marks = '', dust = '';
    const where = {}; /* need id -> its position, for the selection line */

    repos.forEach((rp, i) => {
      const a = ang(i);
      const [x1, y1] = pt(a, R.needsIn), [x2, y2] = pt(a, R.doneOut);
      spokes += '<line class="spoke" data-spoke="' + i + '" x1="' + f(x1) + '" y1="' + f(y1) + '" x2="' + f(x2) + '" y2="' + f(y2) + '"/>';

      /* Label, set outside the rings and kept horizontal. */
      const [lx, ly] = pt(a, R.label);
      const c = Math.cos(a), s = Math.sin(a);
      const anchor = c > 0.25 ? 'start' : c < -0.25 ? 'end' : 'middle';
      labels += '<text class="label' + (rp.needs.length ? ' has-needs' : rp.order === 5 ? ' is-quiet' : '') + '" x="' + f(lx) + '" y="' + f(ly + 4 + s * 5) + '" text-anchor="' + anchor + '">' + esc(rp.r.name) + '</text>';

      /* Needs: closer to the centre is more urgent. */
      const used = {};
      rp.needs.forEach((n) => {
        const k = used[n.urgency] = (used[n.urgency] || 0) + 1;
        const r = NEED_R[n.urgency] + (k - 1) * 26;
        const [x, y] = pt(a, r);
        const m = MARK_R[n.urgency];
        where[n.id] = { x, y, m, i };
        marks += '<g class="mark need need-' + n.urgency + '" role="button" tabindex="0" data-id="' + n.id + '" aria-label="' +
          esc(n.title) + ', ' + esc(rp.r.name) + '">' +
          '<circle class="halo" cx="' + f(x) + '" cy="' + f(y) + '" r="' + (m + 5) + '"/>' +
          '<circle class="body" cx="' + f(x) + '" cy="' + f(y) + '" r="' + m + '"/>' +
          nested(kindIcon(n.kind, { size: Math.round(m * 1.15) }), x, y, Math.round(m * 1.15)) + '</g>';
      });

      /* Moving: one ring per piece of work in flight. Live work turns. */
      rp.moving.forEach((p, k) => {
        const [x, y] = pt(a, 205 + k * 22);
        const live = p.kind === 'agent' || p.kind === 'ci';
        marks += live
          ? '<g class="mark moving live"><title>' + esc(p.title) + ', ' + esc(rp.r.name) + '</title>' +
            '<circle class="body" cx="' + f(x) + '" cy="' + f(y) + '" r="10"/>' +
            '<path class="turn" d="M' + f(x) + ' ' + f(y - 10) + 'a10 10 0 0 1 10 10" /></g>'
          : '<g class="mark moving"><title>' + esc(p.title) + ', ' + esc(rp.r.name) + '</title>' +
            '<circle class="body" cx="' + f(x) + '" cy="' + f(y) + '" r="6"/></g>';
      });

      /* Done this week: a dot per finished thing, dust for each commit. */
      rp.done.forEach((d, k) => {
        const [x, y] = pt(a, 258 + k * 14);
        marks += '<circle class="mark done"  cx="' + f(x) + '" cy="' + f(y) + '" r="5"><title>' + esc(d.title) + ', ' + esc(rp.r.name) + '</title></circle>';
      });
      const rand = rng(77 + i * 131);
      for (let k = 0; k < rp.commits; k++) {
        const [x, y] = pt(a + (rand() - 0.5) * step * 0.74, 252 + rand() * 46);
        dust += '<circle cx="' + f(x) + '" cy="' + f(y) + '" r="1.7"/>';
      }
    });

    /* Ripples: the eleven weeks before this one, the newest closest in.
       Every dot is one commit, at its repository's angle. */
    let ripples = '';
    for (let w = 0; w < 11; w++) {
      const back = 10 - w;
      let ring = '';
      repos.forEach((rp, i) => {
        const n = D.repoDays[rp.name].slice(w * 7 + 1, w * 7 + 8).reduce((a2, b2) => a2 + b2, 0);
        const rand = rng(900 + w * 53 + i * 17);
        for (let k = 0; k < n; k++) {
          const [x, y] = pt(ang(i) + (rand() - 0.5) * step * 0.8, R.ripple0 + back * 4 + (rand() - 0.5) * 3);
          ring += '<circle cx="' + f(x) + '" cy="' + f(y) + '" r="1.4"/>';
        }
      });
      ripples += '<g style="opacity:' + (0.62 - back * 0.04).toFixed(2) + '">' + ring + '</g>';
    }

    const state = C.now ? 'now' : C.needs ? 'soon' : 'clear';
    const core = C.needs
      ? '<text class="core-n" x="' + cx + '" y="' + (cy + 8) + '" text-anchor="middle">' + C.needs + '</text>' +
        '<text class="core-l" x="' + cx + '" y="' + (cy + 24) + '" text-anchor="middle">need you</text>'
      : nested(glyph('ok', null, 34), cx, cy - 6, 34) + '<text class="core-l" x="' + cx + '" y="' + (cy + 26) + '" text-anchor="middle">all clear</text>';

    return {
      where,
      svg:
        '<svg id="orbit" viewBox="0 0 ' + W + ' ' + H + '" role="group" aria-label="Everything at once. Closest to the centre needs you, the middle ring is moving, the outer ring is done this week.">' +
        '<circle class="zone zone-done" cx="' + cx + '" cy="' + cy + '" r="' + R.doneOut + '"/>' +
        '<circle class="zone zone-moving" cx="' + cx + '" cy="' + cy + '" r="' + R.movingOut + '"/>' +
        '<circle class="zone zone-needs z-' + state + '" cx="' + cx + '" cy="' + cy + '" r="' + R.needsOut + '"/>' +
        '<g class="ripples">' + ripples + '</g>' +
        '<g class="spokes">' + spokes + '</g>' +
        '<line id="aim" class="aim" x1="' + cx + '" y1="' + cy + '" x2="' + cx + '" y2="' + cy + '"/>' +
        '<g class="dust">' + dust + '</g>' +
        '<g class="labels">' + labels + '</g>' +
        marks +
        '<circle class="core c-' + state + '" cx="' + cx + '" cy="' + cy + '" r="' + R.core + '"/>' + core +
        '</svg>',
    };
  }

  /* ---- Side panel: the counts (which are also the key), the selected item, the queue ---- */
  function keyHtml() {
    const row = (cls, n, label, where) =>
      '<li class="k k-' + cls + '"><span class="k-n">' + n + '</span><span class="k-l">' + label + '</span><span class="k-w muted">' + where + '</span></li>';
    return (
      '<ul class="key" aria-label="Summary">' +
      row(C.now ? 'now' : C.needs ? 'soon' : 'clear', C.needs, C.needs === 1 ? 'needs you' : 'need you', 'centre') +
      row('moving', C.moving, 'moving', 'middle ring') +
      row('done', C.done, 'done this week', 'outer ring') + '</ul>'
    );
  }
  function card(n) {
    return (
      '<div class="next n-' + n.urgency + '">' +
      '<p class="next-kicker"><span class="disc disc-' + n.urgency + '">' + kindIcon(n.kind, { size: 14 }) + '</span>' +
      '<span class="mono">' + esc(short(n.repo)) + '</span><span class="muted">' + D.age(n.ageMin) + '</span></p>' +
      '<h3>' + esc(n.title) + '</h3>' +
      '<p class="evidence">' + esc(n.evidence) + '</p>' +
      '<p class="risk">' + esc(n.risk) + '</p>' +
      '<div class="next-actions"><button class="btn btn-primary" data-act="' + n.id + ':p">' + howIcon(n.primary.how, { size: 14 }) + '<span>' + esc(n.primary.label) + '</span><kbd>Enter</kbd></button>' +
      n.more.map((m, i) => '<button class="btn btn-quiet" data-act="' + n.id + ':' + i + '">' + howIcon(m.how, { size: 14 }) + '<span>' + esc(m.label) + '</span></button>').join('') +
      '</div></div>'
    );
  }
  const queueRow = (n, i) =>
    '<li class="q" data-row data-id="' + n.id + '" aria-selected="' + (i === 0) + '"><span class="disc disc-' + n.urgency + '">' + kindIcon(n.kind, { size: 13 }) + '</span>' +
    '<span class="q-title truncate">' + esc(n.title) + '</span><span class="q-repo mono muted">' + esc(short(n.repo)) + '</span>' +
    '<button class="q-act" data-act="' + n.id + ':p" aria-label="' + esc(n.primary.label) + '" title="' + esc(n.primary.label) + '">' + howIcon(n.primary.how, { size: 14 }) + '</button></li>';

  const o = orbit();
  const sum = (k) => D.days.slice(-6).reduce((a, d) => a + d[k], 0);
  document.getElementById('main').innerHTML =
    '<section class="stage" aria-label="Orbit">' + o.svg +
    '<p class="foot muted"><span>' + sum('commits') + ' commits, ' + sum('merged') + ' merged and ' + sum('reviews') + ' reviews since Monday.</span>' +
    '<span>Every small dot is a commit of yours. Beyond the edge: the eleven weeks before.</span></p></section>' +
    '<aside class="side">' + keyHtml() +
    (C.needs
      ? '<div id="card"></div><ul class="queue" aria-label="Everything that needs you, most urgent first">' + D.needs.map(queueRow).join('') + '</ul>'
      : '<div class="next n-clear"><h3>Nothing needs you.</h3><p class="muted">Reviews answered, branches pushed, checks passing. The centre stays empty until that changes.</p></div>') +
    '</aside>';

  /* ---- Selection links the queue, the card and the picture ---- */
  const aim = document.getElementById('aim');
  function select(id) {
    const n = D.needs.find((x) => x.id === id);
    if (!n) return;
    document.getElementById('card').innerHTML = card(n);
    document.querySelectorAll('.need').forEach((g) => g.classList.toggle('is-selected', g.dataset.id === id));
    document.querySelectorAll('.q').forEach((q) => q.setAttribute('aria-selected', String(q.dataset.id === id)));
    const w = o.where[id];
    aim.setAttribute('x2', w.x); aim.setAttribute('y2', w.y);
    aim.setAttribute('class', 'aim aim-' + n.urgency);
    document.querySelectorAll('.spoke').forEach((s) => s.classList.toggle('is-selected', Number(s.dataset.spoke) === w.i));
  }
  if (C.needs) select(D.needs[0].id);
  window.mock.startKeys((row) => select(row.dataset.id));
  document.getElementById('orbit').addEventListener('click', (e) => {
    const g = e.target.closest('.need');
    if (g) select(g.dataset.id);
  });
  document.getElementById('orbit').addEventListener('keydown', (e) => {
    const g = e.target.closest('.need');
    if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.stopPropagation(); select(g.dataset.id); }
  });

  /* On a narrow screen, crop the labels and keep the rings. */
  const fit = () => document.getElementById('orbit').setAttribute('viewBox', innerWidth < 720 ? '122 42 716 716' : '0 0 ' + W + ' ' + H);
  addEventListener('resize', fit); fit();

  window.mock.startClock();
  window.mock.startPalette();
})();
