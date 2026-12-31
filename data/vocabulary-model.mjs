// Pure vocabulary projections, filters, and reversible deletion staging.
import {normalizeWord,isArticleBook,validArticleNoteAnchor,resolveNoteKey} from './core.mjs?v=5';
export function vocabEntries(notes,book){
 return Object.entries(notes[book]||{}) .filter(([,n])=>n&&!n.translationOnly&&typeof n.phrase==='string'&&(isArticleBook(book)?validArticleNoteAnchor(n.anchor):Number.isInteger(n.page))).map(([key,n])=>({key,n}))
}

export function vocabCounts(entries){
 const counts=new Map();for(const {n} of entries){const key=normalizeWord(n.phrase);counts.set(key,(counts.get(key)||0)+1)}return counts
}

export function chapterAt(chapters,page){
 let name='Pages (no chapter bookmarks)';
 if(chapters.length)name='Before first PDF bookmark';
 for(const ch of chapters){if(ch.page>page)break;name=ch.title}
 return name
}

export function vocabRef(book,key){return JSON.stringify([book,key])}

export function vocabTime(n){return Date.parse(n.createdAt)||Date.parse(n.updatedAt)||0}

export function vocabMemoryMap(tracker){
 const map=new Map();for(const row of tracker?.expressions||[]){const key=normalizeWord(row.expression);if(!key)continue;if(map.has(key)&&map.get(key)!==row.status)map.set(key,'untracked');else if(!map.has(key))map.set(key,row.status)}return map
}
export function buildVocabGroups(rows,filters,memory){
 const counts=new Map();for(const r of rows){const k=normalizeWord(r.n.phrase);counts.set(k,(counts.get(k)||0)+1)}
 const groups=new Map();
 for(const r of rows){const word=normalizeWord(r.n.phrase),status=memory.get(word)||'untracked',pending=!!r.n.pending;
  if(filters.type==='books'&&r.type!=='books'||filters.type==='articles'&&r.type!=='articles'||filters.source&&r.book!==filters.source||filters.topic&&r.topic!==filters.topic||filters.status&&status!==filters.status||filters.repeated&&(counts.get(word)||0)<2||filters.pending&&!pending)continue;
  if(filters.query&&!normalizeWord([r.n.phrase,r.n.context,r.n.en?.meaning,r.n.vi?.meaning,r.n.meaning,r.n.personalNote,r.source].filter(Boolean).join(' ')).includes(filters.query))continue;
  const key=filters.view==='source'?JSON.stringify([r.book,word]):word;
  if(!groups.has(key))groups.set(key,{key,word,status,rows:[],count:counts.get(word),time:0});
  const g=groups.get(key);g.rows.push(r);g.time=Math.max(g.time,vocabTime(r.n))
 }
 const sort=(a,b)=>filters.sort==='alpha'?a.word.localeCompare(b.word):filters.sort==='repeat'?b.count-a.count||b.time-a.time:b.time-a.time||a.word.localeCompare(b.word);
 return [...groups.values()].map(g=>({...g,rows:g.rows.sort((a,b)=>vocabTime(b.n)-vocabTime(a.n)||a.ref.localeCompare(b.ref))})).sort((a,b)=>filters.view==='source'?a.rows[0].source.localeCompare(b.rows[0].source)||a.rows[0].book.localeCompare(b.rows[0].book)||sort(a,b):sort(a,b))
}
export function collectVocabDeletion(currentNotes,currentInbox,refs){
 const removed=[],next={...currentNotes},keysByBook=new Map();
 for(const ref of new Set(refs)){let pair;try{pair=JSON.parse(ref)}catch{continue}if(!Array.isArray(pair)||pair.length!==2)continue;const [book,key]=pair;if(!Object.hasOwn(currentNotes,book)||!Object.hasOwn(currentNotes[book]||{},key))continue;
  if(!keysByBook.has(book)){keysByBook.set(book,new Set());next[book]={...currentNotes[book]}}keysByBook.get(book).add(key);removed.push({book,key,n:currentNotes[book][key]});delete next[book][key]
 }
 const removedQueue=currentInbox.filter(x=>keysByBook.get(x.book)?.has(x.noteKey||resolveNoteKey(x,currentNotes[x.book]||{})));
 const removedSet=new Set(removedQueue);return {next,queue:currentInbox.filter(x=>!removedSet.has(x)),removed,removedQueue}
}
export function restoreVocabDeletion(currentNotes,currentInbox,removed,removedQueue,now){
 const next={...currentNotes},restored=new Set(),touched=new Set();
 for(const {book,key,n} of removed){if(!touched.has(book)){next[book]={...(currentNotes[book]||{})};touched.add(book)}if(!Object.hasOwn(next[book],key)){next[book][key]={...n,updatedAt:now};restored.add(vocabRef(book,key))}}
 const queue=[...currentInbox];for(const x of removedQueue){const k=x.noteKey||resolveNoteKey(x,next[x.book]||{});if(restored.has(vocabRef(x.book,k))&&!queue.some(y=>x.id&&x.id===y.id||y.book===x.book&&resolveNoteKey(y,next[x.book]||{})===k))queue.push(x)}
 return {next,queue}
}

export function validateVocabTracker(t){
 if(t?.schema_version!==1||!Array.isArray(t.expressions))throw Error('Invalid review tracker');
 const states=['new','learning','hard','known','mastered','ignore'];return {schema_version:1,updated_at:typeof t.updated_at==='string'?t.updated_at:null,expressions:t.expressions.filter(x=>x&&typeof x.expression==='string'&&states.includes(x.status)).map(x=>({expression:x.expression,status:x.status}))}
}
