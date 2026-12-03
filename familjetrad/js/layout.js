/* Generation layout: units (partner groups) on rows, ordered by barycenter sweeps,
   placed with isotonic regression so parents sit over children without overlaps. */
(function () {
  'use strict';
  var FT = (window.FT = window.FT || {});

  function pack(items, gap) {
    var m = items.length; if (!m) return [];
    var o = [0], i;
    for (i = 1; i < m; i++) o[i] = o[i - 1] + (items[i - 1].w + items[i].w) / 2 + gap;
    var blocks = [];
    for (i = 0; i < m; i++) {
      blocks.push({ sum: items[i].d - o[i], cnt: 1 });
      while (blocks.length > 1) {
        var b = blocks[blocks.length - 1], a = blocks[blocks.length - 2];
        if (a.sum / a.cnt > b.sum / b.cnt) { a.sum += b.sum; a.cnt += b.cnt; blocks.pop(); } else break;
      }
    }
    var xs = [], k = 0;
    blocks.forEach(function (bl) { var mean = bl.sum / bl.cnt; for (var j = 0; j < bl.cnt; j++) { xs.push(mean + o[k]); k++; } });
    return xs;
  }

  function layout(people, unions, o) {
    var CW = o.cw, PG = o.pg, GAP = o.gap, VS = o.vstep, n = people.length;
    if (!n) return { pos: {}, bbox: null, rows: [], slot: {} };
    var idx = new Map(); people.forEach(function (p, i) { idx.set(p.id, i); });
    var root = people.map(function (_, i) { return i; });
    function find(i) { while (root[i] !== i) { root[i] = root[root[i]]; i = root[i]; } return i; }
    var adj = people.map(function () { return []; });
    unions.forEach(function (u) {
      var a = idx.get(u.a), b = idx.get(u.b); if (a == null || b == null) return;
      adj[a].push(b); adj[b].push(a); root[find(a)] = find(b);
    });
    var units = new Map();
    people.forEach(function (p, i) {
      var r = find(i);
      if (!units.has(r)) units.set(r, { key: r, members: [], gen: 0, x: 0, min: i, order: [], w: 0, off: {} });
      units.get(r).members.push(i);
    });
    units.forEach(function (u) {
      var seen = new Set(), out = [];
      var start = u.members.slice().sort(function (a, b) { return adj[a].length - adj[b].length || a - b; })[0];
      (function dfs(i) {
        seen.add(i); out.push(i);
        adj[i].slice().sort(function (a, b) { return a - b; }).forEach(function (j) { if (!seen.has(j)) dfs(j); });
      })(start);
      u.order = out;
      u.w = out.length * CW + (out.length - 1) * PG;
      out.forEach(function (pi, k) { u.off[pi] = -u.w / 2 + CW / 2 + k * (CW + PG); });
    });
    var unitOf = people.map(function (_, i) { return find(i); });

    /* generations */
    var edges = [];
    people.forEach(function (c, ci) {
      c.parents.forEach(function (pid) {
        var pi = idx.get(pid); if (pi == null) return;
        var pu = unitOf[pi], cu = unitOf[ci]; if (pu !== cu) edges.push([pu, cu]);
      });
    });
    var changed = true, it = 0;
    while (changed && it++ < n * 4 + 10) {
      changed = false;
      edges.forEach(function (e) { var need = units.get(e[0]).gen + 1; if (units.get(e[1]).gen < need) { units.get(e[1]).gen = need; changed = true; } });
      var minChild = new Map();
      edges.forEach(function (e) { var g = units.get(e[1]).gen; if (!minChild.has(e[0]) || g < minChild.get(e[0])) minChild.set(e[0], g); });
      minChild.forEach(function (g, pu) { var U = units.get(pu); if (U.gen < g - 1) { U.gen = g - 1; changed = true; } });
    }
    var minGen = Infinity; units.forEach(function (u) { minGen = Math.min(minGen, u.gen); });
    units.forEach(function (u) { u.gen -= minGen; });

    /* initial order by depth first walk */
    var childUnits = new Map();
    edges.forEach(function (e) { if (!childUnits.has(e[0])) childUnits.set(e[0], new Set()); childUnits.get(e[0]).add(e[1]); });
    var sorted = Array.from(units.values()).sort(function (a, b) { return a.gen - b.gen || a.min - b.min; });
    var rows = [], placed = new Set();
    function visit(u) {
      if (placed.has(u.key)) return; placed.add(u.key);
      (rows[u.gen] = rows[u.gen] || []).push(u);
      var cs = childUnits.get(u.key);
      if (cs) Array.from(cs).map(function (k) { return units.get(k); }).sort(function (a, b) { return a.min - b.min; }).forEach(visit);
    }
    sorted.forEach(visit);
    for (var g = 0; g < rows.length; g++) rows[g] = rows[g] || [];

    /* initial x */
    rows.forEach(function (row) {
      var xs = pack(row.map(function (u, i) { return { w: u.w, d: 0 }; }), GAP);
      var mean = xs.reduce(function (a, b) { return a + b; }, 0) / (xs.length || 1);
      row.forEach(function (u, i) { u.x = xs[i] - mean; });
    });

    function px(pi) { return units.get(unitOf[pi]).x + units.get(unitOf[pi]).off[pi]; }
    var kids = people.map(function () { return []; });
    people.forEach(function (c, ci) { c.parents.forEach(function (pid) { var pi = idx.get(pid); if (pi != null) kids[pi].push(ci); }); });

    function pass(g, dir, doSort) {
      var row = rows[g]; if (!row.length) return;
      var items = row.map(function (u, i) {
        var ds = [];
        u.members.forEach(function (pi) {
          var refs = dir === 'down'
            ? people[pi].parents.map(function (pid) { return idx.get(pid); }).filter(function (v) { return v != null; })
            : kids[pi];
          if (refs.length) {
            var mean = refs.reduce(function (a, r) { return a + px(r); }, 0) / refs.length;
            ds.push(mean - u.off[pi]);
          }
        });
        var d = ds.length ? ds.reduce(function (a, b) { return a + b; }, 0) / ds.length : u.x;
        return { u: u, w: u.w, d: d, i: i };
      });
      if (doSort) items.sort(function (a, b) { return Math.abs(a.d - b.d) < 1e-6 ? a.i - b.i : a.d - b.d; });
      var xs = pack(items, GAP);
      items.forEach(function (it2, k) { it2.u.x = xs[k]; });
      if (doSort) rows[g] = items.map(function (it2) { return it2.u; });
    }
    var G = rows.length, r, i2;
    for (r = 0; r < 7; r++) {
      for (i2 = 1; i2 < G; i2++) pass(i2, 'down', true);
      for (i2 = G - 2; i2 >= 0; i2--) pass(i2, 'up', true);
    }
    for (i2 = 1; i2 < G; i2++) pass(i2, 'down', true);
    for (i2 = G - 2; i2 >= 0; i2--) pass(i2, 'up', false);

    var pos = {}, slot = {};
    var minX = Infinity, maxX = -Infinity, maxY = 0;
    rows.forEach(function (row, gi) {
      row.forEach(function (u) {
        u.order.forEach(function (pi, k) {
          var x = u.x + u.off[pi];
          pos[people[pi].id] = { x: x, y: gi * VS, gen: gi };
          slot[people[pi].id] = { unit: u.key, k: k };
          minX = Math.min(minX, x - CW / 2); maxX = Math.max(maxX, x + CW / 2);
        });
      });
      maxY = gi * VS;
    });
    return { pos: pos, slot: slot, bbox: { minX: minX, maxX: maxX, minY: 0, maxY: maxY + o.ch }, rows: rows.length };
  }
  FT.layout = layout;
})();
