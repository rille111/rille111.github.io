/* Släktriket / Kin Kingdom: data model. Plain data, no network. */
(function () {
  'use strict';
  var FT = (window.FT = window.FT || {});
  var KEY = 'slaktriket.v1';
  var LEGACY_KEY = 'familjetrad.v1'; /* an earlier plain build at the same address used this key */
  var MAXH = 60;

  var state = {
    kingdom: '',
    people: [],
    unions: [],
    badges: {},
    settings: { lang: null, sound: false },
    stats: { solved: 0, exports: 0, imports: 0 }
  };
  var index = new Map();
  var childMap = new Map();
  var partnerMap = new Map();
  var history = [];
  var lastCo = { key: null, at: 0 };
  var listeners = [];
  var storageOk = true;

  function uid() {
    return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }
  function emit(why) { listeners.forEach(function (f) { f(why); }); }
  function on(f) { listeners.push(f); }

  function rebuild() {
    index = new Map(); childMap = new Map(); partnerMap = new Map();
    state.people.forEach(function (p) { index.set(p.id, p); childMap.set(p.id, []); partnerMap.set(p.id, []); });
    state.people.forEach(function (p) {
      p.parents.forEach(function (pid) { if (childMap.has(pid)) childMap.get(pid).push(p.id); });
    });
    state.unions.forEach(function (u) {
      if (partnerMap.has(u.a) && partnerMap.has(u.b)) { partnerMap.get(u.a).push(u.b); partnerMap.get(u.b).push(u.a); }
    });
  }

  function clip(s, n) { return String(s == null ? '' : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, n); }

  /* Validate and clean any incoming data. Never trust a file. */
  function sanitize(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.people)) return null;
    var seen = new Set(); var people = [];
    var extraUnions = [];
    raw.people.slice(0, 5000).forEach(function (r) {
      if (!r || typeof r !== 'object') return;
      /* also accept the first/last/partners/unknown shape of another familjetrad build */
      if (r.name == null && (r.first != null || r.last != null)) {
        var full = (String(r.first || '') + ' ' + String(r.last || '')).trim();
        if (r.unknown && /\(.*\)/.test(full)) { r.note = r.note || full; full = ''; }
        r.name = full;
      }
      if (Array.isArray(r.partners)) r.partners.forEach(function (q) { extraUnions.push({ a: r.id, b: q }); });
      var id = clip(r.id, 40).trim();
      if (!id || seen.has(id)) return;
      seen.add(id);
      var sex = r.sex === 'm' || r.sex === 'f' || r.sex === 'x' ? r.sex : '';
      people.push({
        id: id, name: clip(r.name, 80).trim(), sex: sex, born: clip(r.born, 24).trim(), died: clip(r.died, 24).trim(),
        note: clip(r.note, 600), crest: clip(r.crest, 8),
        parents: Array.isArray(r.parents) ? r.parents.map(function (x) { return clip(x, 40); }) : []
      });
    });
    var ids = new Set(people.map(function (p) { return p.id; }));
    var parentsOf = new Map();
    function isAnc(target, from) { /* is `target` an ancestor of `from` */
      var stack = [from]; var vis = new Set();
      while (stack.length) {
        var x = stack.pop(); if (x === target) return true; if (vis.has(x)) continue; vis.add(x);
        (parentsOf.get(x) || []).forEach(function (q) { stack.push(q); });
      }
      return false;
    }
    people.forEach(function (p) { parentsOf.set(p.id, []); });
    people.forEach(function (p) {
      var ok = [];
      p.parents.forEach(function (q) {
        if (ok.length >= 2 || q === p.id || !ids.has(q) || ok.indexOf(q) >= 0) return;
        if (isAnc(p.id, q)) return; /* would make a loop */
        ok.push(q); parentsOf.get(p.id).push(q);
      });
      p.parents = ok;
    });
    var unions = []; var us = new Set();
    (Array.isArray(raw.unions) ? raw.unions : []).concat(extraUnions).slice(0, 5000).forEach(function (u) {
      if (!u || !ids.has(u.a) || !ids.has(u.b) || u.a === u.b) return;
      var k = [u.a, u.b].sort().join('|'); if (us.has(k)) return; us.add(k);
      unions.push({ a: u.a, b: u.b, former: !!u.former });
    });
    return { kingdom: clip(raw.kingdom, 60).trim(), people: people, unions: unions };
  }

  function snap() { return JSON.stringify({ kingdom: state.kingdom, people: state.people, unions: state.unions }); }
  function restore(json) {
    var d = JSON.parse(json);
    state.kingdom = d.kingdom; state.people = d.people; state.unions = d.unions; rebuild();
  }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({
        v: 1, kingdom: state.kingdom, people: state.people, unions: state.unions,
        badges: state.badges, settings: state.settings, stats: state.stats
      }));
      storageOk = true;
    } catch (e) { storageOk = false; }
  }
  function load() {
    var raw = null;
    try { raw = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { raw = null; }
    if (!raw) {
      try {
        var old = JSON.parse(localStorage.getItem(LEGACY_KEY) || 'null');
        if (old && Array.isArray(old.people) && old.people.length) { raw = { people: old.people, kingdom: '', settings: { lang: old.lang } }; }
      } catch (e) { raw = null; }
    }
    if (raw) {
      var s = sanitize(raw);
      if (s) { state.kingdom = s.kingdom; state.people = s.people; state.unions = s.unions; }
      if (raw.badges && typeof raw.badges === 'object') state.badges = raw.badges;
      if (raw.settings && typeof raw.settings === 'object') {
        state.settings.lang = raw.settings.lang === 'sv' || raw.settings.lang === 'en' ? raw.settings.lang : null;
        state.settings.sound = !!raw.settings.sound;
      }
      if (raw.stats && typeof raw.stats === 'object') {
        ['solved', 'exports', 'imports'].forEach(function (k) { state.stats[k] = Math.max(0, +raw.stats[k] || 0); });
      }
    }
    rebuild();
  }

  /* All changes go through mutate: snapshot for undo, rebuild indexes, save, notify. */
  function mutate(fn, opts) {
    opts = opts || {};
    var now = Date.now();
    var co = opts.coalesce && lastCo.key === opts.coalesce && now - lastCo.at < 5000;
    if (!co) { history.push(snap()); if (history.length > MAXH) history.shift(); }
    lastCo = { key: opts.coalesce || null, at: now };
    var out = fn();
    rebuild(); save(); emit(opts.why || 'change');
    return out;
  }
  function undo() {
    if (!history.length) return false;
    restore(history.pop()); lastCo = { key: null, at: 0 }; save(); emit('undo'); return true;
  }
  function canUndo() { return history.length > 0; }
  function setMeta(fn) { fn(state); save(); emit('meta'); }

  function get(id) { return index.get(id); }
  function children(id) { return (childMap.get(id) || []).slice(); }
  function partners(id) { return (partnerMap.get(id) || []).slice(); }
  function siblings(id) {
    var p = index.get(id); var out = [];
    if (!p) return out;
    state.people.forEach(function (q) {
      if (q.id !== id && q.parents.some(function (x) { return p.parents.indexOf(x) >= 0; })) out.push(q.id);
    });
    return out;
  }
  function isUnknown(p) { return !p.name; }
  function hasUnion(a, b) { return state.unions.some(function (u) { return (u.a === a && u.b === b) || (u.a === b && u.b === a); }); }
  function descendants(id) {
    var out = new Set(); var stack = [id];
    while (stack.length) { (childMap.get(stack.pop()) || []).forEach(function (c) { if (!out.has(c)) { out.add(c); stack.push(c); } }); }
    return out;
  }
  function wouldCycle(parentId, childId) { return parentId === childId || descendants(childId).has(parentId); }

  function mk(props) {
    return Object.assign({ id: uid(), name: '', sex: '', born: '', died: '', note: '', crest: '', parents: [] }, props || {});
  }
  function addUnionRaw(a, b) { if (!hasUnion(a, b)) state.unions.push({ a: a, b: b, former: false }); }

  function addFirst(props) {
    return mutate(function () { var p = mk(props); state.people.push(p); return p.id; }, { why: 'add' });
  }
  function addParent(id, applyToSiblings) {
    var p = index.get(id); if (!p) return { err: 'missing' };
    if (p.parents.length >= 2) return { err: 'twoParents' };
    return mutate(function () {
      var first = p.parents.length ? index.get(p.parents[0]) : null;
      var sex = first && first.sex === 'f' ? 'm' : first && first.sex === 'm' ? 'f' : '';
      var np = mk({ sex: sex }); state.people.push(np);
      var sole = p.parents.length === 1 ? p.parents[0] : null;
      var sibs = sole && applyToSiblings ? soleParentSiblings(id) : [];
      p.parents.push(np.id);
      sibs.forEach(function (sid) { var s = index.get(sid); if (s && s.parents.length === 1) s.parents.push(np.id); });
      if (sole) addUnionRaw(sole, np.id);
      return { id: np.id };
    }, { why: 'add' });
  }
  /* people whose only parent is the same single parent as `id` (candidates for the same new second parent) */
  function soleParentSiblings(id) {
    var p = index.get(id); if (!p || p.parents.length !== 1) return [];
    return state.people.filter(function (q) { return q.id !== id && q.parents.length === 1 && q.parents[0] === p.parents[0]; }).map(function (q) { return q.id; });
  }
  function addPartner(id) {
    var p = index.get(id); if (!p) return { err: 'missing' };
    return mutate(function () { var np = mk(); state.people.push(np); state.unions.push({ a: id, b: np.id, former: false }); return { id: np.id }; }, { why: 'add' });
  }
  function addChild(id, otherId) {
    var p = index.get(id); if (!p) return { err: 'missing' };
    return mutate(function () {
      var np = mk({ parents: [id] });
      if (otherId && index.get(otherId) && otherId !== id) np.parents.push(otherId);
      state.people.push(np); return { id: np.id };
    }, { why: 'add' });
  }
  function addSibling(id) {
    var p = index.get(id); if (!p) return { err: 'missing' };
    return mutate(function () {
      var made = 0;
      if (!p.parents.length) {
        var a = mk(), b = mk();
        state.people.push(a, b); p.parents = [a.id, b.id]; state.unions.push({ a: a.id, b: b.id, former: false }); made = 2;
      }
      var np = mk({ parents: p.parents.slice() }); state.people.push(np);
      return { id: np.id, parentsCreated: made };
    }, { why: 'add' });
  }

  function linkExisting(type, id, otherId) {
    var p = index.get(id), o = index.get(otherId);
    if (!p || !o || id === otherId) return { err: 'same' };
    if (type === 'parent') {
      if (p.parents.indexOf(otherId) >= 0) return { err: 'already' };
      if (p.parents.length >= 2) return { err: 'twoParents' };
      if (wouldCycle(otherId, id)) return { err: 'cycle' };
      return mutate(function () {
        var prev = p.parents[0]; p.parents.push(otherId);
        if (prev) addUnionRaw(prev, otherId);
        return {};
      }, { why: 'link' });
    }
    if (type === 'child') {
      if (o.parents.indexOf(id) >= 0) return { err: 'already' };
      if (o.parents.length >= 2) return { err: 'twoParents' };
      if (wouldCycle(id, otherId)) return { err: 'cycle' };
      return mutate(function () { o.parents.push(id); return {}; }, { why: 'link' });
    }
    if (type === 'partner') {
      if (hasUnion(id, otherId)) return { err: 'already' };
      return mutate(function () { state.unions.push({ a: id, b: otherId, former: false }); return {}; }, { why: 'link' });
    }
    if (type === 'sibling') {
      if (siblings(id).indexOf(otherId) >= 0) return { err: 'already' };
      if (p.parents.length && o.parents.length) return { err: 'diffParents' };
      if (descendants(id).has(otherId) || descendants(otherId).has(id)) return { err: 'cycle' };
      return mutate(function () {
        if (p.parents.length) { o.parents = p.parents.slice(); }
        else if (o.parents.length) { p.parents = o.parents.slice(); }
        else {
          var a = mk(), b = mk(); state.people.push(a, b); state.unions.push({ a: a.id, b: b.id, former: false });
          p.parents = [a.id, b.id]; o.parents = [a.id, b.id];
        }
        return {};
      }, { why: 'link' });
    }
    return { err: 'type' };
  }
  function unlink(type, id, otherId) {
    var p = index.get(id), o = index.get(otherId); if (!p || !o) return;
    mutate(function () {
      if (type === 'parent') p.parents = p.parents.filter(function (x) { return x !== otherId; });
      else if (type === 'child') o.parents = o.parents.filter(function (x) { return x !== id; });
      else if (type === 'partner') state.unions = state.unions.filter(function (u) { return !((u.a === id && u.b === otherId) || (u.a === otherId && u.b === id)); });
    }, { why: 'unlink' });
  }
  function setFormer(a, b, v) {
    mutate(function () { state.unions.forEach(function (u) { if ((u.a === a && u.b === b) || (u.a === b && u.b === a)) u.former = !!v; }); }, { why: 'link' });
  }
  function update(id, patch) {
    var p = index.get(id); if (!p) return;
    var wasUnknown = !p.name;
    mutate(function () {
      Object.keys(patch).forEach(function (k) {
        if (k === 'name') p.name = clip(patch.name, 80);
        else if (k === 'born' || k === 'died') p[k] = clip(patch[k], 24);
        else if (k === 'note') p.note = clip(patch.note, 600);
        else if (k === 'crest') p.crest = clip(patch.crest, 8);
        else if (k === 'sex') p.sex = patch.sex === 'm' || patch.sex === 'f' || patch.sex === 'x' ? patch.sex : '';
      });
      var related = p.parents.length || (childMap.get(id) || []).length || (partnerMap.get(id) || []).length;
      if (wasUnknown && p.name.trim() && related) { state.stats.solved++; }
    }, { coalesce: 'edit:' + id, why: 'edit' });
  }
  function remove(id) {
    mutate(function () {
      state.people = state.people.filter(function (p) { return p.id !== id; });
      state.people.forEach(function (p) { p.parents = p.parents.filter(function (x) { return x !== id; }); });
      state.unions = state.unions.filter(function (u) { return u.a !== id && u.b !== id; });
    }, { why: 'remove' });
  }
  function replaceAll(data, countImport) {
    mutate(function () {
      state.kingdom = data.kingdom; state.people = data.people; state.unions = data.unions;
      if (countImport) state.stats.imports++;
    }, { why: 'import' });
  }
  function clearAll() {
    mutate(function () { state.people = []; state.unions = []; }, { why: 'clear' });
  }
  function exportData() {
    return { app: 'familjetrad', version: 1, kingdom: state.kingdom, exportedAt: new Date().toISOString(), people: state.people, unions: state.unions };
  }

  /* Stats and badges */
  function longestChain() {
    var memo = new Map();
    function depth(id, guard) {
      if (memo.has(id)) return memo.get(id);
      if (guard > 200) return 1;
      var p = index.get(id); var best = 1;
      p.parents.forEach(function (q) { if (index.has(q)) best = Math.max(best, 1 + depth(q, guard + 1)); });
      memo.set(id, best); return best;
    }
    var m = 0; state.people.forEach(function (p) { m = Math.max(m, depth(p.id, 0)); }); return m;
  }
  function isComplete(p) {
    if (!p.name || p.parents.length < 2) return false;
    return p.parents.every(function (q) { var x = index.get(q); return x && x.name; });
  }
  function computeStats() {
    var named = 0, born = 0, notes = 0, complete = 0, parentLinks = 0, sibPairs = 0, unknown = 0;
    state.people.forEach(function (p) {
      if (p.name) named++; else unknown++;
      if (p.born) born++;
      if (p.note.trim() && p.name) notes++;
      if (isComplete(p)) complete++;
      parentLinks += p.parents.length;
    });
    var seen = new Set();
    state.people.forEach(function (p) {
      siblings(p.id).forEach(function (s) { if (p.name && index.get(s).name) seen.add([p.id, s].sort().join('|')); });
    });
    sibPairs = seen.size;
    return {
      total: state.people.length, named: named, unknown: unknown, born: born, notes: notes, complete: complete,
      parentLinks: parentLinks, unions: state.unions.length, sibPairs: sibPairs, gens: longestChain(),
      solved: state.stats.solved, exports: state.stats.exports, imports: state.stats.imports
    };
  }
  var BADGES = [
    { id: 'first', icon: '🚩', need: function (s) { return [s.named, 1]; } },
    { id: 'wedding', icon: '💍', need: function (s) { return [s.unions, 1]; } },
    { id: 'heir', icon: '👶', need: function (s) { return [s.parentLinks, 1]; } },
    { id: 'siblings', icon: '🤝', need: function (s) { return [s.sibPairs, 1]; } },
    { id: 'gen3', icon: '🌿', need: function (s) { return [s.gens, 3]; } },
    { id: 'gen5', icon: '🌳', need: function (s) { return [s.gens, 5]; } },
    { id: 'village', icon: '🛖', need: function (s) { return [s.named, 5]; } },
    { id: 'town', icon: '🏘️', need: function (s) { return [s.named, 15]; } },
    { id: 'kingdom', icon: '🏰', need: function (s) { return [s.named, 40]; } },
    { id: 'empire', icon: '👑', need: function (s) { return [s.named, 100]; } },
    { id: 'mystery', icon: '🔍', need: function (s) { return [s.solved, 1]; } },
    { id: 'sleuth', icon: '🕵️', need: function (s) { return [s.solved, 5]; } },
    { id: 'branch', icon: '🍎', need: function (s) { return [s.complete, 1]; } },
    { id: 'orchard', icon: '🧺', need: function (s) { return [s.complete, 5]; } },
    { id: 'chronicler', icon: '📜', need: function (s) { return [s.born, 10]; } },
    { id: 'storyteller', icon: '📖', need: function (s) { return [s.notes, 3]; } },
    { id: 'chest', icon: '🧰', need: function (s) { return [s.exports, 1]; } },
    { id: 'herald', icon: '📯', need: function (s) { return [s.imports, 1]; } }
  ];
  function badgeStatus() {
    var s = computeStats();
    return BADGES.map(function (b) {
      var n = b.need(s);
      return { id: b.id, icon: b.icon, have: Math.min(n[0], n[1]), goal: n[1], done: n[0] >= n[1] };
    });
  }
  /* Award new badges (never taken away). Returns the list of newly earned ids. */
  function awardBadges() {
    var fresh = [];
    badgeStatus().forEach(function (b) {
      if (b.done && !state.badges[b.id]) { state.badges[b.id] = Date.now(); fresh.push(b.id); }
    });
    if (fresh.length) save();
    return fresh;
  }
  var RANK_AT = [0, 1, 3, 5, 8, 11, 14, 17];
  function rank() {
    var n = Object.keys(state.badges).length; var r = 0;
    RANK_AT.forEach(function (t, i) { if (n >= t) r = i; });
    var next = RANK_AT[r + 1];
    return { level: r, count: n, total: BADGES.length, next: next == null ? null : next };
  }

  FT.model = {
    state: state, on: on, load: load, save: save, undo: undo, canUndo: canUndo, setMeta: setMeta, sanitize: sanitize,
    get: get, children: children, partners: partners, siblings: siblings, isUnknown: isUnknown, hasUnion: hasUnion,
    addFirst: addFirst, addParent: addParent, addPartner: addPartner, addChild: addChild, addSibling: addSibling,
    soleParentSiblings: soleParentSiblings, linkExisting: linkExisting, unlink: unlink, setFormer: setFormer,
    update: update, remove: remove, replaceAll: replaceAll, clearAll: clearAll, exportData: exportData,
    computeStats: computeStats, badgeStatus: badgeStatus, awardBadges: awardBadges, rank: rank, isComplete: isComplete,
    BADGES: BADGES, storageOk: function () { return storageOk; }, mk: mk
  };
})();
