// @ts-nocheck: a live study script; it sends the extension's own requests and only counts what comes back.
/* global chrome */
// M15-T02 and M15-T03: does Lookup by ID work on the live portal, and which route leads from an APP package to its tender?
// Runs on the owner's own logged-in e-GP tab in the debug Chrome (any portal page), through the extension's agent, so it
// tests the very requests PDMS will make. No new portal tab is opened (insight 64). One request at a time, at PDMS's pace.
//   npm run chrome            (the owner logs in there; Claude never logs in)
//   TENDERS="id id id" APPS="appId:tenderId appId:tenderId" node tools/recon/live-lookup.js
// Prints outcomes, counts, matches and timings. Officials' names are not printed. The full answers go to the
// git-ignored recon/raw/lookup/. Stops at once on a block, a CAPTCHA or a lost session. Log each run in docs/recon/self-run-log.md.
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const root = process.cwd();
const { chromium } = await import(pathToFileURL(path.join(root, 'node_modules/@playwright/test/index.mjs')).href);
const { buildRequest } = await import(pathToFileURL(path.join(root, 'src/content/page-filters.js')).href);
const profile = JSON.parse(readFileSync(path.join(root, 'profiles/eprocure.gov.bd.json'), 'utf8'));
const TENDERS = (process.env.TENDERS ?? '').split(/[\s,]+/).filter(Boolean);
const APPS = (process.env.APPS ?? '').split(/[\s,]+/).filter(Boolean).map((p) => p.split(':'));
const PACE = profile.pageStates.pacing.paceMs;
const JITTER = profile.pageStates.pacing.jitterMs;
const MAX_REQUESTS = Number(process.env.MAX ?? 80);
// Which routes to try for an APP: b, c, a2, a3, a, d (default all).
const ROUTES = (process.env.ROUTES ?? 'b,c,a2,a3,a,d').split(',');
const PWD = JSON.parse(readFileSync(path.join(root, 'profiles/pwd-offices.json'), 'utf8'));
const DEPT = process.env.DEPT ?? '21';

const browser = await chromium.connectOverCDP('http://127.0.0.1:9222').catch(() => {
  console.error('No debug Chrome on port 9222. Run `npm run chrome`, log in there, then run this again.');
  process.exit(1);
});
const context = browser.contexts()[0];
const host = profile.site.host;
const portalPage = context.pages().find((p) => p.url().includes(host));
if (!portalPage) throw new Error('No e-GP tab open in the debug Chrome: log in there, then run this again.');

const prefs = JSON.parse(readFileSync(path.join(root, '.chrome-debug-profile', 'Default', 'Secure Preferences'), 'utf8'));
const extId = Object.entries(prefs.extensions?.settings ?? {}).find(([, v]) => (v.path ?? '').toLowerCase() === path.join(root, 'dist').toLowerCase())?.[0];
if (!extId) throw new Error('The extension is not loaded in the debug Chrome: load dist/ there once (chrome://extensions, Load unpacked).');
const opener = await context.newPage();
await opener.goto(`chrome-extension://${extId}/panel/index.html`);
const tabId = await opener.evaluate(async (h) => (await chrome.tabs.query({})).find((t) => t.url?.includes(h))?.id, host);

const outDir = path.join(root, 'recon', 'raw', 'lookup');
mkdirSync(outDir, { recursive: true });
const record = { startedAt: new Date().toISOString(), steps: [] };
let requests = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class Stop extends Error {}

/** One message to the agent on the owner's tab, at PDMS's pace. Stops on a block, a lost session or too many requests. */
async function ask(label, message) {
  if (requests >= MAX_REQUESTS) throw new Stop(`request cap of ${MAX_REQUESTS} reached`);
  if (requests) await sleep(PACE + Math.random() * JITTER);
  requests += 1;
  const started = Date.now();
  const reply = await opener.evaluate(async ({ tabId, message }) => {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['content/agent.js'] });
    return chrome.tabs.sendMessage(tabId, message);
  }, { tabId, message: { ...message, profile } });
  const ms = Date.now() - started;
  record.steps.push({ label, ms, reply });
  if (reply?.error && /BLOCKED/.test(reply.error)) throw new Stop(`block or CAPTCHA at "${label}": stopped, not retried`);
  if (reply?.outcome === 'LOGIN_WALL' || reply?.outcome === 'ACCOUNT_PROMPT' || reply?.outcome === 'RATE_LIMITED') throw new Stop(`${reply.outcome} at "${label}"`);
  if (reply?.network) throw new Stop(`network at "${label}": ${reply.network}`);
  return { reply: reply ?? {}, ms };
}

const empty = { querySelector: () => null, querySelectorAll: () => [] };
/** A search with only the given fields filled in: the profile's blanks for the rest, as a fresh filter page sends. */
const fieldsFor = (flowId, given) => ({ ...buildRequest(empty, profile.flows[flowId]).fields, ...given });
const list = (label, flowId, given) => ask(label, { type: 'agent/list', flow: profile.flows[flowId], fields: fieldsFor(flowId, given), page: 1, size: 100 });
const detail = (label, flowId, open) => ask(label, { type: 'agent/detail', flow: profile.flows[flowId], open });
const digits = (v) => String(v ?? '').replace(/\D/g, '');
const norm = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
const has = (v) => (v ? 'yes' : 'no');
const line = (label, r, ms, extra = '') => console.log(`  ${label.padEnd(34)} ${String(r.outcome ?? r.error ?? '?').padEnd(9)} ${String(ms).padStart(6)} ms ${extra}`);

async function session() {
  const { reply } = await ask('session', { type: 'agent/session' });
  return reply.loggedIn;
}

/** M15-T02: one tender through every stage. Returns what later steps need. */
async function traceTender(tenderId) {
  console.log(`\nTender ${tenderId}`);
  const out = { tenderId };
  let { reply: r, ms } = await list('Flow 2 search, Tender ID only', 'tender_info', { tenderId });
  const row = r.rows?.find((x) => digits(x.values.tender_id) === tenderId);
  line('Flow 2 search, Tender ID only', r, ms, `rows ${r.rows?.length ?? 0}, pages ${r.totalPages ?? '-'}, this ID ${has(row)}, status "${row?.values.status ?? ''}"`);
  ({ reply: r, ms } = await detail('notice', 'tender_info', row?.open ?? { id: tenderId, h: 't' }));
  const v = r.values ?? {};
  out.appId = digits(v.app_id);
  out.package = v.package ?? '';
  out.reference = v.reference_no ?? v.invitation_reference ?? '';
  out.title = row?.values.title ?? '';
  line(`notice${row ? '' : ' (opened direct)'}`, r, ms, `fields ${Object.keys(v).length}, unknown labels ${r.unknown?.length ?? 0}, App ID ${has(out.appId)}, Package ${has(out.package)}, status ${has(v.status_detail)}, re-tendered ID ${has(v.retendered_id)}`);
  if (out.appId) {
    ({ reply: r, ms } = await list('Flow 3 search, App ID, year blank', 'app_info', { appId: out.appId }));
    const rows = [...(r.rows ?? [])];
    // A large APP runs to several pages: read them all (at most 5 here), as PDMS will.
    for (let page = 2; page <= Math.min(r.totalPages ?? 1, 5); page += 1) {
      const more = await ask(`Flow 3 search, page ${page}`, { type: 'agent/list', flow: profile.flows.app_info, fields: fieldsFor('app_info', { appId: out.appId }), page, size: 100 });
      rows.push(...(more.reply.rows ?? []));
    }
    const pk = norm(out.package);
    const exact = rows.filter((x) => pk && norm(x.values.package_no) && pk.startsWith(norm(x.values.package_no)));
    const inside = rows.filter((x) => pk && norm(x.values.package_no) && pk.includes(norm(x.values.package_no)));
    line('Flow 3 search, App ID, year blank', r, ms, `packages ${rows.length}, pages ${r.totalPages ?? '-'}, notice's Package starts with a Package No. ${exact.length}, contains ${inside.length}`);
    out.appRows = rows;
    out.packageRow = exact.length === 1 ? exact[0] : inside.length === 1 ? inside[0] : null;
    if (out.packageRow) {
      ({ reply: r, ms } = await detail('package page', 'app_info', out.packageRow.open));
      line('package page', r, ms, `fields ${Object.keys(r.values ?? {}).length}, Package No. equals the row's ${has(norm(r.values?.package_no_detail) === norm(out.packageRow.values.package_no))}`);
    }
  }
  ({ reply: r, ms } = await list('Flow 4 search, Tender ID only', 'contract_info', { tenderId }));
  const contracts = (r.rows ?? []).filter((x) => digits(x.values.tender_id) === tenderId);
  line('Flow 4 search, Tender ID only', r, ms, `rows ${r.rows?.length ?? 0}, this ID ${contracts.length}`);
  for (const c of contracts.slice(0, 3)) {
    ({ reply: r, ms } = await detail('contract page', 'contract_info', c.open));
    line('contract page', r, ms, `fields ${Object.keys(r.values ?? {}).length}, Tender ID matches ${has(digits(r.values?.tender_id_detail) === tenderId)}, Package No. ${has(r.values?.package_no)}`);
  }
  ({ reply: r, ms } = await list('Flow 5 search, Tender ID only', 'experience_info', { tenderId }));
  const records = (r.rows ?? []).filter((x) => digits(x.values.tender_id).startsWith(tenderId));
  line('Flow 5 search, Tender ID only', r, ms, `rows ${r.rows?.length ?? 0}, this ID ${records.length}`);
  for (const e of records.slice(0, 3)) {
    ({ reply: r, ms } = await detail('experience record', 'experience_info', e.open));
    line('experience record', r, ms, `fields ${Object.keys(r.values ?? {}).length}, Tender ID matches ${has(digits(r.values?.tender_id_detail) === tenderId)}`);
  }
  return out;
}

/** M15-T03: from an APP's package to its tender, by each cheap route; the known tender tells us which answer is right. */
async function routes(appId, tenderId) {
  console.log(`\nAPP ${appId} (its tender, known: ${tenderId})`);
  const t = await traceTender(tenderId);
  console.log(`  notice's App ID equals the APP given: ${has(t.appId === appId)}`);
  const pkgNo = t.packageRow?.values.package_no;
  if (!pkgNo) {
    console.log('  ROUTES SKIPPED: the package was not matched, so there is no Package No. to search with');
    return;
  }
  console.log(`  reference holds the Package No.: ${has(norm(t.reference).includes(norm(pkgNo)))}`);
  let r;
  let ms;
  if (ROUTES.includes('b')) {
  ({ reply: r, ms } = await list('route b: Flow 4 Keyword = Package No.', 'contract_info', { keyword: pkgNo }));
  line('route b: Flow 4 Keyword = Package No.', r, ms, `rows ${r.rows?.length ?? 0}, the tender among them ${has(r.rows?.some((x) => digits(x.values.tender_id) === tenderId))}`);
  }
  if (ROUTES.includes('c')) {
  ({ reply: r, ms } = await list('route c: Flow 2 Reference No. = Package No.', 'tender_info', { refNo: pkgNo }));
  line('route c: Flow 2 Reference No. = Package No.', r, ms, `rows ${r.rows?.length ?? 0}, the tender among them ${has(r.rows?.some((x) => digits(x.values.tender_id) === tenderId))}`);
  }
  if (ROUTES.includes('d')) await routeD(t, tenderId);
  if (ROUTES.includes('a2')) {
  // Route a2: the request the quick search's result page itself sends (funName AllTenders, keyword, homeWSearch), read as a Flow 2 list.
  ({ reply: r, ms } = await ask('route a2: quick search request', { type: 'agent/list', flow: profile.flows.tender_info, fields: { keyword: pkgNo, homeWSearch: 'homeWSearch', approve: 'true' }, page: 1, size: 100 }));
  line('route a2: quick search request', r, ms, `rows ${r.rows?.length ?? 0}, pages ${r.totalPages ?? '-'}, the tender among them ${has(r.rows?.some((x) => digits(x.values.tender_id) === tenderId))}`);
  }
  // Route a3: the quick search request by the work's name from the APP package (the cheap form of D61's name match).
  const desc = t.packageRow.values.package_description ?? '';
  console.log(`  tender title equals package description: ${has(norm(t.title) === norm(desc))}, title contains it: ${has(desc && norm(t.title).includes(norm(desc)))}, description contains title: ${has(t.title && norm(desc).includes(norm(t.title)))}`);
  if (desc && ROUTES.includes('a3')) {
    ({ reply: r, ms } = await ask('route a3: quick search by work name', { type: 'agent/list', flow: profile.flows.tender_info, fields: { keyword: desc, homeWSearch: 'homeWSearch', approve: 'true' }, page: 1, size: 100 }));
    line('route a3: quick search by work name', r, ms, `rows ${r.rows?.length ?? 0}, pages ${r.totalPages ?? '-'}, the tender among them ${has(r.rows?.some((x) => digits(x.values.tender_id) === tenderId))}`);
  }
  if (process.env.SKIP_PAGE || !ROUTES.includes('a')) return;
  // Route a, the header quick search: the page it posts to, read for the known Tender ID and for its own list request.
  if (requests >= MAX_REQUESTS) throw new Stop(`request cap of ${MAX_REQUESTS} reached`);
  await sleep(PACE + Math.random() * JITTER);
  requests += 1;
  const started = Date.now();
  const quick = await portalPage.evaluate(async (kw) => {
    const res = await fetch('/resources/common/StdTenderSearch.jsp?h=t', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ keyword: kw }).toString() });
    const text = await res.text();
    const calls = [...new Set([...text.matchAll(/["'](\/?[\w/]*Servlet)[^"']*["']/g)].map((m) => m[1]))];
    const keywordParams = [...new Set([...text.matchAll(/\b(\w*[kK]eyword\w*)\s*[:=]/g)].map((m) => m[1]))];
    return { status: res.status, url: res.url, length: text.length, calls, keywordParams, text };
  }, pkgNo);
  record.steps.push({ label: 'route a: quick search page', ms: Date.now() - started, quick: { ...quick, text: undefined } });
  writeFileSync(path.join(outDir, `quick-${appId}.html`), quick.text);
  console.log(`  ${'route a: quick search page'.padEnd(34)} ${String(quick.status).padEnd(9)} ${String(Date.now() - started).padStart(6)} ms holds the Tender ID ${has(quick.text.includes(tenderId))}, servlets ${quick.calls.join(' ') || '-'}, keyword fields ${quick.keywordParams.join(' ') || '-'}`);
}

/** Route d, the owner's (D61): Flow 2 by the package's office and a publishing window around its expected advertisement date; the work's name must equal the tender's title. */
async function routeD(t, tenderId) {
  const row = t.packageRow.values;
  const office = Object.entries(PWD.egpOffices).find(([, name]) => norm(name) === norm(row.procuring_entity))?.[0];
  const pkg = record.steps.findLast((x) => x.label === 'package page')?.reply?.values ?? {};
  const expected = new Date(Date.parse(pkg.expected_advertisement ?? ''));
  if (!office || Number.isNaN(expected.getTime())) {
    console.log(`  route d SKIPPED: office found ${has(office)}, expected advertisement date read ${has(!Number.isNaN(expected.getTime()))}`);
    return;
  }
  const day = 86400000;
  const fmt = (d) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  const from = new Date(expected.getTime() - 120 * day);
  const to = new Date(Math.min(Date.now(), expected.getTime() + 120 * day));
  const fields = { departmentId: DEPT, office, pubDtFrm: fmt(from), pubDtTo: fmt(to) };
  let { reply: r, ms } = await list('route d: Flow 2 office + window', 'tender_info', fields);
  const rows = [...(r.rows ?? [])];
  let pages = 1;
  for (let page = 2; page <= Math.min(r.totalPages ?? 1, 5); page += 1) {
    const more = await ask(`route d page ${page}`, { type: 'agent/list', flow: profile.flows.tender_info, fields: fieldsFor('tender_info', fields), page, size: 100 });
    rows.push(...(more.reply.rows ?? []));
    pages += 1;
  }
  const same = rows.filter((x) => norm(x.values.title) === norm(row.package_description));
  line('route d: Flow 2 office + window', r, ms, `window +-120 days, rows ${rows.length} in ${pages} page(s) of ${r.totalPages ?? '-'}, same title ${same.length}, the tender among those ${has(same.some((x) => digits(x.values.tender_id) === tenderId))}`);
}

let stopReason = null;
try {
  console.log(`logged in before: ${await session()}`);
  for (const id of TENDERS) await traceTender(id);
  for (const [appId, tenderId] of APPS) await routes(appId, tenderId);
  console.log(`\nlogged in after: ${await session()}`);
} catch (err) {
  stopReason = err instanceof Stop ? err.message : `script fault: ${err?.message ?? err}`;
}
record.requests = requests;
record.stopReason = stopReason;
const file = path.join(outDir, `study-${record.startedAt.replace(/[:.]/g, '-')}.json`);
writeFileSync(file, JSON.stringify(record, null, 1));
await opener.close();
await browser.close().catch(() => {});
console.log(`\n${stopReason ? `STOPPED: ${stopReason}` : 'FINISHED'}. ${requests} requests. Saved ${path.relative(root, file)}`);
