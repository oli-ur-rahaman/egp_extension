// @ts-nocheck: draws from the profile's free-form JSON. Behaviour is covered by tests/e2e/lookup.spec.js.
// M15 Lookup by ID (D57, D85; L2 APP IDs, D86): paste IDs, tick stages, open a stage to its groups and a group to its fields, see the time, start.
// D85: Tender is always run; every stage's search row is always kept; ticking a stage takes all its fields, to untick from.

import { estimateLookup, estimateLookupApp, lookupConfig, parseIds, stageGroups } from '../shared/lookup.js';
import { h, icon } from './icons.js';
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
 * @param {{ profile: any, loggedIn: boolean, remembered: { ticked?: string[], chosen?: string[], mode?: string } | null, from?: any, onStart: (choice: any) => void, onClose: () => void }} input
 */
export function buildLookupSheet(input) {
  const holder = h('div', { style: 'display:contents' });
  const draw = (remembered) => holder.replaceChildren(buildSheet({ ...input, remembered, onMode: (mode, kept) => draw({ ...kept, mode }) }));
  draw(input.remembered);
  return holder;
}

function buildSheet({ profile, loggedIn, remembered, onStart, onClose, onMode, from = null }) {
  const section = profile.lookup;
  const pacing = profile.pageStates.pacing;
  // M15-T16: from an APP page search (Project > APP > Tender), the packages are that search's; always APP mode.
  const app = section.appMode && (from || remembered?.mode === 'app') ? section.appMode : null;
  const mode = app ? 'app' : 'tender';
  const words = app ? app.input : section.input;
  /** APP mode: the APP and Tender stages always run, so they're shown ticked and fixed. */
  const isAlways = (stage) => !!stage.always || (!!app && (stage.id === app.appStage || stage.id === app.tenderStage));
  const known = new Set(section.stages.flatMap((s) => stageGroups(profile, s).flatMap((g) => g.fields.map((f) => f.id))));
  const ticked = new Set([...(remembered?.ticked ?? []).filter((id) => section.stages.some((s) => s.id === id)), ...section.stages.filter(isAlways).map((s) => s.id)]);
  const chosen = new Set((remembered?.chosen ?? []).filter((id) => known.has(id)));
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
    ...[['tender', section.input.plural], ['app', section.appMode.input.plural]].map(([value, label]) => h('button', {
      type: 'button', role: 'radio', 'data-mode': value, 'aria-checked': String(value === mode), class: value === mode ? 'on' : '',
      onclick: () => { if (value !== mode) onMode(value, { ticked: [...ticked], chosen: [...chosen] }); },
    }, label)));
  /** Redraws of each stage's ticks and counts. */
  const shows = [];

  function refresh() {
    parsed = from ? { ids: from.searches.map((x) => x.key), repeats: 0, bad: [] } : parseIds(input.value, words.pattern);
    const count = parsed.ids.length;
    countLine.textContent = from ? `${n(from.rows)} ${from.rows === 1 ? 'package' : 'packages'}, as the portal counts them now.` : count === 0 ? `No ${words.plural} yet.` : `${n(count)} ${count === 1 ? words.name : words.plural}${parsed.repeats ? `; ${n(parsed.repeats)} ${parsed.repeats === 1 ? 'repeat' : 'repeats'} left out` : ''}.`;
    badLine.hidden = !parsed.bad.length;
    badLine.textContent = parsed.bad.length ? `Not ${words.plural}, left out: ${parsed.bad.slice(0, 8).join(', ')}${parsed.bad.length > 8 ? ` and ${n(parsed.bad.length - 8)} more` : ''}.` : '';
    for (const show of shows) show();
    const cfg = lookupConfig(profile, { ticked: [...ticked], chosen: [...chosen], mode }, {}, { loggedIn });
    const why = [];
    if (!count) why.push(`Paste at least one ${words.name}.`);

    reasons.replaceChildren(...why.map((r) => h('li', {}, r)));
    reasons.hidden = !why.length;
    if (from && cfg.stages.length) {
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
    const later = [stage.skipWhen && `Not checked for tenders whose Status is ${stage.skipWhen.label}`, stage.needsFound && `nor where ${section.stages.find((s) => s.id === stage.needsFound)?.name ?? stage.needsFound} found none`].filter(Boolean);
    const body = h('div', { class: 'stage-body', hidden: true, id: `stage-${stage.id}` },
      !app && stage.from && h('p', { class: 'hint' }, `Found through the notice, so the Tender stage's notice is read too.`),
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
    onStart({ mode, from, ids: parsed.ids, repeats: parsed.repeats, bad: parsed.bad, ticked: section.stages.map((s) => s.id).filter((id) => ticked.has(id)), chosen: [...chosen] });
  });

  const sheet = h('div', { class: 'sheet', style: 'display:contents', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Lookup by ID' },
    h('header', { class: 'sheet-head' },
      h('h2', {}, from ? 'Trace to tenders' : 'Lookup by ID'),
      h('button', { id: 'lookup-close', type: 'button', class: 'icon-btn', 'aria-label': 'Close', onclick: onClose }, icon('close'))),
    h('div', { class: 'plan-body' },
      !from && modeSwitch,
      h('p', { class: 'plan-sub' }, from
        ? `Project > APP > Tender: every package of your APP page search is traced to its tender, contract and experience record. One row per package in the file.`
        : app
        ? `Give APP IDs: each APP's packages are listed, and each package is traced to its tender, contract and experience record. One row per package in the file.`
        : `Follow ${words.plural} you already have through their APP, notice, contract and experience record. One row per ${words.name} in the file.`),
      h('div', { class: 'meta' }, h('span', { id: 'lookup-login', class: loggedIn ? 'chip on' : 'chip' }, loggedIn ? 'Logged in' : 'Logged out')),
      // D86: logged out, LTM and RFQ tenders are hidden, so APP mode leaves those packages out rather than search for them.
      !loggedIn && app && banner('warn', `LTM and RFQ tenders aren't listed when logged out, so packages with those methods are left out. The file says so for each, for example "Left out: LTM, needs login". Log in to e-GP in this tab to include them.`, 'LTM and RFQ packages will be left out'),
      !loggedIn && !app && banner('warn', `LTM tenders aren't listed and their notices don't open when logged out, so their Tender and APP stages come back empty. Their contracts and experience records are still found. Log in to e-GP in this tab for the full picture.`, 'Some tenders will be missing'),
      h('h3', { class: 'plan-h' }, from ? 'Your APP search' : words.plural),
      from ? h('p', { id: 'lookup-from', class: 'plan-sub' }, from.text) : input,
      countLine, badLine,
      h('h3', { class: 'plan-h' }, 'Stages'),
      h('p', { class: 'hint' }, app
        ? 'Run stage by stage: every APP\'s list first, then APP, Tender, Contract and Experience for every package. A ticked stage takes all its fields; open it to untick what you don\'t need. Its search row is always kept.'
        : 'Run stage by stage: Tender for every ID first, then APP, Contract and Experience. A ticked stage takes all its fields; open it to untick what you don\'t need. Its search row is always kept.'),
      ...stageBlocks),
    h('footer', { class: 'plan-end' }, reasons, box, agreeLine,
      h('div', { class: 'plan-foot' },
        h('button', { type: 'button', class: 'btn text', onclick: onClose }, 'Back'),
        go)));
  return sheet;
}
