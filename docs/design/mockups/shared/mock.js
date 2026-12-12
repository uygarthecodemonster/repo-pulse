/*
 * Helpers shared by every mockup direction: theme, routing between the two
 * mocked views, status glyphs, sparklines and list keyboard navigation.
 *
 * Each direction supplies its own markup and CSS. Nothing in here decides
 * how a direction looks, except the status glyph shapes, which are fixed on
 * purpose: status has to be readable by shape alone, in every direction.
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

  /* ---- Routing between the two mocked views: #home and #repos ---- */
  const views = ['home', 'repos'];
  function currentView() {
    const v = location.hash.replace('#', '');
    return views.includes(v) ? v : 'home';
  }
  function startRouter(render) {
    const go = () => {
      const v = currentView();
      document.body.dataset.view = v;
      document.querySelectorAll('[data-nav]').forEach((a) => {
        if (a.dataset.nav === v) a.setAttribute('aria-current', 'page');
        else a.removeAttribute('aria-current');
      });
      render(v);
    };
    addEventListener('hashchange', go);
    go();
  }

  /* ---- Keyboard: j/k move through rows, g then h/r switch view, t theme ---- */
  function startKeys(onSelect) {
    let chord = null;
    addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) return;
      const rows = Array.from(document.querySelectorAll('[data-row]')).filter((r) => r.offsetParent);
      const cur = rows.findIndex((r) => r.getAttribute('aria-selected') === 'true');
      const move = (to) => {
        if (!rows.length) return;
        const i = Math.max(0, Math.min(rows.length - 1, to));
        rows.forEach((r) => r.setAttribute('aria-selected', 'false'));
        rows[i].setAttribute('aria-selected', 'true');
        rows[i].scrollIntoView({ block: 'nearest' });
        if (onSelect) onSelect(rows[i]);
      };
      if (chord === 'g') {
        chord = null;
        if (e.key === 'h') location.hash = 'home';
        if (e.key === 'r') location.hash = 'repos';
        return;
      }
      if (e.key === 'g') { chord = 'g'; setTimeout(() => { chord = null; }, 900); return; }
      if (e.key === 'j' || e.key === 'ArrowDown') { e.preventDefault(); move(cur + 1); }
      if (e.key === 'k' || e.key === 'ArrowUp') { e.preventDefault(); move(cur - 1); }
      if (e.key === 't') toggleTheme();
    });
    document.addEventListener('click', (e) => {
      const row = e.target.closest('[data-row]');
      if (!row) return;
      document.querySelectorAll('[data-row]').forEach((r) => r.setAttribute('aria-selected', 'false'));
      row.setAttribute('aria-selected', 'true');
      if (onSelect) onSelect(row);
    });
  }

  /* ---- Command palette: Ctrl or Cmd+K. Jumps to a view or a repository. ---- */
  function startPalette() {
    const D = window.DEMO;
    const entries = [
      { label: 'Needs you', hint: 'View', keys: ['G', 'H'], go: 'home' },
      { label: 'Repositories', hint: 'View', keys: ['G', 'R'], go: 'repos' },
      { label: 'Switch theme', hint: 'Action', keys: ['T'], run: toggleTheme },
    ].concat(D.repos.map((r) => ({ label: fullName(r), hint: 'Repository', go: 'repos' })));

    const root = document.createElement('div');
    root.className = 'palette-backdrop';
    root.hidden = true;
    root.innerHTML =
      '<div class="palette" role="dialog" aria-modal="true" aria-label="Jump to">' +
      '<input class="palette-input" type="text" placeholder="Jump to a view or repository" ' +
      'aria-label="Jump to a view or repository" autocomplete="off" spellcheck="false">' +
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
          '<span class="truncate">' + esc(e.label) + '</span><span class="palette-hint">' + e.hint +
          (e.keys ? ' ' + e.keys.map((k) => '<kbd>' + k + '</kbd>').join(' ') : '') + '</span></li>').join('')
        : '<li class="palette-empty">Nothing matches. Try a repository name.</li>';
    };
    const close = () => { root.hidden = true; if (opener) opener.focus(); };
    const open = () => {
      opener = document.activeElement;
      root.hidden = false; input.value = ''; active = 0; draw(); input.focus();
    };
    const choose = (e) => {
      if (!e) return;
      close();
      if (e.run) e.run();
      if (e.go) location.hash = e.go;
    };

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

  window.mock = {
    toggleTheme, glyph, spark, strip, fullName, healthKind, healthWord, esc,
    currentView, startRouter, startKeys, startPalette,
  };
})();
