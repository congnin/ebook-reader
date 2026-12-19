// Phase 5.3: conflict review and explicit, append-only resolution receipts.
// Receipts use the existing conflict-backup shape so v1 readers and backups preserve them.
import { validateCloud, equalCloud, idKey, plain, safeKey } from './core.mjs?v=1';

const copy=value=>JSON.parse(JSON.stringify(value));
function validBackup(entry){
 if(!plain(entry)||!safeKey(entry.recordKey)||!plain(entry.kept)||!plain(entry.other))return false;
 try{const p=JSON.parse(entry.recordKey);if(p[0]!=='note')return false;
  for(const record of [entry.kept,entry.other])validateCloud({version:1,records:{[entry.recordKey]:record},conflicts:{}});
  return true;
 }catch{return false}
}
export function conflictOverview(state){
 validateCloud(state);
 const entries=Object.entries(state.conflicts),receipts=new Set(),invalid=[];
 for(const [id,entry] of entries){
  if(!validBackup(entry)){invalid.push(id);continue}
  if(entry.resolutionOf!==undefined){
   const original=state.conflicts[entry.resolutionOf];
   if(typeof entry.resolutionOf!=='string'||!validBackup(original)||original.resolutionOf!==undefined||
      original.recordKey!==entry.recordKey||!equalCloud(entry.kept,entry.other)||
      id!==idKey('resolution',entry.resolutionOf,entry.kept.rev)||
      ![original.kept.rev,original.other.rev].every(r=>entry.kept.ancestors.includes(r))){invalid.push(id);continue}
   receipts.add(entry.resolutionOf);
  }
 }
 const pending=[],archived=[];
 for(const [id,entry] of entries){
  if(invalid.includes(id)||entry.resolutionOf!==undefined)continue;
  const item={id,entry,current:state.records[entry.recordKey]||null};
  (receipts.has(id)?archived:pending).push(item);
 }
 return {pending,archived,invalid};
}
export function resolveNoteConflict(state,id,choice,expected,newRevision,now){
 const {pending}=conflictOverview(state),item=pending.find(x=>x.id===id);
 if(!item||!item.current||!equalCloud(item.current,expected))throw Error('Conflict or note changed. Reopen the latest preview.');
 if(!['current','other'].includes(choice))throw Error('Choose a note version explicitly');
 const {entry,current}=item,chosen=choice==='current'?current:entry.other;
 const rev=newRevision();
 if(!safeKey(rev)||[current.rev,entry.kept.rev,entry.other.rev].includes(rev)||!Number.isFinite(now))throw Error('Invalid resolution revision');
 const resolved={rev,at:Math.max(now,current.at+1,entry.kept.at+1,entry.other.at+1),
  ancestors:[...new Set([current.rev,entry.kept.rev,entry.other.rev,...current.ancestors,...chosen.ancestors])].slice(0,24),
  value:copy(chosen.value)};
 // Keep the original backup, never delete it. Concurrent resolution choices can
 // generate a NEW conflict; a receipt only closes the exact reviewed conflict.
 const receipt={recordKey:entry.recordKey,kept:resolved,other:resolved,resolutionOf:id};
 const result={version:1,records:{...state.records,[entry.recordKey]:resolved},
  conflicts:{...state.conflicts,[idKey('resolution',id,rev)]:receipt}};
 return validateCloud(result);
}
export function pendingCloudCount(local,confirmed){
 if(!confirmed)return null;
 validateCloud(local);validateCloud(confirmed);
 let count=0;
 for(const [key,value] of Object.entries(local.records))if(!equalCloud(value,confirmed.records[key]))count++;
 const conflictChanges=Object.entries(local.conflicts).filter(([k,v])=>!equalCloud(v,confirmed.conflicts[k])).length;
 return {records:count,conflictChanges};
}
