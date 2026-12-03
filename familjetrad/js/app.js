/* Släktriket / Kin Kingdom: the map, the cards, the panel. No network, no tracking. */
(function () {
  'use strict';
  var FT = window.FT, M = FT.model, I = FT.i18n, t = I.t;
  var CW = 176, CH = 104, PG = 44, GAP = 28, VS = 214;
  var CRESTS = ['🦁', '🐺', '🦅', '🐉', '🌹', '⚔️', '🛡️', '👑', '🌲', '⚓', '🦌', '🐻', '🏰', '⭐', '🌙', '🔥', '🐎', '🦉'];
  var RANK_ICONS = ['🌾', '🧒', '🛡️', '⚔️', '🏇', '🏰', '🦁', '👑'];
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  function $(s, r) { return (r || document).querySelector(s); }
  function el(tag, attrs, kids) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    });
    (kids || []).forEach(function (c) { if (c != null) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }

  var stage = $('#stage'), world = $('#world'), edgesEl = $('#edges'), cardsEl = $('#cards');
  var panel = $('#panel'), toasts = $('#toasts'), toastsTop = $('#toasts-top');
  var pz = null, camAnim = 0;
  var selected = null, panelOpen = false, pendingFrom = null;
  var cur = new Map(), tgt = {}, slot = {}, rowsCount = 0, bbox = null;
  var tween = 0, cardEls = new Map(), tbEl = null, layoutShift = 0;
  var lastFocus = null;

  /* ---------- language ---------- */
  function detectLang() {
    var l = (navigator.languages && navigator.languages[0]) || navigator.language || 'en';
    return /^sv|^nb|^no|^da/i.test(l) ? 'sv' : 'en';
  }
  function applyLang() {
    var L = I.getLang();
    document.documentElement.lang = L;
    document.title = t('app.title');
    var md = document.querySelector('meta[name=description]'); if (md) md.setAttribute('content', t('app.desc'));
    document.querySelectorAll('[data-i18n]').forEach(function (n) { n.textContent = t(n.getAttribute('data-i18n')); });
    document.querySelectorAll('[data-i18n-title]').forEach(function (n) { n.title = t(n.getAttribute('data-i18n-title')); });
    document.querySelectorAll('[data-i18n-aria]').forEach(function (n) { n.setAttribute('aria-label', t(n.getAttribute('data-i18n-aria'))); });
    stage.setAttribute('aria-label', t('map.aria'));
    document.querySelectorAll('.langsw button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-lang') === L); b.setAttribute('aria-pressed', b.getAttribute('data-lang') === L); });
    renderTop(); renderMap({ instant: true, keepCam: true }); renderQuest();
    if (panelOpen) renderPanel();
    if (menuOpen) buildMenu();
  }
  function setLang(L) {
    I.setLang(L); M.setMeta(function (s) { s.settings.lang = L; }); applyLang();
  }
  function name(p) { return p.name || t('unknown'); }

  /* ---------- toasts, modals ---------- */
  function toast(msg, opts) {
    opts = opts || {};
    var n = el('div', { class: 'toast' + (opts.cls ? ' ' + opts.cls : ''), role: 'status' }, [
      opts.icon ? el('span', { class: 'ticon', 'aria-hidden': 'true', text: opts.icon }) : null,
      el('span', { class: 'tmsg', text: msg })
    ]);
    if (opts.action) n.appendChild(el('button', { class: 'tact', type: 'button', text: opts.action.label, onclick: function () { opts.action.fn(); kill(); } }));
    var box = opts.cls === 'badge' ? toastsTop : toasts;
    box.appendChild(n);
    while (box.children.length > (opts.cls === 'badge' ? 2 : 4)) box.removeChild(box.firstChild);
    n.addEventListener('click', function (e) { if (!e.target.closest('.tact')) kill(); });
    var timer = setTimeout(kill, opts.ms || 3600);
    function kill() { clearTimeout(timer); n.classList.add('out'); setTimeout(function () { n.remove(); }, 260); }
    return n;
  }
  var modalEl = null;
  function closeModal() {
    if (!modalEl) return;
    modalEl.remove(); modalEl = null;
    if (lastFocus && lastFocus.focus) { try { lastFocus.focus({ preventScroll: true }); } catch (e) {} }
  }
  function openModal(title, bodyNodes, opts) {
    opts = opts || {};
    closeModal(); closeMenu();
    lastFocus = document.activeElement;
    var h = el('h2', { id: 'mt', text: title });
    var box = el('div', { class: 'modal' + (opts.wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'mt' }, [
      el('header', {}, [h, el('button', { class: 'ibtn flat', type: 'button', 'aria-label': t('close'), text: '✕', onclick: closeModal })]),
      el('div', { class: 'mbody' }, bodyNodes)
    ]);
    var back = el('div', { class: 'modal-back', onpointerdown: function (e) { if (e.target === back) closeModal(); } }, [box]);
    $('#modal-root').appendChild(back); modalEl = back;
    box.addEventListener('keydown', function (e) {
      if (e.key !== 'Tab') return;
      var f = box.querySelectorAll('button,input,select,textarea,[href]'); if (!f.length) return;
      var a = f[0], z = f[f.length - 1];
      if (e.shiftKey && document.activeElement === a) { z.focus(); e.preventDefault(); }
      else if (!e.shiftKey && document.activeElement === z) { a.focus(); e.preventDefault(); }
    });
    var first = opts.focus ? box.querySelector(opts.focus) : box.querySelector('.mbody button, .mbody input');
    setTimeout(function () { (first || box.querySelector('button')).focus({ preventScroll: true }); }, 30);
    return box;
  }
  function confirmDlg(o) {
    var box = openModal(o.title, [
      el('p', { class: 'mtext', text: o.text }),
      el('div', { class: 'mrow' }, [
        el('button', { class: 'btn ghost', type: 'button', text: t('cancel'), onclick: closeModal }),
        el('button', { class: 'btn ' + (o.danger ? 'danger' : 'primary'), type: 'button', text: o.ok, onclick: function () { closeModal(); o.fn(); } })
      ])
    ]);
    return box;
  }

  /* ---------- camera ---------- */
  function readT() { var T = pz.getTransform(); return { x: T.x, y: T.y, s: T.scale }; }
  function setCam(x, y, s) { pz.zoomAbs(0, 0, s); pz.moveTo(x, y); }
  function cancelCam() { if (camAnim) { cancelAnimationFrame(camAnim); camAnim = 0; } }
  function camTo(x, y, s, dur) {
    cancelCam();
    var a = readT();
    if (reduce || !dur) { setCam(x, y, s); return; }
    var t0 = performance.now();
    (function step(now) {
      var k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      setCam(a.x + (x - a.x) * e, a.y + (y - a.y) * e, a.s * Math.pow(s / a.s, e));
      camAnim = k < 1 ? requestAnimationFrame(step) : 0;
    })(t0);
  }
  function insets() {
    var top = $('#topbar').offsetHeight + 8, right = 0, bottom = 0;
    if (panelOpen && !panel.hidden) {
      if (window.innerWidth >= 900) right = panel.offsetWidth; else bottom = panel.offsetHeight;
    }
    return { top: top, right: right, bottom: bottom, left: 0 };
  }
  function safeRect() {
    var i = insets(), w = stage.clientWidth, h = stage.clientHeight;
    return { x0: i.left, y0: i.top, x1: w - i.right, y1: h - i.bottom, w: w - i.left - i.right, h: h - i.top - i.bottom };
  }
  function clampS(s) { return Math.max(0.1, Math.min(3, s)); }
  function centerOn(wx, wy, s, dur) {
    var r = safeRect(); s = clampS(s);
    camTo((r.x0 + r.x1) / 2 - wx * s, (r.y0 + r.y1) / 2 - wy * s, s, dur == null ? 450 : dur);
  }
  function fit(dur) {
    if (!bbox) { centerOn(0, 0, 1, dur); return; }
    var r = safeRect(), pad = Math.min(60, r.w * 0.06);
    var lx = bbox.minX - 190; /* room for the generation signs on the left */
    var bw = bbox.maxX - lx, bh = bbox.maxY - bbox.minY;
    var s = clampS(Math.min((r.w - pad * 2) / bw, (r.h - pad * 2) / bh, 1.15));
    centerOn((lx + bbox.maxX) / 2, (bbox.minY + bbox.maxY) / 2, s, dur == null ? 550 : dur);
  }
  function zoomBy(f) {
    var T = readT(), r = safeRect(), cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2;
    var s = clampS(T.s * f), wx = (cx - T.x) / T.s, wy = (cy - T.y) / T.s;
    camTo(cx - wx * s, cy - wy * s, s, 220);
  }
  function reveal(id, minScale) {
    var p = tgt[id]; if (!p) return;
    var T = readT(), r = safeRect();
    var sx = p.x * T.s + T.x, sy = p.y * T.s + T.y;
    var half = Math.max(CW * T.s / 2, T.s >= 0.396 ? 150 * Math.max(0.95, T.s) : 360 * T.s) + 8;
    var up = 96 * Math.max(0.95, T.s);
    var vis = sx - half > r.x0 && sx + half < r.x1 && sy - up > r.y0 && sy + CH * T.s < r.y1 - 8;
    var s = Math.max(T.s, minScale || 0.8);
    if (!vis || s !== T.s) centerOn(p.x, p.y + CH / 2 - 30, s, 420);
  }

  /* ---------- map rendering ---------- */
  function fmtDates(p) {
    var a = [];
    if (p.born) a.push(t('b.short') + ' ' + p.born);
    if (p.died) a.push('† ' + p.died);
    return a.join(' · ');
  }
  function initials(n) {
    var w = n.trim().split(/\s+/).filter(Boolean);
    if (!w.length) return '?';
    return (w[0][0] + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase();
  }
  function ensureCard(p) {
    var e = cardEls.get(p.id);
    if (e) return e;
    e = el('div', { class: 'card born', 'data-id': p.id, tabindex: '0', role: 'button' }, [
      el('div', { class: 'shape' }, [el('div', { class: 'banner' }, [el('div', { class: 'crest' }), el('div', { class: 'txt' }, [el('div', { class: 'nm' }), el('div', { class: 'dt' })])])]),
      el('i', { class: 'ribbon', 'aria-hidden': 'true', text: '★' })
    ]);
    e.addEventListener('animationend', function (ev) { if (ev.animationName === 'pop') e.classList.remove('born'); });
    e.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); if (selected === p.id) openPanel(); else select(p.id); }
    });
    cardsEl.appendChild(e); cardEls.set(p.id, e);
    return e;
  }
  function paintCard(p, e) {
    var unk = !p.name;
    e.className = 'card sex-' + (p.sex || 'u') + (unk ? ' unknown' : '') + (M.isComplete(p) ? ' complete' : '') + (selected === p.id ? ' selected' : '') + (e.classList.contains('born') ? ' born' : '');
    var cr = $('.crest', e), nm = $('.nm', e), dt = $('.dt', e);
    cr.textContent = unk ? '?' : (p.crest || initials(p.name));
    cr.classList.toggle('emoji', !!(p.crest && !unk));
    nm.textContent = name(p);
    dt.textContent = unk ? (p.note ? p.note.split('\n')[0] : t('tapToName')) : fmtDates(p);
    e.setAttribute('aria-label', name(p) + (fmtDates(p) ? ', ' + fmtDates(p) : ''));
  }
  function bez(x1, y1, x2, y2) {
    var dy = Math.max(36, Math.abs(y2 - y1) * 0.5);
    return 'M' + x1.toFixed(1) + ',' + y1.toFixed(1) + ' C' + x1.toFixed(1) + ',' + (y1 + dy).toFixed(1) + ' ' + x2.toFixed(1) + ',' + (y2 - dy).toFixed(1) + ' ' + x2.toFixed(1) + ',' + y2.toFixed(1);
  }
  function drawEdges() {
    var base = '', dash = '', hearts = '', hi = '', hiD = '';
    var heartAt = {};
    M.state.unions.forEach(function (u) {
      var A = cur.get(u.a), B = cur.get(u.b); if (!A || !B) return;
      var sa = slot[u.a], sb = slot[u.b];
      var adj = sa && sb && sa.unit === sb.unit && Math.abs(sa.k - sb.k) === 1 && Math.abs(A.y - B.y) < 1;
      var cls = u.former ? ' former' : '';
      if (adj) {
        var L = A.x < B.x ? A : B, R = A.x < B.x ? B : A, y = L.y + CH / 2, mx = (L.x + R.x) / 2;
        base += '<path class="link' + cls + '" d="M' + (L.x + CW / 2 - 4) + ',' + y + ' L' + (R.x - CW / 2 + 4) + ',' + y + '"/>';
        hearts += '<g class="heartg' + cls + '" transform="translate(' + mx.toFixed(1) + ',' + y + ')"><circle r="14"/><text y="1">' + (u.former ? '♡' : '♥') + '</text></g>';
        heartAt[[u.a, u.b].sort().join('|')] = [mx, y];
      } else {
        var d = 'M' + A.x + ',' + (A.y + CH) + ' C' + A.x + ',' + (A.y + CH + 46) + ' ' + B.x + ',' + (B.y + CH + 46) + ' ' + B.x + ',' + (B.y + CH);
        base += '<path class="link' + cls + '" d="' + d + '"/>';
      }
    });
    M.state.people.forEach(function (c) {
      var C = cur.get(c.id); if (!C) return;
      var ps = c.parents.filter(function (id) { return cur.has(id); });
      var isHi = selected && (selected === c.id || ps.indexOf(selected) >= 0);
      function add(x1, y1) {
        var d = bez(x1, y1, C.x, C.y);
        if (isHi) { hi += '<path class="road" d="' + d + '"/>'; hiD += '<path class="roadd" d="' + d + '"/>'; }
        else { base += '<path class="road" d="' + d + '"/>'; dash += '<path class="roadd" d="' + d + '"/>'; }
      }
      if (ps.length === 2 && heartAt[ps.slice().sort().join('|')]) { var h = heartAt[ps.slice().sort().join('|')]; add(h[0], h[1]); }
      else ps.forEach(function (id) { var P = cur.get(id); add(P.x, P.y + CH); });
    });
    var bands = '';
    if (bbox) {
      for (var g = 0; g < rowsCount; g++) {
        var y0 = g * VS - 22;
        bands += '<rect class="band" x="' + (bbox.minX - 230) + '" y="' + y0 + '" width="' + (bbox.maxX - bbox.minX + 460) + '" height="' + (CH + 44) + '" rx="26"/>' +
          '<text class="bandlbl" x="' + (bbox.minX - 36) + '" y="' + (g * VS + CH / 2) + '" text-anchor="end">' + t('gen', { n: g + 1 }) + '</text>';
      }
    }
    edgesEl.innerHTML = '<g>' + bands + '</g><g class="roads">' + base + dash + '</g><g class="roads hi">' + hi + hiD + '</g><g>' + hearts + '</g>';
  }
  function drawPositions() {
    M.state.people.forEach(function (p) {
      var c = cur.get(p.id), e = cardEls.get(p.id); if (!c || !e) return;
      e.style.transform = 'translate(' + (c.x - CW / 2).toFixed(1) + 'px,' + c.y.toFixed(1) + 'px)';
    });
    drawEdges();
  }
  function renderMap(o) {
    o = o || {};
    var ppl = M.state.people;
    var res = FT.layout(ppl, M.state.unions, { cw: CW, pg: PG, gap: GAP, vstep: VS, ch: CH });
    var np = res.pos, i;
    /* keep the picture steady: shift the new layout so people who were already there stay put on average */
    var sx = 0, cnt = 0;
    if (o.noAnchor) layoutShift = 0;
    else if (o.keepShift) sx = layoutShift;
    else if (cur.size) {
      cur.forEach(function (c, id) { if (np[id]) { sx += c.x - np[id].x; cnt++; } });
      if (cnt) sx /= cnt;
      layoutShift = sx;
    }
    if (sx) Object.keys(np).forEach(function (id) { np[id].x += sx; });
    tgt = np; slot = res.slot; rowsCount = res.rows;
    bbox = res.bbox ? { minX: res.bbox.minX + sx, maxX: res.bbox.maxX + sx, minY: res.bbox.minY, maxY: res.bbox.maxY } : null;
    var ids = new Set(ppl.map(function (p) { return p.id; }));
    cardEls.forEach(function (e, id) {
      if (!ids.has(id)) { e.classList.add('gone'); setTimeout(function () { e.remove(); }, 220); cardEls.delete(id); cur.delete(id); }
    });
    var from = o.from && cur.get(o.from) ? cur.get(o.from) : null;
    var start = new Map();
    ppl.forEach(function (p) {
      var e = ensureCard(p); paintCard(p, e);
      var old = cur.get(p.id);
      start.set(p.id, old ? { x: old.x, y: old.y } : (from ? { x: from.x, y: from.y } : { x: np[p.id].x, y: np[p.id].y }));
    });
    cancelAnimationFrame(tween);
    if (tbEl) { tbEl.remove(); tbEl = null; }
    attachToolbar();
    if (o.instant || reduce || !ppl.length) {
      cur = new Map(); ppl.forEach(function (p) { cur.set(p.id, { x: np[p.id].x, y: np[p.id].y }); });
      drawPositions(); return;
    }
    var t0 = performance.now(), D = 420;
    (function step(now) {
      var k = Math.min(1, (now - t0) / D), e = 1 - Math.pow(1 - k, 3);
      cur = new Map();
      ppl.forEach(function (p) { var a = start.get(p.id), b = np[p.id]; cur.set(p.id, { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e }); });
      drawPositions();
      if (k < 1) tween = requestAnimationFrame(step);
    })(t0);
  }

  /* selected card toolbar, in place */
  function attachToolbar() {
    if (!selected || !cardEls.has(selected)) return;
    var host = cardEls.get(selected);
    function b(act, icon, label) {
      return el('button', { class: 'tb', type: 'button', 'data-act': act, 'aria-label': label }, [el('span', { class: 'ti', 'aria-hidden': 'true', text: icon }), el('span', { class: 'tl', text: label })]);
    }
    tbEl = el('div', { class: 'toolbar', role: 'toolbar', 'aria-label': t('tb.aria') }, [
      b('parent', '⬆', t('tb.parent')), b('partner', '♥', t('tb.partner')), b('child', '⬇', t('tb.child')), b('sibling', '⇄', t('tb.sibling')), b('edit', '✎', t('tb.edit'))
    ]);
    host.appendChild(tbEl); syncToolbarScale();
  }
  function syncToolbarScale() {
    var s = pz ? pz.getTransform().scale : 1;
    var inv = Math.max(1, Math.min(2.4, 0.95 / s));
    world.style.setProperty('--inv', inv.toFixed(3));
  }

  function refreshSelection() {
    cardEls.forEach(function (e, id) { e.classList.toggle('selected', id === selected); });
    if (tbEl) { tbEl.remove(); tbEl = null; }
    attachToolbar(); drawEdges();
  }

  /* ---------- selection and panel ---------- */
  function select(id, o) {
    o = o || {};
    selected = id;
    refreshSelection();
    $('#zsel').hidden = !id;
    if (id) {
      FT.sound.play('tap');
      if (o.edit) openPanel(true); else if (panelOpen) renderPanel();
      reveal(id, o.scale || 0.75);
    } else closePanel();
  }
  function openPanel(focusName) {
    if (!selected) return;
    panelOpen = true; panel.hidden = false; document.body.classList.add('panel-open');
    renderPanel();
    reveal(selected, 0.8);
    if (focusName) setTimeout(function () { var n = $('#f-name'); if (n) { n.focus({ preventScroll: true }); n.select(); } }, 60);
  }
  function closePanel() {
    panelOpen = false; panel.hidden = true; document.body.classList.remove('panel-open');
  }

  function relChip(kind, id, p) {
    var q = M.get(p); if (!q) return null;
    var wrap = el('span', { class: 'chip2 sex-' + (q.sex || 'u') + (q.name ? '' : ' unk') }, [
      el('button', { type: 'button', class: 'cname', text: name(q), onclick: function () { select(p); openPanel(); } })
    ]);
    if (kind === 'partner') {
      var u = M.state.unions.filter(function (x) { return (x.a === id && x.b === p) || (x.a === p && x.b === id); })[0];
      wrap.appendChild(el('button', { type: 'button', class: 'cmini' + (u && u.former ? ' on' : ''), title: t('rel.former.tip'), text: t('rel.former'), 'aria-pressed': u && u.former ? 'true' : 'false', onclick: function () { M.setFormer(id, p, !(u && u.former)); } }));
    }
    if (kind !== 'sibling') wrap.appendChild(el('button', { type: 'button', class: 'cx', 'aria-label': t('rel.remove', { n: name(q) }), title: t('rel.remove', { n: name(q) }), text: '✕', onclick: function () { M.unlink(kind, id, p); FT.sound.play('del'); } }));
    return wrap;
  }
  function relGroup(label, kind, id, list) {
    return el('div', { class: 'relgroup' }, [
      el('div', { class: 'rlabel', text: label }),
      el('div', { class: 'rchips' }, list.length ? list.map(function (p) { return relChip(kind, id, p); }) : [el('span', { class: 'none', text: t('rel.none') })])
    ]);
  }
  function renderPanel() {
    var id = selected, p = id && M.get(id);
    if (!p) { closePanel(); return; }
    panel.replaceChildren();
    var crestBig = el('div', { class: 'bigcrest sex-' + (p.sex || 'u'), id: 'bigcrest' });
    function paintBig() {
      var q = M.get(id); if (!q) return;
      crestBig.className = 'bigcrest sex-' + (q.sex || 'u');
      crestBig.textContent = q.name ? (q.crest || initials(q.name)) : '?';
    }
    paintBig();
    var nameIn = el('input', {
      id: 'f-name', type: 'text', maxlength: '80', autocomplete: 'off', value: p.name, placeholder: t('f.name.ph'), 'aria-label': t('f.name'),
      oninput: function (e) { M.update(id, { name: e.target.value }); paintBig(); },
      onchange: function (e) { var v = e.target.value.trim(); e.target.value = v; M.update(id, { name: v }); }
    });
    nameIn.value = p.name;
    var head = el('div', { class: 'phead' }, [
      crestBig,
      el('div', { class: 'ptitle' }, [el('div', { class: 'kicker', text: t('panel.person') }), nameIn]),
      el('button', { class: 'ibtn flat', type: 'button', 'aria-label': t('close'), text: '✕', onclick: function () { closePanel(); } })
    ]);

    var sexRow = el('div', { class: 'seg', role: 'radiogroup', 'aria-label': t('f.sex') }, [['m', '♂', t('sex.m')], ['f', '♀', t('sex.f')], ['x', '⚧', t('sex.x')], ['', '·', t('sex.u')]].map(function (s) {
      return el('button', {
        type: 'button', role: 'radio', 'aria-checked': (p.sex === s[0]) ? 'true' : 'false', class: 'segb sx-' + (s[0] || 'u') + (p.sex === s[0] ? ' on' : ''),
        onclick: function () { M.update(id, { sex: s[0] }); sexRow.querySelectorAll('.segb').forEach(function (b) { var on = b === this; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); }, this); paintBig(); }
      }, [el('span', { 'aria-hidden': 'true', text: s[1] }), el('span', { text: s[2] })]);
    }));
    function field(key, label, ph) {
      return el('label', { class: 'fld' }, [el('span', { text: label }), el('input', { type: 'text', maxlength: '24', value: p[key], placeholder: ph, oninput: function (e) { M.update(id, (function () { var o = {}; o[key] = e.target.value; return o; })()); } })]);
    }
    var note = el('label', { class: 'fld wide' }, [el('span', { text: t('f.note') }), el('textarea', { rows: '3', maxlength: '600', placeholder: t('f.note.ph'), oninput: function (e) { M.update(id, { note: e.target.value }); } })]);
    $('textarea', note).value = p.note;

    var crestGrid = el('div', { class: 'crests' }, [el('button', { type: 'button', class: 'cr' + (!p.crest ? ' on' : ''), text: Aa(), 'aria-label': t('crest.none'), onclick: pick('') })].concat(CRESTS.map(function (c) {
      return el('button', { type: 'button', class: 'cr' + (p.crest === c ? ' on' : ''), text: c, 'aria-label': c, onclick: pick(c) });
    })));
    function Aa() { return 'Aa'; }
    function pick(c) { return function () { M.update(id, { crest: c }); crestGrid.querySelectorAll('.cr').forEach(function (b) { b.classList.toggle('on', (b.textContent === c) || (c === '' && b.textContent === 'Aa')); }); paintBig(); }; }
    var crestBox = el('details', { class: 'fold' }, [el('summary', { text: t('f.crest') }), crestGrid]);

    var kids = M.children(id), par = p.parents.slice(), par2 = M.partners(id), sib = M.siblings(id);
    var fam = el('section', { class: 'psec' }, [
      el('h3', { text: t('sec.family') }),
      relGroup(t('rel.parents'), 'parent', id, par), relGroup(t('rel.partners'), 'partner', id, par2),
      relGroup(t('rel.children'), 'child', id, kids), relGroup(t('rel.siblings'), 'sibling', id, sib)
    ]);
    var addRow = el('section', { class: 'psec' }, [
      el('h3', { text: t('sec.add') }),
      el('div', { class: 'addgrid' }, [['parent', '⬆', t('tb.parent')], ['partner', '♥', t('tb.partner')], ['child', '⬇', t('tb.child')], ['sibling', '⇄', t('tb.sibling')]].map(function (a) {
        return el('button', { class: 'btn soft', type: 'button', onclick: function () { doAdd(a[0], id); } }, [el('span', { 'aria-hidden': 'true', text: a[1] }), ' ' + a[2]]);
      }))
    ]);
    var others = M.state.people.filter(function (q) { return q.id !== id; }).sort(function (a, b) { return name(a).localeCompare(name(b), I.getLang()); });
    var typeSel = el('select', { 'aria-label': t('link.type') }, [['parent', t('link.parent')], ['partner', t('link.partner')], ['child', t('link.child')], ['sibling', t('link.sibling')]].map(function (o) { return el('option', { value: o[0], text: o[1] }); }));
    var whoSel = el('select', { 'aria-label': t('link.who') }, others.map(function (q) { return el('option', { value: q.id, text: name(q) + (q.born ? ' (' + q.born + ')' : '') }); }));
    var link = others.length ? el('section', { class: 'psec' }, [
      el('h3', { text: t('sec.link') }),
      el('p', { class: 'hint', text: t('link.hint', { n: name(p) }) }),
      el('div', { class: 'linkrow' }, [typeSel, whoSel, el('button', { class: 'btn primary', type: 'button', text: t('link.go'), onclick: function () {
        var r = M.linkExisting(typeSel.value, id, whoSel.value);
        if (r.err) toast(t('err.' + r.err), { icon: '⚠️' }); else { FT.sound.play('link'); toast(t('link.ok'), { icon: '🔗' }); }
      } })])
    ]) : null;
    var del = el('section', { class: 'psec danger' }, [el('button', { class: 'btn danger', type: 'button', onclick: function () { askDelete(id); } }, ['🗑 ' + t('delete')])]);

    var body = el('div', { class: 'pbody' }, [
      el('div', { class: 'seccard' }, [sexRow, el('div', { class: 'two' }, [field('born', t('f.born'), t('f.born.ph')), field('died', t('f.died'), t('f.died.ph'))]), note, crestBox]),
      fam, addRow, link, del
    ]);
    panel.appendChild(el('div', { class: 'grab', 'aria-hidden': 'true' }));
    panel.appendChild(head); panel.appendChild(body);
  }

  /* ---------- actions ---------- */
  function afterAdd(r, from, msgKey) {
    if (r.err) { toast(t('err.' + r.err), { icon: '⚠️' }); return; }
    FT.sound.play('pop');
    select(r.id, { edit: true });
    if (msgKey) toast(t(msgKey), { icon: '✨' });
  }
  function doAdd(kind, id) {
    var p = M.get(id); if (!p) return;
    pendingFrom = id;
    if (kind === 'parent') {
      if (p.parents.length >= 2) { toast(t('err.twoParents'), { icon: '⚠️' }); return; }
      var sibs = M.soleParentSiblings(id);
      if (p.parents.length === 1 && sibs.length) {
        var box = openModal(t('ask.sibs.title'), [
          el('p', { class: 'mtext', text: t('ask.sibs.text', { n: name(p) }) }),
          el('div', { class: 'mcol' }, [
            el('button', { class: 'btn primary', type: 'button', text: t('ask.sibs.all'), onclick: function () { closeModal(); afterAdd(M.addParent(id, true), id); } }),
            el('button', { class: 'btn soft', type: 'button', text: t('ask.sibs.one', { n: name(p) }), onclick: function () { closeModal(); afterAdd(M.addParent(id, false), id); } })
          ])
        ]);
        return;
      }
      afterAdd(M.addParent(id, false), id);
    } else if (kind === 'partner') afterAdd(M.addPartner(id), id);
    else if (kind === 'child') {
      var pr = M.partners(id);
      if (pr.length <= 1) afterAdd(M.addChild(id, pr[0] || null), id);
      else {
        openModal(t('ask.other.title'), [
          el('p', { class: 'mtext', text: t('ask.other.text', { n: name(p) }) }),
          el('div', { class: 'mcol' }, pr.map(function (q) {
            return el('button', { class: 'btn soft', type: 'button', text: name(M.get(q)), onclick: function () { closeModal(); afterAdd(M.addChild(id, q), id); } });
          }).concat([el('button', { class: 'btn ghost', type: 'button', text: t('ask.other.none'), onclick: function () { closeModal(); afterAdd(M.addChild(id, null), id); } })]))
        ]);
      }
    } else if (kind === 'sibling') {
      var r = M.addSibling(id);
      afterAdd(r, id, r.parentsCreated ? 'sib.created' : null);
    }
  }
  function askDelete(id) {
    var p = M.get(id); if (!p) return;
    confirmDlg({
      title: t('del.title', { n: name(p) }), text: t('del.text'), ok: t('delete'), danger: true,
      fn: function () {
        var wasSel = selected === id; var n = name(p);
        M.remove(id); FT.sound.play('del');
        if (wasSel) { selected = null; closePanel(); $('#zsel').hidden = true; renderMap({ instant: true }); }
        toast(t('del.done', { n: n }), { icon: '🗑', action: { label: t('undo'), fn: doUndo }, ms: 6000 });
      }
    });
  }
  function doUndo() {
    if (M.undo()) { toast(t('undone'), { icon: '↩️' }); if (selected && !M.get(selected)) { selected = null; closePanel(); } }
  }

  function handleTap(target) {
    var act = target.closest && target.closest('[data-act]');
    if (act && selected) {
      var a = act.getAttribute('data-act');
      if (a === 'edit') openPanel(); else doAdd(a, selected);
      return;
    }
    var card = target.closest && target.closest('.card');
    if (card) {
      var id = card.getAttribute('data-id');
      if (id === selected) openPanel(); else select(id);
      return;
    }
    if (selected) select(null);
    closeMenu();
  }

  /* ---------- top bar, rank, badges, quest ---------- */
  function renderTop() {
    var st = M.state, r = M.rank();
    $('#kname').textContent = st.kingdom || t('kingdom.default');
    $('#rankico').textContent = RANK_ICONS[r.level];
    var rt = $('#ranktxt'); rt.replaceChildren(el('span', { class: 'rn', text: t('rank.' + r.level) }), el('span', { class: 'rc', text: r.count + '/' + r.total }));
    $('#rankbtn').title = t('rank.' + r.level) + ' ' + r.count + '/' + r.total;
    $('#undo').disabled = !M.canUndo();
    var empty = !st.people.length;
    $('#empty').hidden = !empty; document.body.classList.toggle('is-empty', empty);
    $('#zfit').disabled = empty;
  }
  function renderQuest() {
    var q = $('#quest'), ppl = M.state.people;
    if (!ppl.length) { q.hidden = true; return; }
    var pick = null, text = '';
    var unk = ppl.filter(function (p) { return !p.name && (p.parents.length || M.children(p.id).length || M.partners(p.id).length); })[0];
    if (unk) {
      var nb = unk.parents.concat(M.children(unk.id), M.partners(unk.id)).map(M.get).filter(function (x) { return x && x.name; })[0];
      pick = unk.id; text = nb ? t('q.name', { who: nb.name }) : t('q.name0');
    } else {
      var best = null;
      ppl.forEach(function (p) {
        if (!p.name || p.parents.length >= 2) return;
        var g = tgt[p.id] ? tgt[p.id].gen : 0;
        var score = g * 10 + (p.parents.length === 1 ? 1 : 0);
        if (!best || score > best.score) best = { p: p, score: score };
      });
      if (best) { pick = best.p.id; text = best.p.parents.length ? t('q.second', { who: best.p.name }) : t('q.parents', { who: best.p.name }); }
      else { text = t('q.done'); }
    }
    q.hidden = false; q.replaceChildren(
      el('span', { class: 'qi', 'aria-hidden': 'true', text: '📜' }),
      el('span', { class: 'qt' }, [el('small', { text: t('q.title') }), el('span', { text: text })]),
      pick ? el('button', { class: 'btn small', type: 'button', text: t('q.go'), onclick: function () { select(pick); } }) : null
    );
  }
  function badgeName(id) { return t('b.' + id + '.n'); }
  function openBadges() {
    var st = M.badgeStatus(), r = M.rank();
    var got = st.filter(function (b) { return b.done; }).length;
    var nextTxt = r.next == null ? t('rank.max') : t('rank.next', { n: r.next - r.count, r: t('rank.' + (r.level + 1)) });
    var grid = el('div', { class: 'bgrid' }, st.map(function (b) {
      return el('div', { class: 'bcard' + (b.done ? ' done' : '') }, [
        el('div', { class: 'bico', 'aria-hidden': 'true', text: b.done ? b.icon : '🔒' }),
        el('div', { class: 'btxt' }, [
          el('b', { text: badgeName(b.id) }), el('span', { text: t('b.' + b.id + '.d') }),
          b.done ? null : el('div', { class: 'bar', role: 'img', 'aria-label': b.have + '/' + b.goal }, [el('i', { style: 'width:' + Math.round(100 * b.have / b.goal) + '%' }), el('em', { text: b.have + '/' + b.goal })])
        ])
      ]);
    }));
    openModal(t('badges.title'), [
      el('div', { class: 'rankhero' }, [el('div', { class: 'rbig', 'aria-hidden': 'true', text: RANK_ICONS[r.level] }), el('div', {}, [el('b', { text: t('rank.' + r.level) }), el('span', { text: got + '/' + st.length + ' · ' + nextTxt })])]),
      grid
    ], { wide: true });
  }

  /* celebrate */
  var confetti = $('#confetti'), cctx = null, confAnim = 0;
  function burst() {
    if (reduce) return;
    confetti.width = window.innerWidth; confetti.height = window.innerHeight;
    cctx = confetti.getContext('2d');
    var cols = ['#f2c14e', '#e4572e', '#4fb286', '#5aa9e6', '#c77dff', '#fff'];
    var ps = [], i;
    for (i = 0; i < 90; i++) ps.push({ x: confetti.width / 2 + (Math.random() - 0.5) * 120, y: confetti.height * 0.28, vx: (Math.random() - 0.5) * 12, vy: -Math.random() * 11 - 3, r: 3 + Math.random() * 4, c: cols[i % cols.length], a: Math.random() * 6, va: (Math.random() - 0.5) * 0.4 });
    var t0 = performance.now(); cancelAnimationFrame(confAnim);
    (function step(now) {
      var k = (now - t0) / 1700; cctx.clearRect(0, 0, confetti.width, confetti.height);
      ps.forEach(function (p) { p.vy += 0.28; p.x += p.vx; p.y += p.vy; p.a += p.va; cctx.save(); cctx.globalAlpha = Math.max(0, 1 - k); cctx.translate(p.x, p.y); cctx.rotate(p.a); cctx.fillStyle = p.c; cctx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); cctx.restore(); });
      if (k < 1) confAnim = requestAnimationFrame(step); else cctx.clearRect(0, 0, confetti.width, confetti.height);
    })(t0);
  }
  function celebrate(ids) {
    if (ids.length === 1) {
      var b = M.BADGES.filter(function (x) { return x.id === ids[0]; })[0];
      toast(t('badge.new', { n: badgeName(ids[0]) }), { icon: b.icon, cls: 'badge', ms: 4200, action: { label: t('badges.open.short'), fn: openBadges } });
    } else {
      var icons = ids.map(function (id) { return M.BADGES.filter(function (x) { return x.id === id; })[0].icon; }).join(' ');
      toast(t('badge.multi', { n: ids.length, list: ids.map(badgeName).join(', ') }), { icon: icons, cls: 'badge', ms: 5200, action: { label: t('badges.open.short'), fn: openBadges } });
    }
    FT.sound.play('badge'); burst();
  }
  function checkBadges(silent) {
    var fresh = M.awardBadges();
    if (!fresh.length) return;
    if (silent) { if (fresh.length) toast(t('badges.restored', { n: fresh.length }), { icon: '🏅' }); }
    else celebrate(fresh);
    renderTop();
  }

  /* ---------- menu, import, export ---------- */
  var menuOpen = false;
  function closeMenu() { menuOpen = false; $('#menu').hidden = true; $('#menubtn').setAttribute('aria-expanded', 'false'); }
  function buildMenu() {
    var m = $('#menu'); m.replaceChildren();
    function item(icon, label, fn, cls) { m.appendChild(el('button', { type: 'button', role: 'menuitem', class: 'mi' + (cls ? ' ' + cls : ''), onclick: function () { closeMenu(); fn(); } }, [el('span', { 'aria-hidden': 'true', text: icon }), el('span', { text: label })])); }
    item('🏷️', t('menu.rename'), openRename);
    item('💾', t('menu.export'), doExport);
    item('📂', t('menu.import'), function () { $('#file').click(); });
    var snd = M.state.settings.sound;
    m.appendChild(el('button', { type: 'button', role: 'menuitemcheckbox', 'aria-checked': snd ? 'true' : 'false', class: 'mi', onclick: function () { toggleSound(); buildMenu(); } }, [el('span', { 'aria-hidden': 'true', text: snd ? '🔊' : '🔇' }), el('span', { text: t('menu.sound') + ': ' + (snd ? t('on') : t('off')) })]));
    item('🧪', t('menu.example'), loadExample);
    item('❓', t('menu.help'), openHelp);
    item('🗑️', t('menu.reset'), askReset, 'danger');
  }
  function openMenu() { menuOpen = true; buildMenu(); $('#menu').hidden = false; $('#menubtn').setAttribute('aria-expanded', 'true'); var f = $('#menu .mi'); if (f) f.focus(); }
  function toggleSound() {
    var on = !M.state.settings.sound; M.setMeta(function (s) { s.settings.sound = on; }); FT.sound.set(on);
    toast(on ? t('sound.on') : t('sound.off'), { icon: on ? '🔊' : '🔇' });
  }
  function slug(s) { return (s || 'slakt').toLowerCase().replace(/[^a-z0-9åäö]+/gi, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'slakt'; }
  function doExport() {
    var data = JSON.stringify(M.exportData(), null, 2);
    var blob = new Blob([data], { type: 'application/json' });
    var a = el('a', { href: URL.createObjectURL(blob), download: 'slaktriket-' + slug(M.state.kingdom) + '-' + new Date().toISOString().slice(0, 10) + '.json' });
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    M.setMeta(function (s) { s.stats.exports++; }); FT.sound.play('save');
    toast(t('export.ok', { n: M.state.people.length }), { icon: '💾' }); checkBadges();
  }
  function doImport(file) {
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) { toast(t('import.big'), { icon: '⚠️' }); return; }
    var fr = new FileReader();
    fr.onload = function () {
      var raw; try { raw = JSON.parse(fr.result); } catch (e) { toast(t('import.bad'), { icon: '⚠️' }); return; }
      var data = M.sanitize(raw);
      if (!data || !data.people.length) { toast(t('import.bad'), { icon: '⚠️' }); return; }
      function go() {
        M.replaceAll(data, true); selected = null; closePanel(); $('#zsel').hidden = true;
        renderMap({ instant: true, noAnchor: true }); fit(0);
        toast(t('import.ok', { n: data.people.length }), { icon: '📂', action: { label: t('undo'), fn: doUndo }, ms: 6000 });
      }
      if (M.state.people.length) confirmDlg({ title: t('import.title'), text: t('import.replace', { a: M.state.people.length, b: data.people.length }), ok: t('import.go'), fn: go });
      else go();
    };
    fr.onerror = function () { toast(t('import.bad'), { icon: '⚠️' }); };
    fr.readAsText(file);
  }
  function askReset() {
    confirmDlg({ title: t('reset.title'), text: t('reset.text'), ok: t('reset.go'), danger: true, fn: function () {
      M.clearAll(); selected = null; closePanel(); $('#zsel').hidden = true; renderMap({ instant: true, noAnchor: true }); centerOn(0, 0, 1, 0);
      toast(t('reset.done'), { icon: '🗑', action: { label: t('undo'), fn: doUndo }, ms: 6000 });
    } });
  }
  function openRename() {
    var inp = el('input', { type: 'text', maxlength: '60', value: M.state.kingdom, placeholder: t('kingdom.default'), 'aria-label': t('rename.label') });
    function save() { var v = inp.value.trim(); M.setMeta(function (s) { s.kingdom = v; }); closeModal(); }
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') save(); });
    openModal(t('rename.title'), [el('label', { class: 'fld wide' }, [el('span', { text: t('rename.label') }), inp]), el('div', { class: 'mrow' }, [el('button', { class: 'btn ghost', type: 'button', text: t('cancel'), onclick: closeModal }), el('button', { class: 'btn primary', type: 'button', text: t('save'), onclick: save })])], { focus: 'input' });
  }
  function openHelp() {
    var items = [['👆', 'help.1'], ['🤏', 'help.2'], ['🚩', 'help.3'], ['✎', 'help.4'], ['🏅', 'help.5'], ['💾', 'help.6'], ['⌨️', 'help.7']];
    openModal(t('help.title'), [
      el('ul', { class: 'helplist' }, items.map(function (i) { return el('li', {}, [el('span', { 'aria-hidden': 'true', text: i[0] }), el('span', { text: t(i[1]) })]); })),
      el('p', { class: 'privacy', text: t('privacy.long') }),
      el('p', { class: 'credit', text: t('credit') })
    ], { wide: true });
  }
  function loadExample() {
    var ex = {
      kingdom: I.getLang() === 'sv' ? 'Exempelriket' : 'Example Realm',
      people: [
        { id: 'e1', name: 'Karl Svensson', sex: 'm', born: '1921', died: '1998', parents: [] },
        { id: 'e2', name: 'Greta Svensson', sex: 'f', born: '1925', died: '2010', parents: [] },
        { id: 'e3', name: 'Erik Svensson', sex: 'm', born: '1950', parents: ['e1', 'e2'] },
        { id: 'e4', name: 'Maria Svensson', sex: 'f', born: '1953', parents: ['e9'] },
        { id: 'e5', name: 'Lena Svensson', sex: 'f', born: '1978', parents: ['e3', 'e4'] },
        { id: 'e6', name: 'Johan Svensson', sex: 'm', born: '1981', parents: ['e3', 'e4'], note: I.getLang() === 'sv' ? 'Älskar att segla.' : 'Loves to sail.' },
        { id: 'e7', name: 'Sara Berg', sex: 'f', born: '1983', parents: [] },
        { id: 'e8', name: 'Alma Svensson', sex: 'f', born: '2012', parents: ['e6', 'e7'] },
        { id: 'e9', name: '', sex: 'f', note: I.getLang() === 'sv' ? 'Marias mamma, namn saknas' : "Maria's mother, name missing", parents: [] }
      ],
      unions: [{ a: 'e1', b: 'e2' }, { a: 'e3', b: 'e4' }, { a: 'e6', b: 'e7' }]
    };
    var data = M.sanitize(ex);
    function go() { M.replaceAll(data, false); selected = null; closePanel(); renderMap({ instant: true, noAnchor: true }); fit(0); toast(t('example.ok'), { icon: '🧪', action: { label: t('undo'), fn: doUndo }, ms: 6000 }); }
    if (M.state.people.length) confirmDlg({ title: t('example.title'), text: t('example.replace'), ok: t('example.go'), fn: go }); else go();
  }
  function startFirst() {
    pendingFrom = null;
    var id = M.addFirst({});
    FT.sound.play('pop');
    renderMap({ instant: true, noAnchor: true }); centerOn(0, CH / 2, 1, 0);
    select(id, { edit: true });
  }

  /* ---------- background sync ---------- */
  function syncBg() {
    var T = pz.getTransform();
    stage.style.setProperty('--tx', T.x.toFixed(1) + 'px'); stage.style.setProperty('--ty', T.y.toFixed(1) + 'px'); stage.style.setProperty('--ts', T.scale.toFixed(4));
    syncToolbarScale();
  }

  /* ---------- wiring ---------- */
  function wire() {
    pz = panzoom(world, {
      maxZoom: 3, minZoom: 0.1, zoomDoubleClickSpeed: 1, smoothScroll: true, filterKey: function () { return true; },
      beforeMouseDown: function (e) { return e.button !== 0 && e.button !== 1; }
    });
    pz.on('transform', syncBg); syncBg();

    var ptrs = new Set(), tap = null;
    stage.addEventListener('pointerdown', function (e) {
      ptrs.add(e.pointerId); cancelCam();
      if (ptrs.size === 1) tap = { x: e.clientX, y: e.clientY, t: Date.now(), ok: true }; else if (tap) tap.ok = false;
    });
    stage.addEventListener('pointermove', function (e) { if (tap && tap.ok && ptrs.has(e.pointerId) && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 9) tap.ok = false; });
    function up(e) {
      var had = ptrs.delete(e.pointerId);
      if (had && tap && tap.ok && e.type === 'pointerup' && Date.now() - tap.t < 800) handleTap(e.target);
      if (!ptrs.size) tap = null;
    }
    stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
    stage.addEventListener('wheel', cancelCam, { passive: true });
    stage.addEventListener('scroll', function () { stage.scrollLeft = 0; stage.scrollTop = 0; });
    stage.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    $('#zin').onclick = function () { zoomBy(1.4); };
    $('#zout').onclick = function () { zoomBy(1 / 1.4); };
    $('#zfit').onclick = function () { fit(); };
    $('#zsel').onclick = function () { if (selected && tgt[selected]) centerOn(tgt[selected].x, tgt[selected].y + CH / 2, Math.max(readT().s, 0.9), 450); };
    $('#undo').onclick = doUndo;
    $('#rankbtn').onclick = openBadges;
    $('#title').onclick = openRename;
    $('#menubtn').onclick = function (e) { e.stopPropagation(); if (menuOpen) closeMenu(); else openMenu(); };
    document.addEventListener('pointerdown', function (e) { if (menuOpen && !e.target.closest('#menu') && !e.target.closest('#menubtn')) closeMenu(); });
    document.querySelectorAll('.langsw button').forEach(function (b) { b.onclick = function () { setLang(b.getAttribute('data-lang')); }; });
    $('#startbtn').onclick = startFirst;
    $('#emptyimport').onclick = function () { $('#file').click(); };
    $('#emptyexample').onclick = loadExample;
    $('#file').addEventListener('change', function (e) { doImport(e.target.files[0]); e.target.value = ''; });

    document.addEventListener('keydown', function (e) {
      var tg = e.target, typing = tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA' || tg.tagName === 'SELECT');
      if (e.key === 'Escape') { if (modalEl) closeModal(); else if (menuOpen) closeMenu(); else if (panelOpen) closePanel(); else if (selected) select(null); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); doUndo(); return; }
      if (typing || modalEl || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === '+' || e.key === '=') zoomBy(1.3);
      else if (e.key === '-' || e.key === '_') zoomBy(1 / 1.3);
      else if (e.key === '0') fit();
      else if (e.key === '?') openHelp();
      else if ((e.key === 'Delete') && selected) askDelete(selected);
      else if (e.key.indexOf('Arrow') === 0 && tg === document.body) {
        var T = readT(), d = 90, dx = e.key === 'ArrowLeft' ? d : e.key === 'ArrowRight' ? -d : 0, dy = e.key === 'ArrowUp' ? d : e.key === 'ArrowDown' ? -d : 0;
        e.preventDefault(); camTo(T.x + dx, T.y + dy, T.s, 160);
      }
    });
    M.on(onModel);
    window.addEventListener('resize', function () { if (panelOpen && selected) reveal(selected, readT().s); });
  }

  var lastWhy = '';
  function onModel(why) {
    lastWhy = why;
    if (why === 'edit') {
      renderMap({ instant: true, keepShift: true });
    } else {
      var from = pendingFrom; pendingFrom = null;
      if (selected && !M.get(selected)) { selected = null; closePanel(); $('#zsel').hidden = true; }
      renderMap({ from: from, instant: why === 'import' || why === 'clear' || why === 'undo' });
      if (panelOpen) renderPanel();
    }
    renderTop(); renderQuest();
    checkBadges(why === 'import' || why === 'undo');
  }

  function init() {
    M.load();
    I.setLang(M.state.settings.lang || detectLang());
    FT.sound.set(M.state.settings.sound, true);
    wire();
    renderMap({ instant: true, noAnchor: true }); applyLang();
    var fresh = M.awardBadges(); renderTop();
    fit(0);
    if (!M.storageOk()) toast(t('storage.warn'), { icon: '⚠️', ms: 7000 });
    if (/[?&]debug\b/.test(location.search)) window.__ft = { M: M, select: select, fit: fit, readT: readT, tgt: function () { return tgt; }, cur: function () { return cur; } };
  }
  init();
})();
