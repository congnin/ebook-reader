import {splitVisual,notebook,recordRecall} from './visual-note.mjs?v=2';
import {lessonPack} from './lesson-pack.mjs?v=1';
import {recommend} from './learning-recommend.mjs?v=1';
import {knowledge} from './knowledge-map.mjs?v=1';
import {recordActivity,weekSummary} from './learning-week.mjs?v=1';
import {setupRequests} from './lesson-requests.mjs?v=1';
import {questionsFor} from './lesson-quiz.mjs?v=1';
import {memory,dueQueue,rating,gotDays} from './learning-review.mjs?v=1';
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
 function setView(next){$('courseJump').hidden=next!=='home'||!catalog.courses.length;$('lessonQuiz').hidden=true;$('lessonQuiz').replaceChildren();setFocus(false);release();$('learningImprove').hidden=true;$('learningImprovePanel').hidden=true;improveSelection='';view=next;$('studyClip').hidden=true;$('studyPractice').replaceChildren();$('learningFocus').hidden=next!=='lesson';$('studyMap').hidden=true;home.hidden=next!=='home';courseView.hidden=next!=='course';reader.hidden=next!=='lesson';$('learningTitle').textContent=next==='home'?'Learning':next==='course'?course?.title||'Course':course?.title||'Lesson';$('learningRefresh').hidden=next==='lesson';$('learningStatus').hidden=next==='lesson';$('learningSaveInstructions').hidden=next!=='home';screen.scrollTop=0}
 async function loadCache(){if(loaded)return;if(loading)return loading;loading=(async()=>{try{const old=await cached('catalog');if(old?.catalog){catalog=validateLearningCatalog(old.catalog);indexSha=old.sha||null;etag=old.etag||null}}catch{status('Saved learning catalog could not be loaded. Refresh to retry.')}finally{loaded=true;loading=null}})();return loading}
 function saveProgress(patch={}){
  if(view!=='lesson'||!lesson||loadingLesson||!lessonReady)return;
  try{progress=writeLearningProgress(localStorage,lesson.id,{visitedAt:Date.now(),scroll:readingMode!=='full'?fullScroll:screen.scrollTop,...patch})}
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
 // Study cards are private to this browser, independent of completion and English reviews.
 const cardKey='learning-recall-v1';
 function cards(){
  try{
   const rows=JSON.parse(localStorage.getItem(cardKey)||'[]');
   return rows.filter(x=>x&&typeof x.answer==='string'&&typeof x.prompt==='string'&&Number.isFinite(x.due));
  }catch{return []}
 }
 function persist(rows){
  try{localStorage.setItem(cardKey,JSON.stringify(rows));return true}
  catch{toast('Could not save review cards on this device');return false}
 }
 const dayFormat=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ho_Chi_Minh'});
 const dayKey=()=>dayFormat.format(Date.now());
 const dailyKey='reader-learning-finish-v1';
 let reviewing=false;
 function track(kind,id,index){
  try{recordActivity(localStorage,dayKey(),kind,id,index)}
  catch{toast('Could not save weekly activity on this device.')}
 }
 function renderWeek(root,entries,today){
  const box=add(root,'section',undefined,'learningWeek');
  let w;
  try{w=weekSummary(localStorage,today)}catch{add(box,'p','Weekly activity unavailable.');return}
  const head=add(box,'div',undefined,'weekHead');
  add(head,'strong','This week · '+w.count+'/7');
  add(head,'span',w.streak?w.streak+'-day streak':'Start a streak','learningMuted');
  const strip=add(box,'div',undefined,'weekStrip');
  w.days.forEach(({date,active},i)=>{
   const cell=add(strip,'div',undefined,active?'weekActive':'weekIdle');
   if(date===today)cell.setAttribute('aria-current','date');
   cell.setAttribute('aria-label',date+(active?' · studied':date>today?' · upcoming':' · no activity'));
   add(cell,'small',['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][i]);
   add(cell,'span',active?'✓':String(Number(date.slice(-2))));
  });
  const detail=add(box,'details');
  const count=(n,name)=>n+' '+name+(n===1?'':'s');
  add(detail,'summary',[count(w.lessons.length,'lesson'),count(w.reviews,'review'),count(w.questions,'quiz answer')].join(' · '));
  for(const id of w.lessons){
   const entry=entries.get(id);
   if(entry)button(detail,entry.l.title,()=>void openLesson(entry.c,entry.l));
  }
  add(detail,'p','Finish a lesson, rate a review card or answer a Quick Check to count today. Repeat answers count once per question each day. Saved on this device · Vietnam time.','learningMuted');
 }
 let mapOpen=false,mapFilter='all';
 const expandedCourses=new Set();
 function renderKnowledge(root,nodes){
  const box=add(root,'details',undefined,'knowledgeMap');
  const label=add(box,'summary','Knowledge map');
  const count=add(label,'span','','learningMuted');

  const weak=nodes.filter(n=>n.weak.length).length;
  count.textContent=weak?weak+' to revisit':nodes.length+' lessons';
  const body=add(box,'div');
  function draw(){
   body.replaceChildren();
   const filters=add(body,'div',undefined,'mapFilters');
   const choices=[['all','All',()=>true],['weak','Needs practice',n=>n.weak.length],['due','Due',n=>n.due],['new','Not started',n=>n.state==='Not started']];
   for(const [id,name,test] of choices){
    const b=button(filters,name+' · '+nodes.filter(test).length,()=>{mapFilter=id;draw();filtersFocus(id)});
    b.dataset.filter=id;b.setAttribute('aria-pressed',String(id===mapFilter));
   }
   const selected=nodes.filter(choices.find(x=>x[0]===mapFilter)[2]);
   add(body,'p',mapFilter==='weak'?'Based on your latest Again or Hard ratings. Due dates stay unchanged.':'Numbers show course order. Select a lesson to see practice prompts and related topics.','learningMuted');
   if(!selected.length)add(body,'p','No lessons match this filter.');
   for(const c of catalog.courses){
    const path=selected.filter(x=>x.course===c);if(!path.length)continue;
    const section=add(body,'details',undefined,'mapCourse');
    add(section,'summary',c.title+' · '+tally(c)+'/'+c.lessons.length+' complete');
    section.open=mapFilter!=='all'||expandedCourses.has(c.id);
    section.ontoggle=()=>{if(section.isConnected&&mapFilter==='all'){if(section.open)expandedCourses.add(c.id);else expandedCourses.delete(c.id)}};
    for(const n of path){
     const node=add(section,'details',undefined,'mapNode');
     const line=add(node,'summary');
     add(line,'span',String(n.num),'mapNum');
     const meta=add(line,'span');
     add(meta,'strong',n.lesson.title);
     add(meta,'small',[n.state,n.weak.length?n.weak.length+' to revisit':'',n.due?n.due+' due':''].filter(Boolean).join(' · '),'learningMuted');
     if(n.weak.length)node.classList.add('mapWeak');
     const info=add(node,'div',undefined,'mapInfo');
     button(info,'Open lesson',()=>void openLesson(c,n.lesson),'studyPrimary');
     for(const w of n.weak)add(info,'p',w.label+' · '+w.prompt);
     if(n.links.length)add(info,'strong','Related topics');
     for(const link of n.links){
      const jump=button(info,'',()=>void openLesson(link.course,link.lesson),'mapJump');
      add(jump,'strong',link.lesson.title+' ↗');
      add(jump,'small',link.course.title+' · '+link.why,'learningMuted')
     }
    }
   }
  }
  function filtersFocus(id){body.querySelector('[data-filter="'+id+'"]')?.focus({preventScroll:true})}
  box.open=mapOpen;if(mapOpen)draw();
  box.ontoggle=()=>{if(!box.isConnected)return;mapOpen=box.open;if(mapOpen&&!body.childElementCount)draw()};
 }
 function studyHome(root){
  const entries=new Map();
  for(const c of catalog.courses)for(const l of c.lessons)entries.set(l.id,{c,l});
  const all=cards().filter(x=>entries.has(x.id)).sort((a,b)=>a.due-b.due);
  const now=Date.now();
  const due=dueQueue(all,now);
  const nodes=knowledge(catalog.courses,progress,all,now);
  const today=dayKey();
  let finished;
  try{const saved=JSON.parse(localStorage.getItem(dailyKey)||'null');
   if(saved?.day===today&&progress[saved.id]?.completed)finished=entries.get(saved.id)
  }catch{}
  const reviewed=all.filter(x=>x.reviewDay===today).length;
  const remaining=Math.min(due.length,Math.max(0,3-reviewed));
  if(!remaining)reviewing=false;
  const suggestions=recommend(nodes,progress,due);
  const pending=[...entries.values()].filter(x=>!progress[x.l.id]?.completed);
  let choice=0;
  const box=add(root,'section',undefined,'studyBox dailyPlan');
  const top=add(box,'div',undefined,'studyLine');
  add(top,'h3','Today’s learning');
  add(top,'span',new Date().toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short',timeZone:'Asia/Ho_Chi_Minh'}),'learningMuted');
  const total=reviewed+remaining;
  const steps=add(box,'div',undefined,'dailySteps');
  const review=add(steps,'div');
  if(!all.length)review.remove();
  else{
   add(review,'strong',reviewing?'Recall from memory':'Review today');
   const nextDate=due.length?'':new Date(all[0].due).toLocaleDateString('en-GB',{timeZone:'Asia/Ho_Chi_Minh'});
   const summary=total?reviewed+' / '+total+' reviewed':'No reviews due';
   add(review,'span',summary+(nextDate?' · Next review '+nextDate:due.length>remaining?' · '+due.length+' due in total':''),'learningMuted')
  }
  const focus=due.slice(0,remaining).filter(x=>memory(x).boost>0).length;
  if(focus)add(review,'small',focus+' to revisit in this session','learningMuted');
  if(finished){
   const done=add(steps,'div');
   add(done,'strong','Lesson complete');
   add(done,'span',finished.c.title+' · '+finished.l.title,'learningMuted');
  }
  if(!pending.length&&!finished)add(steps,'strong','All lessons complete');
  if(!steps.childElementCount)steps.remove();
  if(remaining&&!reviewing){
   button(box,'Start review · '+remaining,()=>{reviewing=true;release();renderHome();root.querySelector('.dailyPrompt')?.focus()},'studyPrimary dailyStart');
  }
  if(suggestions.length&&!reviewing){
   const panel=add(box,'div',undefined,'lessonPick');
   const info=add(panel,'div',undefined,'pickInfo');
   info.setAttribute('aria-live','polite');
   const name=add(info,'strong'),why=add(info,'small',undefined,'learningMuted');
   const jump=button(panel,'',()=>{
    const pick=suggestions[choice];
    void openLesson(pick.course,pick.lesson)
   },'learningResume');
   if(remaining||finished)jump.classList.add('dailySkip');
   function show(){
    const pick=suggestions[choice];
    name.textContent=pick.course.title+' · '+pick.lesson.title;
    why.textContent=pick.reason;
    jump.textContent=pick.action+' →';
   }
   if(suggestions.length>1)button(panel,'Another suggestion',()=>{choice=(choice+1)%suggestions.length;show()},'pickAnother');
   show()
  }
  if(finished&&!reviewing){
   const challenge=add(box,'details',undefined,'dailyChallenge');
   add(challenge,'summary','Daily challenge · Apply it');
   add(challenge,'p','Think of a real situation where you could use “'+finished.l.title+'”. What would you do differently, and why?');
   button(challenge,'Check the lesson',()=>void openLesson(finished.c,finished.l));
  }
  if(!remaining&&(finished||!suggestions.length))add(box,'p','You’re done for today.','dailyDone');
  if(!remaining&&due.length)add(box,'p','Your short session is complete. Remaining cards keep their due dates.','learningMuted');
  if(!all.length&&!finished){
   const help=add(box,'details',undefined,'reviewHelp');
   add(help,'summary','How do I create review cards?');
   add(help,'p','Select a passage in a lesson, tap Save concept and write a question. Your cards appear here when due.','learningMuted');
  }
  if(reviewing&&due.length){
   const card=due[0],{c,l}=entries.get(card.id);
   add(box,'small',c.title+' / '+l.title,'learningMuted');
   add(box,'div',memory(card).label,'learningMuted');
   add(box,'p',card.prompt,'dailyPrompt').tabIndex=-1;
   const reveal=button(box,'Show answer',()=>{
    reveal.hidden=true;
    add(box,'blockquote',card.answer);
    const actions=add(box,'div',undefined,'studyLine');
    function rate(choice){
     const list=cards(),item=list.find(x=>x.id===card.id&&x.answer===card.answer);
     if(item&&item.due===card.due){Object.assign(item,rating(item,choice,Date.now()));if(!persist(list))return;track('review')}
     release();renderHome();
    }
    const interval=gotDays(card);
    button(actions,'Again · tomorrow',()=>rate('again'));
    button(actions,'Hard · 2d',()=>rate('hard'));
    button(actions,'Got it · '+interval+'d',()=>rate('got'));
    button(box,'Revisit lesson',()=>{reviewing=false;void openLesson(c,l)});
   },'studyPrimary');
   button(box,'Pause review',()=>{reviewing=false;release();renderHome()},'dailyPause');
  }
  if(all.length){
   const shelf=add(box,'details');add(shelf,'summary','Saved concepts · '+all.length);
   for(const card of all){
    const {c,l}=entries.get(card.id),item=add(shelf,'div',undefined,'studySaved');
    add(item,'strong',l.title);add(item,'div',memory(card).label+' · '+(card.due<=Date.now()?'Due':new Date(card.due).toLocaleDateString('en-GB',{timeZone:'Asia/Ho_Chi_Minh'})),'learningMuted');add(item,'p',card.answer);
    button(item,'Open lesson',()=>void openLesson(c,l));
    button(item,'Remove',()=>{
     if(confirm('Remove this review card?')&&persist(cards().filter(x=>x.id!==card.id||x.answer!==card.answer))){release();renderHome()}
    });
   }
  }
  renderWeek(root,entries,today);
  renderKnowledge(root,nodes);
  const coursesTitle=add(root,'h3','My courses · '+(entries.size-pending.length)+' / '+entries.size+' lessons complete','coursesTitle');
  coursesTitle.tabIndex=-1;
  $('courseJump').onclick=()=>{coursesTitle.focus({preventScroll:true});coursesTitle.scrollIntoView({block:'start'})};
  root.append(home.querySelector('.learningTools'));
 }
 function interactive(l,embedded){
  const root=$('lessonQuiz'),questions=embedded.length?embedded:questionsFor(l.title);
  root.replaceChildren();root.hidden=!questions.length;
  if(!questions.length)return;
  let index=0,score=0;
  function draw(){
   root.replaceChildren();
   const [prompt,correct,choices,reasons]=questions[index];
   add(root,'small','Quick check · '+(index+1)+' / '+questions.length,'learningMuted');
   const title=add(root,'h3',prompt);title.tabIndex=-1;
   const options=add(root,'div',undefined,'quizOptions');
   choices.forEach((label,i)=>{
    const option=button(options,'ABCD'[i]+'. '+label,()=>{
     for(const b of options.children)b.disabled=true;
     const right=i===correct;
     track('quiz',l.id,index);
     recordRecall(l.id,prompt,right);
     if(right)score++;
     options.children[correct].classList.add('quizRight');
     if(!right)option.classList.add('quizWrong');
     const feedback=add(root,'div',undefined,'quizFeedback');
     feedback.setAttribute('role','status');
     add(feedback,'strong',right?'Correct':'Try again later');
     add(feedback,'p',reasons[i]);
     const answer=choices[correct]+' — '+reasons[correct];
     {
      if(!right)add(feedback,'p','✓ '+answer);
      const save=button(root,'Add to review',()=>{
       const list=cards();
       if(!list.some(x=>x.id===l.id&&x.answer===answer)&&!persist([...list,{id:l.id,prompt,answer,due:Date.now(),days:0}]))return;
       save.disabled=true;save.textContent='In review';
      });
      if(cards().some(x=>x.id===l.id&&x.answer===answer)){save.disabled=true;save.textContent='In review'}
     }
     const last=index===questions.length-1;
     if(last)add(root,'p','Score · '+score+' / '+questions.length);
     button(root,last?'Practice again':'Next question',()=>{
      if(last){score=0;index=0}else index++;
      draw().focus()
     },'studyPrimary');
     feedback.tabIndex=-1;feedback.focus({preventScroll:true});feedback.scrollIntoView({block:'nearest'});
    })
   });
   return title
  }
  draw()
 }
 function practice(l,body){
  const box=$('studyPractice');
  add(box,'summary','Practice · Test yourself');
  const prompts=['Explain '+l.title+' in your own words.','Where could you use this? Give a concrete example.','What could go wrong? How would you catch it?'];
  const question=add(box,'p',prompts[0]);
  const draft=add(box,'textarea');draft.placeholder='Try answering from memory…';draft.setAttribute('aria-label','Practice answer');
  const hint=add(box,'p');hint.hidden=true;
  button(box,'Check lesson',()=>{
   const paragraph=Array.from(body.querySelectorAll('p')).find(p=>!p.closest('[hidden],details')&&p.textContent.trim().length>20);
   hint.textContent=paragraph?'From the lesson · '+paragraph.textContent.trim().slice(0,450):'Use Contents or scroll up to compare your answer with the lesson.';
   hint.hidden=!hint.hidden;
  });
  let step=0;
  const next=button(box,'Next question',()=>{
   if(step===prompts.length-1){box.open=false;return}
   question.textContent=prompts[++step];draft.value='';hint.hidden=true;
   if(step===prompts.length-1)next.textContent='Finish practice';
  });
  add(box,'small','For self-checking only. Answers are not saved.','learningMuted');
 }
 function lessonMap(body){
  const nav=$('studyMap');nav.replaceChildren(new Option('Contents',''));
  const headings=Array.from(body.querySelectorAll('h2,h3,h4,h5,h6')).filter(h=>!h.closest('[hidden],details'));
  headings.forEach((h,i)=>nav.add(new Option(h.textContent,String(i))));
  if(!$('lessonQuiz').hidden)nav.add(new Option('Quick check','quiz'));
  nav.add(new Option('Practice','practice'));
  nav.hidden=false;
  nav.onchange=()=>{
   if(nav.value==='')return;
   const value=nav.value;nav.value='';
   const target=value==='quiz'?$('lessonQuiz'):value==='practice'?$('studyPractice'):headings[Number(value)];
   if(value==='practice')target.open=true;
   if(!target)return;
   target.scrollIntoView({block:'start'});
  };
 }
 document.addEventListener('selectionchange',()=>{if(view==='lesson'&&lessonReady){captureSelection();$('studyClip').hidden=!improveSelection}});
 const saveCard=$('studySave');
 $('studyClip').onclick=()=>saveCard.click();
 saveCard.addEventListener('pointerdown',captureSelection);
 saveCard.onclick=()=>{
  if(!lessonReady||!lesson)return;
  captureSelection();
  if(!improveSelection){toast('Select text in the lesson first');return}
  const list=cards(),answer=improveSelection;
  if(list.some(x=>x.id===lesson.id&&x.answer===answer)){toast('Already saved');return}
  const dialog=$('studyDialog'),input=$('studyQuestion');
  $('studyExcerpt').textContent=answer;
  input.value='What do you remember about '+lesson.title+'?';
  dialog.showModal();input.select();
  $('studyForm').onsubmit=e=>{
   e.preventDefault();
   if(!input.value.trim()){input.focus();return}
   const current=cards();
   if(!current.some(x=>x.id===lesson.id&&x.answer===answer)&&!persist([...current,{id:lesson.id,answer,prompt:input.value.trim(),due:Date.now(),days:0}]))return;
   dialog.close();toast('Saved · Review today');improveSelection='';$('studyClip').hidden=true;window.getSelection()?.removeAllRanges();
  };
 };
 $('studyCancel').onclick=()=>$('studyDialog').close();
 const requests=setupRequests({openLesson});
 function renderHome(){
  if(view!=='home'||!visible())return;
  progress=readLearningProgress(localStorage);const root=$('learningCourses');
  home.prepend(home.querySelector('.learningTools'));root.replaceChildren();
  requests.render(catalog.courses);
  const empty=!catalog.courses.length;
  $('courseJump').hidden=empty;
  $('courseSearch').hidden=empty;$('learningCategory').hidden=empty;
  $('learningRefresh').hidden=empty&&!getToken();
  $('learningRefresh').textContent=getToken()?'Refresh':'Connect';
  if(catalog.courses.length)studyHome(root);
  const filter=$('learningCategory'),chosen=filter.value;filter.replaceChildren(new Option('All categories',''));
  const categories=[...new Set(catalog.courses.map(c=>c.category))].sort();for(const c of categories)filter.add(new Option(c,c));if(categories.includes(chosen))filter.value=chosen;
  const grouped=filter.value?categories.filter(c=>c===filter.value):categories;
  if(empty){
   const intro=add(root,'section',undefined,'studyBox learningIntro');
   add(intro,'h3',getToken()?'Build your first lesson':'Start learning');
   add(intro,'p',getToken()?'Request a lesson below. Once it is saved in Second Brain, tap Refresh.':'Connect to Second Brain to load your courses. You can also prepare a lesson request on this device.');
   if(!getToken())button(intro,'Connect to Second Brain',onConnect,'studyPrimary');
   root.append(home.querySelector('.learningTools'));return
  }
  const results=add(root,'div',undefined,'courseResults');
  const summary=add(results,'p','','learningMuted');summary.setAttribute('role','status');
  const matches=add(results,'div'),shelves=add(root,'div');
  const normalize=value=>value.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replaceAll('đ','d').trim();
  function search(){
   const q=normalize($('courseSearch').value);
   matches.replaceChildren();results.hidden=!q;shelves.hidden=!!q;
   if(!q)return;
   const words=q.split(/\s+/),hit=value=>words.every(w=>normalize(value).includes(w));
   const rows=[];
   for(const c of catalog.courses){
    if(!grouped.includes(c.category))continue;
    if(hit(c.title))rows.push([c,null]);
    for(const l of c.lessons)if(hit(l.title)||(!hit(c.title)&&hit(c.title+' '+l.title)))rows.push([c,l]);
   }
   summary.textContent=rows.length?rows.length+(rows.length===1?' result':' results'):'No matches. Try another title or category.';
   let offset=0;
   if(!rows.length)button(matches,'Clear search and filters',()=>{$('courseSearch').value='';filter.value='';release();renderHome();$('courseSearch').focus()});
   function more(){
    for(const [c,l] of rows.slice(offset,offset+20)){
     const b=button(matches,'',()=>l?void openLesson(c,l):openCourse(c),'courseMatch');
     add(b,'strong',l?l.title:c.title);
     add(b,'span',l?c.title+(progress[l.id]?.completed?' · Completed':''):'Course · '+tally(c)+' / '+c.lessons.length+' completed','learningMuted');
    }
    offset+=20;
    if(offset<rows.length){const next=button(matches,'Show more',()=>{next.remove();more()})}
   }
   more()
  }
  $('courseSearch').oninput=search;search();
  const grid=add(shelves,'div',undefined,'learningGrid');
  for(const category of grouped){
   for(const c of catalog.courses.filter(c=>c.category===category)){
    const card=button(grid,'',()=>openCourse(c),'learningCard');
    const top=add(card,'span',undefined,'courseTop');
    const icon=add(top,'span',undefined,'courseGlyph');
    icon.setAttribute('aria-hidden','true');
    drawCourseIcon(icon,c.id);
    add(top,'span',category,'learningMuted');
    const arrow=add(top,'span','›','courseArrow');arrow.setAttribute('aria-hidden','true');
    const info=add(card,'div',undefined,'learningCardInfo');add(info,'strong',c.title);add(info,'span',c.description,'learningDescription');add(info,'span',tally(c)+' / '+c.lessons.length+' completed','learningMuted');const bar=add(info,'progress');bar.max=c.lessons.length;bar.value=tally(c);bar.setAttribute('aria-label','Course progress')
   }
  }
 }
 function renderCourse(){
  if(!visible()||view!=='course'||!course)return;
  progress=readLearningProgress(localStorage);const root=$('learningLessons');root.replaceChildren();add(root,'h2','Course outline');add(root,'p',course.description,'learningMuted');add(root,'p',tally(course)+' / '+course.lessons.length+' completed','learningMuted');
  const resume=resumeLesson([course],progress,course.id);if(resume)resumeCard(root,resume);
  for(const [i,l] of course.lessons.entries()){const row=button(root,'',()=>void openLesson(course,l),'learningLessonRow');if(resume?.lesson.id===l.id)row.setAttribute('aria-current','step');add(row,'span',String(i+1).padStart(2,'0'),'learningLessonNum');add(row,'strong',l.title);add(row,'span',progress[l.id]?.completed?'✓':progress[l.id]?.visitedAt?'In progress':'›','learningMuted')}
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
   const visual=splitVisual(text),pack=lessonPack(visual.text);
   body.replaceChildren(renderLearningMarkdown(pack.body,l.path,(node,path)=>image(node,path,l.sha)));
   // Remove duplicate H1 converted to H2 when source title matches catalog.
   const first=body.firstElementChild?.firstElementChild;if(first?.tagName==='H2'&&first.textContent.trim()===l.title.trim())first.remove();
   $('learningLessonStatus').textContent=old?'Saved older version · refresh when connected.':cacheWarning?'Loaded for this session only.':offline?'Saved offline lesson':'';
   loadingLesson=false;lessonReady=true;$('learningImprove').hidden=false;
   const prior=readLearningProgress(localStorage)[l.id];fullScroll=prior?.scroll||0;
   const ranges=learningSectionRanges(Array.from(body.firstElementChild?.children||[]));
   if(ranges){
    const root=body.firstElementChild,nodes=Array.from(root.children);
    const controls=document.createElement('div');controls.className='learningMode';controls.setAttribute('role','group');controls.setAttribute('aria-label','Lesson reading mode');
    const sheet=visual.note?notebook(visual.note,l.id):null;
    const tab=sheet?button(controls,'Visual Summary',()=>showMode('visual')):null;
    if(sheet){controls.classList.add('inkModes');body.append(sheet)}
    const quick=button(controls,'Quick review',()=>showMode('quick'));
    const full=button(controls,'Full lesson',()=>showMode('full'));
    
    body.prepend(controls);
    function showMode(mode,initial=false){
     if(mode==='visual')sheet?.dispatchEvent(new Event('refreshRecall'));
     if(!initial&&readingMode===mode)return;
     if(!initial&&readingMode==='full')fullScroll=screen.scrollTop;
     readingMode=mode;improveSelection='';$('studyClip').hidden=true;$('learningImprovePanel').hidden=true;
     for(const [i,node] of nodes.entries())node.hidden=i>=ranges.quick&&(mode==='quick'?i>=ranges.full:i<ranges.full);
     if(sheet){sheet.hidden=mode!=='visual';root.hidden=mode==='visual';tab.setAttribute('aria-pressed',String(mode==='visual'))}
     quick.setAttribute('aria-pressed',String(mode==='quick'));full.setAttribute('aria-pressed',String(mode==='full'));

     lessonMap(body);screen.scrollTop=mode==='full'?fullScroll:0;saveProgress();
    }
    showMode(fullScroll>0?'full':sheet?'visual':'quick',true);
   }else{lessonMap(body);screen.scrollTop=fullScroll;saveProgress()}
   interactive(l,pack.quiz);practice(l,body);lessonMap(body);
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
 $('learningComplete').onclick=()=>{if(!lesson||loadingLesson)return;const done=!progress[lesson.id]?.completed;saveProgress({completed:done});
  if(progress[lesson.id]?.completed===done)track(done?'complete':'undo',lesson.id);
  if(done&&progress[lesson.id]?.completed)try{localStorage.setItem(dailyKey,JSON.stringify({day:dayKey(),id:lesson.id}))}catch{toast('Daily summary unavailable')}
  paintLessonButtons()};
 $('learningNext').onclick=()=>{const i=course?.lessons.findIndex(x=>x.id===lesson?.id);if(i>=0&&i+1<course.lessons.length){saveProgress();void openLesson(course,course.lessons[i+1])}};
 $('learningBack').onclick=back;$('learningRefresh').onclick=()=>void refresh(true);$('learningCategory').onchange=()=>{release();renderHome()};
 $('learningSaveInstructions').onclick=async()=>{const prompt='Save the lesson we just studied to my private second-brain. Read AGENTS.md and 03-Resources/Learning/README.md on the default branch. Reuse existing course and lesson IDs when applicable. Save a visual-first Markdown lesson with Quick Review, Deep Learning, common mistakes, practice and observed learning history, preserve other files, update the catalog index with the exact lesson blob SHA, verify the saved lesson and catalog. Do not change review scores or schedules.';try{await navigator.clipboard.writeText(prompt);toast('Instructions copied')}catch{$('learningInstructionsText').hidden=false;$('learningInstructionsText').value=prompt;$('learningInstructionsText').select()}};
 screen.addEventListener('scroll',()=>{if(view!=='lesson'||loadingLesson)return;clearTimeout(scrollTimer);scrollTimer=setTimeout(()=>{scrollTimer=null;saveProgress()},250)},{passive:true});
 window.addEventListener('pagehide',()=>saveProgress());window.addEventListener('online',()=>{hint=true;void refresh(false)});document.addEventListener('visibilitychange',()=>{if(document.hidden)saveProgress();else{hint=true;void refresh(false)}});
 setInterval(()=>void refresh(false),15000);
 return {requestLesson:requests.start,open:async()=>{reviewing=false;screen.hidden=false;course=null;lesson=null;setView('home');await loadCache();if(!visible())return;renderHome();status(indexSha?'Saved courses available':'');hint=true;void refresh(!indexSha&&!!getToken())},back,visible,layers:()=>visible()?['learning',...(view==='home'?[]:['learningCourse']),...(view==='lesson'?['learningLesson']:[])]:[],notify:()=>{hint=true;void refresh(false)}}
}

function drawCourseIcon(node,id){
 const icons=new Map([
 ['english-natural',['#ffe3d8','#a23e22','M6 7h21v15H15l-6 5v-5H6z M12 13h9m-9 4h5 M27 14h7v16h-3v4l-6-4h-7v-4']],
 ['economics-foundation',['#d4f5e4','#116949','M6 32h28 M10 26v-5m8 5V16m8 10V19m7 7V13 M6 16l11-8 7 4 9-7m-6 0h6v6']],
 ['opencv-android',['#dceeff','#195aa5','M5 14V6h9m12 0h9v8m0 12v8h-9m-12 0H5v-8 M7 20Q20 2 33 20Q20 38 7 20Z M24 20a4 4 0 1 1-8 0a4 4 0 1 1 8 0']],
 ['ai-engineering',['#eee4ff','#6742ac','M20 5v6m-2-6h4 M10 11h20q4 0 4 4v13q0 4-4 4H10q-4 0-4-4V15q0-4 4-4Z M3 19v5m34-5v5 M14 18v3m12-3v3m-10 5q4 3 8 0']],
 ['system-design',['#ffedbc','#865009','M13 5h14v9H13z M20 14v6M10 25v-5h20v5 M4 25h12v9H4z M24 25h12v9H24z']]
 ]);
 const [bg,ink,path]=icons.get(id)||['#e4eef5','#385575','M20 11Q12 6 5 9v21q7-3 15 2 8-5 15-2V9q-7-3-15 2v21'];
 node.style.background=bg;node.style.color=ink;
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),shape=document.createElementNS(ns,'path');
 svg.setAttribute('viewBox','0 0 40 40');shape.setAttribute('d',path);svg.append(shape);node.append(svg)
}
