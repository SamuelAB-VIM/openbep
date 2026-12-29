// Optional: the level each element belongs to after the levels were organized somewhere else (openbep-organized-levels 1.1).
//   { "format": "openbep-organized-levels", "formatVersion": "1.1",
//     "levels": ["Ground floor", "Second floor"],                      every level kept, lowest first
//     "elements": [{ "document": "House.rvt", "id": 1234, "level": "Second floor" },
//                   { "document": "House.rvt", "id": 1240, "level": null }] }                null: the element is on no level (1.1)
// This file only reads the result. It never works out a level itself. An element that is not listed keeps the model's own level.
(function () {
  'use strict';
  const title = s => String(s == null ? '' : s).replace(/\.rvt$/i, '').toLowerCase();
  function problem(O) {
    if (!O || O.format !== 'openbep-organized-levels') return 'This is not an organized levels file.';
    if (!/^1\./.test(String(O.formatVersion))) return 'This organized levels file is a newer format (' + O.formatVersion + ') than this page reads.';
    if (!Array.isArray(O.levels) || !O.levels.length || !Array.isArray(O.elements)) return 'This organized levels file is empty.';
    const kept = new Set(O.levels); if (O.elements.some(e => e.level !== null && !kept.has(e.level))) return 'This organized levels file puts elements on a level it does not list.';
    return '';
  }
  // levels: [{ index, element, name, z, doc }], elements: [{ index, id, doc, level }]; doc = the Revit document's title
  // -> levelOf: element index -> level index, -1 for no level; names: level's element index -> its new name, for a level that was renamed; dropped: element indexes of the levels no longer in use; floors: level names, lowest first
  function apply(O, levels, elements) {
    const own = levels.slice().sort((a, b) => a.z - b.z);
    if (!O) return { levelOf: new Map(), names: new Map(), dropped: new Set(), floors: [...new Set(own.map(l => l.name))], missing: 0 };
    const at = new Map(O.elements.map(e => [title(e.document) + '|' + e.id, e.level])), kept = new Set(O.levels), levelOf = new Map(), names = new Map(), votes = new Map(); let missing = 0, matched = 0;
    // A name the model does not have is a renamed level: it is the level most of its elements are on in the model, among the levels not kept under their own name.
    const known = new Set(own.map(l => l.name)), byIndex = new Map(own.map(l => [l.index, l])), renamed = new Map();
    for (const e of elements) { const name = at.get(title(e.doc) + '|' + e.id), l = byIndex.get(e.level);
      if (name == null || known.has(name) || !l || kept.has(l.name)) continue;
      if (!votes.has(name)) votes.set(name, new Map()); const v = votes.get(name); v.set(l, (v.get(l) || 0) + 1); }
    for (const [name, l] of [...votes].flatMap(([name, v]) => [...v].map(([l, n]) => [name, l, n])).sort((a, b) => b[2] - a[2] || a[1].z - b[1].z))
      if (!renamed.has(name) && !names.has(l.element)) { renamed.set(name, l); names.set(l.element, name); }
    for (const e of elements) { const name = at.get(title(e.doc) + '|' + e.id); if (name === undefined) continue; matched++;
      if (name === null) { levelOf.set(e.index, -1); continue; }
      const l = own.find(l => l.name === name && l.doc === e.doc) || own.find(l => l.name === name) || renamed.get(name);
      if (l) levelOf.set(e.index, l.index); else missing++; }
    return { levelOf, names, dropped: new Set(own.filter(l => !kept.has(l.name) && !names.has(l.element)).map(l => l.element)), floors: O.levels.slice(), missing, matched };
  }
  const API = { problem, apply };
  if (typeof module === 'object' && module.exports) module.exports = API; else self.OrganizedLevels = API;
})();
