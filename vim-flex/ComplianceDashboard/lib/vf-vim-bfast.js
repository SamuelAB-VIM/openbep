// Reads the entity tables of a .vim file directly, a byte slice at a time (BFAST container).
const str = (v) => String(v === null || v === undefined ? "" : v);

/** Bytes per value, by column type prefix. */
export const TYPE_SIZE = Object.freeze({ byte: 1, int: 4, index: 4, string: 4, long: 8, float: 4, double: 8 });

/** Hex text (DuckDB `hex(blob)`) -> bytes. */
export function hexToBytes(h) {
  const s = str(h);
  const n = s.length >> 1;
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const a = s.charCodeAt(i * 2), b = s.charCodeAt(i * 2 + 1);
    out[i] = (hexVal(a) << 4) | hexVal(b);
  }
  return out;
}
function hexVal(c) {
  if (c >= 48 && c <= 57) return c - 48;
  if (c >= 65 && c <= 70) return c - 55;
  if (c >= 97 && c <= 102) return c - 87;
  return 0;
}

const dv = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const i64 = (b, at) => Number(dv(b).getBigInt64(at, true));

/** One SQL statement returning every slice as hex columns h0..hN-1, from ONE file. Offsets 0-based;
 *  DuckDB's blob slice is 1-based and inclusive. */
export function blobSliceSql(path, slices) {
  const p = str(path).replace(/\\/g, "/").replace(/'/g, "''");
  if (!p || !(slices || []).length) return "";
  const cols = slices.map(([off, len], i) =>
    "hex(content[" + (Number(off) + 1) + ":" + (Number(off) + Number(len)) + "]) AS h" + i);
  return "-- TABLEX byte slices of the loaded .vim\nSELECT " + cols.join(", ") + " FROM read_blob('" + p + "')";
}

/** The file's size in bytes, as SQL (a DOUBLE so no BigInt crosses the bridge). */
export function blobSizeSql(path) {
  const p = str(path).replace(/\\/g, "/").replace(/'/g, "''");
  return "SELECT CAST(size AS DOUBLE) AS n FROM read_blob('" + p + "')";
}

/**
 * A `readMany` over SQL. `query(sql) -> Promise<Table>` (the engine's table: .column(name).get(r)).
 *
 * THE COST MODEL, measured on DuckDB 1.4.4 over a 381 MB .vim, 2026-09-29: a statement
 * costs ~115 ms, and EVERY slice expression in it adds ~40 ms (the blob is copied per expression:
 * 16 slices of 4 bytes = 716 ms, 200 = 51 s), while the slice's SIZE is nearly free (one 12 MB slice =
 * 183 ms). So the reader COALESCES: requests closer than `mergeGap` bytes share one slice (up to
 * `maxBytes` long), a statement carries at most `maxSlices` slices, and a region the page will read
 * again (a whole table, the strings) can be pinned with `cacheRegion` and served from memory.
 */
export function makeSqlReader(query, path, opts) {
  const o = opts || {};
  const maxSlices = o.maxSlices || 6;
  const maxBytes = o.maxBytes || 16 * 1024 * 1024;
  const mergeGap = o.mergeGap === undefined ? 2 * 1024 * 1024 : o.mergeGap;
  const maxQueryBytes = o.maxQueryBytes || 32 * 1024 * 1024;
  let queries = 0, bytes = 0, sliceCount = 0;
  const regions = [];   // { off, bytes } pinned in memory
  const fromCache = (off, len) => {
    for (const r of regions) if (off >= r.off && off + len <= r.off + r.bytes.length) return r.bytes.subarray(off - r.off, off - r.off + len);
    return null;
  };
  const readMany = async (slices) => {
    const out = new Array(slices.length);
    // 1. requests -> parts no longer than maxBytes (cache hits answered at once)
    const parts = [];   // { owner, idx, off, len }
    slices.forEach(([off, len], owner) => {
      const a = Number(off), n = Math.max(0, Number(len));
      if (n === 0) { out[owner] = new Uint8Array(0); return; }
      const hit = fromCache(a, n);
      if (hit) { out[owner] = hit; return; }
      let at = a, left = n, idx = 0;
      while (left > 0) { const m = Math.min(left, maxBytes); parts.push({ owner, idx: idx++, off: at, len: m }); at += m; left -= m; }
    });
    // 2. coalesce near parts into intervals
    const sorted = parts.slice().sort((x, y) => x.off - y.off);
    const ivs = [];     // { off, end, parts: [] }
    for (const p of sorted) {
      const last = ivs[ivs.length - 1];
      const end = p.off + p.len;
      if (last && p.off - last.end <= mergeGap && Math.max(last.end, end) - last.off <= maxBytes) {
        last.end = Math.max(last.end, end); last.parts.push(p);
      } else ivs.push({ off: p.off, end, parts: [p] });
    }
    // 3. intervals -> statements
    let i = 0;
    while (i < ivs.length) {
      const batch = [];
      let sum = 0;
      while (i < ivs.length && batch.length < maxSlices && (batch.length === 0 || sum + (ivs[i].end - ivs[i].off) <= maxQueryBytes)) {
        batch.push(ivs[i]); sum += ivs[i].end - ivs[i].off; i++;
      }
      const t = await query(blobSliceSql(path, batch.map((v) => [v.off, v.end - v.off])));
      queries++; sliceCount += batch.length;
      batch.forEach((v, j) => {
        const c = t && t.column ? t.column("h" + j) : null;
        v.bytes = hexToBytes(c ? c.get(0) : "");
        bytes += v.bytes.length;
      });
    }
    // 4. answer each part from its interval, re-join split requests
    const pieces = new Map();   // owner -> [ [idx, bytes] ]
    for (const v of ivs) for (const p of v.parts) {
      const b = v.bytes.subarray(p.off - v.off, Math.min(v.bytes.length, p.off - v.off + p.len));
      if (!pieces.has(p.owner)) pieces.set(p.owner, []);
      pieces.get(p.owner).push([p.idx, b]);
    }
    for (const [owner, list] of pieces) {
      list.sort((x, y) => x[0] - y[0]);
      if (list.length === 1) { out[owner] = list[0][1]; continue; }
      const n = list.reduce((a, x) => a + x[1].length, 0);
      const u = new Uint8Array(n);
      let at = 0;
      for (const [, b] of list) { u.set(b, at); at += b.length; }
      out[owner] = u;
    }
    return out.map((b) => b || new Uint8Array(0));
  };
  /** Read [off, off+len) once and serve every later request inside it from memory. */
  readMany.cacheRegion = async (off, len) => {
    if (fromCache(off, len)) return;
    const [b] = await readMany([[off, len]]);
    regions.push({ off, bytes: b });
  };
  readMany.cachedBytes = () => regions.reduce((a, r) => a + r.bytes.length, 0);
  readMany.dropCache = () => { regions.length = 0; };
  readMany.stats = () => ({ queries, bytes, slices: sliceCount });
  return readMany;
}

/** Parse one BFAST directory out of the bytes read at its start. Returns null when more bytes are
 *  needed (with the count in `.need`), else { name: { off, len } } with absolute offsets. */
function parseDir(head, base) {
  if (!head || head.length < 32) return { need: 64 };
  const n = i64(head, 24);
  if (!(n > 0 && n < 1e6)) throw new Error("not a BFAST container at byte " + base);
  const rangesEnd = 32 + n * 16;
  if (head.length < rangesEnd) return { need: rangesEnd };
  const ranges = [];
  for (let i = 0; i < n; i++) ranges.push([i64(head, 32 + i * 16), i64(head, 40 + i * 16)]);
  const [nb, ne] = ranges[0];
  if (ne > head.length) return { need: ne };
  const list = new TextDecoder("utf-8").decode(head.subarray(nb, ne)).split("\0");
  const out = {};
  for (let i = 1; i < n; i++) out[list[i - 1]] = { off: base + ranges[i][0], len: ranges[i][1] - ranges[i][0] };
  return { dir: out };
}

/** The directories of many BFAST containers at once (one or two reads for all of them). */
export async function bfastDirs(readMany, bases, first) {
  const want = Math.max(64, Number(first) || 16384);
  const out = new Array(bases.length);
  let todo = bases.map((b, i) => ({ i, base: b, len: want }));
  for (let pass = 0; pass < 4 && todo.length; pass++) {
    const got = await readMany(todo.map((t) => [t.base, t.len]));
    const next = [];
    todo.forEach((t, k) => {
      const r = parseDir(got[k], t.base);
      if (r.dir) out[t.i] = r.dir;
      else if (got[k] && got[k].length >= r.need) throw new Error("the BFAST at byte " + t.base + " is malformed");
      else next.push({ i: t.i, base: t.base, len: r.need });
    });
    todo = next;
  }
  if (todo.length) throw new Error("could not read the BFAST directory at byte " + todo[0].base);
  return out;
}

/** "index:Vim.Element:Element" -> { raw, type: "index", name: "Element", target: "Vim.Element", size: 4 }.
 *  An unknown type prefix keeps size null (the column is listed, its values are not read). */
export function parseColumnName(raw) {
  const s = str(raw);
  const m = s.match(/^([a-z]+):(.*)$/);
  if (!m) return { raw: s, type: "", name: s, target: "", size: null };
  const type = m[1];
  let name = m[2], target = "";
  if (type === "index") {
    const k = name.lastIndexOf(":");
    if (k > 0) { target = name.slice(0, k); name = name.slice(k + 1); }
  }
  return { raw: s, type, name, target, size: TYPE_SIZE[type] || null };
}

/**
 * OPEN A .vim: read the top directory, the entity table list and every table's column directory.
 * Returns { top: {name:{off,len}}, tables: [{ name, off, len, rowCount, columns: [col] }], byName }
 * where col = parseColumnName(...) + { off, len, rows }.
 */
export async function openVim(readMany) {
  const [top] = await bfastDirs(readMany, [0], 4096);
  if (!top.entities) throw new Error("the file has no entities buffer - is it a .vim?");
  const [ents] = await bfastDirs(readMany, [top.entities.off], 65536);
  const names = Object.keys(ents);
  const dirs = await bfastDirs(readMany, names.map((n) => ents[n].off), 8192);
  const tables = names.map((name, k) => {
    const d = dirs[k] || {};
    const columns = Object.keys(d).map((c) => {
      const pc = parseColumnName(c);
      const rows = pc.size ? Math.floor(d[c].len / pc.size) : null;
      return Object.assign(pc, { off: d[c].off, len: d[c].len, rows });
    });
    const counts = columns.map((c) => c.rows).filter((n) => typeof n === "number");
    const rowCount = counts.length ? Math.max.apply(null, counts) : 0;
    return { name, off: ents[name].off, len: ents[name].len, rowCount, columns };
  });
  const byName = new Map(tables.map((t) => [t.name, t]));
  return { top, tables, byName, strings: null };
}

/** One value out of a column's bytes at value position k. long -> Number when safe, else a string. */
export function readValue(type, b, k) {
  const d = dv(b);
  switch (type) {
    case "byte": return b[k];
    case "int": case "index": case "string": return d.getInt32(k * 4, true);
    case "float": return d.getFloat32(k * 4, true);
    case "double": return d.getFloat64(k * 8, true);
    case "long": {
      const v = d.getBigInt64(k * 8, true);
      return (v <= 9007199254740991n && v >= -9007199254740991n) ? Number(v) : v.toString();
    }
    default: return null;
  }
}

/**
 * THE ROWS start .. start+count-1 of a table, for the named columns (raw names; all readable ones when
 * omitted). ONE readMany call. Returns { start, count, cols: { raw: array of values } } - string and
 * index columns come back as their int32 (resolve with `resolveStrings` / show as a row number).
 */
export async function readRows(readMany, table, start, count, rawNames) {
  const s = Math.max(0, Math.floor(Number(start) || 0));
  const n = Math.max(0, Math.min(Math.floor(Number(count) || 0), Math.max(0, table.rowCount - s)));
  const want = (rawNames ? table.columns.filter((c) => rawNames.includes(c.raw)) : table.columns)
    .filter((c) => c.size && typeof c.rows === "number");
  const slices = [], owners = [];
  for (const c of want) {
    const m = Math.max(0, Math.min(n, c.rows - s));
    if (m <= 0) continue;
    slices.push([c.off + s * c.size, m * c.size]); owners.push([c, m]);
  }
  const bytes = slices.length ? await readMany(slices) : [];
  const cols = {};
  for (const c of want) cols[c.raw] = new Array(n).fill(null);
  owners.forEach(([c, m], i) => {
    const b = bytes[i];
    const got = Math.min(m, Math.floor((b ? b.length : 0) / c.size));
    for (let k = 0; k < got; k++) cols[c.raw][k] = readValue(c.type, b, k);
  });
  return { start: s, count: n, cols };
}

/**
 * SCATTERED ROWS of ONE column (the targets an index column points at): Map(row -> value). Rows close
 * together share one slice (a gap of up to `gap` values is read through), so a page of 200 targets is
 * usually a handful of slices in one readMany call.
 */
export async function readSparse(readMany, col, rows, gap) {
  const g = Math.max(0, Number(gap) || 256);
  const want = [...new Set((rows || []).map(Number).filter((r) => Number.isInteger(r) && r >= 0 && r < (col.rows || 0)))].sort((a, b) => a - b);
  const out = new Map();
  if (!want.length || !col.size) return out;
  const runs = [];
  for (const r of want) {
    const last = runs[runs.length - 1];
    if (last && r - last.b <= g) last.b = r; else runs.push({ a: r, b: r });
  }
  const bytes = await readMany(runs.map((x) => [col.off + x.a * col.size, (x.b - x.a + 1) * col.size]));
  const set = new Set(want);
  runs.forEach((x, i) => {
    const b = bytes[i];
    for (let r = x.a; r <= x.b; r++) {
      if (!set.has(r)) continue;
      const k = r - x.a;
      if (b && (k + 1) * col.size <= b.length) out.set(r, readValue(col.type, b, k));
    }
  });
  return out;
}

/** THE STRINGS BUFFER, read once per file (cached on `file.strings`): an array, index -> text. */
export async function loadStrings(readMany, file) {
  if (file.strings) return file.strings;
  const sb = file.top.strings;
  if (!sb || !sb.len) { file.strings = []; return file.strings; }
  const [b] = await readMany([[sb.off, sb.len]]);
  file.strings = new TextDecoder("utf-8").decode(b).split("\0");
  return file.strings;
}

/** A string column's value -> its text ("" for -1 or out of range). */
export function stringAt(strings, i) {
  const k = Number(i);
  return (strings && k >= 0 && k < strings.length) ? strings[k] : "";
}

/** The "Name"-like string column of a table used to label an index target, or null. */
export function labelColumn(table) {
  if (!table) return null;
  const pref = ["Name", "Title", "PathName", "Key", "Id"];
  for (const p of pref) {
    const c = table.columns.find((x) => x.type === "string" && x.name === p);
    if (c) return c;
  }
  return null;
}

// -------------------------------------------------------------------------------------------------
// FILE vs FLEX: which file tables and columns the app's database exposes (best-effort by name).
// -------------------------------------------------------------------------------------------------
const norm = (s) => str(s).toLowerCase().replace(/[^a-z0-9]/g, "");

/** Candidate Flex names for a file table: "Vim.FamilyInstance" -> FamilyInstances, ...;
 *  "Vim.ElementInSystem" -> ElementsInSystem (a plural on any word). */
export function flexTableCandidates(fileName) {
  const base = str(fileName).replace(/^Vim\./, "");
  const words = base.match(/[A-Z][a-z0-9]*|[a-z0-9]+|[A-Z]+(?![a-z])/g) || [base];
  const plural = (w) => /[^aeiou]y$/i.test(w) ? w.slice(0, -1) + "ies" : /(s|x|ch|sh)$/i.test(w) ? w + "es" : w + "s";
  const out = new Set([base]);
  for (let i = 0; i < words.length; i++) {
    const w = words.slice();
    w[i] = plural(w[i]);
    out.add(w.join(""));
  }
  return [...out];
}

/** Candidate Flex column keys (normalized) for a file column. */
export function flexColumnCandidates(col) {
  const n = norm(col.name);
  const out = [n];
  if (col.type === "index") {
    const tb = norm(str(col.target).replace(/^Vim\./, ""));
    out.push(n + "index", n + tb + "index", n + "elementindex", n + "id");
    if (n === tb) out.push("index");
  }
  if (col.type === "string") out.push(n + "name");
  return out;
}

/**
 * MATCH the file's tables to the Flex database. `flexCols` = Map(tableNameLower -> { name, columns:
 * [{ name, type }] }). Sets on each file table: `.flex` (the Flex table name or "") and on each column
 * `.flex` (the Flex column name or ""). Returns the count of matched tables.
 */
export function matchToFlex(file, flexCols) {
  let hits = 0;
  const byNorm = new Map();
  for (const [, t] of flexCols) byNorm.set(norm(t.name), t);
  for (const t of file.tables) {
    let ft = null;
    for (const c of flexTableCandidates(t.name)) { ft = byNorm.get(norm(c)); if (ft) break; }
    t.flex = ft ? ft.name : "";
    if (ft) hits++;
    const cols = new Map();
    if (ft) for (const c of ft.columns) cols.set(norm(c.name), c.name);
    let used = 0;
    for (const c of t.columns) {
      let m = "";
      if (ft) for (const k of flexColumnCandidates(c)) { if (cols.has(k)) { m = cols.get(k); break; } }
      c.flex = m;
      if (m) used++;
    }
    t.flexColumns = used;
  }
  return hits;
}

// -------------------------------------------------------------------------------------------------
// selfTest - pure parts on synthetic bytes. The real-file oracle is TableExplorer/_gates/oracle-file-tables.mjs.
// -------------------------------------------------------------------------------------------------
export async function selfTest() {
  const problems = [];
  const need = (ok, what) => { if (!ok) problems.push(what); };
  const enc = (s) => new TextEncoder().encode(s);
  function bfast(named) {
    const names = enc(named.map((x) => x[0]).join("\0"));
    const bufs = [names].concat(named.map((x) => x[1]));
    const n = bufs.length;
    let at = 32 + n * 16;
    const ranges = bufs.map((b) => { const r = [at, at + b.length]; at += b.length; return r; });
    const out = new Uint8Array(at);
    const d = new DataView(out.buffer);
    d.setBigInt64(0, 0xBFA5n, true); d.setBigInt64(8, BigInt(32 + n * 16), true);
    d.setBigInt64(16, BigInt(at), true); d.setBigInt64(24, BigInt(n), true);
    ranges.forEach((r, i) => { d.setBigInt64(32 + i * 16, BigInt(r[0]), true); d.setBigInt64(40 + i * 16, BigInt(r[1]), true); });
    bufs.forEach((b, i) => out.set(b, ranges[i][0]));
    return out;
  }
  const f32 = (a) => { const b = new Uint8Array(a.length * 4); a.forEach((v, i) => new DataView(b.buffer).setFloat32(i * 4, v, true)); return b; };
  const i32 = (a) => { const b = new Uint8Array(a.length * 4); a.forEach((v, i) => new DataView(b.buffer).setInt32(i * 4, v, true)); return b; };
  const i64b = (a) => { const b = new Uint8Array(a.length * 8); a.forEach((v, i) => new DataView(b.buffer).setBigInt64(i * 8, BigInt(v), true)); return b; };
  const fi = bfast([["float:Translation.X", f32([0, 104.4063, 3])], ["index:Vim.Element:Element", i32([1, 0, -1])],
    ["byte:Mirrored", new Uint8Array([0, 1, 0])]]);
  const el = bfast([["long:Id", i64b([11, 22])], ["string:Name", i32([1, -1])]]);
  const ents = bfast([["Vim.Element", el], ["Vim.FamilyInstance", fi]]);
  const file = bfast([["header", enc("h")], ["entities", ents], ["strings", enc("zero\0Wall 1\0")]]);
  let calls = 0;
  const readMany = async (sl) => { calls++; return sl.map(([o, l]) => file.subarray(o, Math.min(file.length, o + l))); };
  const f = await openVim(readMany);
  need(f.tables.length === 2, "two tables expected, got " + f.tables.length);
  const t = f.byName.get("Vim.FamilyInstance");
  need(t && t.rowCount === 3, "FamilyInstance should have 3 rows");
  need(calls <= 4, "opening took " + calls + " reads");
  const r = await readRows(readMany, t, 1, 5);
  need(r.count === 2, "rows 1..2 expected, got " + r.count);
  need(Math.abs(r.cols["float:Translation.X"][0] - 104.4063) < 1e-3, "Translation.X of row 1 is wrong");
  need(r.cols["index:Vim.Element:Element"][1] === -1, "index -1 lost");
  need(r.cols["byte:Mirrored"][0] === 1, "byte column wrong");
  const s = await loadStrings(readMany, f);
  const er = await readRows(readMany, f.byName.get("Vim.Element"), 0, 2);
  need(stringAt(s, er.cols["string:Name"][0]) === "Wall 1" && stringAt(s, -1) === "", "string resolution wrong");
  need(er.cols["long:Id"][1] === 22, "long column wrong");
  const sp = await readSparse(readMany, t.columns.find((c) => c.raw === "float:Translation.X"), [2, 0, 9, -1], 1);
  need(sp.size === 2 && sp.get(2) === 3 && sp.get(0) === 0, "sparse read wrong");
  const pc = parseColumnName("index:Vim.Element:Element");
  need(pc.type === "index" && pc.target === "Vim.Element" && pc.name === "Element", "index column name parse");
  need(flexTableCandidates("Vim.ElementInSystem").includes("ElementsInSystem"), "plural on the first word");
  need(flexTableCandidates("Vim.Category").includes("Categories"), "y -> ies");
  const flex = new Map([["familyinstances", { name: "FamilyInstances", columns: [{ name: "elementIndex" }, { name: "mirrored" }] }],
    ["elements", { name: "Elements", columns: [{ name: "id" }, { name: "name" }] }]]);
  need(matchToFlex(f, flex) === 2, "both tables should match Flex");
  need(t.flexColumns === 2 && t.columns.find((c) => c.raw === "float:Translation.X").flex === "", "column match wrong");
  // the SQL reader splits long slices and batches
  const fakeQuery = async (sql) => {
    const m = [...sql.matchAll(/content\[(\d+):(\d+)\]\) AS (h\d+)/g)];
    const res = {};
    for (const x of m) { const a = +x[1] - 1, b = +x[2]; res[x[3]] = Buffer.from(file.subarray(a, b)).toString("hex").toUpperCase(); }
    return { column: (n) => (n in res ? { get: () => res[n] } : null) };
  };
  if (typeof Buffer !== "undefined") {
    const rq = makeSqlReader(fakeQuery, "C:/x.vim", { maxBytes: 7, maxSlices: 3 });
    const [a, b2] = await rq([[0, 20], [5, 3]]);
    need(a.length === 20 && a[3] === file[3] && a[19] === file[19] && b2[0] === file[5], "the SQL reader re-join is wrong");
  }
  need(/content\[1:16\]/.test(blobSliceSql("C:\\m\\a'b.vim", [[0, 16]])) && /a''b/.test(blobSliceSql("C:\\m\\a'b.vim", [[0, 16]])),
    "slice SQL not 1-based or path unquoted");
  need(hexToBytes("A5bf")[1] === 0xBF, "hex decode");
  return { ok: problems.length === 0, problems };
}
