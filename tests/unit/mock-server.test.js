// M1-AT2: the fake portal serves every saved page and behaves like the real one, faults included.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Window } from 'happy-dom';
import { createMockPortal } from '../mock-server/server.js';
import { classifyPage, OUTCOME } from '../../src/shared/sentinel.js';
import { parseDetail, parseList } from '../../src/shared/page-parse.js';

const root = path.resolve(import.meta.dirname, '..', '..');
const profile = JSON.parse(readFileSync(path.join(root, 'profiles/eprocure.gov.bd.json'), 'utf8'));
const manifest = JSON.parse(readFileSync(path.join(root, 'tests/fixtures/manifest.json'), 'utf8'));
const portal = createMockPortal({ rows: { tender_info: 250, app_info: 30, contract_info: 30, experience_info: 30 } });
let base;
beforeAll(async () => { base = await portal.start(); });
afterAll(() => portal.stop());

const post = (url, fields) => fetch(base + url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields).toString() });
const docOf = (html, fragment) => { const w = new Window(); w.document.write(fragment ? `<html><head><title></title></head><body><table id="resultTable"><tbody>${html}</tbody></table></body></html>` : html); return w.document; };
const FLOWS = ['tender_info', 'app_info', 'contract_info', 'experience_info'];
const listUrl = (id) => profile.flows[id].list.request.url;

describe('pages', () => {
  it('serves each filter page in its proper state', async () => {
    for (const id of FLOWS) {
      const res = await fetch(base + profile.flows[id].page.url);
      const got = classifyPage({ doc: docOf(await res.text()), profile, flow: profile.flows[id], kind: 'filterPage' });
      expect(got.outcome, id).toBe(OUTCOME.OK);
    }
  }, 30000); // reading five whole pages is slow when the other test files are busy
  it('gives Flow 1 a login wall when logged out, and the report when logged in', async () => {
    const flow = profile.flows.procurement_transaction_report;
    const url = flow.page.url;
    portal.setLoggedIn(false);
    expect(classifyPage({ doc: docOf(await (await fetch(base + url)).text()), profile, flow, kind: 'filterPage' }).outcome).toBe(OUTCOME.LOGIN_WALL);
    portal.setLoggedIn(true);
    expect(classifyPage({ doc: docOf(await (await fetch(base + url)).text()), profile, flow, kind: 'filterPage' }).outcome).toBe(OUTCOME.OK);
    expect(classifyPage({ doc: docOf(await (await post(url, { offId: '1' })).text()), profile, flow, kind: 'report' }).outcome).toBe(OUTCOME.OK);
    expect(classifyPage({ doc: docOf(await (await post(url, { offId: 'empty' })).text()), profile, flow, kind: 'report' }).outcome).toBe(OUTCOME.EMPTY);
    portal.setLoggedIn(false);
  });
  it('shows the logged-in Flow 2 page when logged in', async () => {
    portal.setLoggedIn(true);
    const doc = docOf(await (await fetch(base + profile.flows.tender_info.page.url)).text());
    expect(doc.querySelector(profile.pageStates.logoutLink)).not.toBeNull();
    portal.setLoggedIn(false);
  });
  it('answers the filter lookups', async () => {
    expect(await (await post('/ComboServlet', { departmentId: '21', funName: 'officeCombo' })).text()).toContain('<option');
    expect(await (await fetch(`${base}/getDataForTree?id=0&showPrNd=false`)).text()).toContain('deptid_');
  });
});

describe('lists', () => {
  for (const id of FLOWS) {
    it(`${id}: pages and sizes add up, with the page count in the answer`, async () => {
      const total = portal.rowIds(id).length;
      const doc = docOf(await (await post(listUrl(id), { pageNo: '1', size: '10' })).text(), true);
      expect(doc.querySelector('#totalPages').getAttribute('value')).toBe(String(Math.ceil(total / 10)));
      expect(classifyPage({ doc, profile, flow: profile.flows[id], kind: 'list' }).outcome).toBe(OUTCOME.OK);
    });
    it(`${id}: an ID that doesn't exist comes back empty`, async () => {
      const field = id === 'app_info' ? 'appId' : 'tenderId';
      const doc = docOf(await (await post(listUrl(id), { pageNo: '1', size: '10', [field]: '999999999' })).text(), true);
      expect(classifyPage({ doc, profile, flow: profile.flows[id], kind: 'list' }).outcome).toBe(OUTCOME.EMPTY);
    });
  }
  it('size 100 gives 100 rows and fewer pages', async () => {
    const doc = docOf(await (await post(listUrl('tender_info'), { pageNo: '1', size: '100' })).text(), true);
    expect(doc.querySelector('#totalPages').getAttribute('value')).toBe('3');
    expect(doc.querySelector('#cntTenBrief').getAttribute('value')).toBe('100');
  });
  it('rows keep their own IDs across clones', async () => {
    const html = await (await post(listUrl('tender_info'), { pageNo: '1', size: '100' })).text();
    const ids = [...html.matchAll(/name="id" value="(\d+)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(100);
  });
  it('a sweep with no fault finds every row', async () => {
    const seen = new Set();
    for (let page = 1; page <= 3; page++) {
      const html = await (await post(listUrl('tender_info'), { pageNo: String(page), size: '100' })).text();
      for (const m of html.matchAll(/name="id" value="(\d+)"/g)) seen.add(m[1]);
    }
    expect(seen.size).toBe(250);
  });
  it('with tied timestamps a sweep loses rows, as on the real portal (E8)', async () => {
    portal.setFaults({ unstableOrder: true });
    const seen = new Set();
    let returned = 0;
    for (let page = 1; page <= 3; page++) {
      const html = await (await post(listUrl('tender_info'), { pageNo: String(page), size: '100' })).text();
      for (const m of html.matchAll(/name="id" value="(\d+)"/g)) { seen.add(m[1]); returned++; }
    }
    portal.setFaults({});
    expect(returned).toBe(250);
    expect(seen.size).toBeLessThan(250);
  });
});

describe('detail pages', () => {
  it('serves every layout of every flow', async () => {
    for (const id of FLOWS) {
      const layouts = new Set();
      const flow = profile.flows[id];
      const want = Object.values(manifest).filter((m) => m.flow === id && m.kind === 'detail').length;
      const ids = portal.rowIds(id).slice(0, want);
      for (const rowId of ids) {
        const res = id === 'tender_info'
          ? await post(flow.detail.open.url, { id: rowId, h: 't' })
          : await fetch(`${base}${flow.detail.open.url}?${id === 'app_info' ? 'pkgId' : id === 'contract_info' ? 'pkgLotId' : 'Id'}=${rowId}`);
        const html = await res.text();
        const got = classifyPage({ doc: docOf(html), profile, flow, kind: 'detail' });
        expect([OUTCOME.OK, OUTCOME.REFUSED], rowId).toContain(got.outcome);
        layouts.add(html.length);
      }
      expect(layouts.size, id).toBe(want);
    }
  });
});

describe('faults', () => {
  it('a 500 for the next request only', async () => {
    portal.setFaults({ failNext: [503] });
    expect((await fetch(base + '/')).status).toBe(503);
    expect((await fetch(base + '/')).status).toBe(200);
    portal.setFaults({});
  });
  it('a CAPTCHA page reads as a stop', async () => {
    portal.setFaults({ block: true });
    const got = classifyPage({ doc: docOf(await (await fetch(base + '/')).text()), profile, flow: profile.flows.tender_info, kind: 'list' });
    portal.setFaults({});
    expect(got.outcome).toBe(OUTCOME.RATE_LIMITED);
  });
  it('a block that starts partway through a run', async () => {
    const before = portal.state.requests.length;
    portal.setFaults({ blockAfter: before + 1 });
    expect(await (await fetch(base + '/')).text()).not.toContain('captcha');
    expect(await (await fetch(base + '/')).text()).toContain('captcha');
    portal.setFaults({});
  });
  it('a dropped connection', async () => {
    portal.setFaults({ drop: true });
    await expect(fetch(base + '/')).rejects.toThrow();
    portal.setFaults({});
  });
  it('a session ending redirects to the timeout page', async () => {
    portal.setLoggedIn(true);
    portal.setFaults({ sessionEnded: true });
    const res = await fetch(base + profile.flows.procurement_transaction_report.page.url);
    portal.setFaults({});
    expect(res.url).toContain('SessionTimedOut.jsp');
    expect(classifyPage({ doc: docOf(await res.text()), profile, flow: profile.flows.procurement_transaction_report, kind: 'report', url: res.url }).outcome).toBe(OUTCOME.LOGIN_WALL);
  });
  it('latency is honoured, and requests are logged', async () => {
    const slow = createMockPortal({ rows: { tender_info: 1, app_info: 1, contract_info: 1, experience_info: 1 }, latencyMs: 60 });
    const url = await slow.start();
    const t0 = Date.now();
    await fetch(url + '/');
    expect(Date.now() - t0).toBeGreaterThanOrEqual(50);
    expect(slow.state.requests).toHaveLength(1);
    await slow.stop();
  });
});

describe('the lookup world (M15)', () => {
  const field = (flowId, filterId) => profile.flows[flowId].filters.find((f) => f.id === filterId).requestField;
  const listOf = async (flowId, fields) => {
    const html = await (await post(listUrl(flowId), { ...fields, pageNo: '1', size: '100' })).text();
    const w = new Window();
    w.document.write(`<html><head><title></title></head><body><table id="${profile.flows[flowId].list.tableId}"><tbody>${html}</tbody></table></body></html>`);
    return parseList(w.document, profile.flows[flowId]);
  };
  const detailOf = async (flowId, open) => {
    const { url, method } = profile.flows[flowId].detail.open;
    const query = new URLSearchParams(open).toString();
    const res = method === 'GET' ? await fetch(`${base}${url}?${query}`) : await post(url, open);
    const w = new Window();
    w.document.write(await res.text());
    return parseDetail(w.document, profile.flows[flowId]).values;
  };

  it('links a tender across the four lists, as the portal does', async () => {
    const t = await listOf('tender_info', { [field('tender_info', 'tender_id')]: '7100003' });
    expect(t.rows.map((r) => r.values.tender_id)).toEqual(['7100003']);
    expect(t.rows[0].values.status).toBe('Contract Awarded');
    const notice = await detailOf('tender_info', t.rows[0].open);
    expect(notice.app_id).toBe('8100003');
    expect(notice.package.startsWith('LK/2026/003 ')).toBe(true);
    const app = await listOf('app_info', { [field('app_info', 'app_id')]: '8100003' });
    expect(app.rows.map((r) => r.values.package_no)).toEqual(['LK/2026/00', 'LK/2026/003']);
    const contracts = await listOf('contract_info', { [field('contract_info', 'tender_id')]: '7100003' });
    expect(contracts.rows.map((r) => r.values.tender_id)).toEqual(['7100003']);
    const records = await listOf('experience_info', { [field('experience_info', 'tender_id')]: '7100003' });
    expect(records.rows.map((r) => r.values.tender_id)).toEqual(['7100003']);
    expect(Object.keys(await detailOf('experience_info', records.rows[0].open)).length).toBeGreaterThan(5);
  });

  it('two contracts for one tender; none where none; an LTM tender hidden logged out', async () => {
    expect((await listOf('contract_info', { [field('contract_info', 'tender_id')]: '7100004' })).rows).toHaveLength(2);
    expect((await listOf('contract_info', { [field('contract_info', 'tender_id')]: '7100001' })).empty).toBe(true);
    expect((await listOf('tender_info', { [field('tender_info', 'tender_id')]: '7100008' })).empty).toBe(true);
    expect((await listOf('contract_info', { [field('contract_info', 'tender_id')]: '7100008' })).rows).toHaveLength(1);
  });
});
