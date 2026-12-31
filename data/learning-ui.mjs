import {LESSON_FOCUS,lessonImprovePrompt,relatedMeanings} from './explanation-focus.mjs?v=1';
import {LEARNING_INDEX,validateLearningCatalog,decodeContent,decodeText,resumeLesson,readLearningProgress,writeLearningProgress,resolveLessonRevision,learningSectionRanges} from './learning-core.mjs?v=2';
import {renderLearningMarkdown} from './learning-markdown.mjs?v=1';
const $=id=>document.getElementById(id);
const add=(p,tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;p.append(e);return e};
const button=(p,text,fn,cls)=>{const b=add(p,'button',text,cls);b.type='button';b.onclick=fn;return b};
const ep=path=>'/contents/'+path.split('/').map(encodeURIComponent).join('/');
const database=()=>new Promise((ok,no)=>{const r=indexedDB.open('reader-learning-v1',1);r.onupgradeneeded=()=>r.result.createObjectStore('cache');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);r.onblocked=()=>no(Error('Learning cache blocked'))});
async function cached(key,value){
 const db=await database();
 return new Promise((ok,no)=>{const tx=db.transaction('cache',value===undefined?'readonly':'readwrite'),s=tx.objectStore('cache'),req=value===undefined?s.get(key):s.put(value,key);tx.oncomplete=()=>{db.close();ok(req.result)};tx.onabort=tx.onerror=()=>{db.close();no(tx.error||Error('Learning cache failed'))}})
}
export function createLearning({request,getToken,autoAllowed,isRealtime,onConnect,canRefresh,toast,getNotes=()=>({})}){
 const screen=$('learningScreen'),home=$('learningHome'),courseView=$('learningCourse'),reader=$('learningReader');
 let improveSelection='',readingMode='full',fullScroll=0;
 let catalog={courses:[]},etag=null,indexSha=null,loaded=false,loading=null,busy=false,hint=true,last=0,retryAt=0,failures=0,blocked='',generation=0,view='home',course=null,lesson=null,progress=readLearningProgress(localStorage),scrollTimer=null,urls=[],loadingLesson=false,lessonReady=false;
 const status=msg=>{$('learningStatus').textContent=msg};
 const visible=()=>!screen.hidden;
 function release(){for(const url of urls)URL.revokeObjectURL(url);urls=[];generation++}
 function setFocus(active){
  screen.classList.toggle('lesson-focus',active);
  $('learningFocus').setAttribute('aria-pressed',String(active));
  $('learningFocus').textContent=active?'Show tools':'Focus';
 }
 $('learningFocus').onclick=()=>{if(view==='lesson')setFocus(!screen.classList.contains('lesson-focus'))};
 function setView(next){setFocus(false);release();$('learningImprove').hidden=true;$('learningImprovePanel').hidden=true;improveSelection='';view=next;home.hidden=next!=='home';courseView.hidden=next!=='course';reader.hidden=next!=='lesson';$('learningTitle').textContent=next==='home'?'Learning':next==='course'?course?.title||'Course':course?.title||'Lesson';$('learningRefresh').hidden=next==='lesson';$('learningStatus').hidden=next==='lesson';$('learningSaveInstructions').hidden=next!=='home';screen.scrollTop=0}
 async function loadCache(){if(loaded)return;if(loading)return loading;loading=(async()=>{try{const old=await cached('catalog');if(old?.catalog){catalog=validateLearningCatalog(old.catalog);indexSha=old.sha||null;etag=old.etag||null}}catch{status('Saved learning catalog could not be loaded. Refresh to retry.')}finally{loaded=true;loading=null}})();return loading}
 function saveProgress(patch={}){
  if(view!=='lesson'||!lesson||loadingLesson||!lessonReady)return;
  try{progress=writeLearningProgress(localStorage,lesson.id,{visitedAt:Date.now(),scroll:readingMode==='quick'?fullScroll:screen.scrollTop,...patch})}
  catch{toast('Learning progress could not be saved on this device')}
 }
 function image(node,path,rev,expected=null){
  const token=getToken(),g=generation;
  const fallback=()=>{if(g===generation&&node.isConnected){node.hidden=true;const p=node.parentElement;if(p&&!p.classList.contains('learningCover'))add(p,'small',node.alt+' · image unavailable','learningMuted')}};
  void(async()=>{try{
   let item=await cached('image:'+path).catch(()=>null);
   if(!item||item.rev!==rev){
    if(token&&navigator.onLine!==false){
     try{const file=await request(ep(path),{token});if(expected&&file.sha!==expected)throw Error('Image revision mismatch');const bytes=decodeContent(file,1000000);const ext=path.split('.').pop().toLowerCase(),type={svg:'image/svg+xml',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif'}[ext];if(!type)throw Error('Unsupported image');item={rev,blob:new Blob([bytes],{type})};if(token===getToken())await cached('image:'+path,item).catch(()=>{})}catch{if(!item)throw Error('Image unavailable')}
    }
   }
   if(!item?.blob||g!==generation||!node.isConnected)return fallback();
   const url=URL.createObjectURL(item.blob);urls.push(url);node.onerror=fallback;node.src=url
  }catch{fallback()}})()
 }
 function tally(c){return c.lessons.filter(l=>progress[l.id]?.completed).length}
 function resumeCard(parent,entry){if(!entry)return;const b=button(parent,'',()=>void openLesson(entry.course,entry.lesson),'learningResume');add(b,'strong','Continue learning');add(b,'span',entry.course.title+' · '+entry.lesson.title)}
 function renderHome(){
  if(view!=='home'||!visible())return;
  progress=readLearningProgress(localStorage);const root=$('learningCourses');root.replaceChildren();resumeCard(root,resumeLesson(catalog.courses,progress));
  const filter=$('learningCategory'),chosen=filter.value;filter.replaceChildren(new Option('All categories',''));
  const categories=[...new Set(catalog.courses.map(c=>c.category))].sort();for(const c of categories)filter.add(new Option(c,c));if(categories.includes(chosen))filter.value=chosen;
  const grouped=filter.value?categories.filter(c=>c===filter.value):categories;
  if(!catalog.courses.length){add(root,'p',getToken()?'No courses yet. Refresh after saving a lesson.':'Connect your private repository to load saved courses.','learningMuted');return}
  for(const category of grouped){add(root,'h3',category,'learningCategoryTitle');const grid=add(root,'div',undefined,'learningGrid');
   for(const c of catalog.courses.filter(c=>c.category===category)){
    const card=button(grid,'',()=>openCourse(c),'learningCard'),cover=add(card,'div',undefined,'learningCover');add(cover,'span',c.title.slice(0,1).toUpperCase());if(c.cover){const img=add(cover,'img');img.alt='';image(img,c.cover.path,c.cover.sha,c.cover.sha)}
    const info=add(card,'div',undefined,'learningCardInfo');add(info,'strong',c.title);add(info,'span',c.description,'learningDescription');add(info,'span',tally(c)+' / '+c.lessons.length+' completed','learningMuted');const bar=add(info,'progress');bar.max=c.lessons.length;bar.value=tally(c);bar.setAttribute('aria-label','Course progress')
   }
  }
 }
 function renderCourse(){
  if(!visible()||view!=='course'||!course)return;
  progress=readLearningProgress(localStorage);const root=$('learningLessons');root.replaceChildren();add(root,'h2',course.title);add(root,'p',course.description,'learningMuted');add(root,'p',tally(course)+' / '+course.lessons.length+' completed','learningMuted');
  const resume=resumeLesson([course],progress,course.id);if(resume)resumeCard(root,resume);
  for(const [i,l] of course.lessons.entries()){const row=button(root,'',()=>void openLesson(course,l),'learningLessonRow');add(row,'span',String(i+1).padStart(2,'0'),'learningLessonNum');add(row,'strong',l.title);add(row,'span',progress[l.id]?.completed?'✓':progress[l.id]?.visitedAt?'In progress':'›','learningMuted')}
 }
 function redraw(){if(view==='home'){release();renderHome()}else if(view==='course'){const fresh=catalog.courses.find(c=>c.id===course?.id);if(fresh){course=fresh;renderCourse()}else{course=null;setView('home');renderHome()}}}
 function openCourse(c){course=c;lesson=null;setView('course');renderCourse()}
 function back(){
  clearTimeout(scrollTimer);scrollTimer=null;
  if(view==='lesson'){saveProgress();loadingLesson=false;lesson=null;setView('course');renderCourse();return}
  if(view==='course'){course=null;setView('home');renderHome();return}
  release();screen.hidden=true;course=null;lesson=null
 }
 async function refresh(manual=false){
  if(!visible()||view==='lesson'||busy)return false;
  const token=getToken();if(!token){if(manual)onConnect();else status('Connect to refresh your courses.');return false}
  if(navigator.onLine===false){status('Offline · saved lessons remain available.');return false}
  if(!manual&&(!autoAllowed()||!canRefresh()||blocked===token||Date.now()<retryAt||Date.now()-last<15000||(!hint&&Date.now()-last<(isRealtime()?300000:90000))))return false;
  await loadCache();if(busy||!visible()||view==='lesson')return false;
  busy=true;hint=false;last=Date.now();$('learningRefresh').disabled=true;status('Checking saved lessons…');
  try{
   const result=await request(ep(LEARNING_INDEX),{token,conditional:true,etag});
   if(token!==getToken())throw Error('Connection changed');
   if(!result.notModified){const file=result.file;const next=validateLearningCatalog(JSON.parse(decodeText(file)));if(!/^[a-f0-9]{40}$/.test(file.sha))throw Error('Invalid catalog revision');const changed=file.sha!==indexSha;
    const nextEtag=result.etag||null;if(changed||nextEtag!==etag){try{await cached('catalog',{catalog:next,sha:file.sha,etag:nextEtag})}catch{status('Catalog loaded for this session only.');}}
    catalog=next;indexSha=file.sha;etag=nextEtag;if(changed)redraw()
   }
   failures=0;retryAt=0;blocked='';status('Up to date · '+catalog.courses.length+' courses');return true
  }catch(e){hint=true;failures=Math.min(8,failures+1);retryAt=Date.now()+Math.max(e.retryAfterMs||0,Math.min(900000,30000*2**(failures-1)));if([401,403].includes(e.status)&&!e.rateLimited)blocked=token;status('Could not refresh · saved lessons kept. '+e.message);return false}
  finally{busy=false;$('learningRefresh').disabled=false}
 }
 async function openLesson(c,l){
  course=c;lesson=l;readingMode='full';fullScroll=0;setView('lesson');const g=generation,token=getToken();loadingLesson=true;lessonReady=false;
  const body=$('learningLessonBody');body.replaceChildren();$('learningLessonTitle').textContent=l.title;$('learningComplete').disabled=true;$('learningNext').disabled=true;$('learningLessonStatus').textContent='Loading lesson…';$('learningSource').href='https://github.com/congnin/second-brain/blob/main/'+l.path;
  let text=null,old=false,offline=false,cacheWarning=false;
  try{
   let saved=await cached('lesson:'+l.id).catch(()=>null);
   if(saved?.path===l.path&&saved.sha===l.sha&&typeof saved.markdown==='string'){text=saved.markdown;offline=!token||navigator.onLine===false}
   else{
    try{if(!token||navigator.onLine===false)throw Error('Connect to download this lesson');const result=await resolveLessonRevision({lesson:l,fetchLesson:path=>request(ep(path),{token}),fetchCatalog:()=>request(ep(LEARNING_INDEX),{token,conditional:true})});
     if(token!==getToken()||g!==generation)return;
     if(result.update){catalog=result.update.catalog;course=c=result.update.course;lesson=l=result.lesson;indexSha=result.update.sha;etag=result.update.etag;$('learningLessonTitle').textContent=l.title;$('learningTitle').textContent=c.title;try{await cached('catalog',{catalog,sha:indexSha,etag})}catch{cacheWarning=true}}
     text=decodeText(result.file);if(token!==getToken()||g!==generation)return;try{await cached('lesson:'+l.id,{path:l.path,sha:l.sha,markdown:text})}catch{cacheWarning=true}}
    catch(e){if(saved?.path===l.path&&typeof saved.markdown==='string'){text=saved.markdown;old=true}else throw e}
   }
   if(g!==generation||!visible()||view!=='lesson')return;
   body.replaceChildren(renderLearningMarkdown(text,l.path,(node,path)=>image(node,path,l.sha)));
   // Remove duplicate H1 converted to H2 when source title matches catalog.
   const first=body.firstElementChild?.firstElementChild;if(first?.tagName==='H2'&&first.textContent.trim()===l.title.trim())first.remove();
   $('learningLessonStatus').textContent=old?'Saved older version · refresh when connected.':cacheWarning?'Loaded for this session only.':offline?'Saved offline lesson':'';
   loadingLesson=false;lessonReady=true;$('learningImprove').hidden=false;
   const prior=readLearningProgress(localStorage)[l.id];fullScroll=prior?.scroll||0;
   const ranges=learningSectionRanges(Array.from(body.firstElementChild?.children||[]));
   if(ranges){
    const root=body.firstElementChild,nodes=Array.from(root.children);
    const controls=document.createElement('div');controls.className='learningMode';controls.setAttribute('role','group');controls.setAttribute('aria-label','Lesson reading mode');
    const quick=button(controls,'Quick Review · Ôn nhanh',()=>showMode('quick'));
    const full=button(controls,'Full Lesson · Nội dung đầy đủ',()=>showMode('full'));
    const description=add(controls,'small','','learningMuted');
    body.prepend(controls);
    function showMode(mode,initial=false){
     if(!initial&&readingMode===mode)return;
     if(!initial&&readingMode==='full')fullScroll=screen.scrollTop;
     readingMode=mode;improveSelection='';$('learningImprovePanel').hidden=true;
     for(const [i,node] of nodes.entries())node.hidden=i>=ranges.quick&&(mode==='quick'?i>=ranges.full:i<ranges.full);
     quick.setAttribute('aria-pressed',String(mode==='quick'));full.setAttribute('aria-pressed',String(mode==='full'));
     description.textContent=mode==='quick'?'Ôn nhanh: hình ảnh và kiến thức cốt lõi.':'Đọc trọn câu chuyện, ví dụ, sai lầm và bài tập.';
     screen.scrollTop=mode==='quick'?0:fullScroll;saveProgress();
    }
    showMode(fullScroll>0?'full':'quick',true);
   }else{screen.scrollTop=fullScroll;saveProgress()}
   paintLessonButtons()
  }catch(e){if(g===generation&&view==='lesson'){$('learningLessonStatus').textContent=e.message;loadingLesson=false;body.replaceChildren();add(body,'p','Could not open this lesson. Retry will check the saved revision, or return to the course and refresh.');button(body,'Retry',()=>void openLesson(c,l))}}
 }
 function paintLessonButtons(){
  const done=progress[lesson.id]?.completed===true;$('learningComplete').textContent=done?'✓ Completed · undo':'Mark complete';$('learningComplete').disabled=false;$('learningNext').disabled=course.lessons.findIndex(x=>x.id===lesson.id)>=course.lessons.length-1
 }
 for(const [key,label] of Object.entries(LESSON_FOCUS))$('learningImproveFocus').add(new Option(label,key));
 function captureSelection(){const sel=window.getSelection();if(sel&&!sel.isCollapsed&&$('learningLessonBody').contains(sel.anchorNode)&&$('learningLessonBody').contains(sel.focusNode))improveSelection=sel.toString().trim().slice(0,2000)}
 $('learningImproveToggle').addEventListener('pointerdown',captureSelection);
 $('learningImproveToggle').onclick=()=>{captureSelection();const panel=$('learningImprovePanel');panel.hidden=!panel.hidden;const scope=$('learningImproveScope');scope.replaceChildren();add(scope,'span',improveSelection?'Selected: '+improveSelection:'Whole lesson. Select a passage first for a narrower question.');if(improveSelection){const refs=relatedMeanings(getNotes(),improveSelection,'','');for(const r of refs)add(scope,'p','Saved meaning: '+r.n.vi.meaning)}};
 $('learningImproveCopy').onclick=async()=>{if(!lessonReady||!lesson)return;const prompt=lessonImprovePrompt(lesson,$('learningImproveFocus').value,improveSelection);try{await navigator.clipboard.writeText(prompt);toast('Instructions copied · send manually when ready')}catch{window.prompt('Copy instructions',prompt)}};
 $('learningComplete').onclick=()=>{if(!lesson||loadingLesson)return;saveProgress({completed:!progress[lesson.id]?.completed});paintLessonButtons()};
 $('learningNext').onclick=()=>{const i=course?.lessons.findIndex(x=>x.id===lesson?.id);if(i>=0&&i+1<course.lessons.length){saveProgress();void openLesson(course,course.lessons[i+1])}};
 $('learningBack').onclick=back;$('learningRefresh').onclick=()=>void refresh(true);$('learningCategory').onchange=()=>{release();renderHome()};
 $('learningSaveInstructions').onclick=async()=>{const prompt='Save the lesson we just studied to my private second-brain. Read AGENTS.md and 03-Resources/Learning/README.md on the default branch. Reuse existing course and lesson IDs when applicable. Save a visual-first Markdown lesson with Quick Review, Deep Learning, common mistakes, practice and observed learning history, preserve other files, update the catalog index with the exact lesson blob SHA, verify the saved lesson and catalog. Do not change review scores or schedules.';try{await navigator.clipboard.writeText(prompt);toast('Instructions copied')}catch{$('learningInstructionsText').hidden=false;$('learningInstructionsText').value=prompt;$('learningInstructionsText').select()}};
 screen.addEventListener('scroll',()=>{if(view!=='lesson'||loadingLesson)return;clearTimeout(scrollTimer);scrollTimer=setTimeout(()=>{scrollTimer=null;saveProgress()},250)},{passive:true});
 window.addEventListener('pagehide',()=>saveProgress());window.addEventListener('online',()=>{hint=true;void refresh(false)});document.addEventListener('visibilitychange',()=>{if(document.hidden)saveProgress();else{hint=true;void refresh(false)}});
 setInterval(()=>void refresh(false),15000);
 return {open:async()=>{screen.hidden=false;course=null;lesson=null;setView('home');await loadCache();if(!visible())return;renderHome();status(indexSha?'Saved courses available':'');hint=true;void refresh(!indexSha&&!!getToken())},back,visible,layers:()=>visible()?['learning',...(view==='home'?[]:['learningCourse']),...(view==='lesson'?['learningLesson']:[])]:[],notify:()=>{hint=true;void refresh(false)}}
}
