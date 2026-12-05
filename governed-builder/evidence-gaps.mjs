// Structured evidence sufficiency and bounded read-only gap recovery.
const states=new Set(['pass','fail']);
function match(record,gate,revision) {
 return record?.kind===gate.observation && record.revision===revision &&
  typeof record.ref==='string' && record.ref.length>0 && states.has(record.result) &&
  Object.entries(gate.require??{}).every(([name,value])=>record.attributes?.[name]===value);
}
export async function resolveGaps({revision,gates,evidence=[],sources=[],read}) {
 const records=[...evidence], attempts=[];
 if(!revision || !Array.isArray(gates)||!gates.length) throw Error('require exact revision and acceptance gates');
 const status=gate=>{
   const matching=records.filter(r=>match(r,gate,revision));
   const outcomes=new Set(matching.map(r=>r.result));
   return outcomes.size>1?'conflicting':outcomes.values().next().value??'unknown';
 };
 for(const gate of gates) {
   if(status(gate)!=='unknown')continue;
   const candidates=sources.filter(s=>s.readOnly===true&&s.observes.includes(gate.observation));
   for(const s of candidates) {
     const prior=attempts.find(a=>a.source===s.id&&a.observation===gate.observation);
     if(prior)continue;
     try {
       const r=await read(s.id,gate.observation,revision);
       if(Array.isArray(r?.records)) records.push(...r.records);
       attempts.push({source:s.id,gate:gate.id,observation:gate.observation,outcome:status(gate),reason:r?.reason??'checked source'});
     } catch {
       attempts.push({source:s.id,gate:gate.id,observation:gate.observation,outcome:'unknown',reason:'read did not complete'});
     }
     if(status(gate)==='pass'||status(gate)==='fail')break;
   }
 }
 const findings=gates.map(g=>{
   const outcome=status(g);
   const sourceOptions=sources.filter(s=>s.readOnly===true&&s.observes.includes(g.observation)).map(s=>s.id);
   return {gate:g.id,outcome,evidence:records.filter(r=>match(r,g,revision)).map(r=>r.ref),
     ...(outcome==='unknown'||outcome==='conflicting'?{needed:{revision,observation:g.observation,attributes:g.require??{}},next:outcome==='conflicting'?'Reconcile opposing exact-revision observations before approving.':g.closeWith,sourceOptions}:{})};
 });
 return {state:findings.some(g=>g.outcome==='fail')?'FAILED_GATE':findings.every(g=>g.outcome==='pass')?'EVIDENCE_COMPLETE':'INSUFFICIENT_EVIDENCE',findings,attempts,
 independent:gates.filter(g=>status(g)==='pass').map(g=>g.id),authority:'read-only; not release approval'};
}
