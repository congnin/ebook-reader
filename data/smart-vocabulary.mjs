// Read-only contextual recall. Match whole words, preserve original UTF-16 offsets.
const tokens=text=>[...String(text).matchAll(/[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}\p{N}]+)*/gu)].map(m=>({key:m[0].normalize('NFKC').toLowerCase().replace(/’/g,"'"),start:m.index,end:m.index+m[0].length}));
const phraseTokens=phrase=>{const t=tokens(phrase);return t.length&&t[0].start===0&&t.at(-1).end===phrase.length&&t.every((x,i)=>!i||/^\s+$/.test(phrase.slice(t[i-1].end,x.start)))?t.map(x=>x.key):[]};
export function buildRecallIndex(entries){
 const root=new Map();
 for(const r of entries){
  const n=r.n,phrase=typeof n?.phrase==='string'?n.phrase.trim():'';
  if(!phrase||phrase.length>160||n.pending||!(n.en?.meaning||n.vi?.meaning||n.meaning))continue;
  const parts=phraseTokens(phrase);if(!parts.length||parts.length>12||(parts.length===1&&parts[0].length<3))continue;
  let level=root,node;
  for(const part of parts){if(!level.has(part))level.set(part,{next:new Map(),refs:[]});node=level.get(part);level=node.next}
  node.refs.push({book:r.book,key:r.key,n})
 }
 return root
}
export function recallMatches(text,index,book,occupied=[],limit=30){
 const t=tokens(text),out=[];
 const overlaps=(start,end)=>occupied.some(r=>start<r.end&&end>r.start);
 for(let i=0;i<t.length&&out.length<limit;i++){
  let level=index,best=null;
  for(let j=i;j<t.length&&j<i+12;j++){
   if(j>i&&!/^\s+$/.test(text.slice(t[j-1].end,t[j].start)))break;
   const node=level.get(t[j].key);if(!node)break;
   const start=t[i].start,end=t[j].end,refs=node.refs.filter(r=>r.book!==book);
   if(refs.length&&!overlaps(start,end))best={start,end,refs,last:j};
   level=node.next
  }
  if(best){out.push(best);i=best.last}
 }
 return out
}
