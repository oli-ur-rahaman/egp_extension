// Loads the Site Profile: three layers merged, then checked. Holds no portal knowledge itself.
// Layers, lowest priority first: shipped file, override (Dev mode repairs), session (one run). PROJECT_PLAN §3.2.

/** A profile that fails its checks. `problems` names every fault, so a repair needs one pass. */
export class ProfileError extends Error {
  /** @param {string[]} problems */
  constructor(problems) {
    super(`Site Profile is not usable:\n${problems.join('\n')}`);
    this.name = 'ProfileError';
    this.problems = problems;
  }
}

/** @param {unknown} v @returns {v is Record<string, any>} */
const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Arrays of objects with an `id` merge entry by entry, so a repair can patch one filter or field. @param {any} a @param {any} b */
function mergeValue(a, b) {
  if (isObject(a) && isObject(b)) return mergeLayers(a, b);
  const byId = (/** @type {any} */ arr) => Array.isArray(arr) && arr.length > 0 && arr.every((x) => isObject(x) && typeof x.id === 'string');
  if (byId(a) && byId(b)) {
    const out = a.map((/** @type {any} */ x) => {
      const patch = b.find((/** @type {any} */ y) => y.id === x.id);
      return patch ? mergeLayers(x, patch) : x;
    });
    for (const y of b) if (!a.some((/** @type {any} */ x) => x.id === y.id)) out.push(y);
    return out;
  }
  return b;
}

/**
 * Merges layers in order; later layers win. Inputs are not changed. A null layer is skipped.
 * @param {...(Record<string, any> | null | undefined)} layers
 * @returns {Record<string, any>}
 */
export function mergeLayers(...layers) {
  /** @type {Record<string, any>} */
  const out = {};
  for (const layer of layers) {
    if (!layer) continue;
    for (const [k, v] of Object.entries(layer)) out[k] = k in out ? mergeValue(out[k], v) : v;
  }
  return out;
}

/** @param {any} v @param {string} t */
function isType(v, t) {
  if (t === 'array') return Array.isArray(v);
  if (t === 'object') return isObject(v);
  if (t === 'integer') return Number.isInteger(v);
  if (t === 'null') return v === null;
  return typeof v === t;
}

/**
 * Checks a value against the subset of JSON Schema that profiles/schema.json uses.
 * Own code, because the extension's security policy forbids the generated code schema libraries rely on.
 * @param {any} value
 * @param {any} schema
 * @param {any} [root]
 * @param {string} [where]
 * @returns {string[]}
 */
export function checkSchema(value, schema, root = schema, where = '$') {
  if (schema.$ref) {
    const name = schema.$ref.replace('#/$defs/', '');
    return checkSchema(value, root.$defs[name], root, where);
  }
  /** @type {string[]} */
  const problems = [];
  if (schema.type) {
    const types = [schema.type].flat();
    if (!types.some((t) => isType(value, t))) return [`${where}: expected ${types.join(' or ')}`];
  }
  if (schema.enum && !schema.enum.includes(value)) problems.push(`${where}: "${value}" is not one of ${schema.enum.join(', ')}`);
  if (schema.pattern && typeof value === 'string' && !new RegExp(schema.pattern).test(value)) problems.push(`${where}: "${value}" doesn't match ${schema.pattern}`);
  if (schema.minimum !== undefined && typeof value === 'number' && value < schema.minimum) problems.push(`${where}: below ${schema.minimum}`);
  if (Array.isArray(value)) {
    if (schema.minItems && value.length < schema.minItems) problems.push(`${where}: needs at least ${schema.minItems} items`);
    if (schema.items) value.forEach((v, i) => problems.push(...checkSchema(v, schema.items, root, `${where}[${i}]`)));
  }
  if (isObject(value)) {
    for (const k of schema.required ?? []) if (!(k in value)) problems.push(`${where}: missing "${k}"`);
    const props = schema.properties ?? {};
    for (const [k, v] of Object.entries(value)) {
      if (props[k]) problems.push(...checkSchema(v, props[k], root, `${where}.${k}`));
      else if (schema.additionalProperties === false) problems.push(`${where}: unknown property "${k}"`);
      else if (isObject(schema.additionalProperties)) problems.push(...checkSchema(v, schema.additionalProperties, root, `${where}.${k}`));
    }
  }
  return problems;
}

/** A label as compared: single spaces, no trailing colon. @param {string} label */
export const normaliseLabel = (label) => label.replace(/\s+/g, ' ').trim().replace(/\s*:$/, '');

/**
 * Reads a detail-page label against a flow's fields.
 * Returns the field, or an `ignored` entry, or null for a label the tool has never seen (reported, never fatal).
 * @param {any} flow
 * @param {string} rawLabel
 * @returns {{ field: any } | { ignored: any } | null}
 */
export function classifyLabel(flow, rawLabel) {
  const label = normaliseLabel(rawLabel);
  const detail = flow.detail;
  if (!detail) return null;
  for (const field of detail.fields) {
    if (field.labels.some((/** @type {string} */ l) => normaliseLabel(l) === label)) return { field };
    if ((field.labelPatterns ?? []).some((/** @type {string} */ p) => new RegExp(p).test(label))) return { field };
  }
  for (const ignored of detail.ignored) {
    if (ignored.labels.some((/** @type {string} */ l) => normaliseLabel(l) === label)) return { ignored };
  }
  return null;
}

/** @param {any[]} items @param {string} what @param {string} where */
function duplicates(items, what, where) {
  const seen = new Set();
  /** @type {string[]} */
  const problems = [];
  for (const it of items) {
    if (seen.has(it)) problems.push(`${where}: duplicate ${what} "${it}"`);
    seen.add(it);
  }
  return problems;
}

/**
 * Checks what a schema can't: references between parts of the profile, and the D32 cluster count.
 * @param {any} profile
 * @returns {string[]}
 */
export function checkConsistency(profile) {
  /** @type {string[]} */
  const problems = [];
  for (const [flowId, flow] of Object.entries(/** @type {Record<string, any>} */ (profile.flows ?? {}))) {
    const filterIds = flow.filters.map((/** @type {any} */ f) => f.id);
    problems.push(...duplicates(filterIds, 'filter', flowId));
    const hasFilter = (/** @type {string} */ id, /** @type {string} */ from) => {
      if (!filterIds.includes(id)) problems.push(`${flowId}: ${from} names filter "${id}", which doesn't exist`);
    };
    for (const f of flow.filters) {
      for (const d of f.dependsOn ?? []) hasFilter(d, `${f.id}.dependsOn`);
      if (f.source && !profile.sharedSources?.[f.source]) problems.push(`${flowId}: ${f.id}.source "${f.source}" doesn't exist`);
      if (!f.selector && !f.parts) problems.push(`${flowId}: ${f.id} has neither a selector nor parts`);
      if (!f.requestField && !f.parts && f.control !== 'tree') problems.push(`${flowId}: ${f.id} has no request field`);
    }
    for (const r of flow.rules.required) hasFilter(r, 'rules.required');
    if (flow.rules.window) hasFilter(flow.rules.window.filter, 'rules.window');
    const groupIds = (flow.rules.groups ?? []).map((/** @type {any} */ g) => g.id);
    for (const g of flow.rules.groups ?? []) for (const a of g.anyOf) hasFilter(a, 'rules.groups');
    for (const e of flow.rules.exemptions ?? []) {
      for (const a of e.anyOf) hasFilter(a, 'exemption.anyOf');
      for (const l of e.lifts) if (!groupIds.includes(l)) hasFilter(l, 'exemption.lifts');
      for (const u of e.unless ?? []) hasFilter(u, 'exemption.unless');
    }

    if (flow.pattern === 'report' && !flow.report) problems.push(`${flowId}: a report flow needs "report"`);
    if (flow.pattern === 'listDetail') {
      if (!flow.list) problems.push(`${flowId}: a list flow needs "list"`);
      if (!flow.detail) problems.push(`${flowId}: a list flow needs "detail"`);
      if (!flow.naturalKey) problems.push(`${flowId}: a list flow needs "naturalKey"`);
    }
    const listKeys = (flow.list?.columns ?? []).flatMap((/** @type {any} */ c) => c.parts.map((/** @type {any} */ p) => p.key));
    problems.push(...duplicates(listKeys, 'list key', flowId));
    for (const key of [flow.naturalKey?.key, flow.naturalKey?.fallback]) {
      if (key && !listKeys.includes(key)) problems.push(`${flowId}: naturalKey "${key}" isn't a list key`);
    }

    if (flow.detail) {
      const clusterIds = flow.detail.clusters.map((/** @type {any} */ c) => c.id);
      problems.push(...duplicates(clusterIds, 'cluster', flowId));
      if (clusterIds.length < 5 || clusterIds.length > 6) problems.push(`${flowId}: has ${clusterIds.length} clusters; D32 says 5 or 6`);
      const fields = flow.detail.fields;
      problems.push(...duplicates(fields.map((/** @type {any} */ f) => f.id), 'field', flowId));
      for (const c of clusterIds) {
        if (!fields.some((/** @type {any} */ f) => f.cluster === c)) problems.push(`${flowId}: cluster "${c}" has no fields`);
      }
      /** @type {Map<string, string>} */
      const owner = new Map();
      for (const f of fields) {
        if (!clusterIds.includes(f.cluster)) problems.push(`${flowId}: field "${f.id}" is in unknown cluster "${f.cluster}"`);
        if (f.sameAs && !listKeys.includes(f.sameAs)) problems.push(`${flowId}: field "${f.id}" sameAs "${f.sameAs}" isn't a list key`);
        for (const l of f.labels.map(normaliseLabel)) {
          if (owner.has(l)) problems.push(`${flowId}: label "${l}" belongs to both "${owner.get(l)}" and "${f.id}"`);
          owner.set(l, f.id);
        }
        for (const p of f.labelPatterns ?? []) {
          try {
            new RegExp(p);
          } catch {
            problems.push(`${flowId}: field "${f.id}" has a bad pattern "${p}"`);
          }
        }
      }
      for (const g of flow.detail.ignored) {
        for (const l of g.labels.map(normaliseLabel)) {
          if (owner.has(l)) problems.push(`${flowId}: label "${l}" is both field "${owner.get(l)}" and ignored`);
        }
      }
    }
  }
  if (profile.lookup) problems.push(...checkLookup(profile));
  return problems;
}

/** M15: every stage of Lookup by ID names a flow, filter, list key and notice field that exist. @param {Record<string, any>} profile */
function checkLookup(profile) {
  /** @type {string[]} */
  const problems = [];
  const { stages, order } = profile.lookup;
  const stageIds = stages.map((/** @type {any} */ s) => s.id);
  problems.push(...duplicates(stageIds, 'stage', 'lookup'));
  for (const id of order) if (!stageIds.includes(id)) problems.push(`lookup: order names stage "${id}", which doesn't exist`);
  for (const id of stageIds) if (!order.includes(id)) problems.push(`lookup: stage "${id}" isn't in order`);
  const flowOf = (/** @type {string} */ stageId) => profile.flows?.[stages.find((/** @type {any} */ s) => s.id === stageId)?.flow];
  const listKeys = (/** @type {any} */ flow) => (flow?.list?.columns ?? []).flatMap((/** @type {any} */ c) => c.parts.map((/** @type {any} */ p) => p.key));
  const detailIds = (/** @type {any} */ flow) => (flow?.detail?.fields ?? []).map((/** @type {any} */ f) => f.id);
  for (const stage of stages) {
    const flow = profile.flows?.[stage.flow];
    if (!flow?.list || !flow.detail) {
      problems.push(`lookup: stage "${stage.id}" names flow "${stage.flow}", which isn't a list flow`);
      continue;
    }
    const filter = flow.filters.find((/** @type {any} */ f) => f.id === stage.filter);
    if (!filter?.requestField) problems.push(`lookup: stage "${stage.id}" names filter "${stage.filter}", which ${filter ? 'has no request field' : "doesn't exist"}`);
    if (stage.rowKey && !listKeys(flow).includes(stage.rowKey)) problems.push(`lookup: stage "${stage.id}" rowKey "${stage.rowKey}" isn't a list key`);
    if (!stage.rowKey && !stage.match) problems.push(`lookup: stage "${stage.id}" needs a rowKey or a match`);
    if (stage.match && !listKeys(flow).includes(stage.match.listKey)) problems.push(`lookup: stage "${stage.id}" match.listKey "${stage.match.listKey}" isn't a list key`);
    for (const link of [stage.from, stage.match].filter(Boolean)) {
      if (!stageIds.includes(link.stage)) problems.push(`lookup: stage "${stage.id}" links to stage "${link.stage}", which doesn't exist`);
      else if (!detailIds(flowOf(link.stage)).includes(link.field)) problems.push(`lookup: stage "${stage.id}" reads "${link.field}", which isn't a detail field of stage "${link.stage}"`);
      else if (order.indexOf(link.stage) > order.indexOf(stage.id)) problems.push(`lookup: stage "${stage.id}" needs stage "${link.stage}", which comes after it in order`);
    }
    // D85: a stage skipped by another's list value, or by another finding nothing, must come after that stage.
    const skip = stage.skipWhen;
    if (skip) {
      if (!stageIds.includes(skip.stage)) problems.push(`lookup: stage "${stage.id}" skipWhen names stage "${skip.stage}", which doesn't exist`);
      else if (!listKeys(flowOf(skip.stage)).includes(skip.listKey)) problems.push(`lookup: stage "${stage.id}" skipWhen.listKey "${skip.listKey}" isn't a list key of stage "${skip.stage}"`);
      else if (order.indexOf(skip.stage) > order.indexOf(stage.id)) problems.push(`lookup: stage "${stage.id}" is skipped by stage "${skip.stage}", which comes after it in order`);
      try {
        new RegExp(skip.pattern, 'i');
      } catch {
        problems.push(`lookup: stage "${stage.id}" skipWhen.pattern isn't a valid pattern`);
      }
    }
    if (stage.needsFound && !stageIds.includes(stage.needsFound)) problems.push(`lookup: stage "${stage.id}" needsFound names stage "${stage.needsFound}", which doesn't exist`);
    else if (stage.needsFound && order.indexOf(stage.needsFound) > order.indexOf(stage.id)) problems.push(`lookup: stage "${stage.id}" needs stage "${stage.needsFound}", which comes after it in order`);
  }
  // M15 L2: every field the APP mode reads must exist on the page it reads it from, and every filter it fills on the search.
  const mode = profile.lookup.appMode;
  if (mode) {
    const appFlow = stageIds.includes(mode.appStage) ? flowOf(mode.appStage) : null;
    const tenderFlow = stageIds.includes(mode.tenderStage) ? flowOf(mode.tenderStage) : null;
    if (!appFlow) problems.push(`lookup.appMode: appStage "${mode.appStage}" isn't a stage`);
    if (!tenderFlow) problems.push(`lookup.appMode: tenderStage "${mode.tenderStage}" isn't a stage`);
    if (appFlow && tenderFlow) {
      const requestFields = tenderFlow.filters.flatMap((/** @type {any} */ f) => (f.parts ? f.parts.map((/** @type {any} */ p) => p.requestField) : [f.requestField]));
      if (!appFlow.filters.find((/** @type {any} */ f) => f.id === mode.appFilter)?.requestField) problems.push(`lookup.appMode: appFilter "${mode.appFilter}" isn't a filter of the APP flow`);
      const appList = [mode.appIdKey, mode.packageNoKey, mode.methodKey, mode.rank.packageTitle, mode.department?.list, mode.office?.list, ...mode.facts.map((/** @type {any} */ f) => f.list)].filter(Boolean);
      for (const key of appList) if (!listKeys(appFlow).includes(key)) problems.push(`lookup.appMode: "${key}" isn't a list key of the APP flow`);
      const appDetail = [mode.dates.around, mode.dates.year, ...(mode.department?.path ?? []), ...mode.facts.map((/** @type {any} */ f) => f.detail)].filter(Boolean);
      for (const part of [mode.department, mode.office]) if (part?.source && !profile.sharedSources?.[part.source]) problems.push(`lookup.appMode: source "${part.source}" doesn't exist`);
      for (const fact of mode.facts) if (!fact.values === !('filled' in fact)) problems.push(`lookup.appMode: the fact for "${fact.requestField}" needs either values or filled/empty`);
      for (const key of appDetail) if (!detailIds(appFlow).includes(key)) problems.push(`lookup.appMode: "${key}" isn't a detail field of the APP flow`);
      for (const key of [mode.rank.title, mode.rank.published]) if (!listKeys(tenderFlow).includes(key)) problems.push(`lookup.appMode: "${key}" isn't a list key of the tender flow`);
      for (const key of [mode.proof.appId, mode.proof.package]) if (!detailIds(tenderFlow).includes(key)) problems.push(`lookup.appMode: "${key}" isn't a detail field of the tender flow`);
      const sent = [mode.dates.from, mode.dates.to, mode.department?.requestField, mode.office?.requestField, ...mode.facts.map((/** @type {any} */ f) => f.requestField)].filter(Boolean);
      for (const field of sent) if (!requestFields.includes(field)) problems.push(`lookup.appMode: "${field}" isn't a request field of the tender search`);
      for (const fact of mode.facts) if (!fact.list === !fact.detail) problems.push(`lookup.appMode: the fact for "${fact.requestField}" needs either list or detail`);
      const factFields = mode.facts.map((/** @type {any} */ f) => f.requestField);
      for (const attempt of mode.attempts) for (const field of attempt.drop ?? []) if (!factFields.includes(field)) problems.push(`lookup.appMode: an attempt drops "${field}", which isn't a fact`);
    }
  }
  // D89: Lookup by Project rides on the APP mode, and searches the APP flow by its own fields.
  const project = profile.lookup.projectMode;
  if (project) {
    if (!mode) problems.push('lookup.projectMode needs lookup.appMode');
    for (const id of [project.departmentSource, project.listsSource, project.projectsSource]) if (!profile.sharedSources?.[id]) problems.push(`lookup.projectMode: source "${id}" doesn't exist`);
    const appFlow = mode && stageIds.includes(mode.appStage) ? flowOf(mode.appStage) : null;
    const appFields = appFlow ? appFlow.filters.map((/** @type {any} */ f) => f.requestField) : [];
    if (appFlow) for (const field of Object.values(project.fields)) if (!appFields.includes(field)) problems.push(`lookup.projectMode: "${field}" isn't a request field of the APP search`);
    if (appFlow) for (const field of [project.narrow?.nature, project.narrow?.budget].filter(Boolean)) if (!appFields.includes(field)) problems.push(`lookup.projectMode: narrow "${field}" isn't a request field of the APP search`);
    const lists = profile.sharedSources?.[project.listsSource]?.selects ?? {};
    for (const key of ['year', ...(project.narrow ? ['budget', 'nature'] : [])]) if (!lists[key]) problems.push(`lookup.projectMode: source "${project.listsSource}" has no "${key}" list`);
    if (appFlow && project.byName && !listKeys(appFlow).includes(project.byName.listKey)) problems.push(`lookup.projectMode: byName.listKey "${project.byName.listKey}" isn't a list key of the APP flow`);
  }
  // M15-T15: a page a search is traced from must have a list, its rows the Tender ID, and a stage it fills must read that page.
  for (const [flowId, trace] of Object.entries(profile.lookup.traceFrom?.flows ?? {})) {
    const flow = profile.flows?.[flowId];
    if (!flow?.list) {
      problems.push(`lookup.traceFrom: "${flowId}" isn't a flow with a list`);
      continue;
    }
    if (!listKeys(flow).includes(trace.idKey)) problems.push(`lookup.traceFrom: idKey "${trace.idKey}" isn't a list key of "${flowId}"`);
    const filled = trace.prefill ? profile.lookup.stages.find((/** @type {any} */ s) => s.id === trace.prefill) : null;
    if (trace.prefill && !filled) problems.push(`lookup.traceFrom: prefill "${trace.prefill}" isn't a stage`);
    else if (filled && (filled.flow !== flowId || filled.rowKey !== trace.idKey)) problems.push(`lookup.traceFrom: stage "${trace.prefill}" doesn't search "${flowId}" by "${trace.idKey}", so its row can't be the search's own`);
    // D94: the fields that come ticked must be detail fields of a stage.
    for (const [stageId, keys] of Object.entries(trace.ticks ?? {})) {
      const stage = profile.lookup.stages.find((/** @type {any} */ s) => s.id === stageId);
      if (!stage) {
        problems.push(`lookup.traceFrom: "${flowId}" ticks fields of "${stageId}", which isn't a stage`);
        continue;
      }
      const fields = profile.flows[stage.flow]?.detail?.fields ?? [];
      for (const key of keys) if (!fields.some((/** @type {any} */ f) => f.id === key && !f.sameAs)) problems.push(`lookup.traceFrom: "${key}" isn't a detail field of stage "${stageId}"`);
    }
  }
  return problems;
}

/**
 * Merges and checks. Throws ProfileError listing every problem.
 * @param {{ shipped: Record<string, any>, schema: any, override?: Record<string, any> | null, session?: Record<string, any> | null }} input
 * @returns {Record<string, any>}
 */
export function buildProfile({ shipped, schema, override = null, session = null }) {
  const merged = mergeLayers(shipped, override, session);
  const problems = checkSchema(merged, schema);
  if (problems.length === 0) problems.push(...checkConsistency(merged));
  if (problems.length > 0) throw new ProfileError(problems);
  return merged;
}

/**
 * Reads the shipped files from the extension and builds the profile.
 * @param {{ override?: Record<string, any> | null, session?: Record<string, any> | null, readJson?: (file: string) => Promise<any> }} [options]
 * @returns {Promise<Record<string, any>>}
 */
export async function loadProfile({ override = null, session = null, readJson = readPackagedJson } = {}) {
  const current = await readJson('profiles/current.json');
  const [shipped, schema] = await Promise.all([readJson(`profiles/${current.profile}`), readJson(`profiles/${current.schema}`)]);
  return buildProfile({ shipped, schema, override, session });
}

/** @param {string} file */
async function readPackagedJson(file) {
  const response = await fetch(chrome.runtime.getURL(file));
  if (!response.ok) throw new Error(`Can't read ${file}: HTTP ${response.status}`);
  return response.json();
}
