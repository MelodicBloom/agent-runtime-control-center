export function assessRecovery(input) {
  const {objectiveId, predecessor, step, failureReceipt, approved, options, independent, attempts} = input;
  if (![objectiveId, predecessor, step, failureReceipt, approved?.constraintsId, approved?.criteriaId].every(v => typeof v === 'string' && v.trim()) ||
      !Array.isArray(approved.effects) || !Array.isArray(options) || !Array.isArray(independent) || !Array.isArray(attempts)) {
    return {decision:'RECORD_MISSING_CONTEXT', affectedGate:'open', selected:[], independent:[]};
  }
  const history = attempts.map(a => ({method:a.method, evidence:a.evidence, outcome:a.outcome, receipt:a.receipt}));
  const evaluated = options.map(o => {
    let reason;
    if (!o.method || !o.evidence) reason='missing method or changed input evidence';
    else if (attempts.some(a => a.method === o.method && a.evidence === o.evidence)) reason='already attempted with this evidence';
    else if (!Array.isArray(o.effects) || o.effects.some(effect => !approved.effects.includes(effect))) reason='effect outside approved scope';
    else if (o.constraintsId !== approved.constraintsId || o.criteriaId !== approved.criteriaId) reason='requirements changed or not pinned';
    else if (o.verifiable !== true) reason='no reproducible check';
    else if (!['full','partial'].includes(o.coverage)) reason='proof coverage unknown';
    else if (o.coverage === 'partial' && !o.remainingGate) reason='partial result lacks an open gate';
    return {...o, disposition:reason ? 'excluded' : 'eligible', ...(reason ? {reason} : {})};
  });
  const full = evaluated.filter(o => o.disposition === 'eligible' && o.coverage === 'full');
  const partial = evaluated.filter(o => o.disposition === 'eligible' && o.coverage === 'partial');
  const selected = (full.length ? full : partial).map(o => o.method);
  // Caller supplies normalized authorization and prerequisites for independent work.
  const parallel = independent.filter(o => o.authorized === true && o.dependsOnFailedStep === false).map(o => o.id);
  const decision = full.length ? 'CONTINUE_SAME_RUN' : partial.length ? 'CONTINUE_PARTIAL' : 'HOLD_AFFECTED_STEP';
  return {objectiveId, predecessor, step, failureReceipt, decision, selected, independent:parallel, history,
    evaluated, affectedGate:'open',
    next: full.length > 1 ? 'Compare eligible approaches against the same criteria; test coexistence if both pass.'
      : full.length ? 'Run the alternate method and record observed outcome and evidence.'
      : partial.length ? 'Run the partial check and record exactly which gate remains open.'
      : 'Finish independent work; escalate only a specific missing permission or judgment, or checkpoint the blocker.'};
}

import {createHash} from 'node:crypto';
const breadcrumbFields=['objectiveId','step','intention','reasoning','method','evidence','outcome','next','remainingGate'];
function breadcrumbBody(attempt, previous) {
  const fields=Object.fromEntries(breadcrumbFields.map(key=>[key,attempt[key]]));
  if (!Object.values(fields).every(v=>typeof v==='string' && v.trim())) throw Error('incomplete attempt receipt');
  return {previous,...fields};
}
const hash=body=>createHash('sha256').update(JSON.stringify(body)).digest('hex');
export function verifyBreadcrumbs(entries) {
  try {
    let prev=null;
    for(const entry of entries) {
      if(entry.previous!==prev || entry.receipt!==hash(breadcrumbBody(entry,prev))) return false;
      prev=entry.receipt;
    }
    return true;
  } catch { return false; }
}
export function appendBreadcrumb(entries, attempt) {
  if (!Array.isArray(entries) || !verifyBreadcrumbs(entries)) throw Error('invalid prior receipt chain');
  if (entries.length && entries[0].objectiveId!==attempt.objectiveId) throw Error('cannot switch objective');
  const body=breadcrumbBody(attempt,entries.at(-1)?.receipt??null);
  return [...entries,{...body,receipt:hash(body)}];
}
