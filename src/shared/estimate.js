// D27: how long a run will take, from its real size. Always a range. Never promises; never goes faster to shorten it.

const HOUR = 3600;

/** @param {number} seconds */
export function roundTime(seconds) {
  if (seconds < 90) return 'under 2 minutes';
  if (seconds < HOUR) return `${Math.round(seconds / 60)} minutes`;
  const hours = seconds / HOUR;
  if (hours < 48) {
    const rounded = hours < 10 ? Math.round(hours * 2) / 2 : Math.round(hours);
    return `${rounded} hour${rounded === 1 ? '' : 's'}`;
  }
  return `${Math.round(hours / 24)} days`;
}

/**
 * @param {{ pacing: any, listRequests: number, detailRequests: number }} input
 * @returns {{ low: number, high: number, text: string, listText: string, detailText: string, level: 'ok' | 'long' | 'unrealistic', sprints: number }}
 */
export function estimate({ pacing, listRequests, detailRequests }) {
  const pace = pacing.paceMs / 1000 + pacing.jitterMs / 2000;
  const listTime = listRequests * (pace + pacing.listSeconds);
  const detailTime = detailRequests * (pace + pacing.detailSeconds);
  const low = listTime + detailTime;
  const high = low * 1.5;
  const lowText = roundTime(low);
  const highText = roundTime(high);
  return {
    low,
    high,
    // "About under 2 minutes to 2 minutes" reads badly: a short run says "Up to" or "Under".
    text: lowText.startsWith('under') ? (highText.startsWith('under') ? 'Under 2 minutes' : `Up to ${highText}`) : lowText === highText ? `About ${lowText}` : `About ${lowText} to ${highText}`,
    listText: roundTime(listTime),
    detailText: roundTime(detailTime),
    level: low > 24 * HOUR ? 'unrealistic' : low > 6 * HOUR ? 'long' : 'ok',
    // D27: the run pauses after each sprint of collecting; one file at the end.
    sprints: pacing.sprintHours ? Math.max(1, Math.ceil(low / (pacing.sprintHours * HOUR))) : 1,
  };
}

/**
 * Time left in a run, from the speed measured so far.
 * @param {any} run
 * @returns {string | null}
 */
export function timeLeft(run) {
  if (run.requests < 3 || run.status !== 'running') return null;
  // M15, D85: from the time each ID's stage has taken so far, over the stages still to go.
  if (run.lookup?.cfg.mode === 'app') {
    // M15 L2: the packages are known once the APP lists are read; until then, no time can be given.
    if (!run.lookup.pass) return null;
    const all = run.lookup.total + (run.lookup.packages ?? 0) * (run.lookup.cfg.order.length - 1);
    const steps = run.lookup.steps ?? 0;
    return steps ? roundTime(((run.activeMs / steps) * Math.max(0, all - steps)) / 1000) : null;
  }
  if (run.lookup?.cfg.trace) {
    // M15-T15: the tenders are known once the search is read; until then, no time can be given.
    if (!run.lookup.pass) return null;
    const inputs = run.lookup.inputs ?? 1;
    const all = inputs + run.lookup.total * (run.lookup.cfg.order.length - 1);
    const steps = run.lookup.steps ?? 0;
    return steps > inputs ? roundTime(((run.activeMs / steps) * Math.max(0, all - steps)) / 1000) : null;
  }
  if (run.lookup) {
    const all = run.lookup.total * run.lookup.cfg.order.length;
    const steps = run.lookup.steps ?? 0;
    return steps ? roundTime(((run.activeMs / steps) * (all - steps)) / 1000) : null;
  }
  const perRequest = run.activeMs / run.requests;
  let left;
  if (run.phase === 'report') left = run.offices.length - run.officeIndex;
  else if (run.phase === 'list') left = Math.max(0, run.totalPages - run.page) + run.clusters.length * (run.expected ?? 0);
  else if (run.phase === 'detail') left = Math.max(0, run.stats.detailTotal - run.stats.detailDone - run.stats.detailFailed - run.stats.refused);
  else return null;
  return roundTime((left * perRequest) / 1000);
}

/** How far along a run is, 0 to 1. @param {any} run */
export function progressOf(run) {
  if (run.phase === 'done' && run.status !== 'stopped') return 1;
  if (run.offices) return run.officeIndex / Math.max(1, run.offices.length);
  if (run.lookup?.cfg.mode === 'app') {
    // Reading the APP lists is the first 5%; the packages' stages the rest.
    const { total, packages = 0, steps = 0, pass = 0 } = run.lookup;
    if (!total) return 0;
    if (!pass) return Math.min(0.05, (0.05 * steps) / total);
    const rest = packages * (run.lookup.cfg.order.length - 1);
    return rest ? Math.min(1, 0.05 + (0.95 * (steps - total)) / rest) : 1;
  }
  if (run.lookup?.cfg.trace) {
    // M15-T15: reading the search is the first 5%; the tenders' stages the rest.
    const { total, steps = 0, pass = 0 } = run.lookup;
    const inputs = run.lookup.inputs ?? 1;
    if (!pass) return Math.min(0.05, (0.05 * steps) / inputs);
    const rest = total * (run.lookup.cfg.order.length - 1);
    return rest ? Math.min(1, 0.05 + (0.95 * (steps - inputs)) / rest) : 1;
  }
  if (run.lookup) return run.lookup.total ? Math.min(1, (run.lookup.steps ?? 0) / (run.lookup.total * run.lookup.cfg.order.length)) : 0;
  const details = run.clusters.length ? run.expected ?? run.stats.rows : 0;
  const listPages = Math.max(1, run.totalPages);
  const done = run.phase === 'list' && run.sweep === 1 ? run.page - 1 : listPages;
  const detailsDone = run.stats.detailDone + run.stats.detailFailed + run.stats.refused;
  return Math.min(1, (done + detailsDone) / Math.max(1, listPages + details));
}
