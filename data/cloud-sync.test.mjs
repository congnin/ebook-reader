import { emptyCloud, idKey, mergeCloudRecords, equalCloud } from './core.mjs?v=1';
import { createCloudReader, syncCloudSnapshot } from './cloud-sync.mjs?v=1';
import { planCloudDelta, applyCloudDelta } from './cloud-delta.mjs?v=1';

const check=(x,msg)=>{if(!x)throw Error(msg)};
const key=idKey('progress','book-a'),key2=idKey('progress','book-b');
const record=(rev,page,ancestors=[])=>({rev,at:page,ancestors,value:{name:'Book',page,total:10,progressAt:page}});
const state=(records={})=>({version:1,records,conflicts:{}});
export async function runCloudSyncTests(){
 let n=0;const test=async(name,fn)=>{await fn();n++;return name};
 const results=[];
 const a=state({[key]:record('a',1)}),b=state({[key]:record('b',2,['a'])});
 results.push(await test('No-op delta',()=>{const d=planCloudDelta(a,a);check(!d.changed,'no-op marked changed')}));
 results.push(await test('One changed record',()=>{const d=planCloudDelta(a,b);check(Object.keys(d.upserts).length===1&&equalCloud(applyCloudDelta(a,d),b),'delta mismatch')}));
 results.push(await test('Missing record does not delete',()=>{check(equalCloud(applyCloudDelta(a,planCloudDelta(a,emptyCloud())),a),'record lost')}));
 results.push(await test('Explicit tombstone retained',()=>{const deleted=state({[key]:{rev:'d',at:3,ancestors:['a'],value:null}});check(equalCloud(applyCloudDelta(a,planCloudDelta(a,deleted)),deleted),'tombstone lost')}));
 results.push(await test('Same revision with changed ancestry is detected',()=>{const next=state({[key]:record('a',1,['previous'])});check(Object.keys(planCloudDelta(a,next).upserts).length===1,'ancestry change lost')}));
 results.push(await test('Conditional GET and cached copy isolation',async()=>{let calls=0;const reader=createCloudReader(async etag=>{calls++;if(calls===1){check(etag===null,'unexpected etag');return {file:{sha:'s1',state:a},etag:'E1'}}check(etag==='E1','missing etag');return {notModified:true}},file=>file.state);const first=await reader.read();first.state.records[key].value.page=9;const second=await reader.read();check(second.state.records[key].value.page===1&&second.sha==='s1','cache changed')}));
 results.push(await test('No ETag fallback and 404 clears cache',async()=>{let calls=0;const reader=createCloudReader(async etag=>{calls++;check(!etag,'unexpected etag');return calls===1?{file:{sha:'s',state:a}}:{file:null}},file=>file.state);await reader.read();check(equalCloud((await reader.read()).state,emptyCloud()),'404 reused cache')}));
 results.push(await test('No unnecessary PUT',async()=>{let writes=0;const result=await syncCloudSnapshot({read:async()=>({sha:'s',state:a}),capture:async()=>a,merge:mergeCloudRecords,assertCurrent:async()=>{},write:async()=>{writes++}});check(!result.wrote&&writes===0,'unexpected write')}));
 results.push(await test('409 refetch preserves independent remote change',async()=>{let reads=0,writes=0;const remote2=state({...a.records,[key2]:record('remote-b',3)});const result=await syncCloudSnapshot({read:async()=>++reads===1?{sha:'s1',state:a}:{sha:'s2',state:remote2},capture:async()=>b,merge:mergeCloudRecords,assertCurrent:async()=>{},write:async(s,sha)=>{writes++;if(writes===1)throw Object.assign(Error('conflict'),{status:409});check(sha==='s2'&&s.records[key2]&&s.records[key].rev==='b','stale write or missing record')}});check(result.wrote&&reads===2&&writes===2,'retry missing')}));
 results.push(await test('Failed local preflight prevents upload',async()=>{let writes=0,failed=false;try{await syncCloudSnapshot({read:async()=>({sha:'s',state:a}),capture:async()=>b,merge:mergeCloudRecords,assertCurrent:async()=>{throw Error('local changed')},write:async()=>{writes++}})}catch(e){failed=e.message==='local changed'}check(failed&&writes===0,'unsafe write')}));
 results.push(await test('Network failure propagates without overwriting local data',async()=>{let failed=false,reads=0;try{await syncCloudSnapshot({read:async()=>{reads++;return {sha:'s',state:a}},capture:async()=>b,merge:mergeCloudRecords,assertCurrent:async()=>{},write:async()=>{throw Error('offline')}})}catch(e){failed=e.message==='offline'}check(failed&&reads===1,'network failure swallowed')}));
 return n+' cloud sync tests passed\n'+results.map(x=>'✓ '+x).join('\n');
}
if(globalThis.process?.argv?.[1]?.endsWith('cloud-sync.test.mjs'))console.log(await runCloudSyncTests());
