// M15 Lookup by ID: input reading, stage logic and the engine against a scripted portal (M15-AT1 to AT6).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createEngine, TabGone } from '../../src/background/engine.js';
import { PLAN, estimateLookup, estimateTrace, fieldValue, lookupConfig, nextStep, packageMatches, parseIds, resultText, skipReason, stageGroups } from '../../src/shared/lookup.js';
import { buildProfile } from '../../src/shared/profile.js';

const profile = JSON.parse(readFileSync(new URL('../../profiles/eprocure.gov.bd.json', import.meta.url), 'utf8'));
const schema = JSON.parse(readFileSync(new URL('../../profiles/schema.json', import.meta.url), 'utf8'));
const pattern = profile.lookup.input.pattern;
const field = (flowId, filterId) => profile.flows[flowId].filters.find((f) => f.id === filterId).requestField;
const TENDER = field('tender_info', 'tender_id');
const APP = field('app_info', 'app_id');
const CONTRACT = field('contract_info', 'tender_id');
const EXPERIENCE = field('experience_info', 'tender_id');
const base = { tender_info: { blank: 'tender' }, app_info: { blank: 'app' }, contract_info: { blank: 'contract' }, experience_info: { blank: 'experience' } };
const ALL = ['app', 'tender', 'contract', 'experience'];
const everyDetail = ALL.map((s) => `${s}.detail.x`);

describe('reading the pasted IDs (M15-AT1)', () => {
  it('takes commas, spaces, semicolons and new lines; drops repeats; lists what isn\'t an ID', () => {
    const got = parseIds('1117955, 1350507;437220\n1350507\t 12ab  1117955\r\n9 ', pattern);
    expect(got.ids).toEqual(['1117955', '1350507', '437220']);
    expect(got.repeats).toBe(2);
    expect(got.bad).toEqual(['12ab', '9']);
  });
  it('reads 1,000 IDs, with no limit of 100 (D63)', () => {
    const text = Array.from({ length: 1000 }, (_, i) => String(1000000 + i)).join('\n');
    expect(parseIds(text, pattern).ids).toHaveLength(1000);
  });
  it('nothing pasted is nothing to do', () => {
    expect(parseIds('  \n ', pattern)).toEqual({ ids: [], repeats: 0, bad: [] });
  });
});

describe('the profile\'s lookup section', () => {
  it('passes the schema and the consistency checks', () => {
    expect(() => buildProfile({ shipped: profile, schema })).not.toThrow();
  });
  it('names a stage that reads a field another stage doesn\'t have: refused at load', () => {
    const broken = structuredClone(profile);
    broken.lookup.stages[0].from.field = 'no_such_field';
    expect(() => buildProfile({ shipped: broken, schema })).toThrow(/no_such_field/);
  });
  it('a stage skipped by a value the other stage\'s search row doesn\'t have: refused at load (D85)', () => {
    const broken = structuredClone(profile);
    broken.lookup.stages.find((s) => s.id === 'contract').skipWhen.listKey = 'no_such_key';
    expect(() => buildProfile({ shipped: broken, schema })).toThrow(/no_such_key/);
  });
  it('offers the search row first, then the detail page\'s groups (D57)', () => {
    const groups = stageGroups(profile, profile.lookup.stages.find((s) => s.id === 'contract'));
    expect(groups[0].kind).toBe('list');
    expect(groups.slice(1).map((g) => g.name)).toEqual(profile.flows.contract_info.detail.clusters.map((c) => c.name));
    expect(groups.flatMap((g) => g.fields).every((f) => f.id.startsWith('contract.'))).toBe(true);
  });
});

describe('which stages run', () => {
  it('Tender always runs first and is always in the file; ticking APP also reads the notice, which says which APP (D85)', () => {
    const cfg = lookupConfig(profile, { ticked: ['app'], chosen: [] }, base);
    expect(cfg.order).toEqual(['tender', 'app']);
    expect(cfg.stages.find((s) => s.id === 'tender')).toMatchObject({ detail: true, ticked: true });
    expect(cfg.stages.find((s) => s.id === 'app')).toMatchObject({ detail: false, ticked: true });
    expect(lookupConfig(profile, { ticked: [], chosen: [] }, base).order).toEqual(['tender']);
  });
  it('a ticked stage keeps its whole search row; a field of a stage not ticked is dropped (D85)', () => {
    const cfg = lookupConfig(profile, { ticked: ['contract'], chosen: ['experience.detail.company_name'] }, base);
    const rowOf = (id) => stageGroups(profile, profile.lookup.stages.find((s) => s.id === id))[0].fields.map((f) => f.id);
    expect(cfg.chosen).toEqual([...rowOf('tender'), ...rowOf('contract')]);
    expect(cfg.order).toEqual(['tender', 'contract']);
  });
  it('a stage opens its detail pages only when one of its detail fields is ticked', () => {
    const cfg = lookupConfig(profile, { ticked: ['contract', 'experience'], chosen: ['contract.list.contract_award_to', 'experience.detail.company_name'] }, base);
    expect(cfg.order).toEqual(['tender', 'contract', 'experience']);
    expect(cfg.stages.map((s) => [s.id, s.detail])).toEqual([['tender', false], ['contract', false], ['experience', true]]);
  });
  it('a search sends the flow\'s blank form with only the ID filled in (insight 96)', () => {
    const cfg = lookupConfig(profile, { ticked: ['tender'], chosen: [] }, base);
    expect(nextStep({ key: '1350507', lk: {} }, cfg)).toMatchObject({ stage: 'tender', kind: 'list', page: 1, fields: { blank: 'tender', [TENDER]: '1350507' } });
  });
});

describe('leaving a stage out by the tender\'s Status (D85, the owner)', () => {
  const cfg = lookupConfig(profile, { ticked: ALL, chosen: [] }, base);
  const stage = (id) => cfg.stages.find((s) => s.id === id);
  const withStatus = (status) => ({ key: '1', lk: { tender: { done: true, result: 'found', records: [{ list: { status } }] } } });
  it('Live, Being processed, Cancelled and Re-Tendered: no contract can exist yet, so Contract and Experience are not checked', () => {
    for (const status of ['Live', 'Amendment/Corrigendum issued : 1', 'Being processed', 'Cancelled', 'Re-Tendered', '  live ']) {
      expect(skipReason(withStatus(status), cfg, stage('contract'))).toBe(status.trim());
      expect(skipReason(withStatus(status), cfg, stage('experience'))).toBe(status.trim());
    }
    expect(nextStep(withStatus('Live'), cfg, 'contract')).toEqual({ stage: 'contract', kind: 'settle', result: 'skipped', why: 'Live' });
    expect(resultText('contract', 'skipped', 'Live')).toBe('Not checked: Live');
  });
  it('any other Status, or none known (not listed), is searched', () => {
    for (const status of ['Contract Awarded', 'Rejected', '']) expect(skipReason(withStatus(status), cfg, stage('contract'))).toBeNull();
    expect(skipReason({ key: '1', lk: { tender: { done: true, result: 'hidden', records: [] } } }, cfg, stage('contract'))).toBeNull();
  });
  it('Experience is not checked where Contract found none', () => {
    const row = withStatus('Contract Awarded');
    row.lk.contract = { done: true, result: 'none', records: [] };
    expect(skipReason(row, cfg, stage('experience'))).toBe('no contract');
    row.lk.contract.result = 'found';
    expect(skipReason(row, cfg, stage('experience'))).toBeNull();
  });
  it('Tender is never left out', () => {
    expect(skipReason(withStatus('Live'), cfg, stage('tender'))).toBeNull();
  });
});

describe('matching an APP package (M15-AT4)', () => {
  it('by Package No. at the start of the notice\'s Package, never a longer number', () => {
    expect(packageMatches('WD-12/2025', 'WD-12/2025 Construction of a road')).toBe(true);
    expect(packageMatches('WD-1', 'WD-12/2025 Construction of a road')).toBe(false);
    expect(packageMatches('wd-12/2025', 'WD-12/2025')).toBe(true);
    expect(packageMatches('', 'WD-12/2025')).toBe(false);
  });
});

/** A scripted portal, by flow and the ID searched. */
function scriptedPortal({ loggedIn = true } = {}) {
  const calls = [];
  const notices = {
    1001: { app: '501', pkg: 'P-1001' },
    1002: { app: '502', pkg: 'P-1002' },
    1003: { app: '503', pkg: 'P-1003' },
    1004: { app: '504', pkg: 'P-1004' },
    1007: { app: '507', pkg: 'WD-12' },
  };
  const ltm = new Set(['1008']);
  const statuses = { 1001: 'Live', 1005: 'Being processed' };
  const contracts = { 1002: ['c1002'], 1003: ['c1003'], 1004: ['c1004a', 'c1004b'], 1008: ['c1008'] };
  const experience = { 1003: ['e1003'] };
  const rowsOf = (flowId, fields) => {
    // M15-T15: a search with no ID filled in, as a user's own: a tender list, a contractor's contracts (1004 has two
    // lots, both theirs), and experience records, one entered by hand with no Tender ID (insight 76).
    if (flowId === 'tender_info' && !fields[TENDER]) return fields.office === 'none' ? [] : ['1003', '1001', '1002'].map((id) => ({ key: id, values: { tender_id: id, status: statuses[id] ?? 'Contract Awarded' }, open: { id } }));
    if (flowId === 'contract_info' && !fields[CONTRACT]) return [['c1004a', '1004'], ['c1002', '1002'], ['c1004b', '1004'], ['c1003', '1003']].map(([c, t]) => ({ key: c, values: { tender_id: t, contract_award_to: 'one firm' }, open: { c } }));
    if (flowId === 'experience_info' && !fields[EXPERIENCE]) return [{ key: 'e1003', values: { tender_id: '1003' }, open: { e: 'e1003' } }, { key: 'e9', values: { tender_id: 'Manual' }, open: { e: 'e9' } }];
    if (flowId === 'tender_info') {
      const id = fields[TENDER];
      if (id === '1006' || (ltm.has(id) && !loggedIn)) return [];
      return [{ key: id, values: { tender_id: id, status: statuses[id] ?? 'Contract Awarded' }, open: { id } }];
    }
    if (flowId === 'app_info') {
      const app = fields[APP];
      const tender = Object.keys(notices).find((t) => notices[t].app === app);
      if (!tender) return [];
      // APP 507 holds 150 packages; its own sits on page 2, after a look-alike number.
      if (app === '507') return [...Array.from({ length: 149 }, (_, i) => ({ key: `k${i}`, values: { package_no: i === 0 ? 'WD-1' : `OTHER-${i}` }, open: { pkgId: `k${i}` } })), { key: 'k507', values: { package_no: 'WD-12' }, open: { pkgId: 'k507' } }];
      return [{ key: `k${tender}x`, values: { package_no: 'SOMETHING-ELSE' }, open: {} }, { key: `k${tender}`, values: { package_no: notices[tender].pkg }, open: { pkgId: `k${tender}` } }];
    }
    if (flowId === 'contract_info') return (contracts[fields[CONTRACT]] ?? []).map((c) => ({ key: c, values: { tender_id: fields[CONTRACT], contract_award_to: `firm ${c}` }, open: { c } }));
    return (experience[fields[EXPERIENCE]] ?? []).map((e) => ({ key: e, values: { tender_id: fields[EXPERIENCE] }, open: { e } }));
  };
  return {
    calls,
    list: async (_run, page, size, fields, flowId) => {
      calls.push(`${flowId} list ${JSON.stringify(fields)} p${page}`);
      const all = rowsOf(flowId, fields);
      if (!all.length) return { outcome: 'EMPTY', empty: true, rows: [] };
      return { outcome: 'OK', empty: false, rows: all.slice((page - 1) * size, page * size), totalPages: Math.ceil(all.length / size) };
    },
    detail: async (_run, row, flowId) => {
      calls.push(`${flowId} detail ${JSON.stringify(row.open)}`);
      if (flowId === 'tender_info') {
        if (row.open.id === '1005') return { outcome: 'REFUSED' };
        const n = notices[row.open.id];
        return { outcome: 'OK', values: { app_id: n.app, package: `${n.pkg} Construction of something`, status_detail: 'Live' }, unknown: [], lots: 1 };
      }
      return { outcome: 'OK', values: { got: JSON.stringify(row.open) }, unknown: [], lots: 1 };
    },
    session: async () => ({ loggedIn }),
  };
}

function memoryStore() {
  const runs = new Map();
  const rows = new Map();
  const of = (runId) => [...rows.values()].filter((r) => r.runId === runId).sort((a, b) => a.seq - b.seq);
  return {
    getRun: async (id) => structuredClone(runs.get(id)),
    saveRun: async (run) => { runs.set(run.id, structuredClone(run)); },
    allRuns: async () => [...runs.values()].map((r) => structuredClone(r)),
    countRows: async (id) => of(id).length,
    addRows: async (id, list) => {
      let seq = of(id).length;
      for (const r of list) if (!rows.has(`${id}|${r.key}`)) rows.set(`${id}|${r.key}`, structuredClone({ ...r, runId: id, seq: seq++ }));
    },
    nextPending: async (id) => structuredClone(of(id).find((r) => r.pending === 1)),
    nextPendingAfter: async (id, seq) => structuredClone(of(id).find((r) => r.pending === 1 && r.seq > seq)),
    updateRow: async (id, key, change) => { rows.set(`${id}|${key}`, structuredClone({ ...rows.get(`${id}|${key}`), ...change })); },
    allRows: async (id) => structuredClone(of(id)),
  };
}

const pacing = { paceMs: 0, jitterMs: 0, backoffSeconds: [0, 0, 0], sessionCheckEvery: 1000, listSeconds: 1, detailSeconds: 1 };

async function settled(store, id) {
  for (let i = 0; i < 5000; i++) {
    const run = await store.getRun(id);
    if (run.status !== 'running') return run;
    await new Promise((r) => setTimeout(r, 1));
  }
  throw new Error('run did not settle');
}

async function lookup(ids, { ticked = ALL, chosen = everyDetail, loggedIn = true, transport = scriptedPortal({ loggedIn }), store = memoryStore() } = {}) {
  const engine = createEngine({ store, transport, pacing, sleep: async () => {}, random: () => 0 });
  const cfg = lookupConfig(profile, { ticked, chosen }, base);
  const run = await engine.start({ tabId: 1, flowId: null, fields: {}, shown: [], loggedIn, size: 100, lookup: { cfg, ids } });
  const done = await settled(store, run.id);
  const rows = Object.fromEntries((await store.allRows(run.id)).map((r) => [r.key, r]));
  const result = (id, stage) => rows[id].lk[stage]?.result;
  return { engine, store, run: done, rows, result, transport, cfg };
}

describe('a tender at every stage of its life (M15-AT2)', () => {
  it('each stage says Found, None, Refused, Not reached or Not checked, and nothing is left guessing', async () => {
    const { run, rows, result } = await lookup(['1001', '1002', '1003', '1004', '1005', '1006']);
    expect(run.status).toBe('finished');
    expect(run.lookup).toMatchObject({ total: 6, done: 6 });
    // 1001 is Live: no contract can exist yet, so neither is looked for (D85).
    expect(['app', 'tender', 'contract', 'experience'].map((s) => result('1001', s))).toEqual(['found', 'found', 'skipped', 'skipped']);
    expect(rows['1001'].lk.contract.why).toBe('Live');
    expect(['app', 'tender', 'contract', 'experience'].map((s) => result('1002', s))).toEqual(['found', 'found', 'found', 'none']);
    expect(['app', 'tender', 'contract', 'experience'].map((s) => result('1003', s))).toEqual(['found', 'found', 'found', 'found']);
    expect(result('1004', 'contract')).toBe('found');
    expect(rows['1004'].lk.contract.records.map((r) => r.key)).toEqual(['c1004a', 'c1004b']);
    expect(fieldValue(rows['1004'], 'contract.list.contract_award_to')).toBe('firm c1004a\nfirm c1004b');
    // A notice the portal refuses: the APP can't be known. Its list Status (Being processed) still leaves Contract out.
    expect([result('1005', 'tender'), result('1005', 'app'), result('1005', 'contract')]).toEqual(['refused', 'notReached', 'skipped']);
    // Not found: Status unknown, so Contract is searched; it found none, so Experience isn't.
    expect(['app', 'tender', 'contract', 'experience'].map((s) => result('1006', s))).toEqual(['notReached', 'none', 'none', 'skipped']);
    expect(rows['1006'].lk.experience.why).toBe('no contract');
    expect(run.lookup.tally.contract).toEqual({ skipped: 2, found: 3, none: 1 });
    expect(rows['1002'].lk.app.records[0].key).toBe('k1002');
    expect(run.lookup.tally.tender).toEqual({ found: 4, refused: 1, none: 1 });
    expect(run.log.at(-1).text).toMatch(/^Finished: 6 of 6 Tender IDs traced/);
    expect(run.log.some((e) => e.text === 'Tender ID 1003: APP found, Tender found, Contract found, Experience found.')).toBe(true);
    expect(run.log.some((e) => e.text === 'Tender ID 1001: APP found, Tender found, Contract not checked: Live, Experience not checked: Live.')).toBe(true);
  });

  it('stage by stage: every ID through Tender before any goes to APP, then Contract, then Experience (D85)', async () => {
    const { transport, run } = await lookup(['1002', '1003'], { chosen: [] });
    const stageOf = (call) => ({ tender_info: 'tender', app_info: 'app', contract_info: 'contract', experience_info: 'experience' })[call.split(' ')[0]];
    const stages = transport.calls.map(stageOf);
    expect(stages.filter((s, i) => s !== stages[i - 1])).toEqual(['tender', 'app', 'contract', 'experience']);
    // Tender: each ID's search, then its notice (APP needs it), before the next ID.
    expect(transport.calls.slice(0, 4).map((c) => c.split(' ').slice(0, 2).join(' '))).toEqual(['tender_info list', 'tender_info detail', 'tender_info list', 'tender_info detail']);
    expect(run.log.filter((e) => / stage, for all 2 Tender IDs\.$/.test(e.text)).map((e) => e.text.split(' ')[0])).toEqual(['Tender', 'APP', 'Contract', 'Experience']);
  });

  it('a Live tender asks nothing of eContract or eExperience (D85)', async () => {
    const { transport } = await lookup(['1001'], { chosen: [] });
    expect(transport.calls.some((c) => c.startsWith('contract_info') || c.startsWith('experience_info'))).toBe(false);
  });

  it('a 150-package APP is read to its last page, and the look-alike number isn\'t taken', async () => {
    const { rows, transport } = await lookup(['1007'], { ticked: ['app'], chosen: ['app.detail.x'] });
    expect(rows['1007'].lk.app.records.map((r) => r.key)).toEqual(['k507']);
    expect(transport.calls.filter((c) => c.startsWith('app_info list'))).toHaveLength(2);
  });

  it('asks only what was ticked: Contract with no detail field is one search per stage, no detail page', async () => {
    const { transport, rows } = await lookup(['1002', '1003'], { ticked: ['contract'], chosen: [] });
    expect(transport.calls).toEqual([
      `tender_info list ${JSON.stringify({ blank: 'tender', [TENDER]: '1002' })} p1`,
      `tender_info list ${JSON.stringify({ blank: 'tender', [TENDER]: '1003' })} p1`,
      `contract_info list ${JSON.stringify({ blank: 'contract', [CONTRACT]: '1002' })} p1`,
      `contract_info list ${JSON.stringify({ blank: 'contract', [CONTRACT]: '1003' })} p1`,
    ]);
    expect(rows['1002'].lk.tender.result).toBe('found');
  });
});

describe('logged out (M15-AT5, D82)', () => {
  it('an LTM tender reads "Not listed when logged out" for Tender, Not reached for APP, and still has its contract', async () => {
    const { result } = await lookup(['1008'], { loggedIn: false });
    expect([result('1008', 'tender'), result('1008', 'app'), result('1008', 'contract')]).toEqual(['hidden', 'notReached', 'found']);
    expect(resultText('tender', 'hidden')).toBe('Not listed when logged out');
  });
});

describe('stopping and carrying on (M15-AT3)', () => {
  it('a closed tab mid-journey, then Resume: nothing lost, nothing asked twice', async () => {
    const ids = ['1001', '1002', '1003', '1004'];
    const whole = await lookup(ids);
    const portal = scriptedPortal();
    let n = 0;
    const flaky = { ...portal, detail: async (...a) => { n += 1; if (n === 4) throw new TabGone(); return portal.detail(...a); } };
    const store = memoryStore();
    const engine = createEngine({ store, transport: flaky, pacing, sleep: async () => {}, random: () => 0 });
    const cfg = lookupConfig(profile, { ticked: ALL, chosen: everyDetail }, base);
    const run = await engine.start({ tabId: 1, flowId: null, fields: {}, shown: [], loggedIn: true, size: 100, lookup: { cfg, ids } });
    const paused = await settled(store, run.id);
    expect(paused).toMatchObject({ status: 'paused', pauseKind: 'tab' });
    await engine.resume(run.id, 2);
    const done = await settled(store, run.id);
    expect(done.status).toBe('finished');
    const rows = (await store.allRows(run.id)).map((r) => [r.key, r.lk]);
    expect(rows).toEqual(Object.entries(whole.rows).map(([k, r]) => [k, r.lk]));
    expect(portal.calls).toEqual(whole.transport.calls);
  });
});

describe('the estimate (M15-AT6, D27, D63)', () => {
  const real = profile.pageStates.pacing;
  it('100 tenders with every stage: about an hour, no batch needed', () => {
    const cfg = lookupConfig(profile, { ticked: ALL, chosen: everyDetail }, base);
    const time = estimateLookup({ pacing: real, count: 100, cfg });
    expect(time.requests).toBe(800);
    expect(time.level).toBe('ok');
    expect(time.batch).toBeNull();
    expect(time.text).toMatch(/hour/);
  });
  it('1,000 tenders: over 6 hours, so a batch size that fits is suggested', () => {
    const cfg = lookupConfig(profile, { ticked: ALL, chosen: everyDetail }, base);
    const time = estimateLookup({ pacing: real, count: 1000, cfg });
    expect(time.level).not.toBe('ok');
    expect(time.batch).toBeGreaterThan(100);
    expect(time.batch).toBeLessThan(1000);
    expect(time.batch * time.perId).toBeLessThanOrEqual(6 * 3600);
  });
});

describe('Trace each tender, from a search (M15-T15, D93)', () => {
  const office = { office: '7' };
  /** A search on a page, traced: its tenders through the stages, as the panel starts it. */
  async function trace(flowId, { ticked = ['contract'], chosen = [], transport = scriptedPortal(), store = memoryStore(), size, repeatSize, searches = [{ key: 'search', fields: office, label: 'Office 7' }] } = {}) {
    const engine = createEngine({ store, transport, pacing, sleep: async () => {}, random: () => 0 });
    const cfg = lookupConfig(profile, { ticked, chosen, trace: flowId }, base);
    if (size) cfg.trace.size = size;
    if (repeatSize !== undefined) cfg.trace.repeatSize = repeatSize;
    const run = await engine.start({ tabId: 1, flowId: null, fields: {}, shown: [], loggedIn: true, size: 100, lookup: { cfg, ids: searches.map((s) => s.key), searches, from: { text: 'Office 7', trace: flowId, flowName: 'Search page' } } });
    const done = await settled(store, run.id);
    const all = await store.allRows(run.id);
    return { run: done, all, rows: all.filter((r) => !r.kind), transport, cfg, engine, store };
  }

  it('the config: the search is read first, then the stages; Tender Info fills the Tender stage from its own row', () => {
    const t2 = lookupConfig(profile, { ticked: ['contract'], chosen: [], trace: 'tender_info' }, base);
    expect(t2.order).toEqual([PLAN, 'tender', 'contract']);
    expect(t2.trace).toEqual({ flowId: 'tender_info', idKey: 'tender_id', prefill: 'tender', size: 100, repeatSize: 50 });
    expect(t2.base.tender_info).toEqual(base.tender_info);
    const t4 = lookupConfig(profile, { ticked: ['contract'], chosen: [], trace: 'contract_info' }, base);
    expect(t4.trace).toMatchObject({ flowId: 'contract_info', prefill: null });
    expect(t4.base.contract_info).toEqual(base.contract_info);
    // Only Tender IDs are traced from a search; APP mode and pasted IDs have no trace.
    expect(lookupConfig(profile, { ticked: ['contract'], chosen: [], mode: 'app', trace: 'tender_info' }, base).trace).toBeNull();
    expect(lookupConfig(profile, { ticked: ['contract'], chosen: [] }, base).trace).toBeNull();
  });

  it('Tender Info: each tender in the order listed, its Tender stage from the search row, not searched again', async () => {
    const { run, rows, transport } = await trace('tender_info');
    expect(run.status).toBe('finished');
    expect(rows.map((r) => r.key)).toEqual(['1003', '1001', '1002']);
    expect(run.lookup).toMatchObject({ total: 3, done: 3, inputs: 1 });
    // The search went out with its own fields; no tender was then searched by its ID.
    expect(transport.calls[0]).toBe(`tender_info list ${JSON.stringify({ blank: 'tender', office: '7' })} p1`);
    expect(transport.calls.filter((c) => c.startsWith('tender_info list') && c.includes(TENDER))).toEqual([]);
    expect(rows.map((r) => r.lk.tender.result)).toEqual(['found', 'found', 'found']);
    // The Status in the search row still leaves a Live tender's Contract out (D85).
    expect(rows.find((r) => r.key === '1001').lk.contract).toMatchObject({ result: 'skipped', why: 'Live' });
    expect(run.log.some((e) => e.text === 'Your search: 3 rows read, 3 tenders to trace.')).toBe(true);
    expect(run.log.at(-1).text).toMatch(/^Finished: 3 of 3 tenders traced, from your search/);
    expect(run.stats.rows).toBe(3);
  });

  it("Contract Info by contractor: a tender on two rows is traced once, and keeps all its contracts (D93)", async () => {
    const { run, rows, transport } = await trace('contract_info');
    expect(rows.map((r) => r.key)).toEqual(['1004', '1002', '1003']);
    // No row of the search stands in for a stage: each tender is searched by its ID, as if pasted.
    expect(transport.calls.filter((c) => c.startsWith('tender_info list'))).toHaveLength(3);
    expect(rows.find((r) => r.key === '1004').lk.contract.records.map((r) => r.key)).toEqual(['c1004a', 'c1004b']);
    expect(run.log.some((e) => e.text === 'Your search: 4 rows read, 3 tenders to trace.')).toBe(true);
  });

  it('Experience Info: a record with no Tender ID (entered by hand) is counted, not traced', async () => {
    const { run, rows, all } = await trace('experience_info');
    expect(rows.map((r) => r.key)).toEqual(['1003']);
    expect(all.find((r) => r.kind === 'search').plan).toMatchObject({ done: true, read: 2, tenders: 1, noId: 1 });
    expect(run.log.some((e) => e.text === 'Your search: 2 rows read, 1 tender to trace; 1 row with no Tender ID (entered by hand), not traced.')).toBe(true);
  });

  it('rows hidden by the portal\'s sorting: the list is read again at another size, and they are found (insight 1, insight 3)', async () => {
    const portal = scriptedPortal();
    // At 2 a page, the second page repeats a row and hides another, as tied timestamps do.
    const flaky = { ...portal, list: async (run, page, size, fields, flowId) => {
      if (flowId === 'contract_info' && !fields[CONTRACT] && size === 2) {
        portal.calls.push(`contract_info list search p${page} at 2`);
        const pages = [['c1004a', '1004'], ['c1002', '1002'], ['c1002', '1002'], ['c1003', '1003']];
        return { outcome: 'OK', empty: false, totalPages: 2, rows: pages.slice((page - 1) * 2, page * 2).map(([c, t]) => ({ key: c, values: { tender_id: t }, open: { c } })) };
      }
      return portal.list(run, page, size, fields, flowId);
    } };
    const { run, rows, all } = await trace('contract_info', { transport: flaky, size: 2, repeatSize: 3 });
    expect(portal.calls.filter((c) => c.startsWith('contract_info list') && !c.includes(CONTRACT))).toEqual([
      'contract_info list search p1 at 2',
      'contract_info list search p2 at 2',
      `contract_info list ${JSON.stringify({ blank: 'contract', office: '7' })} p1`,
      `contract_info list ${JSON.stringify({ blank: 'contract', office: '7' })} p2`,
    ]);
    expect(rows.map((r) => r.key)).toEqual(['1004', '1002', '1003']);
    expect(all.find((r) => r.kind === 'search').plan).toMatchObject({ read: 4, expected: 4, sweep: 2, tenders: 3 });
    expect(run.log.some((e) => e.text === "Your search: 1 row hidden by the portal's sorting. Reading the list once more at another size to find them.")).toBe(true);
  });

  it('a search with nothing in it: nothing to trace, and the run finishes', async () => {
    const { run, rows } = await trace('tender_info', { searches: [{ key: 'search', fields: { office: 'none' }, label: 'Office none' }] });
    expect(run.status).toBe('finished');
    expect(rows).toEqual([]);
    expect(run.log.some((e) => e.text === 'No tenders to trace.')).toBe(true);
  });

  it('several offices (D66): each is read in turn, and a tender met twice is one row', async () => {
    const searches = [{ key: 'search-1', fields: { office: '7' }, label: 'Office 7' }, { key: 'search-2', fields: { office: '8' }, label: 'Office 8' }];
    const { run, rows } = await trace('tender_info', { searches });
    expect(rows.map((r) => r.key)).toEqual(['1003', '1001', '1002']);
    expect(run.lookup).toMatchObject({ total: 3, done: 3, inputs: 2 });
    expect(run.log.some((e) => e.text === 'Office Office 8: 3 rows read, 3 tenders to trace.')).toBe(true);
  });

  it('a closed tab while the search is read, then Resume: nothing lost, nothing asked twice', async () => {
    const whole = await trace('contract_info', { size: 2, repeatSize: null });
    const portal = scriptedPortal();
    let n = 0;
    const flaky = { ...portal, list: async (...a) => { n += 1; if (n === 2) throw new TabGone(); return portal.list(...a); } };
    const store = memoryStore();
    const engine = createEngine({ store, transport: flaky, pacing, sleep: async () => {}, random: () => 0 });
    const cfg = lookupConfig(profile, { ticked: ['contract'], chosen: [], trace: 'contract_info' }, base);
    cfg.trace.size = 2;
    cfg.trace.repeatSize = null;
    const searches = [{ key: 'search', fields: office, label: 'Office 7' }];
    const run = await engine.start({ tabId: 1, flowId: null, fields: {}, shown: [], loggedIn: true, size: 100, lookup: { cfg, ids: ['search'], searches, from: { text: 'Office 7', trace: 'contract_info' } } });
    expect(await settled(store, run.id)).toMatchObject({ status: 'paused', pauseKind: 'tab' });
    await engine.resume(run.id, 2);
    const done = await settled(store, run.id);
    expect(done.status).toBe('finished');
    expect(done.lookup.total).toBe(3);
    expect((await store.allRows(run.id)).filter((r) => !r.kind).map((r) => [r.key, r.lk])).toEqual(whole.rows.map((r) => [r.key, r.lk]));
    expect(portal.calls).toEqual(whole.transport.calls);
  });

  it('the estimate: the list pages, then every stage for each row; a stage filled from the search row costs nothing (D93)', () => {
    const real = profile.pageStates.pacing;
    const t2 = lookupConfig(profile, { ticked: ALL, chosen: everyDetail, trace: 'tender_info' }, base);
    expect(estimateTrace({ pacing: real, cfg: t2, rows: 100, pages: 1 }).requests).toBe(1 + 100 * 7);
    const t4 = lookupConfig(profile, { ticked: ALL, chosen: everyDetail, trace: 'contract_info' }, base);
    const time = estimateTrace({ pacing: real, cfg: t4, rows: 100, pages: 1 });
    expect(time.requests).toBe(1 + 100 * 8);
    // No cap: a big search says how long, and in how many sprints.
    const big = estimateTrace({ pacing: real, cfg: t4, rows: 3000, pages: 30 });
    expect(big.level).toBe('unrealistic');
    expect(big.sprints).toBeGreaterThan(4);
  });

  it('the profile: a page traced by a column it hasn\'t, or a stage filled from another page, is refused at load', () => {
    const bad = structuredClone(profile);
    bad.lookup.traceFrom.flows.contract_info.idKey = 'no_such_key';
    bad.lookup.traceFrom.flows.experience_info.prefill = 'tender';
    bad.lookup.traceFrom.flows.tender_info.ticks = { contract: ['no_such_field'], nowhere: ['tenderer_id'] };
    const problems = (() => {
      try {
        buildProfile({ shipped: bad, schema });
        return [];
      } catch (err) {
        return err.problems ?? [String(err)];
      }
    })().join('\n');
    expect(problems).toContain('lookup.traceFrom: idKey "no_such_key" isn\'t a list key of "contract_info"');
    expect(problems).toContain('lookup.traceFrom: stage "tender" doesn\'t search "experience_info" by "tender_id"');
    expect(problems).toContain('lookup.traceFrom: "no_such_field" isn\'t a detail field of stage "contract"');
    expect(problems).toContain('lookup.traceFrom: "tender_info" ticks fields of "nowhere", which isn\'t a stage');
  });
});
