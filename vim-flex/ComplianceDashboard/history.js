// Earlier versions of the open model, in VIM Flex: checks another .vim file out of sight, keeps its results in the project,
// and packs them beside the open model's results so the screen can step through them (versions.js, view.js).
import * as VQ from "./lib/vf-query.js";
import { plain } from "./tables.js";
const KEY = "compliance/versions/", KEEP = "1";   // KEEP: raise it when results kept by an older page must be checked again
/** The view that opens an earlier file: the page must not take its model for the open one. */
export const ASIDE = "compliance-aside";
const store = () => VimFlex.project.data;
const keyOf = (r) => KEY + encodeURIComponent(r.exported + " " + r.file);
const oneLine = (p) => String(p).replace(/\\/g, "/").toLowerCase();
export const samePath = (a, b) => oneLine(a) === oneLine(b);

// Results are text of many repeated words: compressed, they are a small part of their size in the project file.
async function through(stream, bytes) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer()); }
async function squeeze(o) { const b = await through(new CompressionStream("gzip"), new TextEncoder().encode(JSON.stringify(o))); let s = ""; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768)); return btoa(s); }
async function unsqueeze(t) { return JSON.parse(new TextDecoder().decode(await through(new DecompressionStream("gzip"), Uint8Array.from(atob(t), (c) => c.charCodeAt(0))))); }
const kept = ({ tables, links, versions, ...D }) => D;

/** What the results depend on besides the model: a version checked with something else is checked again before it is shown. */
export const settingsOf = (...x) => window.OBCEngine.sha256(KEEP + JSON.stringify(x));

/** The records in the project, oldest first. */
async function records() {
  if (!(await VimFlex.project.status())?.hasProject) return [];
  return Object.entries((await store().getMany(KEY)) || {}).map(([key, r]) => ({ ...r, key })).filter((r) => r.exported && r.file).sort((a, b) => (a.exported < b.exported ? -1 : 1));
}

/** Adds the kept versions to D. Answers { stale: [records checked with another plan], other: how many belong to another building or are not older }. */
export async function attach(D, settings) {
  delete D.versions; const out = { stale: [], other: 0 }; if (!D.exported) return out;
  const removed = new Map(), older = [];
  for (const r of await records()) {
    if (!(r.exported < D.exported)) { out.other++; continue; }
    if (r.settings !== settings) { out.stale.push(r); continue; }
    try { const O = await unsqueeze(r.results), X = window.ComplianceVersions.rekey(O, O.who, D, D.who, removed); if (X) older.push(X); else out.other++; }
    catch (x) { console.error(x); out.stale.push(r); }
  }
  if (!older.length) return out;
  D.versions = window.ComplianceVersions.pack(D, older);
  for (const X of older) for (const [id, rev] of Object.entries(X.rev)) if (id < 0) D.rev[id] = rev;   // elements that are gone keep their Revit id
  return out;
}

/** Checks another .vim file in a view nobody sees, and keeps the results in the project. D: the open model's results. */
export async function add({ path, open, D, settings, check, say }) {
  const file = String(path).split(/[\\/]/).pop();
  if (oneLine(path) === oneLine(open)) throw plain("This is the model that is open. Pick an earlier file of it.");
  if (!D.exported) throw plain("The open model does not say when it was exported, so no file can be placed before it.");
  if (!(await VimFlex.project.status())?.hasProject) throw plain("Open the model in a project first: earlier versions are kept in it.");
  const host = document.createElement("div"); host.style.cssText = "position:fixed;left:-600px;top:0;width:320px;height:320px;overflow:hidden"; document.body.appendChild(host);
  let vp = null, O;
  try {
    say("Opening " + file);
    vp = await VimFlex.createViewport(host, { id: ASIDE }); await vp.loadModel(path);
    O = await check({ q: (sql) => VQ.q(sql, { viewportId: ASIDE }), path, fileName: file, say: (t) => say(file + ": " + t.charAt(0).toLowerCase() + t.slice(1)) });
  } finally { try { await vp?.destroy(); } catch (x) { console.error(x); } host.remove(); }
  if (!O.exported) throw plain(file + " does not say when it was exported.");
  if (O.exported === D.exported) throw plain(file + " is the same export as the open model.");
  if (O.exported > D.exported) throw plain(file + " is newer than the open model. Open it, then add this one as its earlier version.");
  if (!window.ComplianceVersions.rekey(O, O.who, D, D.who, new Map())) throw plain(file + " has no element in common with the open model, so it is not an earlier version of it.");
  const r = { file, path: String(path), exported: O.exported, settings, results: await squeeze(kept(O)) };
  await store().set(keyOf(r), r);
  return r;
}
/** The plan, the organized levels and the firms opened in this project. */
const FILES = "compliance/files", inProject = async () => !!(await VimFlex.project.status())?.hasProject;
let last = Promise.resolve();   // one after the other, so the newest is the one that stays
export const keepFiles = (f) => (last = last.then(async () => { if (await inProject()) await store().set(FILES, await squeeze(f)); }).catch((x) => console.error(x)));
export async function keptFiles() { await last; try { const f = await inProject() && await store().get(FILES); return f ? await unsqueeze(f) : null; } catch (x) { console.error(x); return null; } }
export const remove = (v) => store().delete(keyOf(v));
