// @ts-nocheck: run records and rows are free-form JSON. Covered by tests/unit/export.test.js.
// M9, M10: gives collected text its types, and lays out the workbook as agreed in docs/samples (D24-D26): About this grab, then Data.

import { colName } from './xlsx-writer.js';
import { fieldValue, howText, resultText, stageGroups } from './lookup.js';

const FILL = { filter: '548235', list: '1F3864', detail: '2E75B6', source: '7F7F7F', head: '1F3864', key: 'DDEBF7' };
const FORMAT = { datetime: 'dd-mmm-yyyy hh:mm', date: 'dd-mmm-yyyy', id: '@', number: '#,##0', money: '#,##0.000', moneyWithCurrency: '#,##0.000', percent: '0.000' };
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const WIDTH = { datetime: 17, date: 13, id: 16, number: 12, money: 15, moneyWithCurrency: 15, percent: 10, text: 22, yesNo: 9 };

/** dd-MMM-yyyy [HH:mm] as an Excel date, or null. @param {string} text */
export function excelDate(text) {
  const m = /^(\d{1,2})[-/ ]([A-Za-z]{3})[-/ ](\d{4})(?:\s+(\d{1,2}):(\d{2}))?/.exec((text ?? '').trim());
  if (!m) return null;
  const month = MONTHS.indexOf(m[2].toLowerCase());
  if (month < 0) return null;
  const ms = Date.UTC(Number(m[3]), month, Number(m[1]), Number(m[4] ?? 0), Number(m[5] ?? 0));
  return ms / 86400000 + 25569;
}

/** @param {string} text */
export function excelNumber(text) {
  const t = (text ?? '').replace(/,/g, '').trim();
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : null;
}

/**
 * Text to a typed value. Anything that doesn't fit its type stays as the portal wrote it; nothing is thrown away.
 * A value the portal marks N.A. is empty. IDs stay text, so leading zeros survive.
 * @param {string} type @param {string} raw
 */
export function typed(type, raw) {
  const text = (raw ?? '').trim();
  if (text === '' || /^n\.?\/?a\.?$/i.test(text)) return null;
  if (type === 'date' || type === 'datetime') return excelDate(text) ?? text;
  if (type === 'number' || type === 'money' || type === 'percent') return excelNumber(text) ?? text;
  if (type === 'moneyWithCurrency') return excelNumber(text.replace(/\(.*\)\s*$/, '')) ?? text;
  return text;
}

/** @param {string} raw "999999.999 (BDT)" */
export const currencyOf = (raw) => /\(([^)]+)\)\s*$/.exec(raw ?? '')?.[1] ?? null;

/** The Data sheet's columns, in order. */
export function columnsFor(flow, run) {
  const columns = [];
  for (const item of run.shown) columns.push({ group: 'filter', header: `Filter: ${item.label}`, type: 'text', width: 16, value: () => item.value });
  if (flow.report) {
    const basics = [['Office', 'office', 26], ['Budget Type', 'budget_type', 12], ['Row Type', 'row_type', 13], ['Method', 'method', 10], ['Procurement Nature', 'nature', 12]];
    for (const [header, key, width] of basics) columns.push({ group: 'list', header, key, type: 'text', width, value: (row) => row.list[key] });
    for (const c of flow.report.columns.filter((x) => x.key !== 'method_label')) columns.push({ group: 'list', header: c.header, key: c.key, type: c.type, width: 12, value: (row) => row.list[c.key] });
  } else {
    const isChosen = (field) => (run.chosen ? run.chosen.includes(field.id) : run.clusters.includes(field.cluster));
    const preferred = new Map(flow.detail.fields.filter((f) => f.sameAs && f.prefer === 'detail' && run.clusters.includes(f.cluster)).map((f) => [f.sameAs, f.id]));
    for (const column of flow.list.columns) {
      for (const part of column.parts) {
        const better = preferred.get(part.key);
        columns.push({ group: 'list', header: part.header, key: part.key, type: part.type, width: WIDTH[part.type] ?? 22, value: (row) => (better && row.detail?.[better]) || row.list[part.key] });
      }
    }
    const taken = new Set(columns.map((c) => c.header));
    for (const field of flow.detail.fields) {
      if (field.sameAs || !isChosen(field)) continue;
      const header = taken.has(field.header) ? `Notice: ${field.header}` : field.header;
      taken.add(header);
      columns.push({ group: 'detail', header, key: field.id, type: field.type === 'moneyWithCurrency' ? field.type : field.type, width: WIDTH[field.type] ?? 22, value: (row) => row.detail?.[field.id] });
      if (field.type === 'moneyWithCurrency') columns.push({ group: 'detail', header: 'Currency', type: 'text', width: 9, value: (row) => currencyOf(row.detail?.[field.id]) });
    }
    if (run.clusters.length) columns.push({ group: 'source', header: 'Detail page', type: 'text', width: 11, value: (row) => ({ ok: 'Read', refused: 'Refused by portal', failed: "Couldn't read" }[row.outcome] ?? 'Not reached') });
  }
  columns.push({ group: 'source', header: 'Grabbed at', type: 'datetime', width: 17, value: () => run.grabbedText });
  columns.push({ group: 'source', header: 'Login state', type: 'text', width: 12, value: () => (run.loggedIn ? 'Logged in' : 'Logged out') });
  return columns;
}

/** Whether the file can be called complete, in plain words. */
export function verdictOf(flow, run, rowCount) {
  if (run.status === 'stopped') return { complete: false, text: 'Partial: stopped before the end. This file holds what was collected.' };
  if (run.status !== 'finished') return { complete: false, text: 'Partial: the run has not finished. This file holds what was collected so far.' };
  const short = (run.expected ?? 0) - rowCount;
  if (!flow.report && short > 0) return { complete: false, text: `${short.toLocaleString('en-US')} rows short of the portal's total, after a second search. New or moved rows on the portal can cause this.` };
  if (run.stats.detailFailed > 0) return { complete: false, text: `All rows collected, but ${run.stats.detailFailed.toLocaleString('en-US')} detail pages couldn't be read. Their rows are marked in the Detail page column.` };
  return { complete: true, text: 'Complete' };
}

const dateText = (ms) => {
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}-${MONTHS[d.getMonth()].replace(/^./, (c) => c.toUpperCase())}-${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

const lasted = (ms) => {
  const minutes = Math.round(ms / 60000);
  if (minutes < 1) return 'under a minute';
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
};

/**
 * Flow 1 (D65, D80): About, then one sheet per budget and row type (Dev_OTM(Goods) and so on), each budget ending with its Total sheet (Dev_Total).
 * The year, office and project of each report are columns of their own.
 * @returns {import('./xlsx-writer.js').Sheet[]}
 */
export function buildReportWorkbook({ flow, run, rows, toolVersion, profileVersion, siteHost }) {
  const finished = run.finishedAt ?? Date.now();
  const grabbed = dateText(finished);
  const shownOf = (label) => run.shown.find((x) => x.label === label)?.value;
  const scope = run.scope ?? 'all';
  const inScope = (c) => scope === 'all' || !/_(national|international)$/.test(c.key) || c.key.endsWith(`_${scope}`);
  const columns = [
    { group: 'filter', header: 'Financial Year', type: 'text', width: 12, value: (row) => row.list.financial_year ?? shownOf('Financial Year') },
    { group: 'filter', header: 'Office', type: 'text', width: 28, value: (row) => row.list.pe_office ?? row.list.office },
    // D69: the three search columns are always there, so every file has the same shape.
    { group: 'filter', header: 'Project', type: 'text', width: 28, value: (row) => row.list.project || 'Not set' },
    { group: 'list', header: flow.report.columns.find((c) => c.key === 'method_label')?.header ?? 'Method of Procurement', type: 'text', width: 22, value: (row) => row.list.label ?? (row.list.method ? `${row.list.method}(${row.list.nature})` : row.list.row_type) },
    ...flow.report.columns.filter((c) => c.key !== 'method_label' && inScope(c)).map((c) => ({ group: 'list', header: c.header, key: c.key, type: c.type, width: 13, value: (row) => row.list[c.key] })),
    { group: 'source', header: 'Grabbed at', type: 'datetime', width: 17, value: () => grabbed },
    { group: 'source', header: 'Login state', type: 'text', width: 12, value: () => (run.loggedIn ? 'Logged in' : 'Logged out') },
  ];
  const head = columns.map((c) => ({ v: c.header, s: { bold: true, color: 'FFFFFF', fill: FILL[c.group], border: true, wrap: true, h: 'center', v: 'center' } }));
  const chosenTables = flow.report.tables.filter((t) => !run.tables || run.tables.includes(t.budgetType));
  const numberColumns = columns.filter((c) => c.key && c.type !== 'text');
  // D68: a row whose every number is zero or blank is left out when the user asked for rows with a number only.
  const hasNumber = (row) => numberColumns.some((c) => Number(row.list[c.key]) !== 0 && row.list[c.key] !== '' && row.list[c.key] !== undefined && !Number.isNaN(Number(row.list[c.key])));
  // No grand total row (D72); a run saved by an older version may still hold one, and it's left out here.
  const kept = (run.rowsMode === 'nonzero' ? rows.filter(hasNumber) : rows)
    .filter((row) => row.list.row_type !== 'Grand Total' && chosenTables.some((t) => t.budgetType === row.list.budget_type));
  // The first report column is the row's own label, such as OTM(Goods).
  const labelOf = columns.find((c) => c.group === 'list').value;
  /** @param {string} name @param {any[]} own */
  const sheetFor = (name, own) => {
    const body = own.map((row) => columns.map((c) => {
      const v = typed(c.type, c.value(row));
      const format = FORMAT[c.type];
      return { v, s: { border: true, v: 'top', ...(format && typeof v === 'number' ? { format } : {}) } };
    }));
    return { name, widths: columns.map((c) => c.width), rows: [head, ...body], heights: { 0: 62 }, freeze: true, filter: `A1:${colName(columns.length - 1)}${Math.max(body.length + 1, 1)}` };
  };
  // D80: one sheet per budget and row type, named like Dev_OTM(Goods); budgets in the report's order, row types as they first appear.
  // Each budget ends with its own Total sheet (Dev_Total), holding that budget's Total row from every report.
  const totalName = (/** @type {any} */ table) => `${table.sheetPrefix}Total`;
  const taken = new Set(['about this grab', ...chosenTables.map((t) => totalName(t).toLowerCase())]);
  /** Excel refuses some characters and more than 31 of them, and two sheets can't share a name. @param {string} wanted */
  const sheetName = (wanted) => {
    const base = wanted.replace(/[[\]:*?/\\]/g, '-').slice(0, 31);
    let name = base;
    for (let i = 2; taken.has(name.toLowerCase()); i++) name = `${base.slice(0, 31 - String(i).length - 1)}~${i}`;
    taken.add(name.toLowerCase());
    return name;
  };
  const sheets = [];
  const counts = [];
  for (const table of chosenTables) {
    const own = kept.filter((row) => row.list.budget_type === table.budgetType && row.list.row_type === 'Method');
    const types = [...new Set(own.map((row) => labelOf(row)))];
    for (const type of types) {
      const these = own.filter((row) => labelOf(row) === type);
      const sheet = sheetFor(sheetName(`${table.sheetPrefix}${type}`), these);
      sheets.push(sheet);
      counts.push([sheet.name, these.length]);
    }
    const totals = kept.filter((row) => row.list.budget_type === table.budgetType && row.list.row_type !== 'Method');
    sheets.push(sheetFor(totalName(table), totals));
    counts.push([totalName(table), totals.length]);
  }

  const about = [];
  const merges = [];
  const heights = {};
  const title = (text, size = 11) => {
    const r = about.length;
    about.push([{ v: text, s: { bold: true, size, color: 'FFFFFF', fill: FILL.head } }, { s: { fill: FILL.head } }, { s: { fill: FILL.head } }, { s: { fill: FILL.head } }]);
    merges.push(`A${r + 1}:D${r + 1}`);
  };
  const kv = (k, v) => about.push([{ v: k, s: { bold: true, fill: FILL.key, border: true, wrap: true, v: 'top' } }, { v, s: { border: true, wrap: true, v: 'top', h: 'left' } }]);
  const para = (text, height = 30) => {
    const r = about.length;
    about.push([{ v: text, s: { wrap: true, v: 'top' } }]);
    merges.push(`A${r + 1}:D${r + 1}`);
    heights[r] = height;
  };
  title(flow.name, 14);
  about.push([]);
  title('What was done');
  para(run.project
    ? 'Generated the report once for each financial year, office and project chosen, and kept the rows of the tables chosen.'
    : 'Generated the report once for each financial year and office chosen, and kept the rows of the tables chosen.', 44);
  about.push([]);
  title('The grab');
  kv('Portal', `e-GP Bangladesh, ${siteHost.replace(/^www\./, '')}`);
  kv('Report page', flow.name);
  kv('Started', dateText(run.startedAt));
  kv('Finished', run.finishedAt ? dateText(run.finishedAt) : 'Not finished');
  kv('Time taken', lasted(finished - run.startedAt));
  kv('Login state', run.loggedIn ? 'Logged in' : 'Logged out');
  kv('Interruptions', run.interruptions.length ? `${run.interruptions.length}, each resumed. No data lost.` : 'None');
  kv('Tool / rules version', `Procurement Data Management System (PDMS) ${toolVersion} / site rules ${profileVersion}`);
  about.push([]);
  title('Search criteria');
  for (const item of run.shown) if (item.value !== '-') kv(item.label, item.value);
  kv('Columns', { all: 'National and International', national: 'National only', international: 'International only' }[scope]);
  kv('Tables', chosenTables.map((t) => t.budgetType).join(', '));
  kv('Rows', run.rowsMode === 'nonzero' ? `Only rows with a number: ${rows.length - kept.length} rows of zeros left out` : 'All rows, as the report shows them');
  about.push([]);
  title('Is it complete?');
  kv('Reports in this grab / made', `${run.offices?.length ?? 0} / ${run.officeIndex}`);
  kv('Reports with no rows', String(run.stats.emptyReports ?? 0));
  for (const [name, count] of counts) kv(`Rows on the ${name} sheet`, String(count));
  kv('Verdict', verdictOf(flow, run, rows.length).text);
  about.push([]);
  title('Good to know about this file');
  const totalNames = chosenTables.map(totalName);
  const example = counts.find(([name]) => !totalNames.includes(name))?.[0];
  para(`Each sheet holds one budget and one row type: ${chosenTables.map((t) => `${t.sheetPrefix} is ${t.budgetType}`).join(', ')}.${example ? ` For example, ${example} holds those rows from every report in this grab.` : ''} A row type the reports never show has no sheet.`, 44);
  para(`Each budget ends with its own Total sheet (${totalNames.join(', ')}), holding that budget's Total row from every report. There is no grand total.`);
  para('Amounts are in Crore BDT, as on the portal. A value the portal shows as N.A. is empty.');
  return [{ name: 'About this grab', widths: [34, 58, 16, 18], rows: about, merges, heights, hideGrid: true }, ...sheets];
}

/** @returns {import('./xlsx-writer.js').Sheet[]} */
export function buildWorkbook({ flow, run, rows, toolVersion, profileVersion, siteHost }) {
  if (flow.report) return buildReportWorkbook({ flow, run, rows, toolVersion, profileVersion, siteHost });
  const finished = run.finishedAt ?? Date.now();
  const withText = { ...run, grabbedText: dateText(finished) };
  const columns = columnsFor(flow, withText);
  const box = { border: true, v: 'top' };

  // --- Data
  const dataRows = [columns.map((c) => ({ v: c.header, s: { bold: true, color: 'FFFFFF', fill: FILL[c.group], border: true, wrap: true, h: 'center', v: 'center' } }))];
  for (const row of rows) {
    dataRows.push(columns.map((c) => {
      const raw = c.value(row);
      const v = typed(c.type, raw);
      const format = FORMAT[c.type];
      const isNumber = typeof v === 'number';
      return { v, s: { ...box, ...(format && (isNumber || c.type === 'id') ? { format } : {}) } };
    }));
  }
  const lastRow = dataRows.length;
  const lastCol = colName(columns.length - 1);
  const data = { name: 'Data', widths: columns.map((c) => c.width), rows: dataRows, heights: { 0: 62 }, freeze: true, filter: `A1:${lastCol}${Math.max(lastRow, 1)}` };
  const range = (key) => {
    const at = columns.findIndex((c) => c.key === key);
    return at < 0 ? null : `Data!$${colName(at)}$2:$${colName(at)}$${Math.max(lastRow, 2)}`;
  };

  // --- About
  const about = [];
  const merges = [];
  const heights = {};
  const title = (text, size = 11) => {
    const r = about.length;
    about.push([{ v: text, s: { bold: true, size, color: 'FFFFFF', fill: FILL.head } }, { s: { fill: FILL.head } }, { s: { fill: FILL.head } }, { s: { fill: FILL.head } }]);
    merges.push(`A${r + 1}:D${r + 1}`);
  };
  const gap = () => about.push([]);
  const kv = (k, v, format) => about.push([
    { v: k, s: { bold: true, fill: FILL.key, border: true, wrap: true, v: 'top' } },
    { v, s: { border: true, wrap: true, v: 'top', h: 'left', ...(format ? { format } : {}) } },
  ]);
  const para = (text, height = 30) => {
    const r = about.length;
    about.push([{ v: text, s: { wrap: true, v: 'top' } }]);
    merges.push(`A${r + 1}:D${r + 1}`);
    heights[r] = height;
  };
  const verdict = verdictOf(flow, run, rows.length);

  title(flow.name, 14);
  gap();
  title('What was done');
  para(flow.report
    ? 'Generated the report for your financial year, once for each office, and collected every row of its three budget tables into one flat table.'
    : run.clusters.length
      ? 'Searched e-GP with your filters, went through every result page, opened each row\'s detail page, collected the fields you ticked, and joined them into one row each.'
      : 'Searched e-GP with your filters and went through every result page. No detail pages were opened, because no fields were ticked.', 44);
  gap();
  title('The grab');
  kv('Portal', `e-GP Bangladesh, ${siteHost.replace(/^www\./, '')}`);
  kv('Report page', flow.name);
  kv('Started', dateText(run.startedAt));
  kv('Finished', run.finishedAt ? dateText(run.finishedAt) : 'Not finished');
  kv('Time taken', lasted(finished - run.startedAt));
  kv('Login state', run.loggedIn ? 'Logged in' : flow.login.startWarning ? 'Logged out. LTM and some other methods are not listed on this page when logged out.' : 'Logged out');
  kv('Interruptions', run.interruptions.length ? `${run.interruptions.length}, each resumed. No data lost.` : 'None');
  kv('Tool / rules version', `Procurement Data Management System (PDMS) ${toolVersion} / site rules ${profileVersion}`);
  gap();
  title('Filter conditions you set');
  for (const item of run.shown) if (item.value !== '-') kv(item.label, item.value);
  gap();
  if (flow.detail) {
    title('Detail-page fields you chose (checkerboard)');
    const inCluster = (id) => flow.detail.fields.filter((f) => f.cluster === id && !f.sameAs);
    const isOn = (f) => (run.chosen ? run.chosen.includes(f.id) : run.clusters.includes(f.cluster));
    for (const cluster of flow.detail.clusters) {
      const fields = inCluster(cluster.id);
      if (!fields.length) continue;
      const on = fields.filter(isOn);
      kv(cluster.name, on.length === 0 ? 'None' : on.length === fields.length ? `All ${fields.length} fields` : on.map((f) => f.header).join(', '));
    }
    gap();
  }
  title('Is it complete?');
  if (flow.report) {
    kv('Offices in the search / reports collected', `${run.offices?.length ?? 0} / ${run.officeIndex}`);
  } else {
    kv("Portal's total for this search", run.expected ?? '', FORMAT.number);
    kv('Different records collected', rows.length, FORMAT.number);
    if (run.sweep > 1) kv('Second search', 'Run once to find rows the portal hides between pages.');
    if (run.clusters.length) kv('Detail pages read / refused by portal / failed', `${run.stats.detailDone} / ${run.stats.refused} / ${run.stats.detailFailed}`);
    if (run.stats.multiLot) kv('Rows with more than one lot', `${run.stats.multiLot}. All their lots are kept, joined in one cell.`);
    if (run.unknownLabels.length) kv('Labels on the portal the tool does not know yet', run.unknownLabels.join('; '));
  }
  kv('Verdict', verdict.text);
  gap();
  title('Findings at a glance');
  const firstList = columns.find((c) => c.group === 'list');
  const firstColumn = colName(columns.indexOf(firstList));
  about.push([{ v: 'Rows in Data', s: { bold: true, fill: FILL.key, border: true } }, { v: rows.length, f: `COUNTA(Data!$${firstColumn}$2:$${firstColumn}$${Math.max(lastRow, 2)})`, s: { border: true, h: 'left', format: FORMAT.number } }]);
  gap();
  const keyStats = flow.statistics ?? (flow.report ? [{ title: 'Rows by office', by: 'office' }, { title: 'Rows by type', by: 'row_type' }] : []);
  for (const stat of keyStats) {
    const byRange = range(stat.by);
    if (!byRange) continue;
    const sumColumn = stat.sum ? columns.find((c) => c.key === stat.sum) : null;
    const sumRange = stat.sum ? range(stat.sum) : null;
    const head = { bold: true, fill: FILL.key, border: true };
    const r = about.length;
    about.push([{ v: stat.title, s: head }, { s: head }, { v: 'Rows', s: head }, { v: sumColumn?.header ?? '', s: head }]);
    merges.push(`A${r + 1}:B${r + 1}`);
    const tally = new Map();
    for (const row of rows) {
      const column = columns.find((c) => c.key === stat.by);
      const name = column.value(row);
      if (!name) continue;
      const entry = tally.get(name) ?? { count: 0, sum: 0 };
      entry.count += 1;
      if (sumColumn) {
        const n = typed(sumColumn.type, sumColumn.value(row));
        if (typeof n === 'number') entry.sum += n;
      }
      tally.set(name, entry);
    }
    for (const [name, entry] of [...tally].sort((a, b) => b[1].count - a[1].count)) {
      const line = about.length + 1;
      about.push([
        { v: name, s: { border: true, wrap: true, v: 'top' } }, { s: { border: true } },
        { v: entry.count, f: `COUNTIF(${byRange},A${line})`, s: { border: true } },
        sumRange ? { v: entry.sum, f: `SUMIF(${byRange},A${line},${sumRange})`, s: { border: true, format: FORMAT.money } } : null,
      ]);
      merges.push(`A${line}:B${line}`);
    }
    gap();
  }
  title('Good to know about this file');
  para('Every row has the filters you set in the green columns, so a row can be traced to its search even if files are merged.');
  para('Headers: green = filter you set; dark blue = list table; light blue = the detail page, only those you ticked; grey = source.');
  para('IDs are text, so leading zeros survive. Dates sort as dates. Amounts add up. A value the portal leaves blank or marks N.A. is empty.');
  if (flow.report) para('Total rows are kept and marked in Row Type. Filter Row Type to Method before adding up, or totals count twice.');
  if (flow.id === 'contract_info' || flow.number === 4) para('Value (Crore BDT) comes from the list, in Crore. Contract Price comes from the detail page, in full units, with its currency beside it.');

  return [
    { name: 'About this grab', widths: [34, 58, 16, 18], rows: about, merges, heights, hideGrid: true },
    data,
  ];
}

/** PDMS_<yyyy-mm-dd>_<hh-mm-ss>.xls, the local date and time the file is made (owner, D73). A partial file says so on its About sheet. */
export function fileName(_flow, _run, _flowId, extension = 'xls', now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `PDMS_${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}_${p(now.getHours())}-${p(now.getMinutes())}-${p(now.getSeconds())}.${extension}`;
}

/** M15: each stage's columns have their own colour, in the order of a tender's life. */
const STAGE_FILL = { app: '7030A0', tender: '1F3864', contract: '2E75B6', experience: '548235' };

/** The lookup file's Data columns: the ID, then for each ticked stage its result, count and the fields ticked (D62). */
export function lookupColumns(profile, run) {
  const { cfg } = run.lookup;
  const app = cfg.mode === 'app';
  // APP mode (M15 L2): one row per package, so the first column is its APP's ID.
  const columns = [{ fill: FILL.head, header: cfg.inputName, type: 'id', width: 13, value: (row) => (app ? row.appId : row.key) }];
  for (const stage of cfg.stages.filter((s) => s.ticked)) {
    const fill = STAGE_FILL[stage.id] ?? FILL.list;
    const section = profile.lookup.stages.find((s) => s.id === stage.id);
    columns.push({ fill, header: `${stage.name}: result`, type: 'text', width: 14, value: (row) => resultText(stage.id, row.lk?.[stage.id]?.result, row.lk?.[stage.id]?.why, stage.byPackage) });
    if (stage.byPackage) columns.push({ fill, header: `${stage.name}: how found`, type: 'text', width: 22, value: (row) => howText(row.lk?.[stage.id]?.how) });
    if (stage.many) columns.push({ fill, header: `${stage.name}: how many`, type: 'number', width: 9, value: (row) => (row.lk?.[stage.id]?.done && row.lk[stage.id].result !== 'skipped' ? String(row.lk[stage.id].records?.length ?? 0) : '') });
    for (const group of stageGroups(profile, section)) {
      for (const f of group.fields.filter((x) => cfg.chosen.includes(x.id))) {
        const type = f.type === 'moneyWithCurrency' ? f.type : f.type ?? 'text';
        columns.push({ fill, header: `${stage.name}: ${f.header.replace(/^Older: /, '')}`, type, width: WIDTH[type] ?? 22, value: (row) => fieldValue(row, f.id) });
      }
    }
  }
  columns.push({ fill: FILL.source, header: 'Grabbed at', type: 'datetime', width: 17, value: () => run.grabbedText });
  columns.push({ fill: FILL.source, header: 'Login state', type: 'text', width: 12, value: () => (run.loggedIn ? 'Logged in' : 'Logged out') });
  return columns;
}

/**
 * APP mode's rows, in the order the APP IDs were given: each APP's packages, or one row saying it has none.
 * The run's own working rows (kept searches and notices) aren't data.
 */
export function lookupRows(run, rows) {
  if (run.lookup.cfg.mode !== 'app') return rows.filter((r) => !r.kind);
  const stage = run.lookup.cfg.appMode.appStage;
  return rows.filter((r) => r.kind === 'appId').flatMap((a) => {
    const packages = rows.filter((r) => r.kind === 'package' && (r.from ?? r.appId) === a.key);
    if (packages.length) return packages;
    // D89: a project's year with no APP has no row; the About sheet lists every year.
    if (run.lookup.from?.project) return [];
    return [{ key: a.key, appId: a.search ? '' : a.key, kind: 'package', lk: { [stage]: { result: a.plan?.result ?? 'notReached', done: true } } }];
  });
}

/**
 * M15 Lookup by ID (D62): About, then Data with one row per ID in the order pasted, a column group per stage.
 * @returns {import('./xlsx-writer.js').Sheet[]}
 */
export function buildLookupWorkbook({ profile, run, rows: allRows, toolVersion, profileVersion, siteHost }) {
  const { cfg, tally } = run.lookup;
  const app = cfg.mode === 'app';
  const rows = lookupRows(run, allRows);
  const finished = run.finishedAt ?? Date.now();
  const columns = lookupColumns(profile, { ...run, grabbedText: dateText(finished) });
  const box = { border: true, v: 'top', wrap: true };
  const dataRows = [columns.map((c) => ({ v: c.header, s: { bold: true, color: 'FFFFFF', fill: c.fill, border: true, wrap: true, h: 'center', v: 'center' } }))];
  for (const row of rows) {
    dataRows.push(columns.map((c) => {
      const v = typed(c.type, c.value(row));
      const format = FORMAT[c.type];
      return { v, s: { ...box, ...(format && (typeof v === 'number' || c.type === 'id') ? { format } : {}) } };
    }));
  }
  const data = { name: 'Data', widths: columns.map((c) => c.width), rows: dataRows, heights: { 0: 48 }, freeze: true, filter: `A1:${colName(columns.length - 1)}${Math.max(dataRows.length, 1)}` };

  const about = [];
  const merges = [];
  const heights = {};
  const title = (text, size = 11) => {
    const r = about.length;
    about.push([{ v: text, s: { bold: true, size, color: 'FFFFFF', fill: FILL.head } }, { s: { fill: FILL.head } }, { s: { fill: FILL.head } }, { s: { fill: FILL.head } }]);
    merges.push(`A${r + 1}:D${r + 1}`);
  };
  const gap = () => about.push([]);
  const kv = (k, v, format) => about.push([
    { v: k, s: { bold: true, fill: FILL.key, border: true, wrap: true, v: 'top' } },
    { v, s: { border: true, wrap: true, v: 'top', h: 'left', ...(format ? { format } : {}) } },
  ]);
  const para = (text, height = 30) => {
    const r = about.length;
    about.push([{ v: text, s: { wrap: true, v: 'top' } }]);
    merges.push(`A${r + 1}:D${r + 1}`);
    heights[r] = height;
  };
  const ticked = cfg.stages.filter((s) => s.ticked);
  const traced = app ? run.lookup.packages ?? 0 : run.lookup.total;
  const complete = run.status === 'finished' && run.lookup.done === traced && !run.stats.detailFailed;

  const project = !!run.lookup.from?.project;
  // M15-T15: a Tender, Contract or Experience Info search, each of its tenders traced.
  const trace = cfg.trace ?? null;
  const flowName = trace ? run.lookup.from?.flowName ?? profile.flows[trace.flowId]?.name ?? '' : '';
  const searchRows = trace ? allRows.filter((r) => r.kind === 'search') : [];
  const sum = (key) => searchRows.reduce((a, r) => a + (r.plan?.[key] ?? 0), 0);
  const stageNames = cfg.order.map((id) => cfg.stages.find((s) => s.id === id)?.name).filter(Boolean).join(', ');
  title(project ? 'Project > APP > Tender: every APP of a project, traced to its tenders' : trace ? `${flowName} search > Tender: every tender of a search, traced` : run.lookup.from ? 'APP search > Tender: packages of an APP search, traced' : `Lookup by ${cfg.inputName}`, 14);
  gap();
  title('What was done');
  const skips = [...new Set(cfg.stages.filter((s) => s.ticked && s.skipWhen).map((s) => s.skipWhen.label))];
  const skipped = cfg.stages.filter((s) => s.ticked && s.skipWhen).map((s) => s.name);
  if (app) para(`${project && run.lookup.from.byName ? `Took the project by the name you typed (${run.lookup.from.text}): in each financial year from the first to the latest e-GP offers, every package of the organisation was read, and kept when its Project Name contains that text.` : project ? `Took the project you chose (${run.lookup.from.text}): in each financial year from the first to the latest e-GP offers, its APPs were searched by organisation, year and project only, and every package listed. The project was found in each year's project list by its name.` : run.lookup.from ? `Took every package of your APP page search (${run.lookup.from.text}).` : 'Took each APP ID you gave and read its package list.'} Each package's tender was then searched for on the eTender page with every fact the APP gives as a filter: organisation, office, nature, method, procurement type, budget type, and the dates from a week before the planned advertisement day to the day of the grab (a tender often comes out a few days early). The candidates were ranked by title, then by date, and a tender counts only when its notice names the same App ID and Package No. ${ticked.filter((s) => !s.byPackage && s.id !== cfg.appMode.appStage).map((s) => s.name).join(' and ') || 'No later stage'} ${ticked.filter((s) => !s.byPackage && s.id !== cfg.appMode.appStage).length ? 'then searched by the tender found.' : 'was ticked.'}${skipped.length ? ` ${skipped.join(' and ')} ${skipped.length === 1 ? 'was' : 'were'} not checked for tenders whose Status is ${skips.join('; ')}, as none can exist yet.` : ''} One row per package, in the order of the APP IDs you gave; an APP with no packages has one row saying so.`, 100);
  else if (trace) para(`Read every page of your ${flowName} search and took the Tender ID each row shows: a tender on several rows is one row here${sum('noId') ? ', and a row with no Tender ID (experience entered by hand) was left out' : ''}.${sum('hidden') ? ` The portal's sorting hid ${sum('hidden').toLocaleString('en-US')} ${sum('hidden') === 1 ? 'row' : 'rows'} on the first reading, so the list was read once more at another size.` : ''} Each tender was then looked for stage by stage (${stageNames}), every tender through one stage before the next, with only its Tender ID filled in${trace.prefill ? `; its ${cfg.stages.find((s) => s.id === trace.prefill)?.name ?? ''} row is your search's own row, not searched again` : ''}. Each stage's search row is kept whole; its detail page was opened where one of its fields was ticked, or where a later stage needed it: the notice gives the APP, whose package is matched by Package No.${skipped.length ? ` ${skipped.join(' and ')} ${skipped.length === 1 ? 'was' : 'were'} not checked for tenders whose Status is ${skips.join('; ')}, as none can exist yet; their result says "Not checked" and the Status.` : ''} One row per tender, in the order your search listed them.`, 100);
  else para(`Took each ${cfg.inputName} you gave and looked for it stage by stage (${stageNames}), every ${cfg.inputName} through one stage before the next, with only the ID filled in. Each stage's search row is kept whole; its detail page was opened where one of its fields was ticked, or where a later stage needed it: the notice gives the APP, whose package is matched by Package No.${skipped.length ? ` ${skipped.join(' and ')} ${skipped.length === 1 ? 'was' : 'were'} not checked for tenders whose Status is ${skips.join('; ')}, as none can exist yet; their result says "Not checked" and the Status.` : ''} One row per ${cfg.inputName}, in the order you gave them.`, 86);
  gap();
  title('The grab');
  kv('Portal', `e-GP Bangladesh, ${siteHost.replace(/^www\./, '')}`);
  kv('Started', dateText(run.startedAt));
  kv('Finished', run.finishedAt ? dateText(run.finishedAt) : 'Not finished');
  kv('Time taken', lasted(finished - run.startedAt));
  kv('Login state', run.loggedIn ? 'Logged in' : app ? `Logged out. LTM and RFQ tenders aren't listed when logged out, so packages with those methods were left out; each says "Left out: ... needs login".` : "Logged out. LTM tenders aren't listed on the eTender page and their notices don't open when logged out; their contracts and experience records still are.");
  kv('Interruptions', run.interruptions.length ? `${run.interruptions.length}, each resumed. No data lost.` : 'None');
  kv('Tool / rules version', `Procurement Data Management System (PDMS) ${toolVersion} / site rules ${profileVersion}`);
  gap();
  title(run.lookup.from ? 'What you gave' : `${cfg.inputPlural} you gave`);
  if (project) {
    // D89: each year searched, and what it gave.
    kv('Project', run.lookup.from.text);
    kv('Financial years', allRows.filter((r) => r.kind === 'appId').map((a) => `${a.search?.label ?? a.key}: ${a.count ? `${a.count.toLocaleString('en-US')} ${a.count === 1 ? 'package' : 'packages'}${a.plan?.read ? ` of ${a.plan.read.toLocaleString('en-US')} read` : ''}${a.plan?.cut ? `, only ${a.plan.cut.at} of ${a.plan.cut.of} pages read` : ''}` : a.plan?.read ? `none of ${a.plan.read.toLocaleString('en-US')} packages read${a.plan?.cut ? `, only ${a.plan.cut.at} of ${a.plan.cut.of} pages read` : ''}` : a.plan?.why ? `skipped, ${a.plan.why}` : a.plan?.done ? 'no APP of the project' : 'not reached'}`).join('; '));
    kv('Packages traced', `${run.lookup.done.toLocaleString('en-US')} of ${(run.lookup.packages ?? 0).toLocaleString('en-US')}`);
  } else if (trace) {
    // M15-T15: the search, what its list held, and how many of its tenders were traced.
    kv(`From the ${flowName} search`, run.lookup.from?.text ?? '');
    if (searchRows.length > 1) kv('Offices', searchRows.map((r) => `${r.search?.label ?? r.key}: ${r.plan?.done ? `${(r.plan.tenders ?? 0).toLocaleString('en-US')} ${r.plan.tenders === 1 ? 'tender' : 'tenders'}` : 'not read'}`).join('; '));
    const read = sum('read');
    const expected = sum('expected');
    kv('Rows read', `${read.toLocaleString('en-US')}${expected > read ? ` of the ${expected.toLocaleString('en-US')} the portal counted` : ''}${sum('noId') ? `; ${sum('noId').toLocaleString('en-US')} with no Tender ID (entered by hand), not traced` : ''}`);
    kv('Tenders traced', `${run.lookup.done.toLocaleString('en-US')} of ${run.lookup.total.toLocaleString('en-US')}`);
  } else if (app && run.lookup.from) {
    // M15-T16: Project > APP > Tender, from the APP page's own search.
    kv('From the APP search', run.lookup.from.text);
    kv('Packages traced', `${run.lookup.done.toLocaleString('en-US')} of ${(run.lookup.packages ?? 0).toLocaleString('en-US')}`);
  } else if (app) {
    const plan = tally.plan ?? {};
    kv(`${cfg.inputPlural} read`, `${((plan.found ?? 0) + (plan.none ?? 0)).toLocaleString('en-US')} of ${run.lookup.total.toLocaleString('en-US')}${plan.none ? `; ${plan.none.toLocaleString('en-US')} not found or with no packages` : ''}`);
    kv('Packages traced', `${run.lookup.done.toLocaleString('en-US')} of ${(run.lookup.packages ?? 0).toLocaleString('en-US')}`);
  } else kv(`${cfg.inputPlural} traced`, `${run.lookup.done.toLocaleString('en-US')} of ${run.lookup.total.toLocaleString('en-US')}`);
  if (run.lookup.repeats) kv('Repeats left out', run.lookup.repeats, FORMAT.number);
  if (run.lookup.bad?.length) kv('Not IDs, left out', run.lookup.bad.join(', '));
  gap();
  title('Stages and fields you chose');
  for (const stage of ticked) {
    const section = profile.lookup.stages.find((s) => s.id === stage.id);
    const fields = stageGroups(profile, section).flatMap((g) => g.fields).filter((f) => cfg.chosen.includes(f.id));
    kv(stage.name, fields.length ? fields.map((f) => f.header.replace(/^Older: /, '')).join(', ') : 'The result only');
  }
  gap();
  title('Is it complete?');
  for (const stage of ticked) {
    const counts = Object.entries(tally[stage.id] ?? {}).sort((a, b) => b[1] - a[1]).map(([result, n]) => `${resultText(stage.id, result, undefined, stage.byPackage)} ${n.toLocaleString('en-US')}`);
    kv(stage.name, counts.join(' · ') || 'Nothing yet');
  }
  kv('Detail pages read / refused by portal / failed', `${run.stats.detailDone} / ${run.stats.refused} / ${run.stats.detailFailed}`);
  if (run.unknownLabels.length) kv('Labels on the portal the tool does not know yet', run.unknownLabels.join('; '));
  kv('Verdict', complete ? 'Complete' : run.status === 'finished' ? `Every ID traced, but ${run.stats.detailFailed} detail pages couldn't be read. Their stage says so.` : `Partial: ${run.lookup.done} of ${app ? `${traced} packages` : run.lookup.total} traced. This file holds what was collected.`);
  gap();
  title('Good to know about this file');
  para("Each stage starts with its result: Found; Not found, None yet or None when the portal has nothing for that ID; Not listed when logged out; Refused by the portal; Not reached when an earlier stage didn't give what this one needs (the APP comes from the notice).", 44);
  if (app) para(`Tender: how found says "Same title, confirmed on the notice" or, where the tender was renamed, "Confirmed on the notice". "No tender found" means no tender on the eTender page names this App ID and Package No.: most often it hasn't been tendered yet.`, 44);
  para('A tender with several contracts or records keeps them all: one per line in the same cell, in the same order across that stage\'s columns, and "how many" counts them.', 30);
  para('Headers are coloured by stage: purple APP, dark blue Tender, blue Contract, green Experience, grey source. IDs are text, so leading zeros survive.', 30);
  return [{ name: 'About this grab', widths: [34, 58, 16, 18], rows: about, merges, heights, hideGrid: true }, data];
}
