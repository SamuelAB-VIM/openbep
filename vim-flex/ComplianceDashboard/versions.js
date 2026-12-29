// Several versions of one model: packs the results of earlier files as what differs from the latest one (D.versions),
// so the screen can step through them. view.js puts a version back together (ComplianceView.versionOf).
// The web page packs them beforehand (docs/compliance-dashboard/web/history.cjs); VIM Flex packs them on the spot.
//   ComplianceVersions.pack(D, [older results]) -> D.versions, oldest first, the latest last. Adds to D.strings, D.reqs and D.code
//       what only an earlier version needs. Throws when a version is not older, was checked against another plan, or does not
//       come back exactly as it was. `error.code` says which: 'newer' | 'plan' | 'packing'.
//   ComplianceVersions.rekey(O, who, D, whoD, removed) -> O with the element ids of D, or null when the two share no element.
//       In VIM Flex an element is its index in the file, and another export numbers them again. who / whoD: id -> [document,
//       Revit id, unique id]. An element that is no longer in the latest file gets a negative id, the same one in every version:
//       pass the same `removed` Map each time.
(function (root) {
'use strict';
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const fail = (code, text) => Object.assign(new Error(text), { code });
const countCode = c => { if (!c || c.skipped || !c.results) return null; const n = {}; for (const x of c.results) n[x.s] = (n[x.s] || 0) + 1; return n; };
const checkKey = x => x.r + '|' + x.e;                       // one rule is checked once on one part of the building

function pack(D, olds) {
  const strings = new Map(D.strings.map((s, i) => [s, i])), S = s => { if (!strings.has(s)) { strings.set(s, D.strings.length); D.strings.push(s); } return strings.get(s); };
  const lister = (list, key) => { const at = new Map(list.map((r, i) => [key(r), i])); return r => { const k = key(r); if (!at.has(k)) { at.set(k, list.length); list.push(r); } return at.get(k); }; };
  const Q = lister(D.reqs, r => r.label + '|' + r.param), now = new Map(D.elements.map(e => [e[0], e]));
  const C = D.code.results ? D.code : null, R = C && lister(C.rules, r => r.article + '|' + r.title), W = C && lister(C.todo = C.todo || [], t => JSON.stringify(t)), last = new Map(C ? C.results.map(x => [checkKey(x), x]) : []);
  // the checks that came out differently; 0: there was no such check
  function packCode(c) { if (!C || !c.results) return {};
    const rule = c.rules.map(R), todo = (c.todo || []).map(W), checks = {}, parts = {}, had = new Set();
    Object.assign(C.facts, Object.assign({}, c.facts, C.facts));
    for (const x of c.results) { const y = Object.assign({}, x, { r: rule[x.r] }); if (x.a) y.a = x.a.map(i => todo[i]); const k = checkKey(y); had.add(k); if (!same(y, last.get(k))) checks[k] = y; }
    for (const k of last.keys()) if (!had.has(k)) checks[k] = 0;
    for (const [k, p] of Object.entries(c.parts)) if (!same(p, C.parts[k])) parts[k] = p;
    return { checks, parts, warnings: same(c.warnings, C.warnings) ? undefined : c.warnings }; }
  const versions = olds.map(O => { const where = (O.file || 'The earlier version') + ': ';
    if (!(O.exported < D.exported)) throw fail('newer', where + 'is not older than the latest version');
    const asked = X => X.milestones.map(m => [m.id, m.date, m.target]);
    if (!same(asked(O), asked(D)) || !same(O.firms, D.firms)) throw fail('plan', where + 'was checked against another plan or firms file');
    const had = new Set(O.elements.map(e => e[0])), map = O.reqs.map(Q), str = O.strings.map(S);
    const v = { file: O.file, exported: O.exported, gone: D.elements.map(e => e[0]).filter(id => !had.has(id)), els: {}, rows: {}, full: {}, counts: O.milestones.map(m => [m.met, m.required]), rules: O.milestones.map(m => m.rules.map(r => [r.value, r.pass, r.ids])), code: countCode(O.code), ...packCode(O.code) };
    for (const e of O.elements) { const id = e[0], rec = [id, ...e.slice(1, 5).map(i => str[i]), ...e.slice(5)]; if (!same(rec, now.get(id))) v.els[id] = rec.slice(1);
      const was = O.milestones.map(m => (O.sets[m.set][id] || []).map(x => [map[x[0]], x[1], str[x[2]]])), is = D.milestones.map(m => D.sets[m.set][id] || []);
      const asks = l => l.map(r => r.map(x => x[0])), val = new Map(); let plain = same(asks(was), asks(is));
      for (const r of was) for (const x of r) { if (val.has(x[0]) && !same(val.get(x[0]), x)) plain = false; val.set(x[0], x); }
      if (!plain) { v.full[id] = was.map((r, i) => i && same(r, was[i - 1]) ? 0 : r); continue; }
      const cur = new Map(is.flat().map(x => [x[0], x])), diff = [...val.values()].filter(x => !same(x, cur.get(x[0]))); if (diff.length) v.rows[id] = diff; }
    return v; }).sort((a, b) => a.exported < b.exported ? -1 : 1);
  const out = [...versions, { file: D.file, exported: D.exported }], P = Object.assign({}, D, { versions: out });
  versions.forEach((v, i) => { const B = root.ComplianceView.versionOf(P, i);
    B.milestones.forEach((m, j) => { let met = 0, n = 0; for (const r of Object.values(B.sets[m.set])) for (const x of r) { n++; if (x[1] === 1) met++; }
      if (met !== v.counts[j][0] || n !== v.counts[j][1]) throw fail('packing', `${v.file}, ${m.id}: ${met}/${n} after packing, ${v.counts[j].join('/')} before`); });
    if (v.checks && !same(Object.entries(countCode(B.code)).sort(), Object.entries(v.code).sort())) throw fail('packing', v.file + ': the building code results did not come back the same'); });
  return out;
}

function rekey(O, who, D, whoD, removed) {
  const line = w => w[0] + '|' + w[1], byUid = new Map(), byId = new Map();
  for (const [i, w] of Object.entries(whoD)) { byId.set(line(w), +i); if (w[2]) byUid.set(w[2], byUid.has(w[2]) ? [].concat(byUid.get(w[2]), +i) : +i); }
  let shared = 0; const to = new Map();
  const id = i => { if (to.has(+i)) return to.get(+i); const w = who[i]; let at;
    if (w) { const u = w[2] ? byUid.get(w[2]) : undefined;
      if (Array.isArray(u)) at = u.find(j => whoD[j][0] === w[0]);         // the same unique id twice: the one in the same document
      else at = u;
      if (at === undefined && byId.has(line(w)) && !(w[2] && whoD[byId.get(line(w))][2])) at = byId.get(line(w)); }
    if (at !== undefined) shared++;
    else { const k = w ? w[2] || line(w) : 'index ' + i; if (!removed.has(k)) removed.set(k, -1 - removed.size); at = removed.get(k); }
    to.set(+i, at); return at; };
  const keys = o => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [id(k), v])), part = k => /^vim-\d+$/.test(k) ? 'vim-' + id(k.slice(4)) : k;
  const N = Object.assign({}, O, { elements: O.elements.map(e => [id(e[0]), ...e.slice(1)]) }); if (!shared) return null;
  N.sets = O.sets.map(keys); N.names = keys(O.names); N.cats = keys(O.cats); N.rev = keys(O.rev);
  N.milestones = O.milestones.map(m => Object.assign({}, m, { rules: m.rules.map(r => Object.assign({}, r, { ids: (r.ids || []).map(id) })) }));
  if (O.code.results) N.code = Object.assign({}, O.code, { results: O.code.results.map(x => Object.assign({}, x, { e: part(x.e) }, x.ids ? { ids: x.ids.map(id) } : {})),
    parts: Object.fromEntries(Object.entries(O.code.parts).map(([k, p]) => [part(k), Object.assign({}, p, { ids: p.ids.map(id) })])) });
  return N;
}
root.ComplianceVersions = { pack, rekey };
})(typeof window !== 'undefined' ? window : globalThis);
