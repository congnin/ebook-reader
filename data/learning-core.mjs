export const LEARNING_INDEX='03-Resources/Learning/index.json';
const approved=new Set(['Learning','OpenCV','Economics','English','Artificial-Intelligence','System-Design']);
const idOk=v=>typeof v==='string'&&/^[a-z0-9][a-z0-9-]{0,95}$/.test(v);
const shaOk=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const str=(v,n)=>typeof v==='string'&&v.trim()&&v.length<=n;
export function allowedPath(path,kind='lesson'){
 if(typeof path!=='string'||path.length>300||!/^03-Resources\/[A-Za-z0-9_-]+\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_.-]+$/.test(path))return false;
 const parts=path.split('/');
 if(!approved.has(parts[1])||parts.some(p=>p==='.'||p==='..'))return false;
 if(parts[1]==='English'&&['articles','reading-tutor','vocabulary'].includes(parts[2]))return false;
 if(kind==='image')return /\.(?:svg|png|jpe?g|webp|gif)$/i.test(path);
 return /\.md$/i.test(path)&&!/(?:^|\/)(?:AGENTS|README|VISUAL-GUIDE)\.md$/i.test(path);
}
export function resolveLearningAsset(lessonPath,href){
 if(typeof href!=='string'||href.length>300||/[:?#\\%]/.test(href)||href.startsWith('/'))return null;
 const parts=lessonPath.split('/').slice(0,-1);
 for(const segment of href.split('/')){
  if(segment==='..'){if(parts.length<=2)return null;parts.pop()}
  else if(segment!=='.'&&segment)parts.push(segment)
 }
 const path=parts.join('/');
 return allowedPath(path,'image')&&parts[1]===lessonPath.split('/')[1]?path:null;
}
export function validateLearningCatalog(raw){
 if(raw?.schema_version!==1||!Array.isArray(raw.courses)||raw.courses.length>150)throw Error('Invalid learning catalog');
 const courseIds=new Set(),ids=new Set(),paths=new Set();let count=0;
 return {schema_version:1,courses:raw.courses.map(c=>{
  if(!idOk(c?.id)||courseIds.has(c.id)||!str(c.title,180)||!str(c.category,80)||!str(c.description,500)||!Array.isArray(c.lessons)||!c.lessons.length)throw Error('Invalid course');
  courseIds.add(c.id);
  if(c.cover&&(!allowedPath(c.cover.path,'image')||!shaOk(c.cover.sha)))throw Error('Invalid course cover');
  return {id:c.id,title:c.title,category:c.category,description:c.description,cover:c.cover?{path:c.cover.path,sha:c.cover.sha}:null,lessons:c.lessons.map(l=>{
   if(++count>1200||!idOk(l?.id)||ids.has(l.id)||paths.has(l.path)||!str(l.title,180)||!allowedPath(l.path)||!shaOk(l.sha))throw Error('Invalid lesson');
   ids.add(l.id);paths.add(l.path);return {id:l.id,title:l.title,path:l.path,sha:l.sha}
  })};
 })};
}
export function decodeContent(file,limit=1000000){
 if(file?.encoding!=='base64'||typeof file.content!=='string'||file.content.length>limit*1.5)throw Error('File unavailable or too large');
 const raw=atob(file.content.replace(/\s/g,''));
 if(raw.length>limit)throw Error('File too large');
 return Uint8Array.from(raw,c=>c.charCodeAt(0));
}
export const decodeText=file=>new TextDecoder('utf-8',{fatal:true}).decode(decodeContent(file));
export function resumeLesson(courses,progress,courseId=null){
 let latest=null;
 for(const course of courses)if(!courseId||courseId===course.id)for(const lesson of course.lessons){
  const p=progress[lesson.id];if(p?.visitedAt>0&&(!latest||p.visitedAt>latest.at))latest={course,lesson,at:p.visitedAt}
 }
 if(latest&&progress[latest.lesson.id]?.completed){
  const next=latest.course.lessons.find(l=>!progress[l.id]?.completed);
  if(next)return {...latest,lesson:next}
 }
 return latest;
}
export function readLearningProgress(storage){
 try{const raw=JSON.parse(storage.getItem('reader-learning-progress-v1')||'{}'),out=Object.create(null);
  for(const [id,p] of Object.entries(raw||{}))if(idOk(id)&&Number.isFinite(p?.visitedAt)&&p.visitedAt>=0&&Number.isFinite(p.scroll)&&p.scroll>=0)out[id]={visitedAt:p.visitedAt,scroll:Math.min(p.scroll,10000000),completed:p.completed===true};
  return out
 }catch{return Object.create(null)}
}
export function writeLearningProgress(storage,id,patch){
 if(!idOk(id))throw Error('Invalid lesson ID');
 const latest=readLearningProgress(storage);latest[id]={visitedAt:Date.now(),scroll:0,completed:false,...latest[id],...patch};storage.setItem('reader-learning-progress-v1',JSON.stringify(latest));return latest
}

/** Accept only the revision declared by a validated catalog. Refresh once on mismatch. */
export async function resolveLessonRevision({lesson,fetchLesson,fetchCatalog}){
 let file=await fetchLesson(lesson.path);
 if(file.sha===lesson.sha)return {lesson,file,update:null};
 const response=await fetchCatalog();
 const index=response.file;
 if(!shaOk(index?.sha))throw Error('Invalid catalog revision');
 const catalog=validateLearningCatalog(JSON.parse(decodeText(index)));
 const course=catalog.courses.find(c=>c.lessons.some(l=>l.id===lesson.id));
 const fresh=course?.lessons.find(l=>l.id===lesson.id);
 if(!fresh||fresh.path!==lesson.path)throw Error('Lesson moved or removed. Return to Learning and refresh.');
 if(file.sha!==fresh.sha)file=await fetchLesson(fresh.path);
 if(file.sha!==fresh.sha)throw Error('Lesson is being updated. Please retry.');
 return {lesson:fresh,file,update:{catalog,course,sha:index.sha,etag:response.etag||null}};
}
/** Identify real top-level section headings in rendered Markdown; legacy lessons stay unchanged. */
export function learningSectionRanges(children){
 const quick=children.findIndex(n=>n.tagName==='H3'&&/^Quick Review(?:\s|$)/i.test(n.textContent.trim()));
 const full=children.findIndex((n,i)=>i>quick&&n.tagName==='H3'&&/^Deep Learning(?:\s|$)/i.test(n.textContent.trim()));
 return quick>=0&&full>quick?{quick,full}:null;
}
