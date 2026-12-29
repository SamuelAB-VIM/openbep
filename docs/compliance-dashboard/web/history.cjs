// Adds the earlier versions of a model to its dashboard, so the screen can step through them and draw the values filled over time.
// node history.cjs <data.json of the latest version> <data.json of an earlier version> [more ...]
//   Make each data.json with build.cjs, from its own .vim file, with the same requirement file and firms file. Any order: the
//   export dates sort them. The latest file is written again with D.versions; the others are only read.
// The packing is in vim-flex/ComplianceDashboard/versions.js, which VIM Flex uses too. It checks that every count and every
// building code result comes back the same before this script writes anything.
'use strict';
const fs = require('fs'), path = require('path');
require('../../../vim-flex/ComplianceDashboard/view.js'); require('../../../vim-flex/ComplianceDashboard/versions.js');
const [target, ...older] = process.argv.slice(2);
if (!older.length) { console.error('usage: node history.cjs <latest data.json> <earlier data.json> [...]'); process.exit(2); }
const read = f => Object.assign({ file: path.basename(f) }, JSON.parse(fs.readFileSync(f, 'utf8'))), D = read(target); delete D.versions;
D.versions = globalThis.ComplianceVersions.pack(D, older.map(read));
fs.writeFileSync(target, JSON.stringify(D));
console.log(D.versions.map(v => v.exported.slice(0, 10) + '  ' + JSON.stringify(v).length + ' characters').join('\n'));
