// The Compliance workflow's own page (vim-flex/ComplianceDashboard/) in Chromium, against a stand-in for VIM Flex's page
// API that records what the page asks for: colours, isolation, selection, camera. The check itself is replaced by the
// results of the example project, because its SQL needs VIM Flex. The stand-in is not VIM Flex: a run there is the real test.
// Usage: node vim-flex/test/test_dashboard_flex.js   (needs Playwright + Chromium)
'use strict';
const fs = require('node:fs'), path = require('node:path'), http = require('node:http'), assert = require('node:assert');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..', '..'), dir = path.join(root, 'vim-flex/ComplianceDashboard'), ex = path.join(root, 'docs/compliance-dashboard/web/site/harbour-street');
const FloorPlan = require(path.join(dir, 'floor-plan.js')), Firms = require(path.join(dir, 'firms.js')), W = JSON.parse(fs.readFileSync(path.join(root, 'docs/compliance-dashboard/harbour-street/firms.json'), 'utf8'));
assert.strictEqual(Firms.problem(W), '');
assert.match(Firms.problem({ format: 'x' }), /not a firms file/);
assert.match(Firms.problem({ ...W, models: [{ category: 'Walls', firm: 'NOBODY' }] }), /a firm it does not list/);
const code = e => (W.firms[Firms.firmOf(W, e)] || {}).code;
assert.deepStrictEqual([code({ category: 'Walls', type: 'FW1 - 250' }), code({ category: 'Walls', type: 'P1' }), code({ category: 'Ducts' }), code({ category: 'Toposolid' })], ['STRUCT', 'ARCH', 'MECH', undefined]);

const DS = `export function createButton(host, o) { const b = document.createElement('button'); b.className = 'ds-btn'; b.textContent = o.label; b.onclick = o.onClick; host.append(b); return { el: b, setVisible: v => { b.hidden = !v; }, setDisabled: v => { b.disabled = v; }, setLabel: t => { b.textContent = t; } }; }
export function createSelect(host, o) { const s = document.createElement('div'); s.className = 'ds-select'; host.append(s); window.__pick = o.onChange; return { setOptions: l => { s.dataset.n = l.length; }, setValue: v => { s.dataset.v = v; } }; }`;
const WIDGETS = `export const SplitLeftRight = o => o, SplitTopBottom = o => o;
export function createLayout(body, o) { const v = document.createElement('div'); body.append(v); body.style.cssText = 'margin:0;height:900px;display:grid;grid-template:614px 286px/700px 440px';
  document.querySelector('#sidePane').style.gridArea = '1/2/3/3'; document.querySelector('#plan').style.gridArea = '1/1'; document.querySelector('#stripPane').style.gridArea = '2/1'; return { viewport: v, userResized: () => false, setCollapsed: (id, on) => { document.querySelector('#' + id).hidden = on; }, setSize: (id, n) => { window.__strip = [id, n]; } }; }
export function createWorkflowShell(o) { window.__shell = o; setTimeout(() => o.onModelLoaded({ id: 'vp0' }, 'C:\\\\m\\\\model.vim'), 0); return {}; }`;
const CHECK = `export const readRequirementFile = t => ({ F: JSON.parse(t) });
export async function check({ F, O, W, say, path }) { if (O) throw Object.assign(new Error('This organized levels file was made for another model.'), { plain: true, levels: true }); say('Reading the model'); const k = (/old-(\\d)/.exec(path) || [])[1], all = await (await fetch('/ex/data.json')).json(), b = await (await fetch('/ex/model.vim')).arrayBuffer(), rev = {}, who = {}, up = k ? 5000000 : 0;
  let D = JSON.parse(JSON.stringify(k ? { ...ComplianceView.versionOf(all, +k), gone: undefined } : all)); delete D.versions; if (/other/.test(path)) D.exported = '2026-01-01T00:00:00.000Z';
  for (const e of D.elements) rev[e[0]] = e[0]; for (const k of [...Object.keys(D.names), ...Object.values(D.code.parts).flatMap(p => p.ids), ...Object.keys(D.code.parts).filter(k => /\\d$/.test(k)).map(k => k.slice(4)), ...D.milestones.flatMap(m => m.rules.flatMap(r => r.ids))]) rev[k] = +k;
  for (const k of Object.keys(rev)) who[+k + up] = ['House', +k, (/other/.test(path) ? 'other' : 'uid') + k];
  if (up) { const keys = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [+k + up, v])), part = k => /\\d$/.test(k) ? 'vim-' + (+k.slice(4) + up) : k;   // another export numbers the elements again
    D = { ...D, elements: D.elements.map(e => [e[0] + up, ...e.slice(1)]), sets: D.sets.map(keys), names: keys(D.names), cats: keys(D.cats) }; for (const m of D.milestones) for (const r of m.rules) r.ids = r.ids.map(i => i + up);
    for (const x of D.code.results) { x.e = part(x.e); if (x.ids) x.ids = x.ids.map(i => i + up); } D.code.parts = Object.fromEntries(Object.entries(D.code.parts).map(([k, p]) => [part(k), { ...p, ids: p.ids.map(i => i + up) }])); }
  if (!W) { delete D.firms; D.elements = D.elements.map(e => e.slice(0, 5)); }
  return { ...D, file: path.split(/[\\\\/]/).pop(), who, rev: up ? Object.fromEntries(Object.keys(rev).map(k => [+k + up, +k])) : rev, floors: D.floors.map(name => ({ name })), code: { ...D.code, place: D.code.name }, links: { read: FloorPlan.reader(b) } }; }`;
const FLEX = `(() => { const log = window.__log = { hidden: [], views: [], colors: [], sel: [], vis: [], frames: 0 }, on = {}; window.__on = on;
  const kept = window.__kept = new Map();
  window.VimFlex = { version: 44, project: { status: async () => ({ hasProject: true }), data: { set: async (k, v) => { kept.set(k, JSON.parse(JSON.stringify(v))); }, get: async k => kept.get(k), delete: async k => { kept.delete(k); }, getMany: async p => Object.fromEntries([...kept].filter(([k]) => k.startsWith(p))) } },
    createViewport: async (host, o) => ({ id: o.id, loadModel: async p => { log.views.push(p); }, destroy: async () => { log.views.push('closed'); } }), vimFiles: { list: async () => [{}] }, app: { pickFile: async () => window.__path },
    data: { query: async sql => { const t = JSON.stringify(/levels/.test(sql) ? { format: 'openbep-organized-levels', formatVersion: '1.1', levels: ['Level 1'], elements: [{ document: 'Other.rvt', id: 1, level: 'Level 1' }] } : /firms/.test(sql) ? window.__firms : { plan: { name: 'Harbour Street' }, format: 'openbep-requirements' }); return { rowCount: 1, column: () => ({ get: () => t }) }; } },
    scene: { colors: { set: async g => { log.colors.push(g); }, clear: async () => {} }, selection: { setElements: async o => { log.sel.push(o.elements); }, clear: async () => { log.sel.push(null); }, onPick: f => { on.pick = f; }, onPickMiss: f => { on.miss = f; } },
      visibility: { showAll: async () => { log.vis.push('all'); }, set: async o => { if ('hidden' in o) log.hidden.push(o.hidden && o.hidden.length); else log.vis.push(o.isolated.length); } }, camera: { frame: async () => { log.frames++; }, frameElements: async () => { log.frames++; } } } };
  const cut = setInterval(() => { if (!window.FloorPlan) return; clearInterval(cut); const b = FloorPlan.build; FloorPlan.build = o => { window.__key = o.key; return b({ ...o, key: 'id' }); }; }, 1); })();`;

// Level heights in another unit than feet, as some IFC converters write them, still give every floor.
async function levelUnits() {
  const raw = fs.readFileSync(path.join(ex, 'model.vim')), build = b => FloorPlan.build({ read: FloorPlan.reader(b), key: 'id' }), copy = () => raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length);
  const right = await build(copy()), list = p => p.floors.map(f => [f.name, f.shapes.length, f.rooms.length]); assert.strictEqual(right.units, 1); assert.strictEqual(right.floors.length, 5);
  const level = async b => { const read = FloorPlan.reader(b), en = await FloorPlan.dir(read, (await FloorPlan.dir(read, 0)).entities[0]); return FloorPlan.dir(read, en['Vim.Level'][0]); };
  const cols = await level(copy()), both = ['double:Elevation', 'double:ProjectElevation']; assert(both.every(c => c in cols), 'the example file has both heights');
  for (const [unit, k] of [['metres', .3048], ['millimetres', 304.8], ['metres divided by 1,000', .0003048]]) {
    const b = copy(), v = new DataView(b);
    for (const c of both) { const [at, n] = cols[c]; for (let i = at; i < at + n; i += 8) v.setFloat64(i, v.getFloat64(i, true) * k, true); }
    const p = await build(b); assert.notStrictEqual(p.units, 1); assert.deepStrictEqual(list(p), list(right), 'every floor when the heights are in ' + unit);
  }
  // A project with a base height: people read other numbers than where the levels stand in the model.
  const b = copy(), v = new DataView(b), [at, n] = cols[both[0]]; for (let i = at; i < at + n; i += 8) v.setFloat64(i, v.getFloat64(i, true) + 1017.54, true);
  const p = await build(b); assert.strictEqual(p.units, 1); assert.deepStrictEqual(list(p), list(right), 'every floor when the project has a base height');
}

(async () => {
  await levelUnits();
  const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8').replace(/vimflex:\/\/shell\//g, '/mock/').replace('<script src="engine/reqeval.js">', '<script src="/mock/flex.js"></script><script src="engine/reqeval.js">');
  const js = t => ['text/javascript', t], fixed = { '/': ['text/html', html], '/mock/flex.js': js(FLEX), '/mock/ds.css': ['text/css', ':root{--stage-900:#0e141e;--stage-800:#161e2b;--hairline:#27324a;--text-100:#f2f5f9;--text-200:#b3bece;--text-300:#8794a8;--text-400:#56647a;--vim-cyan:#3bb0e8;--vim-cyan-tint:#10293a;--ds-fs-body:14px;--ds-space-3:10px;--ds-space-4:16px;--font-body:sans-serif}'], '/mock/components/widgets.js': js(WIDGETS), '/mock/components/ds/ds.js': js(DS), '/check.js': js(CHECK) };
  const srv = http.createServer((q, s) => { let u = q.url.split('?')[0]; if (u === '/app.js') { s.writeHead(200, { 'content-type': 'text/javascript' }); return s.end(fs.readFileSync(path.join(dir, 'app.js'), 'utf8').replace(/vimflex:\/\/shell\//g, '/mock/')); }
    if (fixed[u]) { s.writeHead(200, { 'content-type': fixed[u][0] }); return s.end(fixed[u][1]); }
    const f = u.startsWith('/ex/') ? path.join(ex, u.slice(4)) : path.join(dir, u); if (!f.startsWith(root) || !fs.existsSync(f)) { s.writeHead(404); return s.end(); }
    s.writeHead(200, { 'content-type': /\.js$/.test(f) ? 'text/javascript' : /\.css$/.test(f) ? 'text/css' : 'application/octet-stream' }); s.end(fs.readFileSync(f)); }).listen(0);
  const b = await chromium.launch();
  try {
    const p = await b.newPage({ viewport: { width: 1140, height: 900 } }), errs = []; p.setDefaultTimeout(8000); await p.clock.setFixedTime('2026-12-27T12:00:00'); p.on('pageerror', e => errs.push(e.message));
    await p.addInitScript(w => { window.__firms = w; window.__path = 'C:/m/requirements.json'; }, W);
    await p.goto(`http://127.0.0.1:${srv.address().port}/`);
    const text = async s => (await p.textContent(s)).replace(/\s+/g, ' '), log = () => p.evaluate(() => window.__log);
    await p.waitForSelector('#openHost .ds-btn:not([disabled])'); assert.match(await text('#start'), /Requirement file \(JSON\)/);
    await p.click('#openHost .ds-btn'); await p.waitForSelector('#panel h2'); await p.waitForSelector('#plan .cv-room', { state: 'attached' });
    assert.strictEqual(await p.evaluate(() => window.__key), 'index', 'in VIM Flex an element is its index');
    assert.match(await text('#tabs'), /BIM Execution Plan[\d.]+ %/); assert.ok(!await p.$('#milestones [data-kind="firm"]'), 'no firm rows without a firms file');
    let L = await log(); const met = L.colors.at(-1).find(g => g.color[3] < 255);
    assert.ok(met && met.elements.length > 200 && L.colors.at(-1).some(g => g.color.join() === '199,102,174,255'), 'what meets the target is see-through; what is late and the steps short of the target are not'); assert.strictEqual(L.vis.at(-1), 'all');
    assert.ok(L.frames > 0, 'the building is framed when the results open');
    // the firms file adds who
    await p.evaluate(() => { window.__path = 'C:/m/firms.json'; }); await p.click('#openHost .ds-btn'); await p.waitForSelector('#milestones [data-kind="firm"]');
    assert.match(await text('#panel'), /Every firm is late/);
    await p.click('#milestones [data-pick="MECH"][data-ms="1"]'); await p.waitForTimeout(550); L = await log(); assert.strictEqual(L.vis.at(-1), 355, 'the firm\'s elements are isolated'); assert.ok(L.frames > 0);
    // a click in 3D opens the element, a click beside it goes back; neither moves the camera, hides anything or changes a colour
    const f0 = L.frames, c0 = JSON.stringify(L.colors.at(-1)); await p.evaluate(() => window.__on.pick({ element: 100105, viewportId: 'vp0' })); assert.match(await text('#panel'), /Revit ID ?100105/);
    await p.waitForTimeout(550); L = await log(); assert.deepStrictEqual(L.sel.at(-1), [100105]); assert.strictEqual(L.vis.at(-1), 355); assert.strictEqual(L.frames, f0); assert.strictEqual(JSON.stringify(L.colors.at(-1)), c0);
    await p.evaluate(() => window.__on.miss()); assert.match(await text('#panel h2'), /MECH/);
    // the building code tab says what to do about a failed check
    await p.click('#tabs [data-mode="code"]'); await p.click('#panel [data-open]'); assert.match(await text('#panel .cv-fix'), /Place a smoke alarm/); if (process.env.SHOT_CODE) await p.screenshot({ path: process.env.SHOT_CODE });
    await p.click('#tabs [data-mode="bep"]'); await p.click('#milestones [data-pick="MECH"][data-ms="1"]');
    await p.click('#clear'); await p.waitForTimeout(550); L = await log(); assert.strictEqual(L.vis.at(-1), 'all');
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
    // Earlier versions: a file is checked out of sight, kept in the project, and found again when the model is opened again.
    assert.match(await text('#verbar'), /Add an earlier version/); assert.ok(await p.$eval('#history', e => e.hidden), 'one version, so no chart');
    const V = JSON.parse(fs.readFileSync(path.join(ex, 'data.json'), 'utf8')).versions, add = async f => { await p.evaluate(f => { window.__path = f; }, f); await p.click('#verHost .ds-btn >> nth=0'); await p.waitForSelector('#verHost .ds-btn:not([disabled]) >> nth=0'); };
    await add('C:/m/model.vim'); assert.match(await text('#verText'), /This is the model that is open/); await add('C:/m/other old-3.vim'); assert.match(await text('#verText'), /no element in common/); assert.strictEqual(await p.evaluate(() => window.__kept.size), 1, 'nothing kept of a refused file');
    await add('C:/m/old-3.vim'); await add('C:/m/old-0.vim'); await p.waitForSelector('#plan .cv-room', { state: 'attached' }); L = await log(); assert.deepStrictEqual(L.views.slice(-2), ['C:/m/old-0.vim', 'closed'], 'the view out of sight is closed again');
    assert.strictEqual(await p.$$eval('#history [data-v]', l => l.length), 3); assert.strictEqual(await text('#verText'), ''); assert.deepStrictEqual(await p.evaluate(() => window.__strip), ['strip', 460], 'room for the chart');
    const step = async i => { await p.click(`#history [data-v="${i}"]`); await p.waitForTimeout(550); };
    await step(1); const [got, asked] = V[3].counts[1]; assert.ok((await text('#tabs')).includes((100 * got / asked).toFixed(1)) && (await text('#tabs')).includes(V[3].code.fail + ' failed'), 'the earlier version shows its own results');
    L = await log(); assert.strictEqual(L.hidden.at(-1), V[3].gone.length, 'what it did not have yet is hidden in 3D'); assert.ok(L.colors.at(-1).every(g => g.elements.every(i => i >= 0 && i < 5000000)), 'colours go to elements of the open file');
    if (process.env.SHOT_OLD) await p.screenshot({ path: process.env.SHOT_OLD });
    await step(2); L = await log(); assert.strictEqual(L.hidden.at(-1), null, 'the latest version shows everything again');
    await p.evaluate(() => { window.__shell.onModelLoaded({ id: 'compliance-aside' }, 'C:/m/old-0.vim'); }); assert.ok(!await p.$eval('#side', e => e.hidden), 'the model out of sight is not taken for the open one');
    await p.evaluate(() => { window.__shell.onModelEmpty(); window.__shell.onModelLoaded({ id: 'vp0' }, 'C:/m/model.vim'); }); await p.waitForSelector('#history [data-v="2"]'); assert.strictEqual(await p.$$eval('#history [data-v]', l => l.length), 3, 'kept in the project');
    // another plan or firms file: the kept results no longer count, so they are left out until they are checked again
    await p.evaluate(() => { window.__firms = { ...window.__firms, project: 'changed' }; window.__path = 'C:/m/firms.json'; }); await p.click('#openHost .ds-btn'); await p.waitForFunction(() => /checked with another plan/.test(document.querySelector('#verText').textContent));
    assert.match(await text('#verText'), /^2 earlier versions were/); assert.ok(await p.$eval('#history', e => e.hidden)); await p.click('#verHost .ds-btn >> nth=1'); await p.waitForSelector('#history [data-v="2"]'); assert.strictEqual(await p.evaluate(() => window.__kept.size), 3);
    // another model of the same project gets the plan, not the first model's firms
    await p.evaluate(() => window.__shell.onModelLoaded({ id: 'vp0' }, 'C:/m/second.vim')); await p.waitForSelector('#milestones [data-ms]'); assert.strictEqual(await p.$$eval('#history [data-v]', l => l.length), 0);
    await p.evaluate(() => window.__shell.onModelLoaded({ id: 'any name' }, 'C:/m/model.vim')); await p.waitForSelector('#history [data-v="2"]');
    await step(0); await p.click('#verHost .ds-btn >> nth=2'); await p.waitForFunction(() => document.querySelectorAll('#history [data-v]').length === 2); assert.strictEqual(await p.evaluate(() => window.__kept.size), 2, 'removed from the project');
    // levels made for another model are refused, and the results come back with the model's own
    const before = await text('#tabs'); await p.evaluate(() => { window.__path = 'C:/m/levels.json'; }); await p.click('#openHost .ds-btn'); await p.waitForFunction(() => /made for another model/.test(document.querySelector('#note').textContent)); await p.waitForSelector('#panel h2'); assert.strictEqual(await text('#tabs'), before);
    // the code check runs on small models only, so it can have run on one version and not on another
    const said = await p.evaluate(() => { const D = window.__compliance.D, n = D.versions.length, out = [], cut = (code, was) => ({ ...D, code, versions: D.versions.map((v, i) => i < n - 1 ? { ...v, checks: undefined, code: was } : v) });
      for (const X of [cut({ skipped: 'Too large.' }, { fail: 3, pass: 2 }), cut(D.code, null)]) { const els = {}; for (const k of ['tabs', 'panel', 'strip', 'plan', 'legend', 'scope', 'history']) document.body.append(els[k] = document.createElement('div')); ComplianceView.mount({ els, look() {}, idOf: () => '' }).setData(X, null);
        els.tabs.querySelector('[data-mode="code"]').click(); const now = els.tabs.lastChild.textContent; els.history.querySelector('[data-v="0"]').click(); out.push([now, els.tabs.lastChild.textContent, els.panel.textContent]); for (const e of Object.values(els)) e.remove(); } return out; });
    assert.match(said[0][0], /Not run/); assert.match(said[0][1], /3 failed/); assert.match(said[0][2], /Failed3/); assert.match(said[1][0], /1 failed/); assert.match(said[1][1], /Not run ?Not checked in this version/); assert.match(said[1][2], /was not run on this version/);
    await p.evaluate(() => window.__shell.onModelEmpty()); assert.match(await text('#start'), /Open a model first/); assert.strictEqual(await text('#milestones'), '');
    assert.deepStrictEqual(errs, []); console.log('compliance workflow page in a stand-in VIM Flex: OK');
  } finally { await b.close(); srv.close(); }
})().catch(e => { console.error(e); process.exit(1); });
