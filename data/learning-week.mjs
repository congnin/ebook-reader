// Calendar days are always Vietnam dates. Only lesson IDs, question indexes
// and counts are retained, never answers or passages.
const key='learning-activity-v1',dayMs=86400000;
const iso=ms=>new Date(ms).toISOString().slice(0,10);
function read(storage){
 const data=JSON.parse(storage.getItem(key)||'{}');
 if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Invalid activity');
 return data;
}
export function recordActivity(storage,day,kind,id,index){
 const log=read(storage);
 const row=log[day]??={done:[],questions:[],reviews:0};
 if(kind==='review')row.reviews++;
 else if(kind==='quiz'){
  const token=id+':'+index;
  if(!row.questions.includes(token))row.questions.push(token);
 }else if(kind==='complete'){
  if(!row.done.includes(id))row.done.push(id);
 }else if(kind==='undo')row.done=row.done.filter(x=>x!==id);
 else throw Error('Unknown activity');
 if(!row.done.length&&!row.questions.length&&!row.reviews)delete log[day];
 storage.setItem(key,JSON.stringify(log));
}
export function weekSummary(storage,today){
 const log=read(storage),now=Date.parse(today+'T00:00:00Z');
 const monday=now-((new Date(now).getUTCDay()+6)%7)*dayMs;
 const active=date=>Boolean(log[date]?.done.length||log[date]?.questions.length||log[date]?.reviews);
 const days=Array.from({length:7},(_,i)=>{
  const date=iso(monday+i*dayMs);
  return {date,active:date<=today&&active(date)};
 });
 let streak=0,reviews=0,questions=0;
 const lessons=new Set();
 for(let d=active(today)?now:now-dayMs;active(iso(d));d-=dayMs)streak++;
 for(const d of days)if(d.active){
  const r=log[d.date];
  reviews+=r.reviews;questions+=r.questions.length;
  r.done.forEach(id=>lessons.add(id));
 }
 return {days,streak,reviews,questions,lessons:[...lessons],count:days.filter(d=>d.active).length};
}
