import { idKey, mergeCloudRecords, equalCloud, emptyCloud } from './core.mjs?v=1';
import { conflictOverview, resolveNoteConflict, pendingCloudCount } from './cloud-conflicts.mjs?v=1';
import { planCloudDelta, applyCloudDelta } from './cloud-delta.mjs?v=1';

const assert=(condition,message)=>{if(!condition)throw Error(message)};
const key=idKey('note','book','1:word');
const note=(rev,meaning,at,ancestors=[])=>({rev,at,ancestors,value:meaning===null?null:{phrase:'word',page:1,rects:[],meaning}});
const state=(record)=>({version:1,records:{[key]:record},conflicts:{}});
const left=state(note('a','First meaning',1)),right=state(note('b','Second meaning',2));
const merge=(a,b)=>mergeCloudRecords(a,b,()=> 'merged-rev');
export async function runCloudConflictTests(){
 const names=[];
 const test=(name,fn)=>{fn();names.push(name)};
 const initial=merge(left,right),id=Object.keys(initial.conflicts)[0],current=initial.records[key];
 const resolved=(choice,rev='r1')=>resolveNoteConflict(initial,id,choice,current,()=>rev,3);
 test('Concurrent note edits produce one reviewable conflict',()=>assert(conflictOverview(initial).pending.length===1,'conflict missing'));
 test('Keep current archives exact conflict without deleting backups',()=>{const result=resolved('current');assert(equalCloud(result.records[key].value,current.value)&&result.conflicts[id]&&conflictOverview(result).pending.length===0&&conflictOverview(result).archived.length===1,'resolution not retained')});
 test('Use alternative makes a descendant revision of both branches',()=>{const result=resolved('other');assert(result.records[key].value.meaning==='First meaning'&&['a','b'].every(x=>result.records[key].ancestors.includes(x)),'wrong note or lost ancestry')});
 test('Older device merge in either order preserves receipt',()=>{const result=resolved('other');for(const pair of [[initial,result],[result,initial],[left,result],[result,left]]){const m=merge(...pair);assert(conflictOverview(m).pending.length===0&&m.records[key].value.meaning==='First meaning','old replica revived conflict')}});
 test('Receipt travels through delta planner',()=>{const result=resolved('other');assert(equalCloud(applyCloudDelta(initial,planCloudDelta(initial,result)),result),'delta omitted receipt')});
 test('Stale preview refused',()=>{let failed=false;try{resolveNoteConflict(initial,id,'other',left.records[key],()=> 'r1',3)}catch{failed=true}assert(failed,'stale preview accepted')});
 test('Already resolved conflict cannot be resolved twice',()=>{const result=resolved('other');let failed=false;try{resolveNoteConflict(result,id,'current',result.records[key],()=> 'r2',4)}catch{failed=true}assert(failed,'archived conflict reopened')});
 test('Two concurrent different choices create a new conflict',()=>{const result=merge(resolved('current','r1'),resolved('other','r2'));const view=conflictOverview(result);assert(view.archived.length===1&&view.pending.length===1&&view.pending[0].id!==id,'new conflict lost')});
 test('Delete versus edit can restore saved note',()=>{const conflict=merge(left,state(note('d',null,2)));const i=Object.keys(conflict.conflicts)[0];const result=resolveNoteConflict(conflict,i,'other',conflict.records[key],()=> 'r3',3);assert(result.records[key].value.meaning==='First meaning'&&conflictOverview(result).pending.length===0,'restore failed')});
 test('Pending count is unknown before remote check',()=>assert(pendingCloudCount(initial,null)===null,'invented pending count'));
 test('Pending count includes receipt and changed record',()=>{const result=resolved('other');const n=pendingCloudCount(result,initial);assert(n.records===1&&n.conflictChanges===1&&pendingCloudCount(result,result).records===0,'pending count wrong')});
 test('Malformed conflict remains visible as unsupported',()=>{const broken={...emptyCloud(),conflicts:{bad:{recordKey:key}}};assert(conflictOverview(broken).invalid.length===1,'bad backup hidden')});
 return names.length+' conflict tests passed\n'+names.map(x=>'✓ '+x).join('\n');
}
if(globalThis.process?.argv?.[1]?.endsWith('cloud-conflicts.test.mjs'))console.log(await runCloudConflictTests());
