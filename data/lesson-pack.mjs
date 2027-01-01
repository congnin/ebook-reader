// Read a bounded, human-readable quiz section. Leave malformed sections visible.
export function lessonPack(markdown){
 const begin='<!-- study-pack-v1 -->',end='<!-- /study-pack -->';
 const start=markdown.indexOf(begin),stop=markdown.indexOf(end,start+begin.length);
 const fallback={body:markdown,quiz:[]};
 if(start<0||stop<0||stop-start>30000)return fallback;
 const parts=markdown.slice(start+begin.length,stop).replace(/\r/g,'').trim().split(/^### Q\d+\s+/m);
 if(parts.shift()!=='## Quick Check\n\n'||!parts.length||parts.length>10)return fallback;
 const quiz=[];
 for(const part of parts){
  const lines=part.trim().split('\n').map(x=>x.trim()).filter(Boolean);
  if(lines.length!==11||lines.some(x=>x.length>800)||lines[10]!=='</details>')return fallback;
  const match=lines[5].match(/^<details><summary>Show answer<\/summary> Answer: ([A-D])$/);
  if(!match)return fallback;
  const opts=[],why=[];
  for(let i=0;i<4;i++){
   const prefix='- '+'ABCD'[i]+'. ';
   if(!lines[i+1].startsWith(prefix)||!lines[i+6].startsWith(prefix))return fallback;
   opts.push(lines[i+1].slice(5));why.push(lines[i+6].slice(5))
  }
  quiz.push([lines[0],'ABCD'.indexOf(match[1]),opts,why])
 }
 return {body:markdown.slice(0,start)+markdown.slice(stop+end.length),quiz};
}
