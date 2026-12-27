// Optional: the level each element belongs to after the levels were organized somewhere else (openbep-organized-levels 1.0).
//   { "format": "openbep-organized-levels", "formatVersion": "1.0",
//     "levels": ["Ground floor", "Second floor"],                      every level kept, lowest first
//     "elements": [{ "document": "House.rvt", "id": 1234, "level": "Second floor" }] }
// This file only reads the result. It never works out a level itself. An element that is not listed keeps the model's own level.
(function () {
  'use strict';
  const title = s => String(s == null ? '' : s).replace(/\.rvt$/i, '').toLowerCase();
  function problem(O) {
    if (!O || O.format !== 'openbep-organized-levels') return 'This is not an organized levels file.';
    if (!/^1\./.test(String(O.formatVersion))) return 'This organized levels file is a newer format (' + O.formatVersion + ') than this page reads.';
    if (!Array.isArray(O.levels) || !O.levels.length || !Array.isArray(O.elements)) return 'This organized levels file is empty.';
    const kept = new Set(O.levels); if (O.elements.some(e => !kept.has(e.level))) return 'This organized levels file puts elements on a level it does not list.';
    return '';
  }
  // levels: [{ index, element, name, z, doc }], elements: [{ index, id, doc, level }]; doc = the Revit document's title
  // -> levelOf: element index -> level index; dropped: element indexes of the levels no longer in use; floors: level names, lowest first
  function apply(O, levels, elements) {
    const own = levels.slice().sort((a, b) => a.z - b.z);
    if (!O) return { levelOf: new Map(), dropped: new Set(), floors: [...new Set(own.map(l => l.name))], missing: 0 };
    const at = new Map(O.elements.map(e => [title(e.document) + '|' + e.id, e.level])), kept = new Set(O.levels), levelOf = new Map(); let missing = 0;
    for (const e of elements) { const name = at.get(title(e.doc) + '|' + e.id); if (name === undefined) continue;
      const l = own.find(l => l.name === name && l.doc === e.doc) || own.find(l => l.name === name);
      if (l) levelOf.set(e.index, l.index); else missing++; }
    return { levelOf, dropped: new Set(own.filter(l => !kept.has(l.name)).map(l => l.element)), floors: O.levels.slice(), missing };
  }
  const API = { problem, apply };
  if (typeof module === 'object' && module.exports) module.exports = API; else self.OrganizedLevels = API;
})();
