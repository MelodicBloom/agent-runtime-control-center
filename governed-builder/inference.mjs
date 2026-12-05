// Evidence-bounded inference, not an authorization or a general-purpose model.
const valid = x => x && typeof x.value==='string' && x.value.length && typeof x.ref==='string' && x.ref.length;
const refs = (...xs) => [...new Set(xs.filter(valid).map(x=>x.ref))].sort();
export function inferContinuation(x) {
  const hypotheses=[];
  if(valid(x.currentBase)&&valid(x.testedBase)) {
    const differs=x.currentBase.value!==x.testedBase.value;
    if(differs) hypotheses.push({id:'base-drift',status:'supported',evidence:refs(x.currentBase,x.testedBase),
      explanation:'The prior proof may remain valid for its recorded base but does not cover the current base.',
      discriminator:'Reconcile or test the same objective against the current base and compare scoped receipts.'});
  }
  if(valid(x.firstObjective)&&valid(x.nextObjective)&&x.firstObjective.value===x.nextObjective.value) {
    const overlaps=(x.firstPaths??[]).filter(valid).filter(a=>(x.nextPaths??[]).some(b=>valid(b)&&a.value===b.value));
    if(overlaps.length) {
      const current=(x.nextPaths??[]).filter(p=>valid(p)&&overlaps.some(a=>a.value===p.value));
      const scoped=valid(x.scopeSplit);
      hypotheses.push({id:'implementation-overlap',status:scoped?'counterevidence':'supported',
        evidence:refs(x.firstObjective,x.nextObjective,...overlaps,...current,x.scopeSplit),
        explanation:scoped?'The objective and surface overlap, but an explicit scope split can justify both paths.':'The objective and surface overlap; a continuation may reuse existing work rather than replace it.',
        discriminator:'Compare behavior and acceptance coverage, not just filenames; preserve unique tests and unresolved findings.'});
    }
  }
  if(valid(x.reviewFinding)&&valid(x.currentBehavior)&&x.reviewFinding.value===x.currentBehavior.value) {
    hypotheses.push({id:'finding-carried-forward-unresolved',status:'supported',evidence:refs(x.reviewFinding,x.currentBehavior),
      explanation:'The behavior flagged in review is still present in the later implementation.',
      discriminator:'Run a regression that would fail on the flagged behavior and pass on the revised implementation.'});
  }
  return {hypotheses, unknowns:['Why a person or agent selected a new branch unless an attributable decision records it.'],
    next:hypotheses.length?'Test the live hypotheses; retain evidence and counterevidence.':'Collect evidence tied to the objective and commit before inferring.',
    authority:'read-and-propose-only'};
}
