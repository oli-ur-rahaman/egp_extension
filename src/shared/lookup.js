// @ts-nocheck: lookup rows and the profile are free-form JSON. Covered by tests/unit/lookup.test.js.
// M15 Lookup by ID (D56, D57, D62, D82, D83, D85). Pure: no messaging, no storage, so every step can be tested on its own.
// D85: stage by stage. Every ID goes through the first stage (Tender, always) before any goes through the next. A stage is
// a search with only its ID filled in, then the detail page of each row whose key is that ID. A stage is left out for an
// ID whose tender Status says it can't have one yet. What each stage found is kept on the ID's row, so a run can stop and
// carry on at any point without asking for anything twice. Portal knowledge comes from the profile's `lookup` section.

import { estimate } from './estimate.js';

const HOUR = 3600;

/** What a stage's result means, in the file's words. 'none' reads differently per stage. */
const RESULT_TEXT = {
  found: 'Found',
  hidden: 'Not listed when logged out',
  refused: 'Refused by the portal',
  failed: "Couldn't read",
  notReached: 'Not reached',
  skipped: 'Not checked',
};
const NONE_TEXT = { tender: 'Not found', app: 'Not found', contract: 'None yet', experience: 'None' };

/** @param {string} stageId @param {string} result @param {string} [why] why a stage was not checked: the tender's Status, or "no contract" */
export const resultText = (stageId, result, why) => {
  if (result === 'none') return NONE_TEXT[stageId] ?? 'None';
  const text = RESULT_TEXT[result] ?? '';
  return result === 'skipped' && why ? `${text}: ${why}` : text;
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
 * @param {any} profile
 * @param {{ ticked: string[], chosen: string[] }} choice
 * @param {Record<string, Record<string, string>>} base each flow's blank search, as its page would send it
 */
export function lookupConfig(profile, { ticked: tickedIn, chosen: chosenIn }, base) {
  const section = profile.lookup;
  const byId = Object.fromEntries(section.stages.map((s) => [s.id, s]));
  // D85: a stage marked 'always' is run and kept whatever was ticked, and a ticked stage keeps its whole search row.
  const ticked = section.stages.map((s) => s.id).filter((id) => tickedIn.includes(id) || byId[id].always);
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
  return {
    inputName: section.input.name,
    inputPlural: section.input.plural,
    order: section.order.filter((id) => needed.has(id)),
    stages,
    base: Object.fromEntries(stages.map((s) => [s.flowId, base[s.flowId] ?? {}])),
    maxPages: section.maxPages,
    maxRecords: section.maxRecords,
    ticked,
    chosen,
  };
}

const stageOf = (cfg, id) => cfg.stages.find((s) => s.id === id);

/** The value a stage searches by: the ID itself, or a field another stage read. */
function searchValue(row, stage) {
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
export function nextStep(row, cfg, only) {
  for (const id of only ? [only] : cfg.order) {
    const stage = stageOf(cfg, id);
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
  return row;
}

/** One line for the activity log once an ID is done: what each ticked stage found. */
export function rowSummary(row, cfg) {
  const parts = cfg.stages.filter((s) => s.ticked).map((stage) => {
    const s = row.lk?.[stage.id] ?? {};
    const n = s.records?.length ?? 0;
    const text = resultText(stage.id, s.result, s.why).replace(/^\w/, (c) => c.toLowerCase());
    return `${stage.name} ${stage.many && s.result === 'found' && n > 1 ? `${n} found` : text}`;
  });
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
