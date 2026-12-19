import { ActiveMetadataRepository, MODE_KEY, patchMetadataRaw, decodeMetadata } from './active-metadata.mjs?v=2';
import { readBackupRaw } from './backup.mjs?v=1';
import { equalCloud, idKey } from './core.mjs?v=1';
function assert(ok,message){if(!ok)throw Error(message)}
async function rejects(fn,pattern){try{await fn()}catch(e){assert(pattern.test(e.message),'Unexpected error: '+e.message);return}throw Error('Expected failure')}
function memory(seed={}){const map=new Map(Object.entries(seed));let failKey=null;return {get length(){return map.size},key:i=>[...map.keys()][i]??null,getItem:k=>map.get(k)??null,setItem(k,v){if(k===failKey){failKey=null;throw Error('quota')}map.set(k,v)},removeItem:k=>map.delete(k),failOnce:k=>{failKey=k}}}
const book='example.pdf-100',note={phrase:'bright',page:1,rects:[{x:.1,y:.2,w:.1,h:.1}],meaning:'full of light'},req={id:'original-request',book,page:1,phrase:'bright',noteKey:'1:bright',context:'bright light'};
const history={[book]:{name:'Example',page:1,total:10,progressAt:1}};
const record=value=>({rev:'r1',at:1,ancestors:[],value});
function fixture(){return memory({'pdf-notes-v1':JSON.stringify({[book]:{'1:bright':note}}),'reading-ai-inbox-v1':JSON.stringify([req]),'pdf-reading-history-v1':JSON.stringify(history),['pdf-position-'+book]:'1','reader-cloud-replica-v1':JSON.stringify({version:1,records:{[idKey('note',book,'1:bright')]:record(note),[idKey('inbox',req.id)]:record(req),[idKey('progress',book)]:record(history[book]),[idKey('note',book,'2:deleted')]:record(null)},conflicts:{}}),'reading-github-token-local-v1':'keep-token'})}
export function runActiveProjectionTests(){
 const storage=fixture(),raw=readBackupRaw(storage),data=decodeMetadata(raw),updated={...note,meaning:'shining'};
 const next=patchMetadataRaw(raw,{notes:{[book]:{'1:bright':updated}},inbox:[],history:{[book]:{...history[book],page:2}}},[[book,2]],{'pdf-last-book':book});
 assert(equalCloud(raw,readBackupRaw(storage)),'patch must not change source');
 assert(decodeMetadata(next).notes[book]['1:bright'].meaning==='shining'&&decodeMetadata(next).inbox.length===0&&next['pdf-position-'+book]==='2','atomic patch projection');
 assert(data.inbox[0].id===req.id&&!JSON.stringify(next).includes('keep-token'),'IDs and credentials');
 return 'Active projection tests passed'
}
export async function runActiveMetadataTests(factory=globalThis.indexedDB){
 runActiveProjectionTests();if(!factory)throw Error('IndexedDB required');
 const name='reading-space-active-test-'+Date.now()+'-'+Math.random().toString(36).slice(2),storage=fixture(),original=readBackupRaw(storage);
 const make=()=>new ActiveMetadataRepository(storage,factory,name);
 try{
  const first=make(),initial=await first.load();
  assert(first.mode==='indexeddb'&&equalCloud(first.snapshot(),original),'automatic initial migration');
  assert(initial.inbox[0].id===req.id&&equalCloud(readBackupRaw(storage),original),'source unchanged');
  const stale=make();await stale.load();
  const updated={...note,meaning:'shining'},nextHistory={[book]:{...history[book],page:3,progressAt:2}};
  const cloud={...initial.cloud,records:{...initial.cloud.records,[idKey('note',book,'1:bright')]:{rev:'r2',at:2,ancestors:['r1'],value:updated},[idKey('inbox',req.id)]:{rev:'r3',at:2,ancestors:['r1'],value:null},[idKey('progress',book)]:{rev:'r4',at:2,ancestors:['r1'],value:nextHistory[book]}}};
  await first.commit({notes:{[book]:{'1:bright':updated}},inbox:[],history:nextHistory,cloud},[[book,3]],{'pdf-last-book':book});
  const latest=first.snapshot();assert(equalCloud(readBackupRaw(storage),original),'legacy unchanged after commit');
  await rejects(()=>stale.commit({},[[book,2]]),/another tab/);
  const reopened=make(),restored=await reopened.load();
  assert(restored.notes[book]['1:bright'].meaning==='shining'&&restored.inbox.length===0&&reopened.position(book)===3,'reload after commit');
  assert(restored.cloud.records[idKey('inbox',req.id)].value===null,'tombstone retained');
  await rejects(()=>reopened.commit({},[[book,999]]),/integrity blockers/);
  assert(equalCloud(reopened.snapshot(),latest),'rejected write leaves snapshot');
  const before=reopened.state;await rejects(()=>reopened.write(before,{raw:latest,marker:{...before.marker,revision:'must-not-commit'}},()=>{throw Error('injected abort')}),/injected abort/);
  assert(equalCloud((await reopened.readState()).marker,before.marker),'aborted transaction retained revision');
  await reopened.rollback();assert(reopened.mode==='legacy'&&equalCloud(readBackupRaw(storage),latest)&&storage.getItem(MODE_KEY)==='legacy','rollback copies latest, not old data');
  const legacy=make();await legacy.load();assert(legacy.mode==='legacy','legacy mode persists');
  await legacy.commit({},[[book,4]]);const afterLegacy=legacy.snapshot();
  await legacy.activate();assert(legacy.mode==='indexeddb'&&equalCloud(legacy.snapshot(),afterLegacy),'reactivation uses latest legacy');
  await rejects(()=>first.commit({},[[book,2]]),/another tab/);
  await legacy.commit({},[[book,5]]);const newest=legacy.snapshot();storage.failOnce('pdf-position-'+book);
  await rejects(()=>legacy.rollback(),/quota/);
  const recovered=make();await recovered.load();assert(recovered.mode==='legacy'&&equalCloud(readBackupRaw(storage),newest),'resume interrupted rollback');
  assert(storage.getItem('reading-github-token-local-v1')==='keep-token'&&storage.getItem('reader-cloud-auto-v1')==='0','credentials preserved, auto sync off');
  return 'Active migration, transaction, reload, stale-tab and rollback tests passed'
 }finally{await new Promise((resolve,reject)=>{const request=factory.deleteDatabase(name);request.onsuccess=resolve;request.onerror=()=>reject(request.error);request.onblocked=()=>reject(Error('Test cleanup blocked'))})}
}
