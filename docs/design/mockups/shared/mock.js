/*
 * Helpers shared by every mockup page: theme, status glyphs, sparklines, the
 * icon for each kind of item, running an item's action, toasts, keyboard
 * navigation and the command palette.
 *
 * Each page supplies its own markup and CSS. Nothing in here decides how
 * a concept looks, except the status glyph shapes, which are fixed on
 * purpose: status has to be readable by shape alone, on every page.
 */
(function () {
  /* ---- Theme: ?theme=light|dark wins, then the saved choice, then the OS. ---- */
  const params = new URLSearchParams(location.search);
  const saved = (() => {
    try { return localStorage.getItem('rp-mock-theme'); } catch { return null; }
  })();
  const system = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  let theme = params.get('theme') || saved || system;
  document.documentElement.dataset.theme = theme;

  function toggleTheme() {
    theme = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('rp-mock-theme', theme); } catch { /* file:// may block storage */ }
    document.dispatchEvent(new CustomEvent('themechange', { detail: theme }));
  }

  /* ---- Status glyphs: one shape per state, drawn on a 16px grid. ---- */
  const GLYPHS = {
    /* circle with a check: passing, healthy, done */
    ok: '<circle cx="8" cy="8" r="7" fill="currentColor"/><path d="M4.8 8.3l2.2 2.2 4.2-4.6" fill="none" stroke="var(--glyph-on)" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
    /* octagon with a cross: failing, broken */
    fail: '<path d="M5.1 1h5.8L15 5.1v5.8L10.9 15H5.1L1 10.9V5.1z" fill="currentColor"/><path d="M5.6 5.6l4.8 4.8M10.4 5.6l-4.8 4.8" fill="none" stroke="var(--glyph-on)" stroke-width="1.7" stroke-linecap="round"/>',
    /* triangle with a bar: needs care soon */
    warn: '<path d="M8 1.2 15.4 14H.6z" fill="currentColor" stroke="currentColor" stroke-width="1" stroke-linejoin="round"/><path d="M8 6v3.6" stroke="var(--glyph-on)" stroke-width="1.7" stroke-linecap="round"/><circle cx="8" cy="11.9" r="1" fill="var(--glyph-on)"/>',
    /* open three-quarter ring: in flight. The only glyph that moves. */
    run: '<circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-opacity=".28" stroke-width="2"/><path d="M8 2a6 6 0 0 1 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    /* filled circle with two bars: paused, waiting for a person */
    wait: '<circle cx="8" cy="8" r="7" fill="currentColor"/><path d="M6.2 5.3v5.4M9.8 5.3v5.4" stroke="var(--glyph-on)" stroke-width="1.8" stroke-linecap="round"/>',
    /* dashed ring: nothing to report, not configured */
    none: '<circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="2.4 2.4"/>',
    /* ring with a centre dot: neutral information */
    info: '<circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="8" cy="8" r="2.2" fill="currentColor"/>',
  };

  function glyph(kind, label, size) {
    const s = size || 16;
    const a11y = label ? 'role="img" aria-label="' + label + '"' : 'aria-hidden="true"';
    return (
      '<svg class="glyph glyph-' + kind + '" ' + a11y + ' width="' + s + '" height="' + s +
      '" viewBox="0 0 16 16">' + (GLYPHS[kind] || GLYPHS.none) + '</svg>'
    );
  }

  /* ---- Sparklines: no frame, no axes, an end-point dot (Tufte). ---- */
  function spark(values, opts) {
    const o = Object.assign({ w: 72, h: 20, pad: 2.5 }, opts || {});
    const max = Math.max(1, ...values);
    const step = (o.w - o.pad * 2) / (values.length - 1);
    const y = (v) => o.h - o.pad - (v / max) * (o.h - o.pad * 2);
    const pts = values.map((v, i) => [o.pad + i * step, y(v)]);
    const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
    const last = pts[pts.length - 1];
    const total = values.reduce((a, b) => a + b, 0);
    return (
      '<svg class="spark" role="img" aria-label="' + total + ' commits in 12 weeks, ' +
      values[values.length - 1] + ' this week" width="' + o.w + '" height="' + o.h +
      '" viewBox="0 0 ' + o.w + ' ' + o.h + '"><path d="' + d +
      '" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round" stroke-linecap="round"/>' +
      '<circle class="spark-end" cx="' + last[0].toFixed(1) + '" cy="' + last[1].toFixed(1) + '" r="2"/></svg>'
    );
  }

  /* Twelve weekly cells, stronger means more. Levels are absolute commit
     counts, not scaled per row, so two repositories can be compared. */
  function strip(values, opts) {
    const o = Object.assign({ cell: 9, gap: 2, steps: [1, 4, 10, 20] }, opts || {});
    const w = values.length * (o.cell + o.gap) - o.gap;
    const total = values.reduce((a, b) => a + b, 0);
    const cells = values.map((v, i) => {
      const level = o.steps.filter((t) => v >= t).length;
      return '<rect class="strip-' + level + '" x="' + i * (o.cell + o.gap) + '" y="0" width="' +
        o.cell + '" height="' + o.cell + '" rx="2"/>';
    }).join('');
    return '<svg class="strip" role="img" aria-label="' + total + ' commits in 12 weeks" width="' + w +
      '" height="' + o.cell + '" viewBox="0 0 ' + w + ' ' + o.cell + '">' + cells + '</svg>';
  }

  /* ---- Small data helpers ---- */
  const fullName = (r) => (r.owner ? r.owner + '/' + r.name : r.name);
  const healthKind = (score) => (score >= 80 ? 'ok' : score >= 60 ? 'warn' : 'fail');
  const healthWord = (score) => (score >= 80 ? 'Healthy' : score >= 60 ? 'Needs care' : 'At risk');
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* ---- One icon per kind of item, so kind is readable without colour ---- */
  const KIND_ICON = {
    'secret': 'key-round', 'agent-waiting': 'square-terminal', 'review-requested': 'eye',
    'checks-failing': 'workflow', 'conflict': 'git-compare-arrows', 'unanswered': 'message-square',
    'unpushed': 'arrow-up-from-line', 'uncommitted': 'file-pen-line', 'ci-default': 'workflow',
    'stale-pr': 'hourglass', 'approval': 'network', 'mission': 'network',
    'agent': 'square-terminal', 'ci': 'workflow', 'ready': 'git-merge', 'in-review': 'users',
    'branch': 'git-branch', 'draft': 'git-pull-request-draft',
    'merged': 'git-merge', 'resolved': 'check', 'review': 'eye', 'release': 'rocket', 'closed': 'circle-dot',
  };
  const HOW_ICON = { link: 'arrow-up-right', copy: 'copy', editor: 'code-xml', terminal: 'terminal' };
  const kindIcon = (kind, opts) => window.icon(KIND_ICON[kind] || 'circle-dot', opts);
  const howIcon = (how, opts) => window.icon(HOW_ICON[how] || 'arrow-up-right', opts);
  const URGENCY_WORD = { now: 'Now', soon: 'Soon', later: 'Can wait' };

  /* ---- Demo state: ?clear=1 shows the page with nothing needing the user ---- */
  if (params.get('clear') && window.DEMO) {
    window.DEMO.needs = [];
    window.DEMO.repos.forEach((r) => {
      if (r.needs) r.health = { score: 90, reasons: ['Nothing open for you'] };
      r.needs = 0;
      if (r.agent === 'waiting') r.agent = 'working';
    });
  }

  /* ---- Toast: one line, bottom centre, replaces the previous one ---- */
  let toastTimer = null;
  function toast(html) {
    let el = document.querySelector('.toast');
    if (!el) {
      el = document.createElement('div');
      el.className = 'toast';
      el.setAttribute('role', 'status');
      document.body.appendChild(el);
    }
    el.innerHTML = html;
    el.dataset.show = 'true';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.dataset.show = 'false'; }, 2600);
  }

  /* ---- Actions. The product never writes to GitHub: an action is a deep
     link, a command on the clipboard, or a local open. In the mockup a link
     only says where it would go. ---- */
  function perform(a) {
    if (!a) return;
    if (a.how === 'copy') {
      const done = () => toast(window.icon('check', { size: 14 }) + '<span>Copied <span class="mono">' + esc(a.target) + '</span></span>');
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(a.target).then(done, done);
      else done();
    } else if (a.how === 'link') {
      toast('<span>Mockup: would open <span class="mono">' + esc(a.target.replace('https://', '')) + '</span></span>');
    } else if (a.how === 'editor') {
      toast('<span>Mockup: would open <span class="mono">' + esc(a.target) + '</span> in your editor</span>');
    } else {
      toast('<span>Mockup: would bring up <span class="mono">' + esc(a.target) + '</span></span>');
    }
  }
  function findAction(ref) {
    const D = window.DEMO;
    const [id, which] = ref.split(':');
    const n = D.needs.find((x) => x.id === id);
    if (!n) return null;
    return which === 'p' ? n.primary : n.more[Number(which)];
  }
  /* Any element with data-act="n3:p" (primary) or "n3:0" (first extra) runs it. */
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    e.stopPropagation();
    perform(findAction(b.dataset.act));
  });

  /* ---- Live clock: "synced 12s ago" counts up and wraps at a sync. ---- */
  function startClock() {
    let s = window.DEMO.sync.lastSyncSecondsAgo;
    const paint = () => document.querySelectorAll('[data-sync]').forEach((el) => { el.textContent = s + 's ago'; });
    paint();
    setInterval(() => { s = s >= 29 ? 0 : s + 1; paint(); }, 1000);
  }

  /* ---- Keyboard: j/k move through items, Enter runs the item's action ---- */
  function startKeys(onSelect) {
    const select = (row, scroll) => {
      document.querySelectorAll('[data-row]').forEach((r) => r.setAttribute('aria-selected', 'false'));
      row.setAttribute('aria-selected', 'true');
      if (scroll) row.scrollIntoView({ block: 'nearest' });
      if (onSelect) onSelect(row);
    };
    addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) return;
      const rows = Array.from(document.querySelectorAll('[data-row]')).filter((r) => r.getClientRects().length);
      const cur = rows.findIndex((r) => r.getAttribute('aria-selected') === 'true');
      const move = (to) => { if (rows.length) select(rows[Math.max(0, Math.min(rows.length - 1, to))], true); };
      if (e.key === 'j' || e.key === 'ArrowDown') { e.preventDefault(); move(cur + 1); }
      if (e.key === 'k' || e.key === 'ArrowUp') { e.preventDefault(); move(cur - 1); }
      if (e.key === 'Enter' && cur >= 0 && document.activeElement.tagName !== 'BUTTON') {
        const b = rows[cur].querySelector('[data-act]') || (rows[cur].dataset.act ? rows[cur] : null);
        if (b) perform(findAction(b.dataset.act));
      }
      if (e.key === 't') toggleTheme();
    });
    document.addEventListener('click', (e) => {
      const row = e.target.closest('[data-row]');
      if (row) select(row, false);
    });
    return select;
  }

  /* ---- Command palette: Ctrl or Cmd+K. Runs an action or finds a repository. ---- */
  function startPalette() {
    const D = window.DEMO;
    const entries = D.needs.map((n) => ({ label: n.primary.label + ': ' + n.title, hint: n.repo.split('/')[1], run: () => perform(n.primary) }))
      .concat([{ label: 'Switch theme', hint: 'Action', keys: ['T'], run: toggleTheme }])
      .concat(D.repos.map((r) => ({ label: fullName(r), hint: 'Repository', run: () => toast('<span>Mockup: would open the page for <span class="mono">' + esc(r.name) + '</span></span>') })));

    const root = document.createElement('div');
    root.className = 'palette-backdrop';
    root.hidden = true;
    root.innerHTML =
      '<div class="palette" role="dialog" aria-modal="true" aria-label="Command palette">' +
      '<input class="palette-input" type="text" placeholder="Do something, or find a repository" ' +
      'aria-label="Do something, or find a repository" autocomplete="off" spellcheck="false">' +
      '<ul class="palette-list" role="listbox"></ul></div>';
    document.body.appendChild(root);
    const input = root.querySelector('input');
    const list = root.querySelector('ul');
    let shown = [];
    let active = 0;
    let opener = null;

    const draw = () => {
      const q = input.value.trim().toLowerCase();
      shown = entries.filter((e) => e.label.toLowerCase().includes(q)).slice(0, 8);
      active = Math.min(active, Math.max(0, shown.length - 1));
      list.innerHTML = shown.length
        ? shown.map((e, i) =>
          '<li role="option" aria-selected="' + (i === active) + '" data-i="' + i + '">' +
          '<span class="truncate">' + esc(e.label) + '</span><span class="palette-hint">' + esc(e.hint) +
          (e.keys ? ' ' + e.keys.map((k) => '<kbd>' + k + '</kbd>').join(' ') : '') + '</span></li>').join('')
        : '<li class="palette-empty">Nothing matches. Try a repository name.</li>';
    };
    const close = () => { root.hidden = true; if (opener) opener.focus(); };
    const open = () => {
      opener = document.activeElement;
      root.hidden = false; input.value = ''; active = 0; draw(); input.focus();
    };
    const choose = (e) => { if (!e) return; close(); e.run(); };

    input.addEventListener('input', () => { active = 0; draw(); });
    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'ArrowDown') { ev.preventDefault(); active = Math.min(shown.length - 1, active + 1); draw(); }
      if (ev.key === 'ArrowUp') { ev.preventDefault(); active = Math.max(0, active - 1); draw(); }
      if (ev.key === 'Enter') choose(shown[active]);
      if (ev.key === 'Escape') close();
    });
    list.addEventListener('click', (ev) => {
      const li = ev.target.closest('[data-i]');
      if (li) choose(shown[Number(li.dataset.i)]);
    });
    root.addEventListener('mousedown', (ev) => { if (ev.target === root) close(); });
    addEventListener('keydown', (ev) => {
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k') {
        ev.preventDefault();
        if (root.hidden) open(); else close();
      }
    });
    document.addEventListener('click', (ev) => { if (ev.target.closest('[data-palette]')) open(); });
  }

  /* Counts every page states the same way. */
  function counts() {
    const D = window.DEMO;
    const by = (u) => D.needs.filter((n) => n.urgency === u).length;
    return {
      needs: D.needs.length, now: by('now'), soon: by('soon'), later: by('later'),
      moving: D.inProgress.length, done: D.done.length,
    };
  }

  window.mock = {
    toggleTheme, glyph, spark, strip, fullName, healthKind, healthWord, esc,
    kindIcon, howIcon, URGENCY_WORD, toast, perform, counts,
    startClock, startKeys, startPalette,
  };
})();
