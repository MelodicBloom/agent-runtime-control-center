const result=(state,reason,next)=>({state,reason,next});
const isRecord=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const validRef=x=>typeof x==="string"&&/^[a-f0-9]{40}$/.test(x);
const validEvidence=x=>isRecord(x)&&Array.isArray(x.violations)&&x.violations.every(v=>typeof v==="string"&&v.length>0)&&["pass","fail","unknown"].includes(x.outcome)&&typeof x.receipt==="string"&&x.receipt.length>0;
export function decideRelease(g) {
  if(!isRecord(g)||![g.head,g.base].every(validRef)) return result("BLOCKED","No immutable head/base evidence","Capture the current head and base.");
  if(g.mergeability==="conflict") return result("REPAIR_REQUIRED","Confirmed conflict; checks cannot clear it","Reconcile the base and rerun checks on the new head.");
  if(g.mergeability!=="clean") return result("BLOCKED","Mergeability is unknown","Refresh GitHub mergeability.");
  if(!Array.isArray(g.required)||!g.required.length||new Set(g.required).size!==g.required.length||g.required.some(x=>typeof x!=="string"||!x)||!Array.isArray(g.checks)) return result("BLOCKED","Required check inventory is missing or invalid","Capture the required check names and receipts.");
  const byName=k=>g.checks.filter(c=>isRecord(c)&&c.name===k&&c.head===g.head&&c.base===g.base&&typeof c.receipt==="string"&&c.receipt.length>0);
  const failed=g.required.find(k=>byName(k).some(c=>c.status==="fail"));
  if(failed) return result("REPAIR_REQUIRED","Required check failed: "+failed,"Repair the failing check and rerun.");
  if(g.required.some(k=>byName(k).length!==1||byName(k)[0].status!=="pass")) return result("BLOCKED","Missing, stale, ambiguous or pending check evidence","Collect unambiguous exact-head/base passes.");
  if(g.review!=="accepted"||g.draft!==false) return result("BLOCKED","Review acceptance or non-draft state is not recorded","Collect review acceptance; do not infer it from CI.");
  return result("ELIGIBLE_FOR_APPROVAL","Recorded gates passed","Request a separate authorization; never merge from this program.");
}
export function decidePaths(p) {
  if(!isRecord(p)||typeof p.constraintSet!=="string"||!p.constraintSet||!validEvidence(p.a)||!validEvidence(p.b)) return result("BLOCKED","Both paths need receipts and a fixed constraint set","Record constraints and evidence for both paths.");
  const e=[p.a,p.b].map(x=>x.constraintSet===p.constraintSet?x:null);
  if(e.includes(null)) return result("BLOCKED","Individual tests used different constraints","Repeat them under the same non-negotiables.");
  const rejected=e.map((x,i)=>x.violations.length||x.outcome==="fail"?["A","B"][i]:null).filter(Boolean);
  const viable=e.map((x,i)=>!x.violations.length&&x.outcome==="pass"?["A","B"][i]:null).filter(Boolean);
  const receipts={A:e[0].receipt,B:e[1].receipt};
  const out=(s,r,n)=>({...result(s,r,n),viable,rejected,receipts});
  if(rejected.length===2) return out("NEITHER_PASSES","Each path failed its own test or constraint","Keep both failure receipts; design a different approach.");
  if(rejected.length===1&&viable.length===1) return out("ONE_VIABLE","Only one tested path met the constraints","Keep the other path's failure evidence.");
  if(viable.length<2) return out("KEEP_OPEN","At least one result is unknown","Choose the test with the strongest evidence for the unresolved decision.");
  const usable=x=>validEvidence(x)&&x.constraintSet===p.constraintSet;
  if(!usable(p.together)||p.together.outcome==="unknown"&&!p.together.violations.length) return out("CHECK_COEXISTENCE","Two separate passes do not prove coexistence","Run the strongest combined test under unchanged constraints.");
  receipts.together=p.together.receipt;
  if(p.together.outcome==="pass"&&!p.together.violations.length) return out("KEEP_BOTH_TOGETHER","The combination passed under the same constraints","Keep both paths and their receipts.");
  if(!usable(p.separate)||p.separate.outcome==="unknown"&&!p.separate.violations.length) return out("CHECK_SEPARATION","The combined approach failed or violated a constraint","Test separate modes or stages without relaxing the constraint.");
  receipts.separate=p.separate.receipt;
  if(p.separate.outcome==="pass"&&!p.separate.violations.length) return out("KEEP_BOTH_SEPARATE","Isolated modes or stages passed under the same constraints","Keep both and document the isolation boundary.");
  return out("KEEP_RESULTS_CONFLICT","Neither integration test passed under the same constraints","Keep both individual results and record the integration failure.");
}
