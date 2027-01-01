// A bounded, mergeable event log. Neither example sentences nor note contents leave the reader.
export const LOOKUP_KEY='reader-lookup-events-v1';
export const SYNC_KEY='reader-lookup-sync-v1';
const maxEvents=3000;
const dateFormat=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit'});
export function mergeActivity(...lists){
 const unique=new Map();
 for(const list of lists){
  if(!Array.isArray(list))throw Error('Invalid lookup history');
  for(const row of list){
   if(!Array.isArray(row)||row.length!==3||!Number.isSafeInteger(row[0])||row[0]<1||row[0]>8640000000000000||typeof row[1]!=='string'||!row[1]||row[1].length>160||!['lookup','explain','miss','correct','hard','known'].includes(row[2]))throw Error('Invalid lookup event');
   unique.set(JSON.stringify(row),row)
  }
 }
 return [...unique.values()].sort((a,b)=>a[0]-b[0]||(a[1]<b[1]?-1:a[1]>b[1]?1:0)||(a[2]<b[2]?-1:a[2]>b[2]?1:0)).slice(-maxEvents)
}
export function activityIndex(rows,root,now=Date.now()){
 const map=new Map(),cut=now-30*86400000;
 for(const [at,word,kind] of rows){
  const key=root(word);
  if(!map.has(key))map.set(key,{key,count:0,last:0,days:new Set(),recent:0,recentDays:new Set(),misses:0,correct:0,explains:0,hard:0,streak:0,forms:new Set()});
  const a=map.get(key);
  a.forms.add(word);
  if(kind==='lookup'){
   if(a.last&&at-a.last<30000)continue;
   a.count++;a.last=at;
   const day=dateFormat.format(at);a.days.add(day);
   if(at>=cut){a.recent++;a.recentDays.add(day)}
  }else if(at>=cut){
   if(kind==='miss'){a.misses++;a.streak++}
   if(kind==='correct'){a.correct++;a.streak=0}
   if(kind==='known')a.streak=0;
   if(kind==='explain')a.explains++;
   if(kind==='hard')a.hard++;
  }
 }
 return map
}
export function priority(a,status,occurrences=1){
 const days=a?.recentDays.size||0,hits=a?.recent||0;
 const label=a?.streak>=2&&days>=2?'Struggling':days>=3||a?.streak>=2?'Difficult':hits>=2?'Learning':hits?'New':'';
 const fixed={ignore:-3000,mastered:-2000,known:-1000};
 if(Object.hasOwn(fixed,status))return {score:fixed[status],label:''};
 const score=(status==='hard'?500:0)+Math.min(10,days)*10+Math.min(12,hits)*2+Math.min(4,a?.streak||0)*25+Math.min(4,a?.hard||0)*8+Math.min(3,a?.explains||0)*4+Math.min(5,occurrences)-Math.min(5,a?.correct||0)*3;
 return {score,label}
}
export function createActivity(storage,normalize,root,changed,warn){
 const read=()=>mergeActivity(JSON.parse(storage.getItem(LOOKUP_KEY)||'[]'));
 function index(){try{return activityIndex(read(),root)}catch{return new Map()}}
 function record(text,kind='lookup'){
  try{
   const word=normalize(text);if(!word||word.length>160)return;
   const rows=read(),now=Date.now();
   if(kind==='lookup'&&rows.some(([at,w,k])=>k===kind&&now>=at&&now-at<30000&&root(w)===root(word)))return;
   storage.setItem(LOOKUP_KEY,JSON.stringify(mergeActivity(rows,[[now,word,kind]])));
   if(storage.getItem(SYNC_KEY)==='1')changed()
  }catch{warn()}
 }
 async function sync(fetchRemote,writeRemote){
  if(storage.getItem(SYNC_KEY)!=='1')return false;
  const remote=await fetchRemote();
  if(remote&&(!remote.sha||remote.data?.version!==1))throw Error('Unknown lookup history format');
  const merged=mergeActivity(read(),remote?remote.data.events:[]);
  if(storage.getItem(SYNC_KEY)!=='1')return false;
  if(JSON.stringify(merged)!==JSON.stringify(remote?remote.data.events:[]))await writeRemote({version:1,events:merged},remote?.sha);
  const latest=mergeActivity(merged,read());
  storage.setItem(LOOKUP_KEY,JSON.stringify(latest));
  return JSON.stringify(latest)!==JSON.stringify(merged)
 }
 return {record,index,sync,root}
}
