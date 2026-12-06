// @ts-nocheck: lookup rows and the profile are free-form JSON. Covered by tests/unit/lookup.test.js.
// M15 Lookup by ID (D56, D57, D62, D82, D83, D85). Pure: no messaging, no storage, so every step can be tested on its own.
// D85: stage by stage. Every ID goes through the first stage (Tender, always) before any goes through the next. A stage is
// a search with only its ID filled in, then the detail page of each row whose key is that ID. A stage is left out for an
// ID whose tender Status says it can't have one yet. What each stage found is kept on the ID's row, so a run can stop and
// carry on at any point without asking for anything twice. Portal knowledge comes from the profile's `lookup` section.

import { estimate } from './estimate.js';

const HOUR = 3600;
const DAY = 86400000;
/** APP mode's first pass: each APP ID's list, read into one row per package. */
export const PLAN = 'plan';

/** What a stage's result means, in the file's words. 'none' reads differently per stage. */
const RESULT_TEXT = {
  found: 'Found',
  hidden: 'Not listed when logged out',
  refused: 'Refused by the portal',
  failed: "Couldn't read",
  notReached: 'Not reached',
  skipped: 'Not checked',
  leftOut: 'Left out',
};
const NONE_TEXT = { tender: 'Not found', app: 'Not found', contract: 'None yet', experience: 'None' };

/**
 * @param {string} stageId @param {string} result
 * @param {string} [why] why a stage was not checked or left out: the tender's Status, "no contract", "LTM, needs login"
 * @param {boolean} [byPackage] APP mode's Tender stage, where none found reads "No tender found"
 */
export const resultText = (stageId, result, why, byPackage) => {
  if (result === 'none') return byPackage ? 'No tender found' : NONE_TEXT[stageId] ?? 'None';
  const text = RESULT_TEXT[result] ?? '';
  return (result === 'skipped' || result === 'leftOut') && why ? `${text}: ${why}` : text;
};

const digits = (v) => String(v ?? '').replace(/\D/g, '');
const norm = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * The IDs in what the user pasted: separated by commas, spaces, semicolons or new lines (an Excel column pastes as lines).
 * Repeats are dropped; anything that isn't an ID is listed, not guessed at.
 * @param {string} text @param {string} pattern the profile's ID pattern
 * @returns {{ ids: string[], repeats: number, bad: string[] }}
 */
export function parseIds(text, pattern) {
  const valid = new RegExp(pattern);
  const ids = [];
  const bad = [];
  let repeats = 0;
  for (const token of String(text ?? '').split(/[\s,;]+/)) {
    if (!token) continue;
    if (!valid.test(token)) {
      if (!bad.includes(token)) bad.push(token);
      continue;
    }
    if (ids.includes(token)) repeats += 1;
    else ids.push(token);
  }
  return { ids, repeats, bad };
}

/** A field the user can tick: `<stage>.list.<key>` from the search's result row, `<stage>.detail.<id>` from the detail page. */
export const choiceId = (stageId, kind, id) => `${stageId}.${kind}.${id}`;

/**
 * D57: a stage opens to its groups, a group to its fields. The first group is the search's result row; the rest are the
 * detail page's clusters, as on the flow's own run.
 * @returns {{ id: string, name: string, kind: 'list' | 'detail', fields: { id: string, key: string, header: string, type: string }[] }[]}
 */
export function stageGroups(profile, stage) {
  const flow = profile.flows[stage.flow];
  const listFields = flow.list.columns.flatMap((c) => c.parts).map((p) => ({ id: choiceId(stage.id, 'list', p.key), key: p.key, header: p.header, type: p.type }));
  const groups = [{ id: `${stage.id}.list`, name: 'Search result row', kind: 'list', fields: listFields }];
  for (const cluster of flow.detail.clusters) {
    const fields = flow.detail.fields.filter((f) => f.cluster === cluster.id && !f.sameAs).map((f) => ({ id: choiceId(stage.id, 'detail', f.id), key: f.id, header: f.header, type: f.type }));
    if (fields.length) groups.push({ id: `${stage.id}.${cluster.id}`, name: cluster.name, kind: 'detail', fields });
  }
  return groups;
}

/**
 * What a run needs, worked out once at Start and kept on the run, so the engine needs no profile.
 * A stage another one reads from is run even if not ticked (APP needs the notice), but only ticked stages go in the file.
 * M15 L2: with mode 'app', the input is APP IDs. The APP and Tender stages always run: the APP lists the packages, the
 * Tender stage finds each package's tender (insight 112). `extra` brings what the engine can't read itself.
 * M15-T15: with `trace`, a page's search stands in for the IDs: it is read whole first (the 'plan' pass), and each row's
 * Tender ID goes through the stages as if pasted.
 * @param {any} profile
 * @param {{ ticked: string[], chosen: string[], mode?: 'tender' | 'app', trace?: string | null }} choice
 * @param {Record<string, Record<string, string>>} base each flow's blank search, as its page would send it
 * @param {{ offices?: Record<string, string>, today?: number, loggedIn?: boolean }} [extra] PWD's office IDs by name; today; the login state
 */
export function lookupConfig(profile, { ticked: tickedIn, chosen: chosenIn, mode = 'tender', trace = null }, base, extra = {}) {
  const section = profile.lookup;
  const appMode = mode === 'app' ? section.appMode : null;
  const traceRule = !appMode && trace ? section.traceFrom?.flows?.[trace] ?? null : null;
  const byId = Object.fromEntries(section.stages.map((s) => [s.id, s]));
  const always = (id) => byId[id].always || (appMode && (id === appMode.appStage || id === appMode.tenderStage));
  // D85: a stage marked 'always' is run and kept whatever was ticked, and a ticked stage keeps its whole search row.
  const ticked = section.stages.map((s) => s.id).filter((id) => tickedIn.includes(id) || always(id));
  const listIds = ticked.flatMap((id) => stageGroups(profile, byId[id]).filter((g) => g.kind === 'list').flatMap((g) => g.fields.map((f) => f.id)));
  const chosen = [...new Set([...listIds, ...chosenIn.filter((c) => ticked.includes(c.split('.')[0]))])];
  const needed = new Set();
  const need = (id) => {
    if (needed.has(id)) return;
    needed.add(id);
    for (const link of [byId[id].from, byId[id].match]) if (link) need(link.stage);
  };
  for (const id of ticked) if (byId[id]) need(id);
  // A stage opens its detail pages when a detail field is ticked, or when a later stage reads one of its fields.
  const readByOthers = new Set([...needed].flatMap((id) => [byId[id].from, byId[id].match].filter(Boolean).map((l) => l.stage)));
  const stages = section.stages.filter((s) => needed.has(s.id)).map((s) => {
    const flow = profile.flows[s.flow];
    const filter = flow.filters.find((f) => f.id === s.filter);
    if (appMode && (s.id === appMode.appStage || s.id === appMode.tenderStage)) {
      // APP mode: the package page gives the search's facts, the notice is the proof; both are always read.
      return { id: s.id, name: s.name, flowId: s.flow, field: filter.requestField, rowKey: s.rowKey ?? null, many: false, hiddenLoggedOut: false, from: null, match: null, detail: true, ticked: true, skipWhen: null, needsFound: null, byPackage: s.id === appMode.tenderStage };
    }
    return {
      id: s.id,
      name: s.name,
      flowId: s.flow,
      field: filter.requestField,
      rowKey: s.rowKey ?? null,
      many: !!s.many,
      hiddenLoggedOut: !!s.hiddenLoggedOut,
      from: s.from ?? null,
      match: s.match ?? null,
      detail: readByOthers.has(s.id) || chosen.some((c) => c.startsWith(`${s.id}.detail.`)),
      ticked: ticked.includes(s.id),
      skipWhen: s.skipWhen ?? null,
      needsFound: s.needsFound ?? null,
    };
  });
  const input = appMode ? appMode.input : section.input;
  const order = section.order.filter((id) => needed.has(id));
  return {
    mode,
    inputName: input.name,
    inputPlural: input.plural,
    // APP mode: first the 'plan' pass, which lists each APP's packages; then the APP stage before the Tender stage.
    // M15-T15: a traced search is read whole in the 'plan' pass, then its tenders go through the stages.
    order: appMode ? [PLAN, appMode.appStage, ...order.filter((id) => id !== appMode.appStage)] : traceRule ? [PLAN, ...order] : order,
    stages,
    base: Object.fromEntries([...stages.map((s) => [s.flowId, base[s.flowId] ?? {}]), ...(traceRule ? [[trace, base[trace] ?? {}]] : [])]),
    appMode: appMode ? appModeConfig(profile, appMode, extra) : null,
    trace: traceRule
      ? {
        flowId: trace,
        idKey: traceRule.idKey,
        // The stage whose own search row is the traced row, so it isn't searched again (Tender Info lists a tender once).
        prefill: traceRule.prefill && needed.has(traceRule.prefill) ? traceRule.prefill : null,
        size: profile.flows[trace].list.request.defaultSize,
        repeatSize: profile.flows[trace].list.repeatSweepSize ?? null,
      }
      : null,
    maxPages: section.maxPages,
    maxRecords: section.maxRecords,
    ticked,
    chosen,
  };
}

const stageOf = (cfg, id) => cfg.stages.find((s) => s.id === id);

/** The value a stage searches by: the ID itself, the tender a package was traced to (APP mode), or a field another stage read. */
function searchValue(row, stage) {
  if (row.kind === 'package') return row.lk?.tender?.result === 'found' ? digits(row.lk.tender.records[0]?.key) : '';
  if (!stage.from) return row.key;
  return digits(firstDetail(row, stage.from.stage, stage.from.field));
}

const firstDetail = (row, stageId, field) => row.lk?.[stageId]?.records?.find((r) => r.detail?.[field])?.detail?.[field] ?? '';

/**
 * D85: why a stage is left out for this ID, or null. By the tender's Status (no contract can exist yet), or because the
 * stage it follows found nothing. A Status that isn't known (the tender wasn't listed) leaves nothing out.
 */
export function skipReason(row, cfg, stage) {
  const rule = stage.skipWhen;
  if (rule) {
    const status = String(row.lk?.[rule.stage]?.records?.[0]?.list?.[rule.listKey] ?? '').replace(/\s+/g, ' ').trim();
    if (status && new RegExp(rule.pattern, 'i').test(status)) return status;
  }
  const before = stage.needsFound && stageOf(cfg, stage.needsFound) ? row.lk?.[stage.needsFound] : null;
  if (before?.done && before.result === 'none') return `no ${stageOf(cfg, stage.needsFound).name.toLowerCase()}`;
  return null;
}

/**
 * The next thing to do for one ID: a search page, a detail page, or 'settle' (record a stage's result; no request).
 * Null when every stage is done, or, given `only`, when that stage is done.
 */
export function nextStep(row, cfg, only, seen = {}, memo = {}) {
  for (const id of only ? [only] : cfg.order) {
    if (id === PLAN) continue;
    const stage = stageOf(cfg, id);
    if (stage.byPackage) {
      const step = nextTenderStep(row, cfg, stage, seen, memo);
      if (step) return step;
      continue;
    }
    const s = row.lk?.[id] ?? {};
    if (s.done) continue;
    if (!s.listDone) {
      const why = skipReason(row, cfg, stage);
      if (why) return { stage: id, kind: 'settle', result: 'skipped', why };
      const value = searchValue(row, stage);
      if (!value) return { stage: id, kind: 'settle', result: 'notReached' };
      if (stage.match && !firstDetail(row, stage.match.stage, stage.match.field)) return { stage: id, kind: 'settle', result: 'notReached' };
      return { stage: id, kind: 'list', flowId: stage.flowId, page: (s.page ?? 0) + 1, fields: { ...cfg.base[stage.flowId], [stage.field]: value } };
    }
    const index = stage.detail ? (s.records ?? []).findIndex((r) => !r.outcome) : -1;
    if (index >= 0) return { stage: id, kind: 'detail', flowId: stage.flowId, index, open: s.records[index].open };
    return { stage: id, kind: 'settle' };
  }
  return null;
}

/** The notice's Package value begins with the Package No., then a space and the description (insight 97). */
export function packageMatches(packageNo, noticeValue) {
  const no = norm(packageNo);
  const notice = norm(noticeValue);
  if (!no || !notice.startsWith(no)) return false;
  const rest = notice.slice(no.length);
  return rest === '' || /^[\s,:;-]/.test(rest);
}

/**
 * One search page's answer. Keeps only the rows that belong to the ID, so a 154-package APP holds one package, not 154.
 * @returns {any} the row, changed
 */
export function applyList(row, step, answer, cfg) {
  const stage = stageOf(cfg, step.stage);
  row.lk ??= {};
  const s = (row.lk[step.stage] ??= {});
  s.page = step.page;
  s.records ??= [];
  if (answer.empty) {
    s.listDone = true;
    return row;
  }
  const value = step.fields[stage.field];
  const notice = stage.match ? firstDetail(row, stage.match.stage, stage.match.field) : null;
  for (const r of answer.rows ?? []) {
    const mine = stage.match ? packageMatches(r.values[stage.match.listKey], notice) : digits(r.values[stage.rowKey]) === digits(value);
    if (!mine || s.records.some((x) => x.key === r.key) || s.records.length >= cfg.maxRecords) continue;
    s.records.push({ key: r.key, list: r.values, open: r.open });
  }
  s.totalPages = answer.totalPages ?? 1;
  // One row is the whole answer for a tender; an APP and several contracts may run to more pages (insight 98).
  const oneIsEnough = !stage.many && !stage.match && s.records.length > 0;
  s.listDone = oneIsEnough || step.page >= s.totalPages || step.page >= cfg.maxPages || s.records.length >= cfg.maxRecords;
  return row;
}

/** One detail page's answer. */
export function applyDetail(row, step, answer) {
  const record = row.lk[step.stage].records[step.index];
  if (answer.outcome === 'OK') {
    record.outcome = 'ok';
    record.detail = answer.values;
    record.lots = answer.lots;
  } else {
    record.outcome = answer.outcome === 'REFUSED' ? 'refused' : 'failed';
    record.reason = answer.reason ?? null;
  }
  return row;
}

/** A stage is done: what it found, in one word. */
export function settle(row, step, cfg, loggedIn) {
  const stage = stageOf(cfg, step.stage);
  row.lk ??= {};
  const s = (row.lk[step.stage] ??= {});
  s.done = true;
  s.records ??= [];
  if (step.why) s.why = step.why;
  if (step.result) s.result = step.result;
  else if (!s.records.length) s.result = stage.hiddenLoggedOut && loggedIn === false ? 'hidden' : 'none';
  else if (!stage.detail || s.records.some((r) => r.outcome === 'ok')) s.result = 'found';
  else s.result = s.records.every((r) => r.outcome === 'refused') ? 'refused' : 'failed';
  // APP mode: the candidates were only a means; the row keeps the tender found.
  if (stage.byPackage) delete s.candidates;
  return row;
}

/** One line for the activity log once an ID is done: what each ticked stage found. */
export function rowSummary(row, cfg) {
  const parts = cfg.stages.filter((s) => s.ticked).map((stage) => {
    const s = row.lk?.[stage.id] ?? {};
    const n = s.records?.length ?? 0;
    const text = resultText(stage.id, s.result, s.why, stage.byPackage).replace(/^\w/, (c) => c.toLowerCase());
    if (stage.byPackage && s.result === 'found') return `${stage.name} ${s.records[0].key} found`;
    return `${stage.name} ${stage.many && s.result === 'found' && n > 1 ? `${n} found` : text}`;
  });
  if (row.kind === 'package') {
    // APP mode: the package's tender, and what its later stages found. The APP stage is the package itself.
    const m = cfg.appMode;
    const no = row.lk?.[m.appStage]?.records?.[0]?.list?.[m.packageNoKey] ?? row.key;
    const appName = stageOf(cfg, m.appStage).name;
    return `Package ${no} of APP ${row.appId}: ${parts.filter((p) => !p.startsWith(`${appName} `)).join(', ')}.`;
  }
  return `${cfg.inputName} ${row.key}: ${parts.join(', ')}.`;
}

/** A ticked field's value on one row: each record's value, one per line when a stage found several. */
export function fieldValue(row, choice) {
  const [stageId, kind, key] = choice.split('.');
  const records = row.lk?.[stageId]?.records ?? [];
  const values = records.map((r) => (kind === 'list' ? r.list?.[key] : r.detail?.[key]) ?? '');
  return values.length > 1 ? values.join('\n') : values[0] ?? '';
}

/**
 * D27, D63: how long it will take, at most. Every stage is one search; a stage whose detail pages are needed adds one
 * page. Stages left out by Status (D85) make it shorter. Over 6 hours the user is shown a batch size that fits.
 */
export function estimateLookup({ pacing, count, cfg }) {
  const listRequests = count * cfg.stages.length;
  const detailRequests = count * cfg.stages.filter((s) => s.detail).length;
  const time = estimate({ pacing, listRequests, detailRequests });
  const perId = count ? time.low / count : 0;
  const fits = perId ? Math.floor((6 * HOUR) / perId) : 0;
  const batch = time.level === 'ok' || !fits ? null : fits >= 10 ? Math.floor(fits / 10) * 10 : Math.max(1, fits);
  return { ...time, requests: listRequests + detailRequests, perId, batch };
}

// ---------------------------------------------------------------------------------------------------------------------
// M15 L2: Lookup by APP ID (insight 111, insight 112, D86). No page links a package to its tender, so each package's
// tender is searched with every fact the package and its tender share, the candidates are ranked by title and date, and
// a candidate counts only when its notice names the same App ID and Package No.

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** A day from 07-Dec-2026, 07-Dec-2026 13:30 or 07/12/2026, as UTC milliseconds; NaN when there is none. */
export function parseDay(value) {
  const text = String(value ?? '').trim();
  let m = text.match(/^(\d{1,2})[-\s]([A-Za-z]{3})[A-Za-z]*[-\s](\d{4})/);
  if (m) {
    const month = MONTHS.indexOf(m[2].toLowerCase());
    return month < 0 ? NaN : Date.UTC(Number(m[3]), month, Number(m[1]));
  }
  m = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m ? Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1])) : NaN;
}

/** A day in the search's own format, from the profile's filter (dd/mm/yyyy). */
function dayText(ms, format) {
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  return format.replace('dd', pad(d.getUTCDate())).replace('mm', pad(d.getUTCMonth() + 1)).replace('yyyy', String(d.getUTCFullYear()));
}

/** APP mode's settings, worked out once at Start. `offices` is PWD's office list: ID to name. */
function appModeConfig(profile, m, { offices = {}, today = Date.now(), loggedIn = false }) {
  const appStage = profile.lookup.stages.find((s) => s.id === m.appStage);
  const tenderStage = profile.lookup.stages.find((s) => s.id === m.tenderStage);
  const tenderFlow = profile.flows[tenderStage.flow];
  const dateFilter = tenderFlow.filters.find((f) => f.parts?.some((p) => p.requestField === m.dates.from));
  return {
    appStage: m.appStage,
    tenderStage: m.tenderStage,
    appFlow: appStage.flow,
    appField: profile.flows[appStage.flow].filters.find((f) => f.id === m.appFilter).requestField,
    tenderFlow: tenderStage.flow,
    appIdKey: m.appIdKey,
    packageNoKey: m.packageNoKey,
    methodKey: m.methodKey,
    department: m.department ?? null,
    office: m.office ?? null,
    offices: Object.fromEntries(Object.entries(offices).map(([id, name]) => [norm(name), id])),
    facts: m.facts,
    dates: { ...m.dates, format: dateFilter?.sendFormat ?? 'dd/mm/yyyy' },
    attempts: m.attempts,
    rank: m.rank,
    proof: m.proof,
    maxNotices: m.maxNotices,
    keepCandidates: m.keepCandidates,
    // D86: logged out, these tenders are hidden, so their packages aren't searched for.
    leftOut: loggedIn ? [] : m.leftOutLoggedOut,
    loggedIn,
    // The portal's own day: Bangladesh is 6 hours ahead of UTC, and dates are compared as UTC days (D92).
    today: today + (profile.site.utcOffsetMinutes ?? 0) * 60000,
    // D89: Lookup by Project finds the project's number in each year's list.
    project: profile.lookup.projectMode
      ? { source: profile.lookup.projectMode.projectsSource, yearParam: profile.lookup.projectMode.yearParam, params: profile.lookup.projectMode.projectParams ?? {}, fields: profile.lookup.projectMode.fields, byName: profile.lookup.projectMode.byName ?? null }
      : null,
  };
}

/** D89: a project's name as compared across years' lists: case, spacing and punctuation aside. */
export const projectKey = (v) => norm(v).replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * The plan pass: the next page of one APP ID's package list, or null when it is read.
 * D89, a project's year: first that year's project list, once, to find the project's number by its name ('source');
 * when the year's list hasn't the project, 'none'.
 */
export function nextPlanStep(row, cfg, memo = {}) {
  const p = row.plan ?? {};
  if (p.done) return null;
  const t = cfg.trace;
  // M15-T15: the next page of a traced search, at the size of the reading under way (insight 3).
  if (t) return { stage: PLAN, kind: 'list', flowId: t.flowId, page: (p.page ?? 0) + 1, size: p.size ?? t.size, fields: { ...cfg.base[t.flowId], ...row.search?.fields } };
  const m = cfg.appMode;
  // M15-T16: from an APP page search, its own fields; else the APP ID.
  const fields = row.search ? { ...cfg.base[m.appFlow], ...row.search.fields } : { ...cfg.base[m.appFlow], [m.appField]: row.key };
  const pj = m.project;
  if (row.search?.project && pj && !row.search.fields[pj.fields.project]) {
    const year = row.search.fields[pj.fields.year];
    const known = memo.projects?.[year];
    if (known === undefined) return { stage: PLAN, kind: 'source', source: pj.source, params: { ...pj.params, [pj.yearParam]: year }, memo: ['project', year], want: projectKey(row.search.project) };
    if (!known) return { stage: PLAN, kind: 'none', page: 0, why: `the project isn't in e-GP's project list for ${year}` };
    fields[pj.fields.project] = known;
  }
  return { stage: PLAN, kind: 'list', flowId: m.appFlow, page: (p.page ?? 0) + 1, fields };
}

/** One page of an APP's list: its packages, every page of them (insight 98). A 'none' step settles it as none. */
export function applyPlan(row, step, answer, cfg) {
  if (cfg.trace) return applyTracePlan(row, step, answer, cfg);
  const m = cfg.appMode;
  const p = (row.plan ??= { packages: [] });
  p.packages ??= [];
  p.page = step.page;
  if (step.why) p.why = step.why;
  // D90: a project found by the name typed: every package of the year is read, and kept when its Project Name has the text.
  const byName = row.search?.projectText && m.project?.byName ? m.project.byName : null;
  const text = byName ? projectKey(row.search.projectText) : '';
  for (const r of answer.empty ? [] : answer.rows ?? []) {
    if ((!row.search && digits(r.values[m.appIdKey]) !== digits(row.key)) || p.packages.some((x) => x.key === r.key)) continue;
    if (byName && !projectKey(r.values[byName.listKey]).includes(text)) continue;
    p.packages.push({ key: r.key, list: r.values, open: r.open });
  }
  if (byName) p.read = (p.read ?? 0) + (answer.empty ? 0 : answer.rows?.length ?? 0);
  p.totalPages = answer.empty ? 0 : answer.totalPages ?? 1;
  const limit = byName ? byName.maxPages : cfg.maxPages;
  p.done = !!answer.empty || step.page >= p.totalPages || step.page >= limit;
  if (p.done && step.page < p.totalPages) p.cut = { at: step.page, of: p.totalPages };
  if (p.done) p.result = p.packages.length ? 'found' : 'none';
  return row;
}

/** One row per package of a listed APP, in the APP's order; its APP stage already holds the list row. */
export function packageRows(row, cfg) {
  const m = cfg.appMode;
  return (row.plan?.packages ?? []).map((pk) => ({
    key: `${row.key}/${pk.key}`,
    kind: 'package',
    // A search's packages belong to many APPs: each keeps its own APP ID, and which input row it came from.
    appId: row.search ? digits(pk.list?.[m.appIdKey]) || row.key : row.key,
    from: row.key,
    pending: 1,
    lk: { [m.appStage]: { page: 1, totalPages: 1, listDone: true, records: [{ key: pk.key, list: pk.list, open: pk.open }] } },
  }));
}

// ---------------------------------------------------------------------------------------------------------------------
// M15-T15: Trace each tender (D93). A search on Tender Info, Contract Info or Experience Info is read whole, and each
// Tender ID its rows show goes through the stages as if pasted. One row per Tender ID, in the order the list shows them.

/**
 * The rows of one page of a traced search whose Tender ID this search hasn't met yet, ready to trace. Where a stage's own
 * search row is the traced row (Tender Info), that stage starts with it, so it isn't asked for again.
 */
export function traceRows(row, answer, cfg) {
  const t = cfg.trace;
  const known = new Set(row.plan?.ids ?? []);
  const out = [];
  for (const r of answer.empty ? [] : answer.rows ?? []) {
    const id = digits(r.values?.[t.idKey]);
    if (!id || known.has(id)) continue;
    known.add(id);
    out.push({ key: id, pending: 1, lk: t.prefill ? { [t.prefill]: { page: 1, totalPages: 1, listDone: true, records: [{ key: r.key, list: r.values, open: r.open }] } } : {} });
  }
  return out;
}

/**
 * One page of a traced search. Counts the rows read and the Tender IDs met; the tenders themselves become rows of their
 * own (`traceRows`), so a search of thousands isn't carried on one row. A row with no Tender ID (experience entered by
 * hand says Manual, insight 76) is counted, not traced. When the portal's sorting hid rows (fewer read than it counts,
 * insight 1), the list is read once more at another size, which moves the page edges and finds them (insight 3).
 */
function applyTracePlan(row, step, answer, cfg) {
  const t = cfg.trace;
  const p = (row.plan ??= {});
  p.seen ??= [];
  p.ids ??= [];
  p.noId ??= 0;
  p.sweep ??= 1;
  p.page = step.page;
  p.size = step.size;
  if (answer.empty) {
    if (step.page === 1 && p.sweep === 1) {
      p.totalPages = 0;
      p.expected = 0;
      p.done = true;
      p.result = 'none';
      return row;
    }
    // Rows moved during the run, so this page no longer exists: the page before was the last (insight 5).
    p.totalPages = step.page - 1;
    p.moved = true;
    return endTraceSweep(row, step.size, t);
  }
  for (const r of answer.rows ?? []) {
    if (p.seen.includes(r.key)) continue;
    p.seen.push(r.key);
    const id = digits(r.values?.[t.idKey]);
    if (!id) p.noId += 1;
    else if (!p.ids.includes(id)) p.ids.push(id);
  }
  // Read from each answer: new uploads can add a page during a long run (insight 5).
  p.totalPages = answer.totalPages ?? 1;
  if (step.page >= p.totalPages) return endTraceSweep(row, answer.rows?.length ?? 0, t);
  return row;
}

/** The end of one reading of a traced search: read it again at the other size if rows were hidden, or it is done. */
function endTraceSweep(row, lastRows, t) {
  const p = row.plan;
  if (p.sweep === 1) {
    p.expected = Math.max(0, (p.totalPages - 1) * p.size + lastRows);
    if (p.seen.length < p.expected && t.repeatSize && t.repeatSize !== p.size) {
      p.hidden = p.expected - p.seen.length;
      p.sweep = 2;
      p.page = 0;
      p.size = t.repeatSize;
      return row;
    }
  }
  p.done = true;
  p.result = p.ids.length ? 'found' : 'none';
  return row;
}

/**
 * D27, D93: how long tracing a search takes. Its list pages, then every stage for each row, as a row may be its own
 * tender; Contract Info and Experience Info may show a tender on several rows, so this is the most it takes.
 */
export function estimateTrace({ pacing, cfg, rows, pages }) {
  const searched = cfg.stages.filter((s) => s.id !== cfg.trace?.prefill).length;
  const details = cfg.stages.filter((s) => s.detail).length;
  const time = estimate({ pacing, listRequests: pages + rows * searched, detailRequests: rows * details });
  return { ...time, requests: pages + rows * (searched + details) };
}

const packageRecord = (row, m) => row.lk?.[m.appStage]?.records?.[0] ?? null;

/** The planned advertisement day, or the first day of the APP's financial year when the package page has none. */
function plannedDay(rec, m) {
  const day = parseDay(rec.detail?.[m.dates.around]);
  if (!Number.isNaN(day)) return day;
  const year = String(rec.detail?.[m.dates.year] ?? '').match(/(\d{4})/);
  return year ? Date.UTC(Number(year[1]), 6, 1) : NaN;
}

/** A name as the portal's lists and pages give it, compared loosely: case, spacing, punctuation and a trailing "(PWD)" aside. */
const nameKey = (v) => norm(v).replace(/\s*\([^)]*\)\s*$/, '').replace(/[^a-z0-9]+/g, ' ').trim();

/** The options of an office list, as the portal answers it: value and name. */
export function parseOptions(html) {
  const out = [];
  const decode = (t) => t.replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ');
  for (const m of String(html ?? '').matchAll(/<option[^>]*value\s*=\s*["']?([^"'\s>]*)["']?[^>]*>([^<]*)/gi)) {
    const value = m[1].trim();
    if (value && value !== '0') out.push({ value, text: decode(m[2]).replace(/\s+/g, ' ').trim() });
  }
  return out;
}

/** What one of the portal's lists answered, kept for every package that needs it (D87). */
export function applySource(memo, step, answer) {
  const [kind, key] = step.memo;
  if (kind === 'tree') {
    const nodes = Array.isArray(answer) ? answer : [];
    (memo.tree ??= {})[key] = nodes.map((n) => ({ id: digits(n.attr?.id), name: n.attr?.dname ?? n.data ?? '' }));
  } else if (kind === 'project') {
    // D89: only the project's number is kept, not the year's whole list (thousands of projects); '' when it isn't there.
    (memo.projects ??= {})[key] = parseOptions(answer).find((o) => projectKey(o.text) === step.want)?.value ?? '';
  } else {
    (memo.offices ??= {})[key] = Object.fromEntries(parseOptions(answer).map((o) => [nameKey(o.text), o.value]));
  }
  return memo;
}

/**
 * D87: where a package's tender is searched: its organisation's ID, mandatory, and its office's ID when the name matches.
 * Both come from the portal's own lists (`memo`, filled as they are asked); PWD's are known without asking.
 * @returns {{ need: any } | { dept: string | null, office: string | null, officeName: string }}
 */
export function whereOf(rec, m, memo = {}) {
  const org = rec.list?.[m.department.list] ?? '';
  const officeName = rec.list?.[m.office?.list] ?? '';
  const known = Object.entries(m.department.known ?? {}).find(([name]) => nameKey(org).startsWith(nameKey(name)));
  let dept = known?.[1] ?? null;
  if (!dept && m.department.source) {
    // Down the department list by the package page's names: Ministry, then Division, then Organization; a level not
    // named on the page, or named like its parent, is passed over.
    const names = [...(m.department.path ?? []).map((k) => rec.detail?.[k]), org].filter((x) => nameKey(x));
    const target = nameKey(rec.detail?.[m.department.path?.at(-1)] || org);
    let parent = '0';
    let found = null;
    for (const name of names) {
      const children = memo.tree?.[parent];
      if (!children) return { need: { source: m.department.source, params: { id: parent }, memo: ['tree', parent] } };
      const hit = children.find((c) => nameKey(c.name) === nameKey(name));
      if (!hit) continue;
      found = hit;
      parent = hit.id;
      if (nameKey(hit.name) === target) break;
    }
    dept = found && (nameKey(found.name) === target || nameKey(found.name) === nameKey(org)) ? found.id : null;
  }
  if (!dept) return { dept: null, office: null, officeName };
  let office = null;
  if (m.office && nameKey(officeName)) {
    const shipped = known ? Object.entries(m.offices).find(([name]) => nameKey(name) === nameKey(officeName))?.[1] : null;
    if (shipped) office = shipped;
    else if (m.office.source) {
      const list = memo.offices?.[dept];
      if (!list) return { need: { source: m.office.source, params: { departmentId: dept }, memo: ['offices', dept] } };
      office = list[nameKey(officeName)] ?? null;
    }
  }
  return { dept, office, officeName };
}

/** A fact's value for the search: from its list of names, or, for a filled/empty fact, whether the field has anything. */
function factValue(fact, rec) {
  const raw = fact.list ? rec.list?.[fact.list] : rec.detail?.[fact.detail];
  if (fact.values) return Object.entries(fact.values).find(([name]) => norm(name) === norm(raw))?.[1] ?? null;
  return norm(raw) ? fact.filled : fact.empty;
}

/**
 * Insight 112, D87: the eTender search for one package, every exact fact as a filter, in one date window after the
 * planned day. Null when this window can't be searched (no date, or not reached yet).
 */
export function tenderSearch(row, cfg, attemptIndex, memo = {}) {
  const m = cfg.appMode;
  const rec = packageRecord(row, m);
  const attempt = m.attempts[attemptIndex];
  const fields = { ...cfg.base[m.tenderFlow] };
  const where = whereOf(rec, m, memo);
  if (!('need' in where) && where.dept) {
    fields[m.department.requestField] = where.dept;
    if (where.office) fields[m.office.requestField] = where.office;
  }
  for (const fact of m.facts) {
    // A fact switched off waits for the portal to be fixed (E1 for Framework Agreement).
    if (fact.off || attempt.drop?.includes(fact.requestField)) continue;
    const value = factValue(fact, rec);
    if (value) fields[fact.requestField] = value;
  }
  if (attempt.days) {
    const planned = plannedDay(rec, m);
    if (Number.isNaN(planned)) return null;
    const from = planned + attempt.days[0] * DAY;
    // D88: an open end (null) is today.
    const to = attempt.days[1] === null ? m.today : Math.min(m.today, planned + attempt.days[1] * DAY);
    if (to < from) return null;
    fields[m.dates.from] = dayText(from, m.dates.format);
    fields[m.dates.to] = dayText(to, m.dates.format);
  }
  return fields;
}

/** Same title first, then the one published nearest the plan. Dates only order: plans slip. */
export function rankCandidates(candidates, rec, m) {
  const want = norm(rec.list?.[m.rank.packageTitle]);
  const planned = plannedDay(rec, m);
  const score = (c) => {
    const title = norm(c.list?.[m.rank.title]);
    const t = title && title === want ? 0 : title && want && (title.includes(want) || want.includes(title)) ? 1 : 2;
    const published = parseDay(c.list?.[m.rank.published]);
    const days = Number.isNaN(planned) || Number.isNaN(published) ? Infinity : Math.abs(published - planned) / DAY;
    return { ...c, title: t, days };
  };
  return candidates.map(score).sort((a, b) => a.title - b.title || a.days - b.days);
}

/** A notice already opened for another package can be passed over when it names a different App ID or package. */
const mayBe = (known, row, rec, m) => !known || (known.app === digits(row.appId) && packageMatches(rec.list?.[m.packageNoKey], known.pkg));

/** The words for one date window, for the run screen. */
export function windowText(attempt) {
  if (!attempt?.days) return 'any date';
  const [a, b] = attempt.days;
  if (b === null) return a === 0 ? 'planned day to today' : a < 0 ? `${-a} ${a === -1 ? 'day' : 'days'} before the planned day to today` : `day ${a} after the planned day to today`;
  return a === 0 && b === 0 ? 'the planned day' : `days ${a}–${b} after the planned day`;
}

/**
 * The Tender stage of a package: find its organisation and office, search each date window, open the best candidates'
 * notices, until one names the package (D87).
 */
function nextTenderStep(row, cfg, stage, seen, memo) {
  const m = cfg.appMode;
  const s = row.lk?.[stage.id] ?? {};
  if (s.done) return null;
  const rec = packageRecord(row, m);
  if (!rec) return { stage: stage.id, kind: 'settle', result: 'notReached' };
  const method = String(rec.list?.[m.methodKey] ?? '').trim();
  if (m.leftOut.some((x) => norm(x) === norm(method))) return { stage: stage.id, kind: 'settle', result: 'leftOut', why: `${method}, needs login` };
  if (s.records?.some((r) => r.outcome === 'ok')) return { stage: stage.id, kind: 'settle' };
  const where = whereOf(rec, m, memo);
  if ('need' in where) return { stage: stage.id, kind: 'source', ...where.need };
  // D87: the organisation is a must; without it the search would be the whole country (insight 113).
  if (!where.dept) return { stage: stage.id, kind: 'settle', result: 'leftOut', why: `organisation not found in e-GP's list` };
  const attempt = s.attempt ?? 0;
  const last = attempt + 1 >= m.attempts.length;
  const page = (s.page ?? 0) + 1;
  const list = () => {
    const fields = tenderSearch(row, cfg, attempt, memo);
    if (!fields) return null;
    return { stage: stage.id, kind: 'list', flowId: stage.flowId, page, fields, share: true, attempt, officeMissing: where.office ? null : where.officeName };
  };
  if (!s.listDone) return list() ?? (last ? { stage: stage.id, kind: 'settle' } : { stage: stage.id, kind: 'retry' });
  if ((s.opened ?? 0) < m.maxNotices) {
    const tried = s.tried ?? [];
    const titleOnly = !!m.attempts[attempt].titleOnly;
    const next = (s.candidates ?? []).find((c) => !tried.includes(c.key) && (!titleOnly || c.title < 2) && mayBe(seen[c.key], row, rec, m));
    if (next) return { stage: stage.id, kind: 'detail', flowId: stage.flowId, key: next.key, open: next.open, attempt };
  }
  // Pages were left unread because a same-title tender came first; it wasn't this package's, so read on.
  if (s.early) return list() ?? (last ? { stage: stage.id, kind: 'settle' } : { stage: stage.id, kind: 'retry' });
  return last ? { stage: stage.id, kind: 'settle' } : { stage: stage.id, kind: 'retry' };
}

/** The next date window. Notices already opened aren't opened again. */
export function retryTender(row, step) {
  const s = (row.lk[step.stage] ??= {});
  s.attempt = (s.attempt ?? 0) + 1;
  s.page = 0;
  s.opened = 0;
  s.listDone = false;
  s.early = false;
  s.candidates = [];
  return row;
}

/**
 * One page of the eTender search for a package: its candidates, best first, at most keepCandidates. Reading stops as
 * soon as an unopened same-title tender is among them; its notice is opened first (D87).
 */
export function applyTenderList(row, step, answer, cfg) {
  const m = cfg.appMode;
  const s = (row.lk[step.stage] ??= {});
  s.page = step.page;
  const all = [...(s.candidates ?? [])];
  for (const r of answer.empty ? [] : answer.rows ?? []) if (!all.some((c) => c.key === r.key)) all.push({ key: r.key, list: r.values, open: r.open });
  s.candidates = rankCandidates(all, packageRecord(row, m), m).slice(0, m.keepCandidates);
  s.totalPages = answer.empty ? 0 : answer.totalPages ?? 1;
  const complete = !!answer.empty || step.page >= s.totalPages || step.page >= cfg.maxPages;
  const fresh = s.candidates.some((c) => c.title === 0 && !(s.tried ?? []).includes(c.key));
  s.early = !complete && fresh;
  s.listDone = complete || fresh;
  return row;
}

/** One candidate's notice: the package's tender only when it names the same App ID and Package No. */
export function applyTenderDetail(row, step, answer, cfg, seen) {
  const m = cfg.appMode;
  const s = row.lk[step.stage];
  s.tried = [...(s.tried ?? []), step.key];
  // A notice another package already opened costs nothing, so it isn't counted.
  if (!answer.kept) s.opened = (s.opened ?? 0) + 1;
  if (answer.outcome !== 'OK') {
    if (answer.outcome === 'REFUSED') s.refused = (s.refused ?? 0) + 1;
    return row;
  }
  const values = answer.values ?? {};
  seen[step.key] = { app: digits(values[m.proof.appId]), pkg: String(values[m.proof.package] ?? '').slice(0, 80) };
  const rec = packageRecord(row, m);
  if (digits(values[m.proof.appId]) === digits(row.appId) && packageMatches(rec.list?.[m.packageNoKey], values[m.proof.package])) {
    const c = s.candidates?.find((x) => x.key === step.key);
    s.records = [{ key: step.key, list: c?.list ?? {}, open: step.open, outcome: 'ok', detail: values, lots: answer.lots }];
    s.how = c?.title === 0 ? 'title' : 'notice';
  }
  return row;
}

/** How a package's tender was found, in the file's words. */
export const howText = (how) => ({ title: 'Same title, confirmed on the notice', notice: 'Confirmed on the notice' })[how] ?? '';

/**
 * D27 for APP mode: the number of packages is known only once the APPs are read, so the time is given per 10 packages.
 * A search is shared by about two packages; about 1.5 notices are opened for each.
 */
export function estimateLookupApp({ pacing, cfg, packages }) {
  const later = cfg.stages.filter((s) => !s.byPackage && s.id !== cfg.appMode.appStage);
  // M15-T16: from an APP search the number of packages is known before Start.
  const per = packages ?? 10;
  return estimate({ pacing, listRequests: per * (0.5 + later.length), detailRequests: per * (2.5 + later.filter((s) => s.detail).length) });
}
