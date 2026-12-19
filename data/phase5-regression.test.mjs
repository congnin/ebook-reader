import { emptyCloud, idKey, equalCloud, mergeCloudRecords, validateCloud, canonical } from './core.mjs';
import { createCloudReader, syncCloudSnapshot } from './cloud-sync.mjs';
import { resolveNoteConflict, conflictOverview } from './cloud-conflicts.mjs';
import { retryDecision, syncGate, readSyncRuntime, saveSyncRuntime } from './cloud-runtime.mjs';
import { METADATA_KEYS as K } from './repository.mjs';
import { readBackupRaw, inspectBackupRaw, restoreEmptyMetadata, createMetadataBackup, verifyMetadataBackup } from './backup.mjs';

const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const copy=x=>JSON.parse(JSON.stringify(x));
const memory=(seed={})=>{const m=new Map(Object.entries(seed));return {get length(){return m.size},key:i=>[...m.keys()][i]??null,getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
const state=records=>({version:1,records,conflicts:{}});
const k=idKey('note','book','1:bright');
const note=(rev,meaning,at,ancestors=[])=>({rev,at,ancestors,value:meaning===null?null:{phrase:'bright',page:1,rects:[],meaning}});
const a=state({[k]:note('a','light',1)}),b=state({[k]:note('b','shining',2,['a'])});
let seq=0;const merge=(x,y)=>mergeCloudRecords(x,y,()=> 'merge-'+(++seq));
async function fails(fn,pattern){let error;try{await fn()}catch(e){error=e}check(error&&pattern.test(error.message),'Expected '+pattern+'; got '+error?.message);return error}
function server(initial=emptyCloud()){
 let data=copy(initial),version=1,writes=0,reads=0;
 return {get data(){return copy(data)},get writes(){return writes},get reads(){return reads},
  async read(){reads++;return {state:copy(data),sha:String(version)}},
  async write(snapshot,sha){if(sha!==String(version))throw Object.assign(Error('conflict'),{status:409});data=copy(snapshot);version++;writes++}}
}
const sync=(remote,capture,extra={})=>syncCloudSnapshot({read:()=>remote.read(),write:(s,sha)=>remote.write(s,sha),capture,merge,assertCurrent:async()=>{},...extra});

export async function runPhase5RegressionTests(digest){
 const names=[],test=async(name,fn)=>{await fn();names.push(name)};
 await test('Lost response after successful upload is idempotent after reopen',async()=>{
  const remote=server(a);const disk=memory({[K.cloud]:JSON.stringify(b)});
  const capture=async()=>JSON.parse(disk.getItem(K.cloud));
  await fails(()=>sync(remote,capture,{write:async(s,sha)=>{await remote.write(s,sha);throw Error('offline')}}),/offline/);
  const reopened=await sync(remote,capture);
  check(remote.writes===1&&!reopened.wrote&&equalCloud(reopened.merged,b),'duplicate upload or lost change');
 });
 await test('Two offline devices converge and preserve independent notes',async()=>{
  const remote=server(a),otherKey=idKey('note','book','2:second'),local=state({[k]:note('c','glowing',3,['a'])});
  const other=state({...b.records,[otherKey]:{rev:'other',at:2,ancestors:[],value:{phrase:'second',page:2,rects:[],meaning:'next'}}});
  await sync(remote,async()=>other);const first=await sync(remote,async()=>local);
  const second=await sync(remote,async()=>other);
  check(equalCloud(first.merged,second.merged)&&first.merged.records[otherKey]&&conflictOverview(first.merged).pending.length===1,'replicas diverged');
 });
 await test('Three optimistic conflicts stop without claiming success',async()=>{
  let attempts=0;const remote=server(a);
  await fails(()=>sync(remote,async()=>b,{write:async()=>{attempts++;throw Object.assign(Error('conflict'),{status:409})}}),/conflict/);
  check(attempts===3&&remote.writes===0&&equalCloud(remote.data,a),'retry not bounded');
 });
 await test('Same revision with different payload cannot overwrite either copy',async()=>{
  const remote=server(a),bad=state({[k]:note('a','different',1)});
  await fails(()=>sync(remote,async()=>bad),/revision collision/);
  check(remote.writes===0&&equalCloud(remote.data,a),'corrupt revision was uploaded');
 });
 await test('Malformed remote conflict backup rejected before upload',async()=>{
  const remote=server({...a,conflicts:{bad:{recordKey:k}}});
  await fails(()=>sync(remote,async()=>b),/Invalid cloud conflict backup/);
  check(remote.writes===0,'bad backup uploaded');
 });
 await test('Unexpected 304 cannot fabricate an empty replica',async()=>{
  const reader=createCloudReader(async()=>({notModified:true}),x=>x.state);
  await fails(()=>reader.read(),/304/);
 });
 await test('Resolved conflict survives metadata backup and empty restore',async()=>{
  const conflict=merge(a,state({[k]:note('c','other',3)})),id=Object.keys(conflict.conflicts)[0];
  const resolved=resolveNoteConflict(conflict,id,'other',conflict.records[k],()=> 'resolved',4);
  const source=memory({[K.cloud]:JSON.stringify(resolved),[K.notes]:JSON.stringify({book:{'1:bright':resolved.records[k].value}}),'reading-github-token-local-v1':'excluded'});
  const raw=readBackupRaw(source),result=await createMetadataBackup(raw,undefined,digest);
  check(!result.report.blockers.length&&!JSON.stringify(result.backup).includes('excluded'),'unsafe backup');
  await verifyMetadataBackup(result.backup,digest);
  const target=memory();restoreEmptyMetadata(target,result.backup.raw,readBackupRaw(target));
  const restored=JSON.parse(target.getItem(K.cloud));
  check(equalCloud(restored,resolved)&&conflictOverview(restored).archived.length===1&&target.getItem('reader-cloud-auto-v1')==='0','lost receipt or enabled autosync');
 });
 await test('Checksum rejects modified backup',async()=>{
  const raw=readBackupRaw(memory({[K.cloud]:JSON.stringify(a)})),{backup}=await createMetadataBackup(raw,undefined,digest);
  backup.raw[K.cloud]=JSON.stringify(b);await fails(()=>verifyMetadataBackup(backup,digest),/checksum mismatch/);
 });
 await test('Offline retry pause survives reload and reconnect',async()=>{
  const disk=memory(),base=readSyncRuntime(disk),now=10000;
  const next={...base,...retryDecision({status:429,retryAfterMs:120000},base,now,()=>0)};
  saveSyncRuntime(disk,next);const reopened=readSyncRuntime(disk);
  const options={auto:true,connected:true,online:true,now};
  check(syncGate(reopened,options)==='backoff'&&syncGate(reopened,{...options,manual:true})==='backoff'&&syncGate(reopened,{...options,now:130000})==='ready','rate delay bypass');
 });
 const large=state(Object.fromEntries(Array.from({length:2000},(_,i)=>{const phrase='word-'+i;return [idKey('note','book',i+1+':'+phrase),{rev:'r-'+i,at:i,ancestors:[],value:{phrase,page:i+1,rects:[],meaning:'definition '+i}}]})));
 const start=Date.now();
 await test('2,000 notes: single edit does not discard other records',async()=>{
  validateCloud(large);const first=Object.keys(large.records)[0],changed=copy(large);
  changed.records[first]={...changed.records[first],rev:'r-new',at:2001,ancestors:[large.records[first].rev],value:{...changed.records[first].value,meaning:'new definition'}};
  const remote=server(large),result=await sync(remote,async()=>changed);
  check(result.changedRecords===1&&Object.keys(result.merged.records).length===2000&&equalCloud(result.merged,changed),'large snapshot corrupted');
 });
 return names.length+' Phase 5 integration tests passed\n'+names.map(x=>'✓ '+x).join('\n')+'\n2,000-note simulated merge/check/upload: '+(Date.now()-start)+' ms (not a device benchmark)';
}
if(globalThis.process?.argv?.[1]?.endsWith('phase5-regression.test.mjs'))console.log(await runPhase5RegressionTests());
