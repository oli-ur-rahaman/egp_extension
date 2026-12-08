// @ts-nocheck: draws from the profile's free-form JSON. Behaviour is covered by tests/e2e/lookup.spec.js.
// M15 Lookup by ID (D57, D85; L2 APP IDs, D86): paste IDs, tick stages, open a stage to its groups and a group to its fields, see the time, start.
// D85: Tender is always run; every stage's search row is always kept; ticking a stage takes all its fields, to untick from.

import { choiceId, estimateLookup, estimateLookupApp, estimateTrace, lookupConfig, parseIds, projectKey, stageGroups } from '../shared/lookup.js';
import { h, icon } from './icons.js';
import { combo } from './combo.js';
import { banner } from './view.js';

const n = (value) => (value ?? 0).toLocaleString('en-US');

/** A fold: a twist button that shows or hides `body`. */
function fold(label, body) {
  const twist = h('button', { type: 'button', class: 'twist', 'aria-label': label, 'aria-expanded': 'false', onclick: () => {
    const open = body.hidden;
    body.hidden = !open;
    twist.setAttribute('aria-expanded', String(open));
  } }, icon('chevronRight'));
  return twist;
}

/**
 * M15 L2: the sheet in either mode, Tender IDs or APP IDs; switching redraws it. The ticks carry over.
 * D89: a third mode, Project: an organisation, a first financial year and a project; `project` reads the portal's lists.
 * @param {{ profile: any, loggedIn: boolean, remembered: { ticked?: string[], chosen?: string[], mode?: string, project?: any } | null, from?: any, project?: { years: () => Promise<{ value: string, text: string }[]>, projects: (year: string) => Promise<{ value: string, text: string }[]>, narrows: () => Promise<{ budget: { value: string, text: string }[], nature: { value: string, text: string }[] }>, names: (search: { fields: Record<string, string>, years: string[] }, progress: (text: string) => void, alive: () => boolean) => Promise<{ name: string, count: number, years: string[] }[] | null>, pickOrg: (kept: any) => void }, onStart: (choice: any) => void, onClose: () => void }} input
 */
export function buildLookupSheet(input) {
  const holder = h('div', { style: 'display:contents' });
  const draw = (remembered) => holder.replaceChildren(buildSheet({ ...input, remembered, onMode: (mode, kept) => draw({ ...kept, mode }) }));
  draw(input.remembered);
  return holder;
}

/** A financial year's first calendar year: 2024 for 2024-2025. */
const startOf = (year) => Number(String(year).match(/\d{4}/)?.[0] ?? 0);

function buildSheet({ profile, loggedIn, remembered, onStart, onClose, onMode, from = null, project = null }) {
  const section = profile.lookup;
  const pacing = profile.pageStates.pacing;
  const pm = section.appMode && project ? section.projectMode ?? null : null;
  // M15-T16: from an APP page search, the packages are that search's; always APP mode. D89: Project runs in APP mode too.
  // M15-T15: from a Tender, Contract or Experience Info search, its tenders are traced as Tender IDs would be.
  const trace = from?.trace ?? null;
  const traceRule = trace ? section.traceFrom?.flows?.[trace] ?? null : null;
  const sheetMode = trace ? 'tender' : from ? 'app' : remembered?.mode === 'project' && pm ? 'project' : remembered?.mode === 'app' && section.appMode ? 'app' : 'tender';
  const projectMode = sheetMode === 'project';
  const app = sheetMode !== 'tender' ? section.appMode : null;
  const mode = app ? 'app' : 'tender';
  const words = projectMode ? pm.input : app ? app.input : section.input;
  // D89: the project chosen so far, kept across redraws and runs.
  // D90: byName, when the project isn't in e-GP's lists: the name typed, matched on each package's Project Name.
  const pick = { dept: remembered?.project?.dept ?? null, year: remembered?.project?.year ?? '', value: remembered?.project?.value ?? '', name: remembered?.project?.name ?? '', byName: !!remembered?.project?.byName, budget: remembered?.project?.budget ?? '', nature: remembered?.project?.nature ?? '' };
  /** D90: the APP page's budget types and natures, to narrow every search. @type {{ budget: { value: string, text: string }[], nature: { value: string, text: string }[] } | null} */
  let narrows = null;
  /** D90, the owner's idea: the Project Names read from the narrowed table, and for which choice they were read. */
  let found = null;
  let foundFor = '';
  let scanning = 0;
  const byNameOn = () => pick.byName && !!pm?.byName;
  /** @type {{ value: string, text: string }[] | null} */
  let years = null;
  /**
   * D89: every project in the lists of the years searched, by name: its number in each year it's listed. A project whose
   * APPs start in a later year isn't in the first year's list, so all the years' lists are joined.
   * @type {{ value: string, text: string, numbers: Record<string, string> }[] | null}
   */
  let projects = null;
  /** Which years' lists are read so far, for the progress line. */
  let projectsRead = 0;
  /** The project box, so what was typed carries over to a search by name. @type {HTMLInputElement | null} */
  let comboInput = null;
  /** Every year from the first chosen to the latest the portal offers, oldest first. */
  const yearsFrom = () => (years && pick.year ? years.map((y) => y.value).filter((y) => startOf(y) >= startOf(pick.year)).sort((a, b) => startOf(a) - startOf(b)) : []);
  const kept = () => ({ ticked: [...ticked], chosen: [...chosen], project: { ...pick } });
  /** APP mode: the APP and Tender stages always run, so they're shown ticked and fixed. */
  const isAlways = (stage) => !!stage.always || (!!app && (stage.id === app.appStage || stage.id === app.tenderStage));
  const known = new Set(section.stages.flatMap((s) => stageGroups(profile, s).flatMap((g) => g.fields.map((f) => f.id))));
  const ticked = new Set([...(remembered?.ticked ?? []).filter((id) => section.stages.some((s) => s.id === id)), ...section.stages.filter(isAlways).map((s) => s.id)]);
  const chosen = new Set((remembered?.chosen ?? []).filter((id) => known.has(id)));
  // D94: tracing from some pages starts with fields ticked (Contract Info: Tenderer ID, insight 121); they can be unticked.
  for (const [stageId, keys] of Object.entries(traceRule?.ticks ?? {})) {
    for (const key of keys) chosen.add(choiceId(stageId, 'detail', key));
    ticked.add(stageId);
  }
  /** The fields a user can tick or untick: a search row is always kept (D85). */
  const optional = (stage) => stageGroups(profile, stage).filter((g) => g.kind !== 'list').flatMap((g) => g.fields);
  let parsed = { ids: [], repeats: 0, bad: [] };

  const input = h('textarea', { id: 'lookup-ids', rows: '6', spellcheck: 'false', autocomplete: 'off', 'aria-label': words.plural, placeholder: `Paste ${words.plural}: one per line, or separated by commas or spaces. A column copied from Excel works.` });
  const countLine = h('p', { id: 'lookup-count', class: 'hint' });
  const badLine = h('p', { id: 'lookup-bad', class: 'hint warn', hidden: true });
  const box = h('div', { id: 'lookup-estimate', class: 'estimate' });
  const reasons = h('ul', { id: 'lookup-reasons', class: 'reasons', hidden: true });
  const go = h('button', { id: 'lookup-start', type: 'button', class: 'btn filled' }, 'Start lookup');
  const agree = h('input', { id: 'lookup-agree', type: 'checkbox' });
  const agreeWords = h('span', {});
  const agreeLine = h('label', { id: 'lookup-agree-line', class: 'cluster agree', hidden: true }, agree, agreeWords);
  let mustAgree = false;
  // M15 L2: which IDs are given. The ticks carry over; the pasted IDs don't, as they're a different kind.
  const modeSwitch = section.appMode && h('div', { class: 'segmented', role: 'radiogroup', 'aria-label': 'What the IDs are', id: 'lookup-mode' },
    ...[['tender', section.input.plural], ['app', section.appMode.input.plural], ...(pm ? [['project', pm.input.name]] : [])].map(([value, label]) => h('button', {
      type: 'button', role: 'radio', 'data-mode': value, 'aria-checked': String(value === sheetMode), class: value === sheetMode ? 'on' : '',
      onclick: () => { if (value !== sheetMode) onMode(value, kept()); },
    }, label)));

  // D89: the project's three choices. The year and project lists come from the portal as they're needed.
  const yearsBox = h('div', { id: 'lookup-years-box' });
  const projectBox = h('div', { id: 'lookup-project-box' });
  function drawYears() {
    if (!years) return yearsBox.replaceChildren(h('p', { class: 'hint' }, 'Reading the financial years from e-GP…'));
    yearsBox.replaceChildren(h('select', { id: 'lookup-year', 'aria-label': 'First financial year', onchange: (e) => {
      pick.year = e.target.value;
      pick.value = '';
      pick.name = '';
      projects = null;
      drawProjects();
      loadProjects();
      refresh();
    } },
    h('option', { value: '', selected: !pick.year }, 'Choose the first year'),
    ...years.map((y) => h('option', { value: y.value, selected: y.value === pick.year }, y.text))));
  }
  // The owner's order (2026-12-06): Organisation, First financial year, Procurement Nature, Budget Type, then Project.
  // Nature and Budget Type narrow every search; for a project read by name they cut a year from about 185 pages to a few.
  const narrowBox = h('div', { id: 'lookup-narrows' });
  const narrowHint = h('p', { class: 'hint', id: 'lookup-narrow-hint' });
  const showNarrowHint = () => {
    narrowHint.textContent = pick.budget && pick.nature
      ? 'Only packages of this nature and budget type are found. Narrowed by both: a project not in e-GP\'s list takes a few pages a year to read.'
      : 'Optional: only packages of the nature and budget type chosen are found. Set both for a project that isn\'t in e-GP\'s list: a year then takes a few pages to read, not about 185 (PWD).';
  };
  function drawNarrows() {
    showNarrowHint();
    const select = (key, label) => h('div', { class: 'narrow' },
      h('label', { class: 'filter-label', for: `lookup-${key}` }, label),
      narrows
        ? h('select', { id: `lookup-${key}`, onchange: (e) => {
          pick[key] = e.target.value;
          scanning = 0;
          showNarrowHint();
          if (byNameOn()) drawProjects();
          refresh();
        } }, h('option', { value: '', selected: !pick[key] }, 'All'), ...narrows[key].map((o) => h('option', { value: o.value, selected: o.value === pick[key] }, o.text)))
        : h('p', { class: 'hint' }, 'Reading from e-GP…'));
    narrowBox.replaceChildren(select('nature', 'Procurement Nature'), select('budget', 'Budget Type'), narrowHint);
  }
  /** The organisation, nature and budget type set, as the APP search takes them. */
  const narrowFields = () => ({
    [pm.fields.department]: pick.dept?.id ?? '',
    ...(pick.nature ? { [pm.narrow.nature]: pick.nature } : {}),
    ...(pick.budget ? { [pm.narrow.budget]: pick.budget } : {}),
  });
  const scanKey = () => JSON.stringify([pick.dept?.id, pick.year, pick.budget, pick.nature]);
  function drawProjects() {
    if (byNameOn()) {
      // Not in e-GP's list: first the names these packages show (the owner's "see this list"), then key words typed.
      const typed = h('input', { id: 'lookup-project-name', type: 'text', autocomplete: 'off', spellcheck: 'false', value: pick.name, placeholder: 'Type key words of the project name', 'aria-label': 'Key words of the project name', oninput: (e) => {
        pick.name = e.target.value;
        refresh();
      } });
      const namesBox = h('div', { id: 'lookup-names' });
      const drawNames = () => {
        const ready = !!(pick.dept && pick.year && pick.budget && pick.nature);
        if (scanning) return;
        if (found && foundFor === scanKey()) {
          const list = found;
          const box = combo({ id: 'lookup-found', value: list.some((o) => o.name === pick.name) ? pick.name : '', options: [{ value: '', text: '' }, ...list.map((o) => ({ value: o.name, text: `${o.name} (${n(o.count)} ${o.count === 1 ? 'package' : 'packages'}, ${o.years.join(', ')})` }))], onChange: (value) => {
            pick.name = value;
            typed.value = value;
            drawNames();
            refresh();
          } });
          box.querySelector('input').placeholder = 'Pick a project found in these packages';
          return namesBox.replaceChildren(box, h('p', { class: 'hint' }, list.length ? `${n(list.length)} project names in these packages, from ${pick.year} on.` : 'No package here names a project.'));
        }
        namesBox.replaceChildren(
          h('button', { id: 'lookup-scan', type: 'button', class: 'btn', disabled: !ready, onclick: scan }, 'See the projects in these packages'),
          h('p', { class: 'hint' }, ready ? `Reads the packages of this organisation, nature and budget type in every year from ${pick.year} (a few pages a year) and lists the Project Names they show.` : 'Set Procurement Nature and Budget Type above first: then the packages are few enough to read here.'));
      };
      async function scan() {
        const key = scanKey();
        const token = ++scanning;
        const line = h('p', { class: 'hint', id: 'lookup-scan-progress' }, 'Reading…');
        namesBox.replaceChildren(line);
        try {
          const list = await project.names({ fields: narrowFields(), years: yearsFrom() }, (text) => { line.textContent = text; }, () => scanning === token && scanKey() === key);
          if (scanning !== token) return;
          scanning = 0;
          if (list) {
            found = list;
            foundFor = key;
          }
          drawNames();
        } catch (err) {
          scanning = 0;
          namesBox.replaceChildren(h('p', { class: 'hint warn' }, err.message));
        }
      }
      drawNames();
      return projectBox.replaceChildren(
        h('p', { class: 'sub-label' }, 'Projects found in these packages'),
        namesBox,
        h('label', { class: 'sub-label', for: 'lookup-project-name' }, 'Or type key words of the name'),
        typed,
        h('p', { class: 'hint' }, 'A package is kept when its Project Name contains these words as typed, for example 151-Bed.'),
        h('button', { id: 'lookup-by-list', type: 'button', class: 'btn text', onclick: () => {
          pick.byName = false;
          pick.name = '';
          drawProjects();
          refresh();
        } }, "Choose from e-GP's list instead"));
    }
    const byNameLink = pm.byName && h('button', { id: 'lookup-by-name', type: 'button', class: 'btn text', onclick: () => {
      pick.byName = true;
      pick.value = '';
      pick.name = comboInput?.value ?? '';
      drawProjects();
      refresh();
    } }, "Not in e-GP's list? See the projects in these packages, or type key words");
    if (!pick.year) return projectBox.replaceChildren(h('p', { class: 'hint' }, 'Choose the first financial year first.'), byNameLink || '');
    const span = yearsFrom();
    if (!projects) return projectBox.replaceChildren(h('p', { class: 'hint', id: 'lookup-project-progress' }, span.length ? `Reading the project lists from e-GP: ${projectsRead} of ${span.length} years…` : 'Reading the financial years from e-GP…'), byNameLink || '');
    const list = projects;
    const box = combo({ id: 'lookup-project', value: pick.value, options: [{ value: '', text: '' }, ...list], onChange: (value) => {
      pick.value = value;
      pick.name = list.find((o) => o.value === value)?.text ?? '';
      drawProjects();
      refresh();
    } });
    comboInput = box.querySelector('input');
    comboInput.placeholder = "Pick from e-GP's project list: type part of the name";
    projectBox.replaceChildren(box, h('p', { class: 'hint' }, `${n(list.length)} projects in e-GP's lists for ${span[0]}${span.length > 1 ? ` to ${span.at(-1)}` : ''}, of every organisation. Type to narrow.`), byNameLink || '');
  }
  /** Each year's list in turn, one request a year, joined by the project's name; the latest year's spelling is shown. */
  async function loadProjects() {
    const year = pick.year;
    const span = yearsFrom();
    if (!year || !span.length) return;
    projectsRead = 0;
    /** @type {Map<string, { value: string, text: string, numbers: Record<string, string> }>} */
    const byName = new Map();
    try {
      for (const y of span) {
        const list = await project.projects(y);
        if (pick.year !== year) return;
        for (const o of list) {
          const key = projectKey(o.text);
          if (!key) continue;
          const entry = byName.get(key) ?? { value: key, text: o.text, numbers: {} };
          entry.text = o.text;
          entry.numbers[y] = o.value;
          byName.set(key, entry);
        }
        projectsRead += 1;
        drawProjects();
      }
      projects = [...byName.values()].sort((a, b) => a.text.localeCompare(b.text));
      // A project remembered from before stays only if these years' lists still have it.
      if (pick.value && !byName.has(pick.value)) {
        pick.value = '';
        pick.name = '';
      }
      drawProjects();
      refresh();
    } catch (err) {
      projectBox.replaceChildren(h('p', { class: 'hint warn' }, `Couldn't read the projects: ${err.message}`));
    }
  }
  const projectFields = projectMode && h('div', { id: 'lookup-project-fields' },
    h('div', { class: 'filter' },
      h('label', { class: 'filter-label', for: 'lookup-org' }, 'Organisation', h('span', { class: 'req', title: 'Required' }, ' *')),
      h('button', { id: 'lookup-org', type: 'button', class: 'field-button', 'aria-haspopup': 'dialog', onclick: () => project.pickOrg({ ...kept(), mode: 'project' }) },
        h('span', { class: pick.dept ? 'tree-value' : 'tree-value empty' }, pick.dept?.name ?? 'Not chosen'), icon('chevronRight'))),
    h('div', { class: 'filter' },
      h('label', { class: 'filter-label', for: 'lookup-year' }, 'First financial year', h('span', { class: 'req', title: 'Required' }, ' *')),
      yearsBox,
      h('p', { class: 'hint' }, 'Every year from this one to the latest e-GP offers is searched.')),
    pm?.narrow && h('div', { class: 'filter' }, narrowBox),
    h('div', { class: 'filter' },
      h('label', { class: 'filter-label', for: 'lookup-project' }, 'Project', h('span', { class: 'req', title: 'Required' }, ' *')),
      projectBox));
  if (projectMode) {
    drawYears();
    if (pm.narrow) drawNarrows();
    drawProjects();
    if (pm.narrow) project.narrows().then((lists) => {
      narrows = lists;
      // Kept only while e-GP still offers them.
      if (pick.budget && !lists.budget.some((o) => o.value === pick.budget)) pick.budget = '';
      if (pick.nature && !lists.nature.some((o) => o.value === pick.nature)) pick.nature = '';
      drawNarrows();
      if (byNameOn()) drawProjects();
      refresh();
    }, () => {});
    project.years().then((list) => {
      years = list;
      drawYears();
      drawProjects();
      refresh();
      loadProjects();
    }, (err) => yearsBox.replaceChildren(h('p', { class: 'hint warn' }, `Couldn't read the financial years: ${err.message}`)));
  }
  /** Redraws of each stage's ticks and counts. */
  const shows = [];

  function refresh() {
    parsed = projectMode ? { ids: yearsFrom(), repeats: 0, bad: [] } : from ? { ids: from.searches.map((x) => x.key), repeats: 0, bad: [] } : parseIds(input.value, words.pattern);
    const count = parsed.ids.length;
    countLine.textContent = projectMode ? (count ? `${n(count)} financial ${count === 1 ? 'year' : 'years'} searched: ${parsed.ids[0]}${count > 1 ? ` to ${parsed.ids.at(-1)}` : ''}.` : '') : trace ? `${n(from.rows)} ${from.rows === 1 ? 'row' : 'rows'}, as the portal counts them now. Each Tender ID among them is traced once.` : from ? `${n(from.rows)} ${from.rows === 1 ? 'package' : 'packages'}, as the portal counts them now.` : count === 0 ? `No ${words.plural} yet.` : `${n(count)} ${count === 1 ? words.name : words.plural}${parsed.repeats ? `; ${n(parsed.repeats)} ${parsed.repeats === 1 ? 'repeat' : 'repeats'} left out` : ''}.`;
    badLine.hidden = !parsed.bad.length;
    badLine.textContent = parsed.bad.length ? `Not ${words.plural}, left out: ${parsed.bad.slice(0, 8).join(', ')}${parsed.bad.length > 8 ? ` and ${n(parsed.bad.length - 8)} more` : ''}.` : '';
    for (const show of shows) show();
    const cfg = lookupConfig(profile, { ticked: [...ticked], chosen: [...chosen], mode, trace }, {}, { loggedIn });
    const why = [];
    if (projectMode) {
      if (!pick.dept) why.push('Choose the organisation.');
      if (!pick.year) why.push('Choose the first financial year.');
      if (byNameOn() ? pick.name.trim().length < 3 : !pick.value) why.push(byNameOn() ? 'Type at least 3 letters of the project name.' : 'Choose the project.');
    } else if (!count) why.push(`Paste at least one ${words.name}.`);

    reasons.replaceChildren(...why.map((r) => h('li', {}, r)));
    reasons.hidden = !why.length;
    if (trace && cfg.stages.length) {
      // D93: no size cap. The time is shown; over 6 hours the run goes in sprints, over 24 hours Start needs a tick.
      const pages = Math.max(1, from.pages ?? 1);
      const time = estimateTrace({ pacing, cfg, rows: Math.max(1, from.rows), pages });
      box.replaceChildren(...[
        h('b', {}, time.text),
        h('span', { class: 'parts' }, `First the search's list (${n(pages)} ${pages === 1 ? 'page' : 'pages'}), then for each tender: ${cfg.order.slice(1).map((id) => cfg.stages.find((s) => s.id === id).name).join(', ')}, stage by stage. Less where a stage is skipped by Status, or where a tender shows on several rows.`),
        time.sprints > 1 && h('p', { class: 'hint', id: 'lookup-sprints' }, `In about ${time.sprints} sprints of up to ${pacing.sprintHours} hours. The run pauses after each one; Resume starts the next. One file at the end. Progress is saved if you stop.`),
      ].filter(Boolean));
      mustAgree = time.level === 'unrealistic';
      agreeWords.textContent = `I understand this will take ${time.text.replace(/^About /, 'about ')}. Tick to start.`;
    } else if (from && cfg.stages.length) {
      const time = estimateLookupApp({ pacing, cfg, packages: Math.max(1, from.rows) });
      box.replaceChildren(
        h('b', {}, time.text),
        h('span', { class: 'parts' }, `First the package list, then for each package: ${cfg.order.slice(1).map((id) => cfg.stages.find((s) => s.id === id).name).join(', ')}, stage by stage.`));
      mustAgree = time.level === 'unrealistic';
      agreeWords.textContent = `I understand this will take ${time.text.replace(/^About /, 'about ')}. Tick to start.`;
    } else if (count && cfg.stages.length && app) {
      // The packages are known only once each APP is read, so the time is given per 10 packages (M15 L2).
      const time = estimateLookupApp({ pacing, cfg });
      box.replaceChildren(
        h('b', {}, `${time.text} for every 10 packages`),
        h('span', { class: 'parts' }, `First each APP's package list, then for each package: ${cfg.order.slice(1).map((id) => cfg.stages.find((s) => s.id === id).name).join(', ')}, stage by stage. An APP often has 10 to 40 packages. The run shows the time left once the lists are read.`));
      mustAgree = false;
    } else if (count && cfg.stages.length) {
      const time = estimateLookup({ pacing, count, cfg });
      const pages = cfg.stages.filter((s) => s.detail).length;
      box.replaceChildren(...[
        h('b', {}, time.text),
        h('span', { class: 'parts' }, `At most ${n(cfg.stages.length + pages)} requests for each ${words.name}: ${cfg.order.map((id) => cfg.stages.find((s) => s.id === id).name).join(', ')}, stage by stage${pages ? `, with ${pages} detail ${pages === 1 ? 'page' : 'pages'}` : ''}. Fewer where a stage is skipped by Status.`),
        time.batch && h('p', { class: 'hint warn', id: 'lookup-batch' }, `Over 6 hours. To keep a run to one sitting, give about ${n(time.batch)} ${words.plural} at a time. Progress is saved if you stop.`),
        time.sprints > 1 && h('p', { class: 'hint' }, `In about ${time.sprints} sprints of up to ${pacing.sprintHours} hours. The run pauses after each one; Resume starts the next. One file at the end.`),
      ].filter(Boolean));
      mustAgree = time.level === 'unrealistic';
      agreeWords.textContent = `I understand this will take ${time.text.replace(/^About /, 'about ')}. Tick to start.`;
    } else {
      box.replaceChildren(h('b', {}, 'Time: shown once IDs and a stage are chosen'));
      mustAgree = false;
    }
    agreeLine.hidden = !mustAgree;
    if (!mustAgree) agree.checked = false;
    agreeLine.classList.remove('asked');
    go.disabled = why.length > 0;
  }
  input.addEventListener('input', refresh);
  agree.addEventListener('change', refresh);

  const stageBlocks = section.stages.map((stage) => {
    const groups = stageGroups(profile, stage);
    const all = optional(stage);
    const rowFields = groups.filter((g) => g.kind === 'list').flatMap((g) => g.fields).length;
    const stageBox = h('input', { type: 'checkbox', 'data-stage': stage.id, 'aria-label': `${stage.name} stage`, ...(isAlways(stage) ? { checked: true, disabled: true } : {}) });
    const summary = h('small', { 'data-stage-count': stage.id });
    const groupBlocks = groups.map((group) => {
      const count = h('small', { 'data-count': group.id });
      if (group.kind === 'list') {
        // D85: always kept, so shown ticked and fixed.
        count.textContent = `All ${group.fields.length} fields, always kept`;
        const fixed = h('div', { class: 'cluster-fields', hidden: true, id: `fields-${group.id.replace('.', '-')}` },
          ...group.fields.map((f) => h('label', { class: 'cluster-field' }, h('input', { type: 'checkbox', checked: true, disabled: true, 'data-field': f.id }), h('span', {}, f.header))));
        return h('div', { class: 'cluster-group' },
          h('div', { class: 'cluster-head' }, fold(`Show the fields of ${stage.name}: ${group.name}`, fixed), h('label', { class: 'cluster' }, h('input', { type: 'checkbox', checked: true, disabled: true, 'data-group': group.id, 'aria-label': `All of ${stage.name}: ${group.name}` }), h('span', {}, group.name, count))),
          fixed);
      }
      const groupBox = h('input', { type: 'checkbox', 'data-group': group.id, 'aria-label': `All of ${stage.name}: ${group.name}` });
      const boxes = group.fields.map((f) => h('input', { type: 'checkbox', 'data-field': f.id, onchange: (e) => {
        if (e.target.checked) {
          chosen.add(f.id);
          ticked.add(stage.id);
        } else {
          chosen.delete(f.id);
        }
        refresh();
      } }));
      shows.push(() => {
        const on = group.fields.filter((f) => chosen.has(f.id)).length;
        groupBox.checked = on === group.fields.length;
        groupBox.indeterminate = on > 0 && on < group.fields.length;
        count.textContent = on === 0 ? `${group.fields.length} fields` : on === group.fields.length ? `All ${group.fields.length} fields` : `${on} of ${group.fields.length} fields`;
        boxes.forEach((b, i) => { b.checked = chosen.has(group.fields[i].id); });
      });
      groupBox.addEventListener('change', () => {
        for (const f of group.fields) {
          if (groupBox.checked) chosen.add(f.id);
          else chosen.delete(f.id);
        }
        if (groupBox.checked) ticked.add(stage.id);
        refresh();
      });
      const list = h('div', { class: 'cluster-fields', hidden: true, id: `fields-${group.id.replace('.', '-')}` },
        ...group.fields.map((f, i) => h('label', { class: 'cluster-field' }, boxes[i], h('span', {}, f.header.replace(/^Older: /, '')))));
      return h('div', { class: 'cluster-group' },
        h('div', { class: 'cluster-head' }, fold(`Show the fields of ${stage.name}: ${group.name}`, list), h('label', { class: 'cluster' }, groupBox, h('span', {}, group.name, count))),
        list);
    });
    shows.push(() => {
      stageBox.checked = ticked.has(stage.id);
      const on = all.filter((f) => chosen.has(f.id)).length;
      const row = `search row (${rowFields} fields)`;
      summary.textContent = !ticked.has(stage.id) ? `${groups.length} groups, ${rowFields + all.length} fields` : on === all.length ? `Everything: ${row} and all ${all.length} detail fields` : on ? `Its ${row} and ${on} of ${all.length} detail fields` : isAlways(stage) ? `Always: its ${row}${app ? ', and its page is read' : ''}. Open it to keep more fields` : `Its ${row} only`;
    });
    stageBox.addEventListener('change', () => {
      // D85: a stage ticked takes all its fields; untick what isn't wanted.
      if (stageBox.checked) {
        ticked.add(stage.id);
        for (const f of all) chosen.add(f.id);
      } else {
        ticked.delete(stage.id);
        for (const f of all) chosen.delete(f.id);
      }
      refresh();
    });
    const preset = (traceRule?.ticks?.[stage.id] ?? []).map((key) => all.find((f) => f.key === key)?.header).filter(Boolean);
    const later = [stage.skipWhen && `Not checked for tenders whose Status is ${stage.skipWhen.label}`, stage.needsFound && `nor where ${section.stages.find((s) => s.id === stage.needsFound)?.name ?? stage.needsFound} found none`].filter(Boolean);
    const body = h('div', { class: 'stage-body', hidden: true, id: `stage-${stage.id}` },
      !app && stage.from && h('p', { class: 'hint' }, `Found through the notice, so the Tender stage's notice is read too.`),
      traceRule?.prefill === stage.id && h('p', { class: 'hint' }, `Each tender's row comes from your search itself, so it isn't searched for again.`),
      preset.length > 0 && h('p', { class: 'hint', 'data-ticks': stage.id }, `${preset.join(', ')} ${preset.length === 1 ? 'comes' : 'come'} ticked.${traceRule.ticksWhy ? ` ${traceRule.ticksWhy}` : ''}`),
      app && stage.id === app.tenderStage && h('p', { class: 'hint' }, `Each package's tender is searched for by its office, nature, method, type, budget and planned date, then confirmed on the notice: its App ID and Package No. must match.`),
      later.length > 0 && h('p', { class: 'hint' }, `${later.join(', ')}: none can exist yet.`),
      ...groupBlocks);
    return h('div', { class: 'stage-group', 'data-stage-block': stage.id },
      h('div', { class: 'cluster-head' }, fold(`Show the groups of ${stage.name}`, body), h('label', { class: 'cluster stage' }, stageBox, h('span', {}, h('b', {}, stage.name), summary))),
      body);
  });

  refresh();
  go.addEventListener('click', () => {
    if (mustAgree && !agree.checked) {
      agreeLine.classList.add('asked');
      agree.focus({ preventScroll: true });
      return;
    }
    go.disabled = true;
    if (projectMode) {
      // D89: one APP search per year, by organisation, year and project; the first year's project number is known.
      const f = pm.fields;
      const list = parsed.ids;
      // Each year's number is known from its list; a year whose list hasn't the project is looked at again by the run, and skipped.
      const numbers = projects?.find((o) => o.value === pick.value)?.numbers ?? {};
      const name = pick.name.trim();
      // D90: by the name typed, each year is searched by organisation and year only, and the packages kept by Project Name.
      // The nature and budget type chosen narrow every year's search, whichever way the project was chosen.
      const searches = list.map((y) => (byNameOn()
        ? { key: y, label: y, projectText: name, fields: { ...narrowFields(), [f.year]: y } }
        : { key: y, label: y, project: pick.name, fields: { ...narrowFields(), [f.year]: y, ...(numbers[y] ? { [f.project]: numbers[y] } : {}) } }));
      const years = `${list[0]}${list.length > 1 ? ` to ${list.at(-1)}` : ''}`;
      const narrowed = [narrows?.nature.find((o) => o.value === pick.nature)?.text, narrows?.budget.find((o) => o.value === pick.budget)?.text].filter(Boolean);
      const where = `${pick.dept.name}${narrowed.length ? `; ${narrowed.join(', ')} only` : ''}`;
      const text = byNameOn() ? `Project Name containing "${name}" (${where}), ${years}` : `${pick.name} (${where}), ${years}`;
      onStart({ mode, sheetMode, project: { ...pick }, from: { searches, text, rows: 0, project: true, byName: byNameOn() }, ids: list, repeats: 0, bad: [], ticked: section.stages.map((s) => s.id).filter((id) => ticked.has(id)), chosen: [...chosen] });
      return;
    }
    onStart({ mode, from, ids: parsed.ids, repeats: parsed.repeats, bad: parsed.bad, ticked: section.stages.map((s) => s.id).filter((id) => ticked.has(id)), chosen: [...chosen] });
  });

  const sheet = h('div', { class: 'sheet', style: 'display:contents', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Lookup by ID' },
    h('header', { class: 'sheet-head' },
      h('h2', {}, trace ? 'Trace each tender' : from ? 'Trace to tenders' : projectMode ? 'Lookup by Project' : 'Lookup by ID'),
      h('button', { id: 'lookup-close', type: 'button', class: 'icon-btn', 'aria-label': 'Close', onclick: onClose }, icon('close'))),
    h('div', { class: 'plan-body' },
      !from && modeSwitch,
      h('p', { class: 'plan-sub' }, trace
        ? `Every tender in your ${from.flowName} search is followed through its notice, APP, contract and experience record. One row per tender in the file.`
        : from
        ? `Every package of your APP page search is traced to its tender, contract and experience record. One row per package in the file.`
        : projectMode
        ? `Project > APP > Tender: choose an organisation, the first financial year and a project. Every year from that one to the latest e-GP offers is searched for the project's APPs, and each package is traced to its tender, contract and experience record. One row per package in the file.`
        : app
        ? `Give APP IDs: each APP's packages are listed, and each package is traced to its tender, contract and experience record. One row per package in the file.`
        : `Follow ${words.plural} you already have through their APP, notice, contract and experience record. One row per ${words.name} in the file.`),
      h('div', { class: 'meta' }, h('span', { id: 'lookup-login', class: loggedIn ? 'chip on' : 'chip' }, loggedIn ? 'Logged in' : 'Logged out')),
      // D86: logged out, LTM and RFQ tenders are hidden, so APP mode leaves those packages out rather than search for them.
      !loggedIn && app && banner('warn', `LTM and RFQ tenders aren't listed when logged out, so packages with those methods are left out. The file says so for each, for example "Left out: LTM, needs login". Log in to e-GP in this tab to include them.`, 'LTM and RFQ packages will be left out'),
      // A Tender Info search logged out doesn't list LTM tenders at all, so there's nothing of theirs to trace (D23).
      !loggedIn && traceRule?.prefill && banner('warn', `LTM tenders aren't listed on ${from.flowName} when logged out, so they aren't in this search. Log in to e-GP in this tab to include them.`, 'Some tenders will be missing'),
      !loggedIn && !app && !traceRule?.prefill && banner('warn', `LTM tenders aren't listed and their notices don't open when logged out, so their Tender and APP stages come back empty. Their contracts and experience records are still found. Log in to e-GP in this tab for the full picture.`, 'Some tenders will be missing'),
      h('h3', { class: 'plan-h' }, trace ? `Your ${from.flowName} search` : from ? 'Your APP search' : projectMode ? 'Organisation, year and project' : words.plural),
      from ? h('p', { id: 'lookup-from', class: 'plan-sub' }, from.text) : projectMode ? projectFields : input,
      countLine, badLine,
      h('h3', { class: 'plan-h' }, 'Stages'),
      h('p', { class: 'hint' }, app
        ? 'Run stage by stage: every APP\'s list first, then APP, Tender, Contract and Experience for every package. A ticked stage takes all its fields; open it to untick what you don\'t need. Its search row is always kept.'
        : trace
        ? 'Run stage by stage: first the search\'s list, then Tender for every tender in it, then APP, Contract and Experience. A ticked stage takes all its fields; open it to untick what you don\'t need. Its search row is always kept.'
        : 'Run stage by stage: Tender for every ID first, then APP, Contract and Experience. A ticked stage takes all its fields; open it to untick what you don\'t need. Its search row is always kept.'),
      ...stageBlocks),
    h('footer', { class: 'plan-end' }, reasons, box, agreeLine,
      h('div', { class: 'plan-foot' },
        h('button', { type: 'button', class: 'btn text', onclick: onClose }, 'Back'),
        go)));
  return sheet;
}
