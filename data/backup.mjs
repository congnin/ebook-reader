import { plain, safeKey, canonical, equalCloud, idKey, validateCloud, emptyCloud, isArticleBook, resolveNoteKey, writeStorageBatch } from './core.mjs?v=1';
import { METADATA_KEYS as K } from './repository.mjs?v=2';

export const BACKUP_FORMAT='reading-space-metadata-v1';
const ARTICLE_POS='reader-article-positions-v1', DRAFT='reader-adaptive-draft-v1', LAST='pdf-last-book', PREFIX='pdf-position-';
const fixed=[...Object.values(K),ARTICLE_POS,DRAFT,LAST];
export function allowedBackupKey(key){return fixed.includes(key)||(typeof key==='string'&&key.startsWith(PREFIX)&&safeKey(key.slice(PREFIX.length)))}
export function readBackupRaw(storage){
 const raw=Object.create(null);
 for(const key of fixed)raw[key]=storage.getItem(key);
 for(let i=0;i<storage.length;i++){const key=storage.key(i);if(key?.startsWith(PREFIX)&&allowedBackupKey(key))raw[key]=storage.getItem(key)}
 return raw
}
function parse(raw,key,fallback){try{return raw[key]==null?fallback:JSON.parse(raw[key])}catch{throw Error('Invalid JSON: '+key)}}
function requireShape(value,label,test=plain){if(!test(value))throw Error('Invalid '+label);return value}
function validRecord(kind,parts,value){
 validateCloud({version:1,records:{[idKey(kind,...parts)]:{rev:'backup-check',at:0,ancestors:[],value}},conflicts:{}})
}
export function inspectBackupRaw(raw){
 requireShape(raw,'backup raw data');
 if(!fixed.every(key=>Object.hasOwn(raw,key)))throw Error('Backup is missing a required metadata key');
 for(const [key,value] of Object.entries(raw))if(!allowedBackupKey(key)||(value!==null&&typeof value!=='string')||(key.startsWith(PREFIX)&&value===null))throw Error('Unexpected backup key or value');
 const notes=requireShape(parse(raw,K.notes,{}),'notes'),inbox=requireShape(parse(raw,K.inbox,[]),'Inbox',Array.isArray),history=requireShape(parse(raw,K.history,{}),'reading history');
 const cloud=validateCloud(parse(raw,K.cloud,emptyCloud()));
 const articlePositions=requireShape(parse(raw,ARTICLE_POS,{}),'article positions'),draft=parse(raw,DRAFT,null);
 const counts={documents:Object.keys(history).length,notes:0,pdfNotes:0,articleNotes:0,inbox:inbox.length,pdfPositions:0,articlePositions:Object.keys(articlePositions).length,cloudRecords:Object.keys(cloud.records).length,tombstones:0,conflicts:Object.keys(cloud.conflicts).length,adaptiveDraft:draft?1:0};
 const warnings=[],blockers=[],live=new Map(),ids=new Set(),queueRefs=new Set();
 const warn=(code,message)=>warnings.push({code,message});
 const block=(code,message)=>blockers.push({code,message});
 for(const [book,items] of Object.entries(notes)){
  if(!safeKey(book)||!plain(items))throw Error('Invalid note source');
  for(const [key,n] of Object.entries(items)){
   if(!safeKey(key)||!plain(n))throw Error('Invalid note entry');
   const article=isArticleBook(book),v={...n,rects:Array.isArray(n.rects)?n.rects:[]};
   if(n.rects!==undefined&&!Array.isArray(n.rects))throw Error('Invalid highlight rectangles');
   validRecord('note',[book,key],v);counts.notes++;counts[article?'articleNotes':'pdfNotes']++;
   if(!article&&!v.rects.length)warn('NO_RECTS','A legacy PDF note has no highlight coordinates.');
   live.set(idKey('note',book,key),v)
  }
 }
 for(const item of inbox){
  if(!plain(item)||!safeKey(item.book)||typeof item.phrase!=='string'||!item.phrase.length)throw Error('Invalid Inbox entry');
  if(item.id!=null&&!safeKey(item.id))throw Error('Invalid request ID');
  if(item.id){if(ids.has(item.id))throw Error('Duplicate Inbox ID');ids.add(item.id);live.set(idKey('inbox',item.id),item)}
  else{if(item.issueNumber)block('MISSING_SENT_ID','A sent request has no original ID. Automatic restore is unsafe.');else warn('LEGACY_ID','An unsent legacy request has no ID; reader will assign one on use.')}
  if(item.issueNumber!=null&&(!Number.isSafeInteger(item.issueNumber)||item.issueNumber<1))throw Error('Invalid issue number');
  validRecord('inbox',[item.id||'legacy-check'],{...item,id:item.id||'legacy-check'});
  const key=resolveNoteKey(item,notes[item.book]||{});queueRefs.add(idKey('note',item.book,key));
  if(!Object.hasOwn(notes[item.book]||{},key))warn('MISSING_NOTE','An Inbox request has no matching local note; the original request is retained.');
 }
 for(const [key,n] of live)if(JSON.parse(key)[0]==='note'&&n.pending&&!queueRefs.has(key))warn('PENDING_WITHOUT_REQUEST','A pending note has no matching Inbox request.');
 for(const [id,h] of Object.entries(history)){
  if(!safeKey(id)||isArticleBook(id)||!plain(h))throw Error('Invalid PDF history');
  const v={...h,progressAt:h.progressAt??h.lastRead??0};validRecord('progress',[id],v);live.set(idKey('progress',id),v)
 }
 for(const [key,value] of Object.entries(raw))if(key.startsWith(PREFIX)){
  const id=key.slice(PREFIX.length),page=Number(value);
  if(!/^\d+$/.test(value)||!Number.isSafeInteger(page)||page<1)throw Error('Invalid saved PDF page');
  counts.pdfPositions++;
  if(history[id]&&page>history[id].total)block('PAGE_RANGE','A saved page exceeds the known PDF length.');
  else if(history[id]&&page!==history[id].page)warn('PAGE_MISMATCH','A saved PDF position differs from its history record.')
 }
 for(const [id,p] of Object.entries(articlePositions)){
  if(!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,100}$/.test(id)||!plain(p)||(p.blockId!==null&&!safeKey(p.blockId))||!Number.isFinite(p.offset)||p.offset<0||p.offset>1||!Number.isFinite(p.ratio)||p.ratio<0||p.ratio>1||!Number.isFinite(p.at)||p.at<0)throw Error('Invalid article reading position')
 }
 if(raw[LAST]!==null&&!safeKey(raw[LAST]))throw Error('Invalid last PDF marker');
 if(draft!==null&&(!plain(draft)||typeof draft.signature!=='string'||typeof draft.topic!=='string'||!/^article-[a-zA-Z0-9_-]{1,100}$/.test(draft.id)||(draft.issueNumber!=null&&(!Number.isSafeInteger(draft.issueNumber)||draft.issueNumber<1))))throw Error('Invalid adaptive draft');
 for(const [key,r] of Object.entries(cloud.records)){
  if(r.value===null){counts.tombstones++;if(live.has(key))block('TOMBSTONE_CONFLICT','A live local record conflicts with a deletion marker. Reconcile before restoring.');continue}
  if(JSON.parse(key)[0]==='progress'&&(JSON.parse(key)[1]==='@shelf:v1'||isArticleBook(JSON.parse(key)[1])))continue;
  if(!live.has(key))warn('REPLICA_ONLY','A live cloud-replica record is absent locally; local and replica snapshots differ.');
 }
 for(const [key,v] of live){const r=cloud.records[key];if(!r)warn('LOCAL_ONLY','A local record has not been captured in the cloud replica.');else if(r.value!==null){const kind=JSON.parse(key)[0];if(kind==='progress'){if(r.value.sha256&&v.sha256&&r.value.sha256!==v.sha256)block('FINGERPRINT_CONFLICT','PDF fingerprint differs between local and replica.');else if(r.value.page!==v.page||r.value.name!==v.name||!!r.value.trashed!==!!v.trashed)warn('REPLICA_DIFFERENCE','Local PDF metadata differs from its replica.')}else if(!equalCloud(v,r.value))warn('REPLICA_DIFFERENCE','Local data differs from its replica.');}}
 for(const c of Object.values(cloud.conflicts)){if(!plain(c)||!safeKey(c.recordKey)||!plain(c.kept)||!plain(c.other))throw Error('Invalid conflict backup');validateCloud({version:1,records:{[c.recordKey]:c.kept},conflicts:{}});validateCloud({version:1,records:{[c.recordKey]:c.other},conflicts:{}})}
 if(counts.conflicts)warn('CONFLICT_BACKUP','Cloud conflict backups are included; no conflict is resolved automatically.');
 const empty=counts.notes===0&&counts.inbox===0&&counts.documents===0&&counts.pdfPositions===0&&counts.articlePositions===0&&counts.cloudRecords===0&&counts.conflicts===0&&!draft&&raw[LAST]===null;
 return {counts,warnings,blockers,empty}
}
async function sha256(text){
 const digest=await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
 return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')
}
export async function createMetadataBackup(raw,now=new Date().toISOString(),digest=sha256){
 const report=inspectBackupRaw(raw),payload={format:BACKUP_FORMAT,created_at:now,raw};
 return {backup:{...payload,sha256:await digest(canonical(payload))},report}
}
export async function verifyMetadataBackup(backup,digest=sha256){
 if(!plain(backup)||Object.keys(backup).sort().join(',')!=='created_at,format,raw,sha256'||backup.format!==BACKUP_FORMAT||typeof backup.created_at!=='string'||!Number.isFinite(Date.parse(backup.created_at))||typeof backup.sha256!=='string'||!/^[a-f0-9]{64}$/.test(backup.sha256))throw Error('Unsupported backup format');
 const {sha256:checksum,...payload}=backup;
 if(await digest(canonical(payload))!==checksum)throw Error('Backup checksum mismatch');
 return inspectBackupRaw(backup.raw)
}
// Restore only to an empty metadata store. No replacement or deletion of current learning data.
// Caller must verify checksum, obtain explicit confirmation and pause live sync before calling.
export function restoreEmptyMetadata(storage,raw,expectedCurrent){
 const report=inspectBackupRaw(raw);if(report.blockers.length)throw Error('Backup contains integrity blockers');
 if(report.empty)throw Error('Backup has no learning metadata');
 const current=readBackupRaw(storage);
 if(!equalCloud(current,expectedCurrent))throw Error('Local data changed after preview. Inspect again.');
 if(!inspectBackupRaw(current).empty)throw Error('Restore requires an empty metadata store; no existing data was overwritten.');
 const writes=Object.entries(raw).filter(([key,v])=>v!==null&&storage.getItem(key)!==v);
 writes.push(['reader-cloud-auto-v1','0']);
 const verifiedStorage={getItem:k=>storage.getItem(k),removeItem:k=>{storage.removeItem(k);if(storage.getItem(k)!==null)throw Error('Restore rollback verification failed')},setItem:(k,v)=>{storage.setItem(k,v);if(storage.getItem(k)!==v)throw Error('Restore readback verification failed')}};
 writeStorageBatch(verifiedStorage,writes);
 return report
}
