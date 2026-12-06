// M1-T08: a fake e-GP portal for building and testing. Replays the cleaned pages in tests/fixtures/, with sizes and faults on demand.
// Never touches the real portal. Filters other than an ID search aren't simulated: results depend on page, size and the faults set.
//   node tests/mock-server/server.js [--port 8099]

import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Window } from 'happy-dom';
import { parseDetail, parseList } from '../../src/shared/page-parse.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const fixtures = path.join(root, 'tests', 'fixtures');
const read = (name) => readFileSync(path.join(fixtures, `${name}.html`), 'utf8');
const profile = JSON.parse(readFileSync(path.join(root, 'profiles', 'eprocure.gov.bd.json'), 'utf8'));
const manifest = JSON.parse(readFileSync(path.join(fixtures, 'manifest.json'), 'utf8'));

const SESSION_ENDED_PAGE = '<!doctype html><html><head><title>Session Timed Out</title></head><body><p>Your session has timed out.</p></body></html>';
const BLOCK_PAGE = '<!doctype html><html><head><title>Verification</title></head><body><p>Please complete the captcha to continue.</p></body></html>';

// How each list's rows carry their IDs, and which request field opens a detail page.
const FLOWS = {
  tender_info: { prefix: 'flow2', idField: 'id', searchField: 'tenderId', rowIds: [/name="id" value="(\d+)"/] },
  app_info: { prefix: 'flow3', idField: 'pkgId', searchField: 'appId', rowIds: [/pkgId=(\d+)/, /appId=(\d+)/] },
  contract_info: { prefix: 'flow4', idField: 'pkgLotId', searchField: 'tenderId', rowIds: [/pkgLotId=(\d+)/, /tenderid=(\d+)/] },
  experience_info: { prefix: 'flow5', idField: 'Id', searchField: 'tenderId', rowIds: [/[?&;]Id=(\d+)/] },
};

function loadRows(prefix) {
  const window = new Window();
  window.document.write(`<table id="f"><tbody>${read(`${prefix}/list`)}</tbody></table>`);
  const direct = [...window.document.querySelectorAll('#f > tbody > tr')];
  const header = direct.find((r) => r.querySelector(':scope > th'))?.outerHTML ?? '';
  const rows = direct.filter((r) => r.querySelector(':scope > td')).map((r) => r.outerHTML);
  window.close();
  return { header, rows };
}

/** Clones the real rows to the size asked for, giving each its own IDs. */
function buildRows(flowId, wanted) {
  const { prefix, rowIds } = FLOWS[flowId];
  const { header, rows } = loadRows(prefix);
  const out = [];
  for (let i = 0; i < wanted; i++) {
    let row = rows[i % rows.length];
    const newId = String(5000000 + i);
    const ids = rowIds.map((re) => (row.match(re) || [])[1]).filter(Boolean);
    for (const id of new Set(ids)) row = row.split(id).join(newId);
    out.push({ id: newId, html: row });
  }
  return { header, rows: out };
}

/**
 * M15: tenders whose IDs link across the four lists, as on the portal: the notice names its APP and Package No., the
 * APP lists the package (after a look-alike), and Flows 4 and 5 list the tender's contracts and records by Tender ID.
 * Built from the saved rows and pages, with their own IDs swapped for these.
 */
export const LOOKUP_WORLD = [
  { tender: '7100001', app: '8100001', pkg: 'LK/2026/001', contracts: 0, records: 0, status: 'Live' },
  { tender: '7100002', app: '8100002', pkg: 'LK/2026/002', contracts: 1, records: 0, status: 'Contract Awarded' },
  { tender: '7100003', app: '8100003', pkg: 'LK/2026/003', contracts: 1, records: 1, status: 'Contract Awarded' },
  { tender: '7100004', app: '8100004', pkg: 'LK/2026/004', contracts: 2, records: 0, status: 'Contract Awarded' },
  { tender: '7100005', app: '8100005', pkg: 'LK/2026/005', contracts: 0, records: 0, refused: true, status: 'Being processed' },
  { tender: '7100008', app: '8100008', pkg: 'LK/2026/008', contracts: 1, records: 0, ltm: true, status: 'Contract Awarded' },
];

/**
 * M15 L2: one APP whose packages are found by an eTender search on their facts, as on the portal (insight 112): a tender
 * per package, named on its notice by App ID and Package No.; an LTM one hidden logged out; a package not yet tendered;
 * and another APP's tender with a near title, which must not be taken.
 */
export const APP_WORLD = {
  app: '8200001',
  packages: [
    { pkgId: '9200001', no: 'AP/2026/001', title: 'Mock Road One', method: 'OTM', tender: '7200001', status: 'Contract Awarded', contracts: 1 },
    { pkgId: '9200002', no: 'AP/2026/002', title: 'Mock Bridge Two', method: 'LTM', tender: '7200002', status: 'Live', ltm: true },
    { pkgId: '9200003', no: 'AP/2026/003', title: 'Mock Nothing Three', method: 'OTM', tender: null },
  ],
  decoy: { tender: '7200009', app: '8200099', no: 'XX/2026/009', title: 'Mock Road Other', method: 'OTM', status: 'Live' },
};

/**
 * D89: one project across years, as on the portal: each year's project list numbers it anew (insight 106), and only
 * 2024-2025 holds its APP (the APP world's). 2027-2028's list hasn't the project at all; another project is a decoy.
 */
export const PROJECT_WORLD = {
  name: 'Mock Project Alpha',
  numbers: { '2024-2025': '5101', '2025-2026': '5102', '2026-2027': '5103' },
  appYear: '2024-2025',
  decoy: { name: 'Mock Project Alphabet', number: '5199' },
  // A project whose APPs start in a later year: only that year's list and after hold it (the owner's 151-Bed project).
  late: { name: 'Mock Project Late Start', from: '2026-2027', number: '5400' },
  // D90: a project in no project list at all, found only by the Project Name its packages show in the APP search.
  unlisted: 'Upgrading of Mock Upazila Health Complexes to 151-Bed by the Public Works Department',
};

const swap = (html, pairs) => pairs.reduce((out, [from, to]) => (from ? out.split(from).join(to) : out), html);

function lookupWorld() {
  const template = (flowId) => {
    const { header, rows } = loadRows(FLOWS[flowId].prefix);
    const window = new Window();
    window.document.write(`<table id="${profile.flows[flowId].list.tableId}"><tbody>${rows[0]}</tbody></table>`);
    const parsed = parseList(window.document, profile.flows[flowId]).rows[0];
    window.close();
    return { header, html: rows[0], values: parsed.values, open: parsed.open };
  };
  const t2 = template('tender_info');
  const t3 = template('app_info');
  const t4 = template('contract_info');
  const t5 = template('experience_info');
  const noticeHtml = read('flow2/notice-works');
  const window = new Window();
  window.document.write(noticeHtml);
  const notice = parseDetail(window.document, profile.flows.tender_info).values;
  window.close();
  const noticePkg = notice.package.split(' ')[0];
  const methodCode = Object.fromEntries(Object.entries(profile.lookup.appMode.facts.find((f) => f.requestField === 'procMethod').values));
  const tenderOf = (t, app, no) => ({
    ...t,
    app,
    no,
    code: methodCode[t.method],
    row: swap(t2.html, [[t2.values.tender_id, t.tender], [t2.values.title, t.title], [t2.values.status, t.status], [t2.values.procurement_method, t.method]]),
    notice: swap(noticeHtml, [[notice.app_id, app], [noticePkg, no], [notice.tender_id_detail, t.tender]]),
    contractRows: Array.from({ length: t.contracts ?? 0 }, (_, i) => swap(t4.html, [[t4.values.tender_id, t.tender], [t4.values.contract_id, `95${t.tender.slice(-4)}${i}`]])),
    contractIds: Array.from({ length: t.contracts ?? 0 }, (_, i) => `95${t.tender.slice(-4)}${i}`),
  });
  const appWorld = {
    app: APP_WORLD.app,
    pkgIds: APP_WORLD.packages.map((p) => p.pkgId),
    // D87: the organisation is a must; PWD's ID is known without asking the department list.
    appRows: APP_WORLD.packages.map((p) => swap(t3.html, [[t3.values.organization, 'Public Works Department (PWD)'], [t3.values.app_id, APP_WORLD.app], [t3.values.package_id, p.pkgId], [t3.values.package_no, p.no], [t3.values.package_description, p.title], [t3.values.procurement_method, p.method]])),
    // D90: the same packages, under the project no list has.
    namedRows: APP_WORLD.packages.map((p) => swap(t3.html, [[t3.values.organization, 'Public Works Department (PWD)'], [t3.values.app_id, APP_WORLD.app], [t3.values.package_id, p.pkgId], [t3.values.package_no, p.no], [t3.values.package_description, p.title], [t3.values.procurement_method, p.method], [t3.values.project_name, PROJECT_WORLD.unlisted]])),
    tenders: [...APP_WORLD.packages.filter((p) => p.tender).map((p) => tenderOf(p, APP_WORLD.app, p.no)), tenderOf(APP_WORLD.decoy, APP_WORLD.decoy.app, APP_WORLD.decoy.no)],
  };
  const ids = (w, i) => ({ pkg: `91${w.tender.slice(-4)}`, decoy: `92${w.tender.slice(-4)}`, contract: `93${w.tender.slice(-4)}${i}`, record: `94${w.tender.slice(-4)}${i}` });
  return LOOKUP_WORLD.map((w) => {
    const id = ids(w, 0);
    return {
      ...w,
      ids: id,
      // The template's Status (shown once in the row) becomes this tender's (D85).
      tenderRow: swap(t2.html, [[t2.values.tender_id, w.tender], [t2.values.status, w.status]]),
      notice: swap(noticeHtml, [[notice.app_id, w.app], [noticePkg, w.pkg], [notice.tender_id_detail, w.tender]]),
      appRows: [
        swap(t3.html, [[t3.values.app_id, w.app], [t3.values.package_id, id.decoy], [t3.values.package_no, `${w.pkg.slice(0, -1)}`]]),
        swap(t3.html, [[t3.values.app_id, w.app], [t3.values.package_id, id.pkg], [t3.values.package_no, w.pkg]]),
      ],
      contractRows: Array.from({ length: w.contracts }, (_, i) => swap(t4.html, [[t4.values.tender_id, w.tender], [t4.values.contract_id, ids(w, i).contract]])),
      recordRows: Array.from({ length: w.records }, (_, i) => t5.html.split(t5.open.Id).join(ids(w, i).record).replace(t5.values.tender_id, w.tender)),
      contractIds: Array.from({ length: w.contracts }, (_, i) => ids(w, i).contract),
      recordIds: Array.from({ length: w.records }, (_, i) => ids(w, i).record),
    };
  }).concat([{ appWorld, headers: { tender_info: t2.header, app_info: t3.header, contract_info: t4.header, experience_info: t5.header } }]);
}

function layoutsOf(flowId) {
  return Object.entries(manifest).filter(([, m]) => m.flow === flowId && m.kind === 'detail').map(([name]) => name);
}

const htmlOf = (res, status, body, headers = {}) => {
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', ...headers });
  res.end(body);
};

/**
 * @param {{ rows?: Record<string, number>, loggedIn?: boolean, latencyMs?: number }} [options]
 */
export function createMockPortal({ rows = {}, loggedIn = false, latencyMs = 0 } = {}) {
  const data = Object.fromEntries(Object.keys(FLOWS).map((id) => [id, buildRows(id, rows[id] ?? 250)]));
  const state = { loggedIn, latencyMs, requests: [], reports: [], faults: {} };
  const worldAll = lookupWorld();
  const world = worldAll.slice(0, -1);
  const worldHeaders = worldAll.at(-1).headers;
  const appWorld = worldAll.at(-1).appWorld;
  const pageRoutes = new Map(Object.entries(profile.flows).map(([id, f]) => [new URL(f.page.url, 'http://x').pathname, id]));
  const listRoutes = new Map(Object.keys(FLOWS).map((id) => [profile.flows[id].list.request.url, id]));
  const detailRoutes = new Map(Object.keys(FLOWS).map((id) => [profile.flows[id].detail.open.url, id]));

  /** Each row belongs to one office, in turn from PWD's office list, so an office search finds only its own (as the portal does). */
  const officeIds = (() => {
    const w = new Window();
    w.document.write(read('shared/office-combo'));
    const ids = [...w.document.querySelectorAll('option')].map((o) => o.value.trim()).filter(Boolean);
    w.close();
    return ids;
  })();
  const officeOf = (index) => officeIds[index % officeIds.length];
  /** The real server leaves Total and percentage cells for the page's script to fill (live, 2026-11-10). */
  const rawReport = (html) => html
    .replace(/(<t[hd][^>]*id="(?:t\d)?total\d+"[^>]*>)[^<]*(<\/t[hd]>)/g, '$1$2')
    .replace(/(<label[^>]*id="t\dlab\d+_\d+"[^>]*>)[^<]*(<\/label>)/g, '$1$2');
  const officeField = (flowId) => profile.flows[flowId].filters.find((f) => f.id === 'procuring_entity')?.requestField;

  const worldPage = (flowId, rows) => (rows.length
    ? worldHeaders[flowId] + rows.join('') + `<input type="hidden" id="totalPages" value="1"><input type="hidden" id="cntTenBrief" value="${rows.length}">`
    : read(`${FLOWS[flowId].prefix}/list-empty`));

  /** M15 L2: the APP world's answers: the APP's packages, a search by method, and its tenders' contracts. */
  function appWorldList(flowId, form, value) {
    const shown = appWorld.tenders.filter((t) => !(t.ltm && !state.loggedIn));
    // M15-T16: with appWorldSearch on, an APP page search (no APP ID), as for a project, lists the APP world's packages.
    if (flowId === 'app_info') {
      // D89: an APP search by project: the project's own number for that year finds the APP world's packages in its APP's year.
      const project = (form.get(profile.lookup.projectMode.fields.project) ?? '').trim();
      const year = (form.get(profile.lookup.projectMode.fields.year) ?? '').trim();
      if (Object.values(PROJECT_WORLD.numbers).includes(project) || project === PROJECT_WORLD.decoy.number) {
        return worldPage(flowId, project === PROJECT_WORLD.numbers[PROJECT_WORLD.appYear] && year === PROJECT_WORLD.appYear ? appWorld.appRows : []);
      }
      // D90: an organisation's whole year, with no project: other projects' packages, and in its year the unlisted project's.
      if (state.projectNameSearch && !project && !value && year) {
        const others = data.app_info.rows.slice(0, 4).map((r) => r.html);
        return worldPage(flowId, year === PROJECT_WORLD.appYear ? [...others.slice(0, 2), ...appWorld.namedRows, ...others.slice(2)] : others);
      }
    }
    if (flowId === 'app_info') return value === appWorld.app || (!value && state.appWorldSearch) ? worldPage(flowId, appWorld.appRows) : null;
    if (flowId === 'tender_info' && !value) {
      // Only the method is simulated of the search's facts; enough to tell the packages apart.
      // Only a search for one method (not 0, all) with a date window is a package's; a Flow 2 run's own get the ordinary rows.
      const method = (form.get('procMethod') ?? '').trim();
      const dated = (form.get(profile.lookup.appMode.dates.from) ?? '').trim();
      return method && method !== '0' && dated ? worldPage(flowId, shown.filter((t) => t.code === method).map((t) => t.row)) : null;
    }
    const t = appWorld.tenders.find((x) => x.tender === value);
    if (!t) return null;
    if (flowId === 'tender_info') return worldPage(flowId, shown.includes(t) ? [t.row] : []);
    return worldPage(flowId, flowId === 'contract_info' ? t.contractRows : []);
  }

  /** M15: an ID search for a tender of the lookup world; null for any other search. */
  function worldList(flowId, form) {
    const value = (form.get(FLOWS[flowId].searchField) ?? '').trim();
    const fromApp = appWorldList(flowId, form, value);
    if (fromApp !== null) return fromApp;
    // M15-T15: with traceSearch on, a page's own search (no ID) lists the lookup world's rows, as a user's search would:
    // its tenders (an LTM one hidden logged out), every contract (7100004 has two), every experience record.
    if (!value && state.traceSearch && flowId !== 'app_info') {
      return worldPage(flowId, {
        tender_info: world.filter((w) => !(w.ltm && !state.loggedIn)).map((w) => w.tenderRow),
        contract_info: world.flatMap((w) => w.contractRows),
        experience_info: world.flatMap((w) => w.recordRows),
      }[flowId]);
    }
    if (!value) return null;
    const w = world.find((x) => (flowId === 'app_info' ? x.app : x.tender) === value);
    if (!w) return null;
    const rows = { tender_info: w.ltm && !state.loggedIn ? [] : [w.tenderRow], app_info: w.appRows, contract_info: w.contractRows, experience_info: w.recordRows }[flowId];
    if (!rows.length) return read(`${FLOWS[flowId].prefix}/list-empty`);
    return worldHeaders[flowId] + rows.join('') + `<input type="hidden" id="totalPages" value="1"><input type="hidden" id="cntTenBrief" value="${rows.length}">`;
  }

  /** M15: a detail page of the lookup world; null for any other. */
  function worldDetail(flowId, id) {
    const t = appWorld.tenders.find((x) => x.tender === id);
    if (flowId === 'tender_info' && t) return t.ltm && !state.loggedIn ? read('flow2/notice-refused') : t.notice;
    if (flowId === 'app_info' && appWorld.pkgIds.includes(id)) return read('flow3/package-works');
    if (flowId === 'contract_info' && appWorld.tenders.some((x) => x.contractIds.includes(id))) return read('flow4/contract-new');
    if (flowId === 'tender_info') {
      const w = world.find((x) => x.tender === id);
      if (!w) return null;
      return w.refused || (w.ltm && !state.loggedIn) ? read('flow2/notice-refused') : w.notice;
    }
    if (flowId === 'app_info' && world.some((x) => x.ids.pkg === id || x.ids.decoy === id)) return read('flow3/package-works');
    if (flowId === 'contract_info' && world.some((x) => x.contractIds.includes(id))) return read('flow4/contract-new');
    if (flowId === 'experience_info' && world.some((x) => x.recordIds.includes(id))) return read('flow5/experience-plain');
    return null;
  }

  function listAnswer(flowId, form) {
    const fromWorld = worldList(flowId, form);
    if (fromWorld !== null) return fromWorld;
    const { prefix, searchField } = FLOWS[flowId];
    const { header, rows: all } = data[flowId];
    const search = form.get(searchField);
    const office = (form.get(officeField(flowId)) ?? '').trim();
    let matches = search && search.trim() ? all.filter((r) => r.id === search.trim()) : all;
    if (office && office !== '0') matches = matches.filter((r) => officeOf(all.indexOf(r)) === office);
    if (!matches.length) return read(`${prefix}/list-empty`);
    const size = Number(form.get('size')) || 10;
    const page = Number(form.get('pageNo')) || 1;
    let order = matches;
    if (state.faults.unstableOrder && page % 2 === 1 && page * size < matches.length) {
      // Tied rows fall differently on odd pages: one row is seen twice, and its neighbour never (E8).
      order = [...matches];
      [order[page * size - 1], order[page * size]] = [order[page * size], order[page * size - 1]];
    }
    const slice = order.slice((page - 1) * size, page * size);
    const counts = `<input type="hidden" id="totalPages" value="${Math.ceil(matches.length / size)}"><input type="hidden" id="cntTenBrief" value="${slice.length}">`;
    return header + slice.map((r) => r.html).join('') + counts;
  }

  function detailAnswer(flowId, id) {
    const fromWorld = worldDetail(flowId, id);
    if (fromWorld !== null) return fromWorld;
    const layouts = layoutsOf(flowId);
    const index = data[flowId].rows.findIndex((r) => r.id === id);
    return read(layouts[(index < 0 ? 0 : index) % layouts.length]);
  }

  function respond(req, res, body) {
    const url = new URL(req.url, 'http://mock');
    const form = new URLSearchParams(body);
    const faults = state.faults;
    state.requests.push({ method: req.method, path: url.pathname, at: Date.now(), fields: Object.fromEntries(form) });

    if (faults.drop) return req.socket.destroy();
    if (faults.blockAfter !== undefined && state.requests.length > faults.blockAfter) return htmlOf(res, 200, BLOCK_PAGE);
    if (faults.block) return htmlOf(res, 200, BLOCK_PAGE);
    if (faults.failNext?.length) return htmlOf(res, faults.failNext.shift(), `<html><head><title>Error</title></head><body>Error</body></html>`);

    const flowOfPage = pageRoutes.get(url.pathname);
    if (url.pathname === '/resources/common/SessionTimedOut.jsp') return htmlOf(res, 200, SESSION_ENDED_PAGE);
    if (url.pathname === '/UpdateMobileNid.jsp') return htmlOf(res, 200, read('shared/account-prompt'));
    if (url.pathname === '/' || url.pathname === '/Index.jsp') return htmlOf(res, 200, read('shared/home-logged-out'));

    if (flowOfPage === 'procurement_transaction_report') {
      if (faults.sessionEnded) { state.loggedIn = false; return htmlOf(res, 302, '', { Location: '/resources/common/SessionTimedOut.jsp' }); }
      if (!state.loggedIn) return htmlOf(res, 200, read('shared/home-logged-out'));
      if (req.method === 'GET') return htmlOf(res, 200, read('flow1/filter'));
      const project = (form.get('project') ?? '0').trim();
      const office = (form.get('offId') ?? '').trim();
      // A project belongs to one office, as on the portal; office 0 with a project gives that project's figures.
      const owner = project !== '0' && project !== '' ? officeIds[[...project].reduce((a, c) => a + c.charCodeAt(0), 0) % officeIds.length] : null;
      const empty = office === 'empty' || (owner && office !== '0' && office !== owner);
      state.reports.push({ office, project, year: form.get('financialyear') });
      return htmlOf(res, 200, rawReport(read(empty ? 'flow1/report-empty' : 'flow1/report')));
    }
    if (flowOfPage) {
      const prefix = FLOWS[flowOfPage].prefix;
      return htmlOf(res, 200, read(flowOfPage === 'tender_info' && state.loggedIn ? `${prefix}/filter-logged-in` : `${prefix}/filter`));
    }
    const listFlow = listRoutes.get(url.pathname);
    if (listFlow) return htmlOf(res, 200, listAnswer(listFlow, form));
    const detailFlow = detailRoutes.get(url.pathname);
    if (detailFlow) {
      const field = FLOWS[detailFlow].idField;
      return htmlOf(res, 200, detailAnswer(detailFlow, form.get(field) ?? url.searchParams.get(field)));
    }
    if (url.pathname === profile.sharedSources.officeCombo.url && form.get('funName') === 'officeCombo') {
      const window = new Window();
      window.document.write(read('shared/office-combo'));
      const options = window.document.querySelector('select')?.innerHTML ?? '';
      window.close();
      return htmlOf(res, 200, options);
    }
    if (url.pathname === profile.sharedSources.appProjectCombo.url && form.get('funName') === profile.sharedSources.appProjectCombo.fixed.funName) {
      // D89: a year's project list, of every organisation; the project's number differs by year.
      const year = (form.get(profile.lookup.projectMode.yearParam) ?? '').trim();
      const number = PROJECT_WORLD.numbers[year];
      const late = year >= PROJECT_WORLD.late.from ? [[PROJECT_WORLD.late.number, PROJECT_WORLD.late.name]] : [];
      const options = [[' ', '-- Select Project --'], ...(number ? [[number, PROJECT_WORLD.name]] : []), [PROJECT_WORLD.decoy.number, PROJECT_WORLD.decoy.name], ['5300', 'Mock Project Gamma'], ...late];
      return htmlOf(res, 200, options.map(([v, t]) => `<option value="${v}">${t}</option>`).join(''));
    }
    if (url.pathname === profile.sharedSources.departmentTree.url) {
      // The real tree answers one branch at a time, and a branch's children are new items.
      const id = url.searchParams.get('id') ?? '0';
      const tree = id === '0'
        ? readFileSync(path.join(fixtures, 'shared/department-tree.json'), 'utf8')
        : JSON.stringify([{ data: `Under ${id}`, state: 'leaf', attr: { id: `deptid_${id}01`, dname: `Office under ${id}`, dtype: 'Division' } }]);
      return htmlOf(res, 200, tree, { 'Content-Type': 'application/json' });
    }
    if (url.pathname === profile.sharedSources.categoryTree.url) {
      if (url.searchParams.get('action') === 'getChildData') return htmlOf(res, 200, url.searchParams.get('cpvdesc') ?? '');
      return htmlOf(res, 200, readFileSync(path.join(fixtures, 'shared/category-tree.json'), 'utf8'), { 'Content-Type': 'application/json' });
    }
    return htmlOf(res, 404, 'Not found');
  }

  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => setTimeout(() => respond(req, res, body), state.latencyMs));
  });

  return {
    state,
    /** @param {Record<string, any>} faults unstableOrder, block, blockAfter, failNext: [status], drop, sessionEnded */
    setFaults(faults) { state.faults = faults; },
    /** @param {boolean} value */
    setLoggedIn(value) { state.loggedIn = value; },
    /** M15-T16: an APP page search answers with the APP world's packages, as a project's would. @param {boolean} value */
    useAppWorldSearch(value) { state.appWorldSearch = value; },
    /** D90: an APP search by organisation and year answers with the unlisted project's packages among others. @param {boolean} value */
    useProjectNameSearch(value) { state.projectNameSearch = value; },
    /** M15-T15: a Tender, Contract or Experience Info search lists the lookup world's rows. @param {boolean} value */
    useTraceSearch(value) { state.traceSearch = value; },
    /** Row IDs held for a flow, so a test can check for losses. */
    rowIds: (flowId) => data[flowId].rows.map((r) => r.id),
    /** Row IDs that belong to an office. */
    rowIdsOf: (flowId, office) => data[flowId].rows.filter((_, i) => officeOf(i) === office).map((r) => r.id),
    officeIds: () => officeIds,
    /** The office a Flow 1 project belongs to, on this fake portal. */
    ownerOf: (project) => officeIds[[...project].reduce((a, c) => a + c.charCodeAt(0), 0) % officeIds.length],
    /** @param {number} [port] */
    start: (port = 0) => new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(`http://127.0.0.1:${server.address().port}`))),
    stop: () => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); }),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf('--port');
  const portal = createMockPortal({ loggedIn: process.argv.includes('--logged-in') });
  const url = await portal.start(i > 0 ? Number(process.argv[i + 1]) : 8099);
  console.log(`Fake e-GP portal at ${url}`);
}
