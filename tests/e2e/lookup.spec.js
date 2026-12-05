/* global chrome */
// M15 Lookup by ID on the fake portal: paste IDs, tick stages and fields, run, download, read the file back.
// Run `npm run build` first.
import { test, expect, chromium } from '@playwright/test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import * as XLSX from '../../vendor/xlsx.js';
import { createMockPortal, PROJECT_WORLD } from '../mock-server/server.js';

const root = path.resolve(import.meta.dirname, '..', '..');
const dist = path.join(root, 'dist');
const profile = JSON.parse(await readFile(path.join(root, 'profiles/eprocure.gov.bd.json'), 'utf8'));
const BASE = profile.site.baseUrl;

async function setup({ loggedIn = false, start = '/' } = {}) {
  const portal = createMockPortal({ rows: { tender_info: 20, app_info: 20, contract_info: 20, experience_info: 20 }, loggedIn });
  const mock = await portal.start();
  const dir = await mkdtemp(path.join(os.tmpdir(), 'egp-lookup-'));
  const context = await chromium.launchPersistentContext(dir, { channel: 'chromium', args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`] });
  context.setDefaultTimeout(15000);
  await context.route(/^https?:\/\//, async (route) => {
    const url = route.request().url();
    if (!url.startsWith(BASE)) return route.abort();
    const res = await fetch(mock + url.slice(BASE.length), { method: route.request().method(), headers: { 'Content-Type': route.request().headers()['content-type'] ?? 'text/plain' }, body: route.request().postData() ?? undefined });
    return route.fulfill({ status: res.status, contentType: res.headers.get('content-type') ?? 'text/html', body: await res.text() });
  });
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  await worker.evaluate(() => chrome.storage.session.set({ testPaceMs: 5 }));
  const page = await context.newPage();
  const tabId = await worker.evaluate(async () => (await chrome.tabs.query({ active: true }))[0].id);
  const panel = await context.newPage();
  const ext = new URL(worker.url()).host;
  await page.goto(BASE + start);
  await panel.goto(`chrome-extension://${ext}/panel/index.html?tab=${tabId}`);
  return {
    portal, context, worker, page, panel,
    close: async () => {
      await context.close();
      await rm(dir, { recursive: true, force: true });
      await portal.stop();
    },
  };
}

/** The file the panel just downloaded, read back. */
async function downloaded(t) {
  const last = await t.worker.evaluate(async () => (await chrome.downloads.search({ orderBy: ['-startTime'], limit: 1 }))[0]?.id ?? null);
  await t.panel.locator('#run-download').click();
  await expect.poll(async () => t.worker.evaluate(async (before) => {
    const [item] = await chrome.downloads.search({ orderBy: ['-startTime'], limit: 1 });
    return item && item.id !== before ? item.state : 'waiting';
  }, last), { timeout: 15000 }).toBe('complete');
  const item = await t.worker.evaluate(async () => (await chrome.downloads.search({ orderBy: ['-startTime'], limit: 1 }))[0]);
  const book = XLSX.read(await readFile(item.filename), { type: 'buffer' });
  return { book, data: XLSX.utils.sheet_to_json(book.Sheets.Data, { raw: true }), about: XLSX.utils.sheet_to_json(book.Sheets['About this grab'], { header: 1 }) };
}

const openStage = (t, name) => t.panel.locator(`button[aria-label="Show the groups of ${name}"]`).click();
const group = (t, id) => t.panel.locator(`input[data-group="${id}"]`);
const firstCluster = (flowId) => profile.flows[flowId].detail.clusters[0].id;

test('logged out, from any e-GP page: paste, tick, trace, and a file with one row per Tender ID (M15-MC1 on the fake portal)', async () => {
  const t = await setup();
  try {
    await t.panel.locator('#lookup-open').click();
    await expect(t.panel.locator('#lookup-login')).toHaveText('Logged out');
    await expect(t.panel.locator('#sheet')).toContainText("LTM tenders aren't listed");
    await expect(t.panel.locator('#lookup-start')).toBeDisabled();
    await expect(t.panel.locator('#lookup-reasons')).toContainText('Paste at least one Tender ID');
    await t.panel.locator('#lookup-ids').fill('7100001 7100002\n7100003, 7100004;7100005 7100006 7100003 abc 7100008');
    await expect(t.panel.locator('#lookup-count')).toHaveText('7 Tender IDs; 1 repeat left out.');
    await expect(t.panel.locator('#lookup-bad')).toHaveText('Not Tender IDs, left out: abc.');

    // D85: Tender always runs, and every stage's search row is always kept.
    await expect(t.panel.locator('input[data-stage="tender"]')).toBeChecked();
    await expect(t.panel.locator('input[data-stage="tender"]')).toBeDisabled();
    await openStage(t, 'Tender');
    await expect(group(t, 'tender.list')).toBeChecked();
    await expect(group(t, 'tender.list')).toBeDisabled();
    // A field ticked ticks its stage (D57).
    await openStage(t, 'APP');
    await group(t, `app.${firstCluster('app_info')}`).check();
    await expect(t.panel.locator('input[data-stage="app"]')).toBeChecked();
    // A stage ticked takes all its fields (D85).
    await t.panel.locator('input[data-stage="contract"]').check();
    await openStage(t, 'Contract');
    for (const c of profile.flows.contract_info.detail.clusters) await expect(group(t, `contract.${c.id}`)).toBeChecked();
    await expect(t.panel.locator('[data-stage-block="contract"]')).toContainText('Not checked for tenders whose Status is Live (Amendment/Corrigendum issued included), Being processed, Cancelled or Re-Tendered');
    await t.panel.locator('input[data-stage="experience"]').check();
    await expect(t.panel.locator('#lookup-start')).toBeEnabled();
    await expect(t.panel.locator('#lookup-estimate')).toContainText('requests for each Tender ID');

    await t.panel.locator('#lookup-start').click();
    await expect(t.panel.locator('#run-state')).toHaveText('Finished', { timeout: 60000 });
    await expect(t.panel.locator('#run-numbers')).toContainText('7 of 7');
    await expect(t.panel.locator('#flow-name')).toHaveText('Lookup by Tender ID');
    expect(t.context.pages()).toHaveLength(3); // no tab opened

    const file = await downloaded(t);
    expect(file.book.SheetNames).toEqual(['About this grab', 'Data']);
    const rows = Object.fromEntries(file.data.map((r) => [String(r['Tender ID']), r]));
    expect(file.data.map((r) => String(r['Tender ID']))).toEqual(['7100001', '7100002', '7100003', '7100004', '7100005', '7100006', '7100008']);
    const results = (id) => ['APP', 'Tender', 'Contract', 'Experience'].map((s) => rows[id][`${s}: result`]);
    // D85: a Live tender can't have a contract yet, so neither eContract nor eExperience is asked.
    expect(results('7100001')).toEqual(['Found', 'Found', 'Not checked: Live', 'Not checked: Live']);
    expect(rows['7100001']['Tender: Status']).toBe('Live');
    expect(results('7100003')).toEqual(['Found', 'Found', 'Found', 'Found']);
    expect(results('7100005')).toEqual(['Not reached', 'Refused by the portal', 'Not checked: Being processed', 'Not checked: Being processed']);
    // Not listed: the Status isn't known, so eContract is asked; it has none, so eExperience isn't.
    expect(results('7100006')).toEqual(['Not reached', 'Not listed when logged out', 'None yet', 'Not checked: no contract']);
    // eContract searched for 5 of the 7 (not the Live one nor the Being processed one); eExperience for the 4 with a contract.
    const searches = (flowId) => t.portal.state.requests.filter((r) => r.path === profile.flows[flowId].list.request.url).length;
    expect([searches('tender_info'), searches('contract_info'), searches('experience_info')]).toEqual([7, 5, 4]);
    // An LTM tender logged out: no notice, so no APP; its contract is still found (insight 56, D82).
    expect(results('7100008')).toEqual(['Not reached', 'Not listed when logged out', 'Found', 'None']);
    expect(rows['7100004']['Contract: how many']).toBe(2);
    expect(String(rows['7100004'][`Contract: ${profile.flows.contract_info.list.columns.flatMap((c) => c.parts).find((p) => p.key === 'tender_id').header}`]).split('\n')).toEqual(['7100004', '7100004']);
    expect(rows['7100003']['Login state']).toBe('Logged out');
    const about = file.about.map((r) => r.join(' | ')).join('\n');
    expect(about).toContain('Lookup by Tender ID');
    expect(about).toContain('7 of 7');
    expect(about).toContain('Repeats left out | 1');
    expect(about).toContain('Not IDs, left out | abc');
  } finally {
    await t.close();
  }
});

test('APP IDs, logged out: each package traced to its tender and proved on the notice; LTM left out with a warning (M15 L2, D86)', async () => {
  const t = await setup();
  try {
    await t.panel.locator('#lookup-open').click();
    await t.panel.locator('button[data-mode="app"]').click();
    await expect(t.panel.locator('button[data-mode="app"]')).toHaveAttribute('aria-checked', 'true');
    await expect(t.panel.locator('#sheet')).toContainText('LTM and RFQ packages will be left out');
    await t.panel.locator('#lookup-ids').fill('8200001\n8200077');
    await expect(t.panel.locator('#lookup-count')).toHaveText('2 APP IDs.');
    for (const stage of ['app', 'tender']) {
      await expect(t.panel.locator(`input[data-stage="${stage}"]`)).toBeChecked();
      await expect(t.panel.locator(`input[data-stage="${stage}"]`)).toBeDisabled();
    }
    await t.panel.locator('input[data-stage="contract"]').check();
    await expect(t.panel.locator('#lookup-estimate')).toContainText('for every 10 packages');

    await t.panel.locator('#lookup-start').click();
    await expect(t.panel.locator('#run-state')).toHaveText('Finished', { timeout: 60000 });
    await expect(t.panel.locator('#flow-name')).toHaveText('Lookup by APP ID');
    await expect(t.panel.locator('#run-numbers')).toContainText('3 of 3');

    const file = await downloaded(t);
    const pkgNo = 'APP: Package No';
    // One row per package, in the APP's order; an APP with none has one row saying so.
    expect(file.data.map((r) => [String(r['APP ID']), r[pkgNo] ?? null])).toEqual([['8200001', 'AP/2026/001'], ['8200001', 'AP/2026/002'], ['8200001', 'AP/2026/003'], ['8200077', null]]);
    const [one, two, three, none] = file.data;
    expect([one['Tender: result'], String(one['Tender: Tender/Proposal ID']), one['Tender: how found'], one['Contract: result']]).toEqual(['Found', '7200001', 'Same title, confirmed on the notice', 'Found']);
    expect(two['Tender: result']).toBe('Left out: LTM, needs login');
    expect([three['Tender: result'], three['Contract: result']]).toEqual(['No tender found', 'Not reached']);
    expect(none['APP: result']).toBe('Not found');
    // D87: every eTender search carried the organisation, the method and a date window after the planned day.
    const searches = t.portal.state.requests.filter((r) => r.path === profile.flows.tender_info.list.request.url);
    expect(searches.length).toBeGreaterThan(0);
    expect(searches.every((r) => r.fields.departmentId === '21' && r.fields.procMethod && r.fields.procMethod !== '0' && r.fields.pubDtFrm && r.fields.pubDtTo)).toBe(true);
    // The LTM package was never searched for; the other APP's tender was never taken.
    expect(file.data.map((r) => String(r['Tender: Tender/Proposal ID'] ?? ''))).not.toContain('7200009');
    const about = file.about.map((r) => r.join(' | ')).join('\n');
    expect(about).toContain('Lookup by APP ID');
    expect(about).toContain('Packages traced | 3 of 3');
    expect(about).toContain('LTM and RFQ tenders aren\'t listed when logged out');

    // The mode is remembered for next time.
    await t.panel.locator('#run-new').click();
    await t.panel.locator('#lookup-open').click();
    await expect(t.panel.locator('button[data-mode="app"]')).toHaveAttribute('aria-checked', 'true');
  } finally {
    await t.close();
  }
});

test('Project > APP > Tender: organisation, first year and project; every year to the latest searched, the project found by name in each (D89)', async () => {
  const t = await setup();
  try {
    await t.panel.locator('#lookup-open').click();
    await t.panel.locator('button[data-mode="project"]').click();
    await expect(t.panel.locator('button[data-mode="project"]')).toHaveAttribute('aria-checked', 'true');
    await expect(t.panel.locator('#lookup-reasons')).toContainText('Choose the organisation.');
    await expect(t.panel.locator('#lookup-start')).toBeDisabled();

    // The organisation, from e-GP's department tree; the sheet comes back with it chosen.
    await t.panel.locator('#lookup-org').click();
    const node = t.panel.locator('.tree .node').first();
    await expect(node).toBeVisible();
    const org = (await node.textContent()).trim();
    await node.click();
    await expect(t.panel.locator('#lookup-org')).toContainText(org);

    // The years come from the APP search page: from 2024-2025 to the latest it offers.
    await t.panel.locator('#lookup-year').selectOption('2024-2025');
    await expect(t.panel.locator('#lookup-count')).toHaveText('4 financial years searched: 2024-2025 to 2027-2028.');
    // Every year's projects joined, of every organisation: one only listed from a later year is there too.
    await expect(t.panel.locator('#lookup-project-box')).toContainText("4 projects in e-GP's lists for 2024-2025 to 2027-2028");
    await t.panel.locator('#lookup-project').click();
    await t.panel.locator('#lookup-project').fill('late');
    await expect(t.panel.getByRole('option', { name: PROJECT_WORLD.late.name, exact: true })).toBeVisible();
    // Typing narrows; the decoy whose name only begins the same is left.
    await t.panel.locator('#lookup-project').fill('');
    await t.panel.locator('#lookup-project').fill('alpha');
    await t.panel.getByRole('option', { name: PROJECT_WORLD.name, exact: true }).click();
    await expect(t.panel.locator('#lookup-project')).toHaveValue(PROJECT_WORLD.name);
    await t.panel.locator('input[data-stage="contract"]').check();
    await expect(t.panel.locator('#lookup-start')).toBeEnabled();

    await t.panel.locator('#lookup-start').click();
    await expect(t.panel.locator('#run-state')).toHaveText('Finished', { timeout: 60000 });
    await expect(t.panel.locator('#flow-name')).toHaveText('Project > APP > Tender');
    await expect(t.panel.locator('#run-numbers')).toContainText('3 of 3');

    // One APP search a year, by organisation, year and project only; each later year's number found by name.
    const f = profile.lookup.projectMode.fields;
    const appSearches = t.portal.state.requests.filter((r) => r.path === profile.flows.app_info.list.request.url);
    expect(appSearches.map((r) => [r.fields[f.year], r.fields[f.project]])).toEqual([['2024-2025', '5101'], ['2025-2026', '5102'], ['2026-2027', '5103']]);
    expect(appSearches.every((r) => r.fields[f.department] && r.fields[f.department] !== '' && r.fields.office.trim() === '')).toBe(true);

    const file = await downloaded(t);
    expect(file.data.map((r) => r['APP: Package No'])).toEqual(['AP/2026/001', 'AP/2026/002', 'AP/2026/003']);
    expect(file.data.map((r) => String(r['APP ID']))).toEqual(Array(3).fill('8200001'));
    expect([file.data[0]['Tender: result'], String(file.data[0]['Tender: Tender/Proposal ID'])]).toEqual(['Found', '7200001']);
    const about = file.about.map((r) => r.join(' | ')).join('\n');
    expect(about).toContain('Project > APP > Tender');
    expect(about).toContain(`Project | ${PROJECT_WORLD.name} (${org}), 2024-2025 to 2027-2028`);
    expect(about).toContain("Financial years | 2024-2025: 3 packages; 2025-2026: no APP of the project; 2026-2027: no APP of the project; 2027-2028: skipped, the project isn't in e-GP's project list for 2027-2028");

    // The choice is remembered for next time.
    await t.panel.locator('#run-new').click();
    await t.panel.locator('#lookup-open').click();
    await expect(t.panel.locator('button[data-mode="project"]')).toHaveAttribute('aria-checked', 'true');
    await expect(t.panel.locator('#lookup-org')).toContainText(org);
    await expect(t.panel.locator('#lookup-project')).toHaveValue(PROJECT_WORLD.name);
  } finally {
    await t.close();
  }
});

test('Project by the name typed (D90): a project in no e-GP list is found by the Project Name its packages show', async () => {
  const t = await setup();
  try {
    t.portal.useProjectNameSearch(true);
    await t.panel.locator('#lookup-open').click();
    await t.panel.locator('button[data-mode="project"]').click();
    await t.panel.locator('#lookup-org').click();
    const node = t.panel.locator('.tree .node').first();
    const org = (await node.textContent()).trim();
    await node.click();
    await t.panel.locator('#lookup-year').selectOption('2024-2025');
    await t.panel.locator('#lookup-by-name').click();
    await expect(t.panel.locator('#lookup-reasons')).toContainText('Type at least 3 letters of the project name.');
    await t.panel.locator('#lookup-project-name').fill('151-bed');
    // The owner's idea: Budget Type and Procurement Nature narrow each year's search to a few pages.
    await t.panel.locator('#lookup-budget').selectOption({ label: 'Development' });
    await t.panel.locator('#lookup-nature').selectOption('Works');
    await expect(t.panel.locator('#lookup-narrow-hint')).toHaveText('Narrowed by both: a few pages a year, seconds each.');
    // The owner's idea: the Project Names those packages show, read here, to pick from.
    await t.panel.locator('#lookup-scan').click();
    await expect(t.panel.locator('#lookup-found')).toBeVisible({ timeout: 30000 });
    await t.panel.locator('#lookup-found').click();
    await t.panel.getByRole('option', { name: `${PROJECT_WORLD.unlisted} (3 packages, 2024-2025)`, exact: true }).click();
    await expect(t.panel.locator('#lookup-project-name')).toHaveValue(PROJECT_WORLD.unlisted);
    const narrow = profile.lookup.projectMode.byName.narrow;
    const read = t.portal.state.requests.filter((r) => r.path === profile.flows.app_info.list.request.url);
    expect(read.map((r) => r.fields[profile.lookup.projectMode.fields.year])).toEqual(['2024-2025', '2025-2026', '2026-2027', '2027-2028']);
    expect(read.every((r) => r.fields[narrow.budget] === '1' && r.fields[narrow.nature] === 'Works')).toBe(true);
    const readBefore = read.length;
    // Back to a part of the name for the run.
    await t.panel.locator('#lookup-project-name').fill('151-bed');
    await expect(t.panel.locator('#lookup-start')).toBeEnabled();
    const listsAsked = () => t.portal.state.requests.filter((r) => r.path === profile.sharedSources.appProjectCombo.url).length;
    const beforeStart = listsAsked();
    await t.panel.locator('#lookup-start').click();
    await expect(t.panel.locator('#run-state')).toHaveText('Finished', { timeout: 60000 });
    await expect(t.panel.locator('#flow-name')).toHaveText('Project > APP > Tender');
    await expect(t.panel.locator('#run-numbers')).toContainText('3 of 3');

    // Each year searched by organisation and year only; no project list asked.
    const f = profile.lookup.projectMode.fields;
    const appSearches = t.portal.state.requests.filter((r) => r.path === profile.flows.app_info.list.request.url).slice(readBefore);
    expect(appSearches.map((r) => r.fields[f.year])).toEqual(['2024-2025', '2025-2026', '2026-2027', '2027-2028']);
    expect(appSearches.every((r) => !r.fields[f.project]?.trim() && r.fields[f.department])).toBe(true);
    expect(appSearches.every((r) => r.fields[narrow.budget] === '1' && r.fields[narrow.nature] === 'Works')).toBe(true);
    expect(listsAsked()).toBe(beforeStart);

    const file = await downloaded(t);
    expect(file.data.map((r) => r['APP: Package No'])).toEqual(['AP/2026/001', 'AP/2026/002', 'AP/2026/003']);
    const about = file.about.map((r) => r.join(' | ')).join('\n');
    expect(about).toContain(`Project | Project Name containing "151-bed" (${org}; Development, Works only), 2024-2025 to 2027-2028`);
    expect(about).toContain('Financial years | 2024-2025: 3 packages of 7 read; 2025-2026: none of 4 packages read');
    expect(about).toContain('kept when its Project Name contains that text');

    // Remembered: the name, not a list pick.
    await t.panel.locator('#run-new').click();
    await t.panel.locator('#lookup-open').click();
    await expect(t.panel.locator('#lookup-project-name')).toHaveValue('151-bed');
    await expect(t.panel.locator('#lookup-nature')).toHaveValue('Works');
  } finally {
    await t.close();
  }
});

test('logged in, from a report page: the entry is there too, and an LTM tender is found with its APP', async () => {
  const t = await setup({ loggedIn: true, start: profile.flows.contract_info.page.url });
  try {
    await expect(t.panel.locator('[data-filter]').first()).toBeVisible();
    await t.panel.locator('#lookup-open').click();
    await expect(t.panel.locator('#lookup-login')).toHaveText('Logged in');
    await expect(t.panel.locator('#sheet')).not.toContainText("LTM tenders aren't listed");
    await t.panel.locator('#lookup-ids').fill('7100008');
    await t.panel.locator('input[data-stage="app"]').check();
    await t.panel.locator('#lookup-start').click();
    await expect(t.panel.locator('#run-state')).toHaveText('Finished', { timeout: 30000 });
    const file = await downloaded(t);
    expect([file.data[0]['APP: result'], file.data[0]['Tender: result']]).toEqual(['Found', 'Found']);
    expect(file.data[0]['Contract: result']).toBeUndefined();
    // The choice is remembered for next time; the IDs are not.
    await t.panel.locator('#run-new').click();
    await t.panel.locator('#lookup-open').click();
    await expect(t.panel.locator('input[data-stage="app"]')).toBeChecked();
    await expect(t.panel.locator('#lookup-ids')).toHaveValue('');
  } finally {
    await t.close();
  }
});
