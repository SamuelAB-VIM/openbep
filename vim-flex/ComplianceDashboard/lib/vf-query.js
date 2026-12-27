// Runs a SQL query in VIM Flex, on old and new versions of its page API (the call changed at API 44).
/** The API version that removed the object form (v44 grammar change). */
const V44 = 44;

/** null = not yet resolved. Only ever set once a facade has actually been seen (see header). */
let MODERN = null;

/** The global facade's data namespace, or the explicit one a `bind()` caller supplied. */
function pickData(explicit) {
  const d = explicit || (globalThis.VimFlex && globalThis.VimFlex.data);
  if (!d || typeof d.query !== "function")
    throw new Error(
      "[vf-query] VimFlex.data is unavailable — the native bridge is not injected (yet). " +
      "Callers that can run outside appVimCef must guard on window.VimFlex.data.query themselves."
    );
  return d;
}

/** Resolve the grammar from the global facade's version. `null` while no facade is visible. */
function resolveGrammar() {
  if (MODERN !== null) return MODERN;
  const vf = globalThis.VimFlex;
  if (!vf || !vf.data) return null;            // do NOT cache a pre-injection reading
  MODERN = Number(vf.version || 0) >= V44;
  return MODERN;
}

/** The engine's reported API version — 0 when no facade is injected. Diagnostics only. */
export function apiVersion() {
  const vf = globalThis.VimFlex;
  return vf ? Number(vf.version || 0) : 0;
}

/** True when this engine speaks the v44+ grammar. For probes/diagnostics, not for branching at
 *  call sites — that is this module's whole job. */
export function isModern() {
  return resolveGrammar() === true;
}

function assertNoParams(opts, where) {
  if (opts && opts.params !== undefined)
    throw new Error(
      "[vf-query] " + where + ": opts.params requires engine API v44+, but this engine reports v" +
      apiVersion() + ". The pre-v44 data API has no parameter binding, and dropping the values " +
      "would leave the literal `?` placeholders in the SQL. Inline the values (quoted by the " +
      "caller) or require a v44+ engine for this code path."
    );
}

// THE ONLY TWO PLACES THE PRE-v44 SHAPE IS SPELLED IN THE WHOLE WORKTREE. Every path that has to
// speak to an old engine comes through here rather than re-deriving the shape, so there is exactly
// one line to delete on the day the old stable engine is retired. Note viewportId is forwarded
// verbatim, never defaulted: the pre-v44 d.ts declares it REQUIRED, so a caller that omitted it had
// a bug on the old engine before this module existed and should keep hearing about it.
function legacyQuery(d, sql, opts) {
  assertNoParams(opts, "query");
  return d.query({ viewportId: opts && opts.viewportId, sql: sql });
}

function legacyCreateTable(d, table, columns, opts) {
  return d.createTable({ viewportId: opts && opts.viewportId, table: table, columns: columns });
}

/**
 * Run SQL against a viewport's loaded VIM. The one call every workflow uses.
 * @param {string} sql
 * @param {{ viewportId?: string, params?: ReadonlyArray<string|number|boolean|null> }} [opts]
 * @param {object} [data] Explicit data facade; defaults to the global `VimFlex.data`.
 * @returns {Promise<any>} the engine's ArrayBuffer-backed Table
 */
export async function q(sql, opts, data) {
  const d = pickData(data);
  return resolveGrammar() === true ? d.query(sql, opts) : legacyQuery(d, sql, opts);
}

/**
 * Create (or replace) a DuckDB table from JS-built typed columns — the BINARY put-table channel.
 * Its grammar changed in v44 the same way `query`'s did, so it shares the one resolution.
 * @param {string} table
 * @param {ReadonlyArray<{name: string, type: string, values: any[]}>} columns
 * @param {{ viewportId?: string }} [opts]
 * @param {object} [data] Explicit data facade; defaults to the global `VimFlex.data`.
 * @returns {Promise<number>} rows inserted
 */
export async function createTable(table, columns, opts, data) {
  const d = pickData(data);
  return resolveGrammar() === true
    ? d.createTable(table, columns, opts)
    : legacyCreateTable(d, table, columns, opts);
}

/**
 * Bind the two calls to an EXPLICIT data facade, for a caller holding a captured `data` object
 * rather than reaching for the global. No call site needs this today (checked: all 63 query sites
 * and all 10 createTable sites go through `VimFlex.data` / `window.VimFlex.data`) — it exists so
 * that a page which does capture the facade cannot be tempted to re-derive the grammar branch.
 *
 * The grammar still comes from the GLOBAL version, because a captured `data` object carries no
 * version of its own. A facade genuinely detached from the global (a test double) must therefore
 * say which grammar it speaks: `bind(fake, { modern: true })`.
 *
 * @param {object} data
 * @param {{ modern?: boolean }} [cfg]
 */
export function bind(data, cfg) {
  const d = pickData(data);                 // fail at bind time, not at the first query
  const forced = cfg && typeof cfg.modern === "boolean" ? cfg.modern : null;
  const modern = () => (forced === null ? resolveGrammar() === true : forced);
  return {
    q: async (sql, opts) => (modern() ? d.query(sql, opts) : legacyQuery(d, sql, opts)),
    createTable: async (table, columns, opts) => (modern()
      ? d.createTable(table, columns, opts)
      : legacyCreateTable(d, table, columns, opts)),
  };
}
