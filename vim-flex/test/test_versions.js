// Versions of one model: what versions.js packs must come back exactly, also when another export numbered the elements again.
// Usage: node vim-flex/test/test_versions.js
'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert'), root = path.resolve(__dirname, '..', '..');
require(path.join(root, 'vim-flex/ComplianceDashboard/view.js')); require(path.join(root, 'vim-flex/ComplianceDashboard/versions.js'));
const { versionOf } = globalThis.ComplianceView, { pack, rekey } = globalThis.ComplianceVersions, copy = x => JSON.parse(JSON.stringify(x));
const L = JSON.parse(fs.readFileSync(path.join(root, 'docs/compliance-dashboard/web/site/harbour-street/data.json'), 'utf8')), V = L.versions;
// words instead of indexes, so two results can be compared whatever order their lists are in
const plainOf = D => { const S = i => D.strings[i], o = (l, f) => Object.fromEntries(l.map(f).sort((a, b) => a[0] < b[0] ? -1 : 1));
  return { elements: o(D.elements, e => [String(e[0]), [...e.slice(1, 5).map(S), e[5]]]), sets: D.milestones.map(m => o(Object.entries(D.sets[m.set]), ([k, l]) => [k, l.map(x => [D.reqs[x[0]].label, x[1], S(x[2])])])), counts: D.milestones.map(m => [m.met, m.required, m.rules.map(r => [r.value, r.pass, r.ids])]),
    code: o(D.code.results, x => [D.code.rules[x.r].title + '|' + x.e, [x.s, x.c, x.m, x.ids, (x.a || []).map(i => D.code.todo[i].text), D.code.parts[x.e]]]) }; };
const alone = i => { const D = copy(Object.assign(versionOf(L, i), { versions: undefined, gone: undefined, file: V[i].file })); return D; };       // a version as if it had been checked by itself
const olds = V.slice(0, -1).map((_, i) => alone(i)), latest = () => { const D = copy(L); delete D.versions; return D; };

let D = latest(); D.versions = pack(D, [olds[3], olds[0], olds[7]]);
assert.deepStrictEqual(D.versions.map(v => v.exported.slice(0, 10)), ['2026-09-18', '2026-10-30', '2026-12-18', '2026-12-27'], 'sorted by date');
[0, 3, 7].forEach((k, i) => assert.deepStrictEqual(plainOf(versionOf(D, i)), plainOf(olds[k]), 'version ' + k + ' comes back as it was'));
assert.deepStrictEqual(plainOf(versionOf(D, 3)), plainOf(latest()), 'the latest version is unchanged');

// VIM Flex: an element is its index, and every export numbers them again
const flex = (D, n) => { const at = new Map(), who = {}, all = new Set([...D.elements.map(e => e[0]), ...Object.keys(D.names).map(Number), ...Object.values(D.code.parts).flatMap(p => p.ids), ...Object.keys(D.code.parts).filter(k => /^vim-\d+$/.test(k)).map(k => +k.slice(4)), ...D.milestones.flatMap(m => m.rules.flatMap(r => r.ids))]);
  [...all].sort((a, b) => (a * 7919 + n) % 1009 - (b * 7919 + n) % 1009 || a - b).forEach((id, i) => { at.set(id, i); who[i] = ['House', id, 'uid-' + id]; });
  const keys = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [at.get(+k), v])), part = k => /^vim-\d+$/.test(k) ? 'vim-' + at.get(+k.slice(4)) : k, X = copy(D);
  Object.assign(X, { elements: X.elements.map(e => [at.get(e[0]), ...e.slice(1)]), sets: X.sets.map(keys), names: keys(X.names), cats: keys(X.cats), rev: Object.fromEntries([...at].map(([id, i]) => [i, id])) });
  for (const m of X.milestones) for (const r of m.rules) r.ids = r.ids.map(i => at.get(i));
  for (const x of X.code.results) { x.e = part(x.e); if (x.ids) x.ids = x.ids.map(i => at.get(i)); }
  X.code.parts = Object.fromEntries(Object.entries(X.code.parts).map(([k, p]) => [part(k), { ...p, ids: p.ids.map(i => at.get(i)) }])); return { D: X, who, at }; };
const N = flex(latest(), 1), removed = new Map(), back = new Map([...N.at].map(([id, i]) => [i, id]));
const O = olds.map((o, i) => { const f = flex(o, 100 + i); return rekey(f.D, f.who, N.D, N.who, removed); });
N.D.versions = pack(N.D, O);
O.forEach((_, i) => { const a = versionOf(N.D, i), b = olds[i]; assert.strictEqual(a.elements.length, b.elements.length); assert.deepStrictEqual(a.elements.map(e => back.get(e[0])).sort(), b.elements.map(e => e[0]).sort(), 'every element is found again');
  assert.deepStrictEqual(a.code.results.map(x => a.code.rules[x.r].title + '|' + x.s + '|' + (/^vim-\d+$/.test(x.e) ? back.get(+x.e.slice(4)) : x.e)).sort(), b.code.results.map(x => b.code.rules[x.r].title + '|' + x.s + '|' + (/^vim-\d+$/.test(x.e) ? x.e.slice(4) : x.e)).sort()); });
assert.strictEqual(removed.size, 0, 'nothing was removed in this example');
// an element that is no longer there: a negative id, the same in every version
const f1 = flex(olds[6], 5), f2 = flex(olds[7], 6), M = flex((() => { const D = latest(), id = D.elements[0][0]; D.gone1 = id; D.elements.shift(); for (const s of D.sets) delete s[id]; for (const m of D.milestones) { const r = Object.values(D.sets[m.set]).flat(); m.required = r.length; m.met = r.filter(x => x[1] === 1).length; } return D; })(), 9);
delete M.who[M.at.get(M.D.gone1)]; const gone = new Map(), a1 = rekey(f1.D, f1.who, M.D, M.who, gone), a2 = rekey(f2.D, f2.who, M.D, M.who, gone);
assert.deepStrictEqual([...gone], [['uid-' + M.D.gone1, -1]]); assert.ok(a1.elements.some(e => e[0] === -1) && a2.elements.some(e => e[0] === -1)); assert.strictEqual(a1.rev[-1], M.D.gone1); pack(M.D, [a1, a2]);
// the same unique id in two documents stays two elements; without a unique id, the document and the Revit id decide
const two = { D: { elements: [[0], [1]], sets: [], milestones: [], code: {} }, who: { 0: ['A', 5, 'u'], 1: ['B', 5, 'u'] } }, r2 = rekey({ elements: [[7], [8], [9]], sets: [], milestones: [], code: {} }, { 7: ['B', 5, 'u'], 8: ['A', 5, 'u'], 9: ['A', 6, ''] }, two.D, two.who, new Map());
assert.deepStrictEqual(r2.elements, [[1], [0], [-1]]); assert.strictEqual(rekey({ elements: [[7]], sets: [], milestones: [], code: {} }, { 7: ['Z', 1, 'z'] }, two.D, two.who, new Map()), null, 'another building is not a version');
for (const [code, change] of [['newer', o => { o.exported = '2027-01-01T00:00:00.000Z'; }], ['plan', o => { o.milestones[0].target = 99; }], ['plan', o => { o.firms = [{ code: 'X' }]; }]]) { const o = copy(olds[0]); change(o); assert.throws(() => pack(latest(), [o]), e => e.code === code); }
console.log('versions of a model: OK');
