import test from 'node:test';
import assert from 'node:assert/strict';
import {decideRelease,decidePaths} from './decision.mjs';
const head='86b7b5be988805d71fb617675e296b79087e9d7b';
// Replay fixture: base is a synthetic fixed pin, not a claim about the live main SHA.
const base='b'.repeat(40);
const required=['signal','vertical-slice','reproducibility','textile'];
const checks=required.map(name=>({name,head,base,status:'pass',receipt:'fixture:'+name}));
const clean={head,base,required,checks,mergeability:'clean',review:'accepted',draft:false};
const ev=(outcome='pass',violations=[],receipt=outcome,constraintSet='locked-v1')=>({outcome,violations,receipt,constraintSet});
const pair={constraintSet:'locked-v1',a:ev('pass',[],'path-a'),b:ev('pass',[],'path-b')};
const release=[
 ['green but conflicting', {...clean,mergeability:'conflict'}, 'REPAIR_REQUIRED'],
 ['unknown mergeability', {...clean,mergeability:'unknown'}, 'BLOCKED'],
 ['stale base', {...clean,base:'c'.repeat(40)}, 'BLOCKED'],
 ['required check failure', {...clean,checks:checks.map((c,i)=>i===0?{...c,status:'fail'}:c)}, 'REPAIR_REQUIRED'],
 ['missing check', {...clean,checks:checks.slice(0,3)}, 'BLOCKED'],
 ['ambiguous duplicate check', {...clean,checks:[...checks,checks[0]]}, 'BLOCKED'],
 ['draft and green', {...clean,draft:true}, 'BLOCKED'],
 ['passed is only eligible for approval', clean, 'ELIGIBLE_FOR_APPROVAL']
];
const paths=[
 ['individual passes need combined test', pair,'CHECK_COEXISTENCE'],
 ['both paths coexist', {...pair,together:ev()},'KEEP_BOTH_TOGETHER'],
 ['combined pass label cannot waive invariant', {...pair,together:ev('pass',['no production writes'])}, 'CHECK_SEPARATION'],
 ['combination fails but separation passes', {...pair,together:ev('fail',[], 'shared-state clash'),separate:ev()},'KEEP_BOTH_SEPARATE'],
 ['both integration designs fail', {...pair,together:ev('fail'),separate:ev('pass',['lost deterministic replay'])},'KEEP_RESULTS_CONFLICT'],
 ['inconclusive evidence stays open', {...pair,b:ev('unknown')},'KEEP_OPEN'],
 ['one verified exclusion', {...pair,b:ev('pass',['approval bypass'])},'ONE_VIABLE'],
 ['changed constraints cannot count as coexistence', {...pair,together:ev('pass',[],'changed','looser-v2')},'CHECK_COEXISTENCE'],
 ['same evidence set for both individual paths', {...pair,b:ev('pass',[],'changed','looser-v2')},'BLOCKED']
];
for(const [name,input,state] of release) test(name,()=>assert.equal(decideRelease(input).state,state));
for(const [name,input,state] of paths) test(name,()=>assert.equal(decidePaths(input).state,state));
test('deterministic reruns and retention of failed and successful receipts',()=>{
 const input={...pair,together:ev('fail',[], 'combined-fail'),separate:ev('pass',[],'separate-pass')};
 const output=decidePaths(input);
 assert.equal(JSON.stringify(output),JSON.stringify(decidePaths(JSON.parse(JSON.stringify(input)))));
 assert.deepEqual(output.receipts,{A:'path-a',B:'path-b',together:'combined-fail',separate:'separate-pass'});
});


import {readFileSync} from 'node:fs';
const ledger=JSON.parse(readFileSync(new URL('./seed-loom-lineage.receipt.json',import.meta.url),'utf8'));
function continuity(records, goal) {
 const keep=records.filter(r=>r.goal===goal).map(r=>({pr:r.pr,scope:r.scope,disposition:r.disposition,blocker:r.blocker,citations:r.citations})).sort((a,b)=>a.pr-b.pr);
 const sameProof=keep.filter(r=>r.scope==='full proof candidate');
 return {state:sameProof.length>1?'RECONCILE_EXISTING':'PRESERVE_SCOPED_EVIDENCE',keep,launchAnother:false,currentReleaseProof:false};
}
test('prior implementations trigger reconciliation, not replacement or release approval',()=>{
 const decision=continuity(ledger.outcomes,'nightly-repeatability');
 assert.equal(decision.state,'RECONCILE_EXISTING');
 assert.deepEqual(decision.keep.map(r=>r.pr),[36,40,44,47,66]);
 assert.equal(decision.launchAnother,false);
 assert.equal(decision.currentReleaseProof,false);
 assert.deepEqual(continuity([...ledger.outcomes].reverse(),'nightly-repeatability'),decision);
 assert.deepEqual(continuity(ledger.outcomes,'index-repeatability').keep.map(r=>r.pr),[42]);
});
test('historical nightly proof normalization masks an integrity-only change',()=>{
 const before={receipt:{sha256:'artifact-a'},generatedAt:'first'};
 const after={receipt:{sha256:'artifact-b'},generatedAt:'second'};
 const normalize=(v,ignored)=>!v||typeof v!=='object'?v:Object.fromEntries(Object.entries(v).filter(([key])=>!ignored.includes(key)).sort().map(([key,value])=>[key,normalize(value,ignored)]));
 assert.deepEqual(normalize(before,['createdAt','generatedAt','updatedAt','sha256']),normalize(after,['createdAt','generatedAt','updatedAt','sha256']));
 assert.notDeepEqual(normalize(before,['createdAt','generatedAt','updatedAt']),normalize(after,['createdAt','generatedAt','updatedAt']));
});


import {assessRecovery} from './recovery.mjs';
const approval={constraintsId:'constraints:v1',criteriaId:'acceptance:v1',effects:['read','local-test']};
const fallback={method:'inherited-model-smoke',evidence:'config:v2',...approval,verifiable:true,coverage:'full'};
const recovery={objectiveId:'seed-loom:34',predecessor:'PR32@pinned-head',step:'start configured model',failureReceipt:'startup-rejection:v1',approved:approval,options:[fallback],attempts:[{method:'pinned-model',evidence:'config:v1',outcome:'blocked',receipt:'startup-rejection:v1'}],independent:[{id:'read-existing-proof',authorized:true,dependsOnFailedStep:false},{id:'push',authorized:false,dependsOnFailedStep:false}]};
test('startup failure changes method and continues same run with breadcrumbs',()=>{
 const r=assessRecovery(recovery);
 assert.equal(r.decision,'CONTINUE_SAME_RUN');
 assert.deepEqual(r.selected,['inherited-model-smoke']);
 assert.equal(r.history[0].receipt,'startup-rejection:v1');
 assert.equal(r.predecessor,recovery.predecessor);
 assert.equal(r.affectedGate,'open');
});
test('workaround cannot retry unchanged evidence, change scope, or lower requirements',()=>{
 const r=assessRecovery({...recovery,options:[
  {...fallback,method:'pinned-model',evidence:'config:v1'},
  {...fallback,method:'remote-write',effects:['push']},
  {...fallback,method:'skip-fixture',criteriaId:'acceptance:v0'},
  {...fallback,method:'trust-unverifiable',verifiable:false}
 ]});
 assert.equal(r.decision,'HOLD_AFFECTED_STEP');
 assert.equal(r.evaluated.filter(x=>x.disposition==='excluded').length,4);
 assert.deepEqual(r.independent,['read-existing-proof']);
});
test('partial workaround leaves exact original gate open',()=>{
 const r=assessRecovery({...recovery,options:[{...fallback,coverage:'partial',remainingGate:'independent index build comparison'}]});
 assert.equal(r.decision,'CONTINUE_PARTIAL');
 assert.equal(r.evaluated[0].remainingGate,'independent index build comparison');
 assert.equal(r.affectedGate,'open');
});
test('multiple valid alternatives are preserved, no confidence score or forced winner',()=>{
 const r=assessRecovery({...recovery,options:[fallback,{...fallback,method:'explicit-installed-model-smoke'}]});
 assert.deepEqual(r.selected,['inherited-model-smoke','explicit-installed-model-smoke']);
 assert.match(r.next,/coexistence/);
});

import {appendBreadcrumb,verifyBreadcrumbs} from './recovery.mjs';
test('breadcrumbs link attempts and detect alterations',()=>{
 const attempt={objectiveId:'seed-loom:34',step:'startup',intention:'run one bounded trial',reasoning:'pinned model unavailable',method:'pinned-model',evidence:'startup-error',outcome:'blocked',next:'smoke inherited model',remainingGate:'verify independent index builds'};
 const a=appendBreadcrumb([],attempt);
 const b=appendBreadcrumb(a,{...attempt,method:'inherited-model',evidence:'successful-smoke',reasoning:'portable config',outcome:'passed startup',next:'continue original trial'});
 assert.equal(b[1].previous,a[0].receipt);
 assert.equal(verifyBreadcrumbs(b),true);
 assert.equal(verifyBreadcrumbs([{...b[0],outcome:'altered'},b[1]]),false);
 assert.throws(()=>appendBreadcrumb(a,{...attempt,reasoning:''}),/incomplete/);
 assert.deepEqual(appendBreadcrumb([],attempt),a);
});


const flowSchema = JSON.parse(readFileSync(new URL('./reasoning-flow.schema.json',import.meta.url),'utf8'));
// Exact keyword subset used by this version of the templates; not a general schema validator.
function acceptsFlow(s,v){
 const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
 if(s.type==='object' && (!v||typeof v!=='object'||Array.isArray(v))) return false;
 if(s.type==='array' && !Array.isArray(v)) return false;
 if(s.type==='string' && typeof v!=='string') return false;
 if(s.minLength!==undefined && v.length<s.minLength) return false;
 if(s.minItems!==undefined && v.length<s.minItems) return false;
 if(s.enum&&!s.enum.includes(v)) return false;
 if(own(s,'const')&&s.const!==v) return false;
 if(s.items&&!v.every(x=>acceptsFlow(s.items,x))) return false;
 if(s.required&&s.required.some(k=>!own(v,k))) return false;
 if(s.properties&&Object.entries(s.properties).some(([k,x])=>own(v,k)&&!acceptsFlow(x,v[k])))return false;
 if(s.additionalProperties===false&&Object.keys(v).some(k=>!own(s.properties,k)))return false;
 if(s.allOf&&s.allOf.some(x=>!acceptsFlow(x,v)))return false;
 if(s.if&&acceptsFlow(s.if,v)&&!acceptsFlow(s.then,v))return false;
 return true;
}
test('five decision-flow templates validate and reject crossed modes or missing breadcrumbs',()=>{
 const examples=flowSchema.examples;
 assert.equal(examples.length,5);
 for(const e of examples){
   assert.equal(acceptsFlow(flowSchema,e),true,e.flow.mode);
   assert.equal(acceptsFlow(flowSchema,{...e,evidence_refs:[]}),false,e.flow.mode);
   assert.equal(acceptsFlow(flowSchema,{...e,flow:{mode:e.flow.mode}}),false,e.flow.mode);
 }
 assert.equal(acceptsFlow(flowSchema,{...examples[1],decision:'ACT'}),false);
});


import {inferContinuation} from './inference.mjs';
test('inference derives concurrent explanations without assuming motive or approval',()=>{
 const f=(value,ref)=>({value,ref});
 const evidence={firstObjective:f('issue-24','issue-24'),nextObjective:f('issue-24','pr-66'),
 firstPaths:[f('proof-coordinator','pr-44-diff')],nextPaths:[f('proof-coordinator','pr-66-diff')],
 currentBase:f('current','main-ref'),testedBase:f('older','run-receipt'),
 reviewFinding:f('strips-governed-hashes','review-thread'),currentBehavior:f('strips-governed-hashes','main-source')};
 const result=inferContinuation(evidence);
 assert.deepEqual(result.hypotheses.map(h=>h.id),['base-drift','implementation-overlap','finding-carried-forward-unresolved']);
 assert.equal(result.authority,'read-and-propose-only');
 assert.match(result.unknowns[0],/Why/);
 const contradicted=inferContinuation({...evidence,scopeSplit:f('dry-run is separately authorized','scope-decision')});
 assert.equal(contradicted.hypotheses[1].status,'counterevidence');
 assert.equal(contradicted.hypotheses[2].status,'supported');
 assert.deepEqual(inferContinuation({}).hypotheses,[]);
});


import {resolveGaps} from './evidence-gaps.mjs';
test('examines a plausible packet, tries sources, and leaves a precise remaining condition',async()=>{
 const revision='new-head';
 const r=await resolveGaps({revision,gates:[
 {id:'compile',observation:'build',closeWith:'build again'},
 {id:'preview',observation:'served',closeWith:'inspect creation revision'},
 {id:'comprehension',observation:'recall',require:{firstVisit:true},closeWith:'get unaided first-visit recall'}],
 evidence:[{kind:'build',revision,result:'pass',ref:'build-receipt'},{kind:'recall',revision:'old-head',result:'pass',ref:'old-visit',attributes:{firstVisit:true}}],
 sources:[{id:'alias',readOnly:true,observes:['served']},{id:'metadata',readOnly:true,observes:['served']},{id:'cached-review',readOnly:true,observes:['recall']},{id:'email-customer',readOnly:false,observes:['recall']}],
 read:async id=>id==='metadata'?{records:[{kind:'served',revision,result:'pass',ref:'target-sha'}]}:{reason:'not authoritative for this observation'}});
 assert.equal(r.state,'INSUFFICIENT_EVIDENCE');
 assert.deepEqual(r.attempts.map(x=>x.source),['alias','metadata','cached-review']);
 assert.deepEqual(r.independent,['compile','preview']);
 assert.equal(r.findings[2].needed.revision,revision);
 assert.equal(r.findings[2].needed.attributes.firstVisit,true);
});
test('keeps conflicting measurements and accepts genuine matching proof without needless lookup',async()=>{
 const revision='exact';
 const gate={id:'pixel-match',observation:'comparison',require:{isolated:true},closeWith:'compare two independent renders'};
 const pass={kind:'comparison',revision,result:'pass',ref:'cpu-proof',attributes:{isolated:true}};
 const fail={...pass,result:'fail',ref:'gpu-counterexample'};
 const common={revision,gates:[gate],sources:[],read:async()=>{throw Error('should not read')}};
 const a=await resolveGaps({...common,evidence:[pass]});
 const b=await resolveGaps({...common,evidence:[pass,fail]});
 assert.equal(a.state,'EVIDENCE_COMPLETE');
 assert.equal(a.attempts.length,0);
 assert.equal(b.state,'INSUFFICIENT_EVIDENCE');
 assert.equal(b.findings[0].outcome,'conflicting');
 assert.deepEqual(b.findings[0].evidence,['cpu-proof','gpu-counterexample']);
});
