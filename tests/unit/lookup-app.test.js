// M15 L2 Lookup by APP ID: an APP's packages, each traced to its tender with every fact as a filter, ranked by title and
// date, proved on the notice (insight 112); logged out, LTM and RFQ left out (D86). Against a scripted portal.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createEngine, TabGone } from '../../src/background/engine.js';
import { applySource, estimateLookupApp, lookupConfig, parseDay, parseOptions, rankCandidates, resultText, tenderSearch, whereOf } from '../../src/shared/lookup.js';
import { buildProfile } from '../../src/shared/profile.js';
import { lookupRows } from '../../src/shared/export.js';

const profile = JSON.parse(readFileSync(new URL('../../profiles/eprocure.gov.bd.json', import.meta.url), 'utf8'));
const schema = JSON.parse(readFileSync(new URL('../../profiles/schema.json', import.meta.url), 'utf8'));
const m = profile.lookup.appMode;
const field = (flowId, filterId) => profile.flows[flowId].filters.find((f) => f.id === filterId).requestField;
const APP = field('app_info', 'app_id');
const TENDER = field('tender_info', 'tender_id');
const CONTRACT = field('contract_info', 'tender_id');
const fact = (request) => m.facts.find((f) => f.requestField === request);
const METHOD = fact('procMethod').values;
const base = { tender_info: { blank: 'tender' }, app_info: { blank: 'app' }, contract_info: { blank: 'contract' }, experience_info: { blank: 'experience' } };
const offices = { 933: 'Office A' };
const TODAY = Date.UTC(2026, 11, 5);

/** APP 901: six packages. Each tender's notice names its App ID and Package No.; 2009 belongs to another APP. */
const packages = [
  { id: 'k1', no: 'P/1', title: 'Road One', method: 'OSTETM' },
  { id: 'k2', no: 'P/2', title: 'Bridge Two', method: 'OTM' },
  { id: 'k3', no: 'P/3', title: 'Culvert Three', method: 'LTM' },
  { id: 'k4', no: 'P/4', title: 'Nothing Four', method: 'OTM' },
  { id: 'k5', no: 'P/5', title: 'Same Name', method: 'OTM' },
  { id: 'k6', no: 'P/6', title: 'Same Name', method: 'OTM' },
];
/** APP 902: Roads and Highways, not PWD: its department and office IDs come from the portal's own lists (D87). */
const rhd = { id: 'r1', no: 'R/1', title: 'Highway Nine', method: 'OTM' };
const RHD_DETAIL = { ministry: 'Ministry of Road Transport and Bridges', division: 'Road Transport and Highways Division', organization_detail: 'Roads and Highways Department' };
const TREE = {
  0: [{ attr: { id: 'deptid_5', dname: 'Ministry of Road Transport and Bridges' } }, { attr: { id: 'deptid_6', dname: 'Ministry of Housing and Public Works' } }],
  5: [{ attr: { id: 'deptid_51', dname: 'Road Transport and Highways Division' } }],
  51: [{ attr: { id: 'deptid_512', dname: 'Roads and Highways Department' } }],
};
/** D89: the project's lists by year: numbered anew each year, with a decoy whose name only begins the same. */
const PROJECT_LISTS = {
  '2025-2026': '<option value=" ">-- Select Project --</option><option value="PX">Alpha Project Phase 2</option><option value="P2">ALPHA PROJECT</option>',
  '2026-2027': '<option value=" ">-- Select Project --</option><option value="PX">Alpha Project Phase 2</option>',
};
const OFFICES = { 512: '<option value="0">-- Select --</option><option value="7001">RHD Office  B</option><option value="7002">RHD Office C &amp; D</option>' };
const tenders = [
  { id: '3001', method: 'OTM', title: 'Highway Nine', pub: '03-Oct-2026', app: '902', pkg: 'R/1 Highway Nine', status: 'Live', dept: '512', office: '7001' },
  { id: '2001', method: 'OSTETM', title: 'Road One', pub: '05-Oct-2026', app: '901', pkg: 'P/1 Road One', status: 'Contract Awarded', dept: '21', office: '933' },
  // Another APP's tender, published nearer the plan: it must not be taken for P/1.
  { id: '2009', method: 'OSTETM', title: 'Road Other', pub: '01-Oct-2026', app: '777', pkg: 'X/9 Road Other', status: 'Live', dept: '21', office: '933' },
  { id: '2002', method: 'OTM', title: 'Bridge Two (Revised)', pub: '20-Oct-2026', app: '901', pkg: 'P/2 Bridge Two', status: 'Live', dept: '21', office: '933' },
  { id: '2003', method: 'LTM', title: 'Culvert Three', pub: '02-Oct-2026', app: '901', pkg: 'P/3 Culvert Three', status: 'Live', ltm: true, dept: '21', office: '933' },
  { id: '2006', method: 'OTM', title: 'Same Name', pub: '01-Oct-2026', app: '901', pkg: 'P/6 Same Name', status: 'Live', dept: '21', office: '933' },
  { id: '2005', method: 'OTM', title: 'Same Name', pub: '03-Oct-2026', app: '901', pkg: 'P/5 Same Name', status: 'Live', dept: '21', office: '933' },
];

function scriptedPortal({ loggedIn = true } = {}) {
  const calls = [];
  const inWindow = (t, fields) => {
    const day = parseDay(t.pub);
    const from = parseDay(fields[m.dates.from]);
    const to = parseDay(fields[m.dates.to]);
    return (Number.isNaN(from) || day >= from) && (Number.isNaN(to) || day <= to);
  };
  const rowsOf = (flowId, fields) => {
    if (flowId === 'app_info') {
      // M15-T16: a Project search on the APP page lists APP 901's packages too.
      if (fields[APP] === '902') return [{ key: rhd.id, values: { app_id: '902', organization: 'Roads and Highways Department', procuring_entity: 'RHD Office B', procurement_nature: 'Works', procurement_method: rhd.method, package_no: rhd.no, package_description: rhd.title }, open: { pkgId: rhd.id } }];
      // D90: PWD's whole 2026-2027 with no project: two packages under the project no list has, four under others.
      if (!fields[APP] && !fields.project && fields.financialYear === '2026-2027') {
        return packages.map((p, i) => ({ key: p.id, values: { app_id: '901', organization: 'Public Works Department (PWD)', procuring_entity: 'Office A', procurement_nature: 'Works', procurement_method: p.method, package_no: p.no, package_description: p.title, project_name: i === 1 || i === 4 ? 'Upgrading Upazila Health Complexes to 151-Bed by PWD' : 'Another Project of 15 Beds' }, open: { pkgId: p.id } }));
      }
      if (fields[APP] !== '901' && fields.project !== 'P1') return [];
      return packages.map((p) => ({ key: p.id, values: { app_id: '901', organization: 'Public Works Department (PWD)', procuring_entity: 'Office A', procurement_nature: 'Works', procurement_method: p.method, package_no: p.no, package_description: p.title }, open: { pkgId: p.id } }));
    }
    if (flowId === 'tender_info') {
      if (fields[TENDER]) return [];
      return tenders
        .filter((t) => !(t.ltm && !loggedIn))
        .filter((t) => !fields.procMethod || METHOD[t.method] === fields.procMethod)
        .filter((t) => !fields.departmentId || t.dept === fields.departmentId)
        .filter((t) => !fields.office || t.office === fields.office)
        .filter((t) => inWindow(t, fields))
        .map((t) => ({ key: t.id, values: { tender_id: t.id, title: t.title, publishing_datetime: `${t.pub} 10:00`, status: t.status }, open: { id: t.id } }));
    }
    if (flowId === 'contract_info') return fields[CONTRACT] === '2001' ? [{ key: 'c2001', values: { tender_id: '2001' }, open: { c: 1 } }] : [];
    return [];
  };
  return {
    calls,
    list: async (_run, page, size, fields, flowId) => {
      calls.push({ kind: 'list', flowId, fields, page });
      const all = rowsOf(flowId, fields);
      if (!all.length) return { outcome: 'EMPTY', empty: true, rows: [] };
      return { outcome: 'OK', empty: false, rows: all.slice((page - 1) * size, page * size), totalPages: Math.ceil(all.length / size) };
    },
    detail: async (_run, row, flowId) => {
      calls.push({ kind: 'detail', flowId, key: row.key });
      if (flowId === 'app_info') return { outcome: 'OK', values: { procurement_type: 'NCT', budget_type: 'Development', expected_advertisement: '01-Oct-2026', financial_year: '2026-2027', ...(row.open?.pkgId === rhd.id ? RHD_DETAIL : {}) }, unknown: [], lots: 1 };
      if (flowId === 'tender_info') {
        const t = tenders.find((x) => x.id === row.open.id);
        return { outcome: 'OK', values: { app_id: t.app, package: t.pkg }, unknown: [], lots: 1 };
      }
      return { outcome: 'OK', values: { got: 1 }, unknown: [], lots: 1 };
    },
    session: async () => ({ loggedIn }),
    lookup: async (_run, source, params) => {
      calls.push({ kind: 'lookup', source, params });
      if (source === profile.lookup.projectMode.projectsSource) return PROJECT_LISTS[params[profile.lookup.projectMode.yearParam]] ?? '';
      return source === 'departmentTree' ? TREE[params.id] ?? [] : OFFICES[params.departmentId] ?? '';
    },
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
    getRow: async (id, key) => structuredClone(rows.get(`${id}|${key}`)),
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

const config = (loggedIn, ticked = ['contract']) => lookupConfig(profile, { ticked, chosen: [], mode: 'app' }, base, { offices, today: TODAY, loggedIn });

async function lookupApps(ids, { loggedIn = true, transport = scriptedPortal({ loggedIn }), store = memoryStore(), ticked } = {}) {
  const engine = createEngine({ store, transport, pacing, sleep: async () => {}, random: () => 0 });
  const cfg = config(loggedIn, ticked);
  const run = await engine.start({ tabId: 1, flowId: null, fields: {}, shown: [], loggedIn, size: 100, lookup: { cfg, ids } });
  const done = await settled(store, run.id);
  const all = await store.allRows(run.id);
  const pk = Object.fromEntries(all.filter((r) => r.kind === 'package').map((r) => [r.lk.app.records[0].list.package_no, r]));
  return { run: done, all, pk, transport, store };
}

describe('the profile\'s APP mode', () => {
  it('passes the schema and the consistency checks', () => {
    expect(() => buildProfile({ shipped: profile, schema })).not.toThrow();
  });
  it('a fact read from a field the APP page doesn\'t have is refused at load', () => {
    const broken = structuredClone(profile);
    broken.lookup.appMode.facts[0].list = 'no_such_column';
    expect(() => buildProfile({ shipped: broken, schema })).toThrow(/no_such_column/);
  });
  it('APP and Tender always run; the order starts with reading the APP lists', () => {
    const cfg = config(true, []);
    expect(cfg.order).toEqual(['plan', 'app', 'tender']);
    expect(cfg.stages.map((s) => [s.id, s.detail, s.ticked, !!s.byPackage])).toEqual([['app', true, true, false], ['tender', true, true, true]]);
    expect(cfg.inputPlural).toBe('APP IDs');
  });
});

describe('the eTender search for a package (insight 112)', () => {
  const cfg = config(true);
  const row = (method, detail = { procurement_type: 'NCT', budget_type: 'Development', expected_advertisement: '01-Oct-2026' }) => ({ appId: '901', kind: 'package', lk: { app: { records: [{ list: { organization: 'Public Works Department (PWD)', procuring_entity: 'office a', procurement_nature: 'Works', procurement_method: method }, detail }] } } });
  it('every exact fact is a filter: organisation, office, nature, method, type, and a week before the planned day to today (D92); not budget while E26 lasts', () => {
    // E26 (2026-12-10): any Budget Type makes the eTender search answer a blank page, so it is switched off (D95).
    expect(tenderSearch(row('OSTETM'), cfg, 0)).toEqual({ blank: 'tender', departmentId: '21', office: '933', procNature: '2', procMethod: '15', procType: 'NCT', pubDtFrm: '24/09/2026', pubDtTo: '05/12/2026' });
    expect(m.attempts).toEqual([expect.objectContaining({ days: [-7, null] })]);
  });
  it('D87\'s four windows are kept and still work when switched back in (D88)', () => {
    const windowsCfg = config(true);
    windowsCfg.appMode.attempts = m.attemptsStored.windowsD87;
    const windows = [0, 1, 2, 3].map((i) => tenderSearch(row('OTM'), windowsCfg, i));
    expect(windows.map((f) => [f.pubDtFrm, f.pubDtTo])).toEqual([['01/10/2026', '01/10/2026'], ['02/10/2026', '08/10/2026'], ['09/10/2026', '31/10/2026'], ['01/11/2026', '30/11/2026']]);
    expect(windows.every((f) => f.procMethod === METHOD.OTM)).toBe(true);
  });
  it('a package planned in the coming week is searched, as its tender may be out already; one planned later is not yet (D92)', () => {
    expect(tenderSearch(row('OTM', { expected_advertisement: '10-Dec-2026' }), cfg, 0)).toMatchObject({ pubDtFrm: '03/12/2026', pubDtTo: '05/12/2026' });
    expect(tenderSearch(row('OTM', { expected_advertisement: '20-Dec-2026' }), cfg, 0)).toBeNull();
  });
  it("today is Bangladesh's day: at 05:29 there on 6 December (23:29 UTC on the 5th), the search runs to 06/12/2026 (D92)", () => {
    const early = lookupConfig(profile, { ticked: ['contract'], chosen: [], mode: 'app' }, base, { offices, today: Date.UTC(2026, 11, 5, 23, 29), loggedIn: true });
    expect(tenderSearch(row('OTM'), early, 0).pubDtTo).toBe('06/12/2026');
  });
  it('no planned date: the financial year\'s start stands in; neither: nothing is searched', () => {
    expect(tenderSearch(row('OTM', { financial_year: '2025-2026' }), cfg, 0)).toMatchObject({ pubDtFrm: '24/06/2025', pubDtTo: '05/12/2026' });
    expect(tenderSearch(row('OTM', {}), cfg, 0)).toBeNull();
  });
  it('Framework Agreement is wired but off while E1 stands', () => {
    const framework = fact('isFrame');
    expect(framework).toMatchObject({ detail: 'framework_offices', filled: '1', empty: '2' });
    expect(framework.off).toMatch(/E1/);
    expect(tenderSearch(row('OTM', { framework_offices: 'Office X', expected_advertisement: '01-Oct-2026' }), cfg, 0)).not.toHaveProperty('isFrame');
    const on = config(true);
    on.appMode.facts = on.appMode.facts.map((f) => (f.requestField === 'isFrame' ? { ...f, off: undefined } : f));
    expect(tenderSearch(row('OTM', { framework_offices: 'Office X', expected_advertisement: '01-Oct-2026' }), on, 0)).toMatchObject({ isFrame: '1' });
    expect(tenderSearch(row('OTM'), on, 0)).toMatchObject({ isFrame: '2' });
  });
  it('D87: another organisation: its ID from the department list, down by the package page\'s names; its office from its office list', () => {
    const rec = { list: { organization: 'Roads and Highways Department', procuring_entity: 'RHD office b' }, detail: RHD_DETAIL };
    const memo = {};
    let where = whereOf(rec, cfg.appMode, memo);
    const asked = [];
    while ('need' in where) {
      asked.push(where.need.memo.join(':'));
      const answer = where.need.source === 'departmentTree' ? TREE[where.need.params.id] : OFFICES[where.need.params.departmentId];
      applySource(memo, where.need, answer);
      where = whereOf(rec, cfg.appMode, memo);
    }
    expect(asked).toEqual(['tree:0', 'tree:5', 'tree:51', 'offices:512']);
    expect(where).toMatchObject({ dept: '512', office: '7001' });
    expect(parseOptions(OFFICES[512])).toEqual([{ value: '7001', text: 'RHD Office B' }, { value: '7002', text: 'RHD Office C & D' }]);
  });
  it('an organisation not in the list isn\'t searched; an office not in it is searched by the organisation only', () => {
    const memo = { tree: { 0: [{ id: '5', name: 'Ministry of Road Transport and Bridges' }], 5: [] } };
    expect(whereOf({ list: { organization: 'Nowhere Board' }, detail: { ministry: 'Ministry of Road Transport and Bridges', organization_detail: 'Nowhere Board' } }, cfg.appMode, memo)).toMatchObject({ dept: null });
    const known = { tree: { 0: TREE[0].map((n) => ({ id: n.attr.id.replace(/\D/g, ''), name: n.attr.dname })), 5: [{ id: '51', name: 'Road Transport and Highways Division' }], 51: [{ id: '512', name: 'Roads and Highways Department' }] }, offices: { 512: {} } };
    expect(whereOf({ list: { organization: 'Roads and Highways Department', procuring_entity: 'Unknown Office' }, detail: RHD_DETAIL }, cfg.appMode, known)).toMatchObject({ dept: '512', office: null, officeName: 'Unknown Office' });
  });
  it('candidates: same title first, then nearest the plan; dates only order', () => {
    const rec = { list: { package_description: 'Road One' }, detail: { expected_advertisement: '01-Oct-2026' } };
    const ranked = rankCandidates([
      { key: 'a', list: { title: 'Road Other', publishing_datetime: '01-Oct-2026 10:00' } },
      { key: 'b', list: { title: 'Road One', publishing_datetime: '30-Nov-2026 10:00' } },
      { key: 'c', list: { title: 'Road One (Part 2)', publishing_datetime: '01-Oct-2026 10:00' } },
    ], rec, cfg.appMode);
    expect(ranked.map((c) => c.key)).toEqual(['b', 'c', 'a']);
  });
});

describe('an APP traced to its tenders (M15-T11, T12, T14)', () => {
  it('each package is found, proved on its notice, or says why not', async () => {
    const { run, pk } = await lookupApps(['901', '999']);
    expect(run.status).toBe('finished');
    expect(run.lookup).toMatchObject({ total: 2, packages: 6, done: 6 });
    expect(run.lookup.tally.plan).toEqual({ found: 1, none: 1 });
    const tender = (no) => [pk[no].lk.tender.result, pk[no].lk.tender.records[0]?.key ?? null, pk[no].lk.tender.how ?? null];
    expect(tender('P/1')).toEqual(['found', '2001', 'title']);
    expect(tender('P/2')).toEqual(['found', '2002', 'notice']);
    expect(tender('P/3')).toEqual(['found', '2003', 'title']);
    expect(tender('P/4')).toEqual(['none', null, null]);
    expect(tender('P/5')).toEqual(['found', '2005', 'title']);
    expect(tender('P/6')).toEqual(['found', '2006', 'title']);
    expect(resultText('tender', 'none', undefined, true)).toBe('No tender found');
    expect(run.log.some((e) => e.text === 'APP 901: 6 packages.')).toBe(true);
    expect(run.log.some((e) => e.text === 'APP 999: not found, or no packages.')).toBe(true);
    expect(run.log.at(-1).text).toMatch(/^Finished: 6 of 6 packages traced, from 2 APP IDs/);
  });

  it('the decoy from another APP, published on the planned day, is never opened: the same-title tender comes first', async () => {
    const { pk, all } = await lookupApps(['901']);
    expect(pk['P/1'].lk.tender.tried).toEqual(['2001']);
    expect(all.filter((r) => r.kind === 'package').map((r) => r.lk.tender.records?.[0]?.key)).not.toContain('2009');
  });

  it('two packages with the same title: the notice tells them apart, and no notice is opened twice', async () => {
    const { transport, pk } = await lookupApps(['901']);
    const notices = transport.calls.filter((c) => c.kind === 'detail' && c.flowId === 'tender_info').map((c) => c.key);
    expect(new Set(notices).size).toBe(notices.length);
    expect([pk['P/5'].lk.tender.records[0].key, pk['P/6'].lk.tender.records[0].key]).toEqual(['2005', '2006']);
  });

  it('packages with the same facts share one search; every search has the organisation, the method and dates', async () => {
    const { transport, pk } = await lookupApps(['901']);
    const searches = transport.calls.filter((c) => c.kind === 'list' && c.flowId === 'tender_info');
    expect(searches.filter((c) => c.fields.procMethod === METHOD.OTM && c.fields.pubDtFrm === '24/09/2026')).toHaveLength(1);
    expect(searches.every((c) => c.fields.departmentId === '21' && c.fields.procMethod && c.fields.pubDtFrm && c.fields.pubDtTo)).toBe(true);
    // P/4 has no tender: one search, its candidates' notices say they're other packages', then none.
    expect(pk['P/4'].lk.tender).toMatchObject({ result: 'none' });
    expect(pk['P/4'].lk.tender.attempt ?? 0).toBe(0);
  });

  it('reading stops once a same-title tender is on the page; read on only if its notice says it is another package\'s', async () => {
    const portal = scriptedPortal();
    const many = { ...portal, list: async (run, page, size, fields, flowId) => portal.list(run, page, flowId === 'tender_info' ? 1 : size, fields, flowId) };
    const { pk, transport } = await lookupApps(['901'], { transport: many });
    expect(pk['P/1'].lk.tender.records[0].key).toBe('2001');
    // Page 1 holds 2001, the same title: its notice proves it, and page 2 (the decoy) is never read.
    const p1 = transport.calls.filter((c) => c.kind === 'list' && c.flowId === 'tender_info' && c.fields.procMethod === METHOD.OSTETM);
    expect(p1.map((c) => c.page)).toEqual([1]);
  });

  it('another organisation (D87): its department and office lists are asked once, and its tender is found', async () => {
    const { pk, transport, run } = await lookupApps(['902', '901']);
    expect(pk['R/1'].lk.tender).toMatchObject({ result: 'found', how: 'title' });
    expect(pk['R/1'].lk.tender.records[0].key).toBe('3001');
    expect(transport.calls.filter((c) => c.kind === 'lookup').map((c) => `${c.source}:${JSON.stringify(c.params)}`)).toEqual(['departmentTree:{"id":"0"}', 'departmentTree:{"id":"5"}', 'departmentTree:{"id":"51"}', 'officeCombo:{"departmentId":"512"}']);
    expect(transport.calls.filter((c) => c.kind === 'list' && c.flowId === 'tender_info' && c.fields.departmentId === '512').every((c) => c.fields.office === '7001')).toBe(true);
    expect(run.log.some((e) => e.text === 'Package R/1: tender 3001 found.')).toBe(true);
    expect(run.log.some((e) => e.text === 'Package P/4: no tender found.')).toBe(true);
  });

  it('the later stages search by the tender found; a package without one is not reached', async () => {
    const { pk, transport } = await lookupApps(['901']);
    expect(pk['P/1'].lk.contract.result).toBe('found');
    expect(pk['P/4'].lk.contract.result).toBe('notReached');
    // Contract isn't asked for tenders whose Status says none can exist (D85).
    expect(pk['P/2'].lk.contract).toMatchObject({ result: 'skipped', why: 'Live' });
    expect(transport.calls.filter((c) => c.flowId === 'contract_info').map((c) => c.fields[CONTRACT])).toEqual(['2001']);
  });
});

describe('Project > APP > Tender (M15-T16)', () => {
  it('an APP page search stands in for the APP IDs: its packages are traced, each keeping its own APP ID', async () => {
    const transport = scriptedPortal();
    const store = memoryStore();
    const engine = createEngine({ store, transport, pacing, sleep: async () => {}, random: () => 0 });
    const searches = [{ key: 'search', fields: { project: 'P1' }, label: 'Project: P1' }];
    const run = await engine.start({ tabId: 1, flowId: null, fields: {}, shown: [], loggedIn: true, size: 100, lookup: { cfg: config(true), ids: ['search'], searches, from: { text: 'Project: P1' } } });
    const done = await settled(store, run.id);
    expect(done.status).toBe('finished');
    expect(done.lookup).toMatchObject({ total: 1, packages: 6, done: 6, from: { text: 'Project: P1' } });
    const first = transport.calls.find((c) => c.flowId === 'app_info' && c.kind === 'list');
    expect(first.fields).toMatchObject({ project: 'P1' });
    expect(first.fields[APP]).toBeFalsy();
    const rows = (await store.allRows(run.id)).filter((r) => r.kind === 'package');
    expect(rows.map((r) => [r.appId, r.from])).toEqual(Array(6).fill(['901', 'search']));
    expect(rows.find((r) => r.lk.app.records[0].list.package_no === 'P/1').lk.tender.records[0].key).toBe('2001');
    expect(lookupRows(done, await store.allRows(run.id))).toHaveLength(6);
    expect(done.log.some((e) => e.text === 'The APP search (Project: P1): 6 packages.')).toBe(true);
  });
});

describe('Lookup by Project (D89)', () => {
  it("every year from the first: the project found by name in each later year's list, a year without it skipped", async () => {
    const transport = scriptedPortal();
    const store = memoryStore();
    const engine = createEngine({ store, transport, pacing, sleep: async () => {}, random: () => 0 });
    const f = profile.lookup.projectMode.fields;
    const years = ['2024-2025', '2025-2026', '2026-2027'];
    // As the panel sends it: the first year's number is known from the list the project was chosen from.
    const searches = years.map((y, i) => ({ key: y, label: y, project: 'Alpha  Project', fields: { [f.department]: '21', [f.year]: y, ...(i === 0 ? { [f.project]: 'P1' } : {}) } }));
    const run = await engine.start({ tabId: 1, flowId: null, fields: {}, shown: [], loggedIn: true, size: 100, lookup: { cfg: config(true), ids: years, searches, from: { text: 'Alpha Project (PWD), 2024-2025 to 2026-2027', project: true } } });
    const done = await settled(store, run.id);
    expect(done.status).toBe('finished');
    expect(done.lookup).toMatchObject({ total: 3, packages: 6, done: 6 });
    // The later years' lists are read once each; the decoy whose name only begins the same is never taken.
    expect(transport.calls.filter((c) => c.kind === 'lookup' && c.source === profile.lookup.projectMode.projectsSource).map((c) => c.params[profile.lookup.projectMode.yearParam])).toEqual(['2025-2026', '2026-2027']);
    expect(done.lookup.memo.projects).toEqual({ '2025-2026': 'P2', '2026-2027': '' });
    const appSearches = transport.calls.filter((c) => c.flowId === 'app_info' && c.kind === 'list').map((c) => [c.fields[f.year], c.fields[f.project], c.fields[f.department]]);
    expect(appSearches).toEqual([['2024-2025', 'P1', '21'], ['2025-2026', 'P2', '21']]);
    expect(done.log.map((e) => e.text)).toEqual(expect.arrayContaining([
      "Started: the project Alpha Project (PWD), 2024-2025 to 2026-2027 to trace, stage by stage: the APP's packages, APP, Tender, Contract. Logged in.",
      'Financial year 2024-2025: 6 packages.',
      'Financial year 2025-2026: no APP of the project.',
      "Financial year 2026-2027: skipped, the project isn't in e-GP's project list for 2026-2027.",
    ]));
    const all = await store.allRows(run.id);
    expect(all.filter((r) => r.kind === 'package').every((r) => r.appId === '901' && r.from === '2024-2025')).toBe(true);
    // A year with no APP has no row in the file; the About sheet lists every year.
    expect(lookupRows(done, all)).toHaveLength(6);
  });

  it('by the name typed (D90): every page of the year is read, past the usual page limit, and packages kept by Project Name', async () => {
    const transport = scriptedPortal();
    const store = memoryStore();
    const engine = createEngine({ store, transport, pacing, sleep: async () => {}, random: () => 0 });
    const f = profile.lookup.projectMode.fields;
    const searches = [{ key: '2026-2027', label: '2026-2027', projectText: '151-bed', fields: { [f.department]: '21', [f.year]: '2026-2027' } }];
    const cfg = { ...config(true), maxPages: 2 };
    // Two rows a page: three pages, over the usual limit of two.
    const run = await engine.start({ tabId: 1, flowId: null, fields: {}, shown: [], loggedIn: true, size: 2, lookup: { cfg, ids: ['2026-2027'], searches, from: { text: 'Project Name containing "151-bed" (PWD), 2026-2027', project: true, byName: true } } });
    const done = await settled(store, run.id);
    expect(done.status).toBe('finished');
    const pages = transport.calls.filter((c) => c.flowId === 'app_info' && c.kind === 'list');
    expect(pages.map((c) => c.page)).toEqual([1, 2, 3]);
    expect(pages.every((c) => !c.fields[f.project] && c.fields[f.year] === '2026-2027' && c.fields[f.department] === '21')).toBe(true);
    // No project list is asked: the name is matched on the rows. "15 Beds" is not "151-Bed".
    expect(transport.calls.some((c) => c.kind === 'lookup' && c.source === profile.lookup.projectMode.projectsSource)).toBe(false);
    const all = await store.allRows(run.id);
    expect(all.filter((r) => r.kind === 'package').map((r) => r.lk.app.records[0].list.package_no)).toEqual(['P/2', 'P/5']);
    expect(all.find((r) => r.kind === 'appId').plan).toMatchObject({ read: 6, result: 'found' });
    expect(done.log.map((e) => e.text)).toContain('Financial year 2026-2027: 2 packages.');
    expect(done.lookup).toMatchObject({ packages: 2, done: 2 });
  });
});

describe('logged out (D86)', () => {
  it('LTM and RFQ packages are left out, with no request for them; the rest are traced', async () => {
    const { pk, transport, run } = await lookupApps(['901'], { loggedIn: false });
    expect(pk['P/3'].lk.tender).toMatchObject({ result: 'leftOut', why: 'LTM, needs login' });
    expect(resultText('tender', 'leftOut', 'LTM, needs login', true)).toBe('Left out: LTM, needs login');
    expect(transport.calls.some((c) => c.fields?.procMethod === METHOD.LTM)).toBe(false);
    expect(pk['P/1'].lk.tender.result).toBe('found');
    expect(run.lookup.tally.tender).toMatchObject({ leftOut: 1, found: 4, none: 1 });
  });
});

describe('stopping and carrying on', () => {
  it('a closed tab mid-trace, then Resume: nothing lost, nothing asked twice', async () => {
    const whole = await lookupApps(['901']);
    const portal = scriptedPortal();
    let n = 0;
    const flaky = { ...portal, detail: async (...a) => { n += 1; if (n === 9) throw new TabGone(); return portal.detail(...a); } };
    const store = memoryStore();
    const engine = createEngine({ store, transport: flaky, pacing, sleep: async () => {}, random: () => 0 });
    const run = await engine.start({ tabId: 1, flowId: null, fields: {}, shown: [], loggedIn: true, size: 100, lookup: { cfg: config(true), ids: ['901'] } });
    expect(await settled(store, run.id)).toMatchObject({ status: 'paused', pauseKind: 'tab' });
    await engine.resume(run.id, 2);
    expect((await settled(store, run.id)).status).toBe('finished');
    const rows = (await store.allRows(run.id)).filter((r) => r.kind === 'package').map((r) => [r.key, r.lk]);
    expect(rows).toEqual(whole.all.filter((r) => r.kind === 'package').map((r) => [r.key, r.lk]));
    expect(portal.calls).toEqual(whole.transport.calls);
  });
});

describe('the estimate', () => {
  it('is given per 10 packages, since the packages are known only once the APPs are read', () => {
    const time = estimateLookupApp({ pacing: profile.pageStates.pacing, cfg: config(true, ['contract', 'experience']) });
    expect(time.text).toMatch(/minute/);
    expect(time.level).toBe('ok');
  });
});
