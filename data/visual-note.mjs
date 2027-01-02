// Treat authored notes as text only. Never inject markup from a lesson.
export function splitVisual(text){
 const m=/^<!-- visual-note-v1\s+([\s\S]{1,9000}?)\s+-->[ \t]*$/m.exec(text);
 if(!m)return {text};
 const clean=text.slice(0,m.index)+text.slice(m.index+m[0].length);
 try{
  const v=JSON.parse(m[1]),valid=s=>typeof s==='string'&&s.trim()&&s.length<=320;
  if(!['tag','title','lead','goal','question','answer','takeaway'].every(k=>valid(v[k])))throw Error();
  for(const [k,n] of [['compare',2],['steps',4],['example',3]]){
   if(!Array.isArray(v[k])||v[k].length!==n||!v[k].every(x=>Array.isArray(x)&&x.length===2&&x.every(valid)))throw Error()
  }
  return {text:clean,note:v}
 }catch{return {text:clean}}
}
function recall(id,change){
 const key='learning.ink.v1.'+id;
 try{
  const data=JSON.parse(localStorage.getItem(key)||'{}');
  if(change){change(data);localStorage.setItem(key,JSON.stringify(data))}
  return data
 }catch{return {}}
}
export function recordRecall(id,prompt,right){
 recall(id,d=>{
  const set=new Set(d.missed||[]);
  if(right)set.delete(prompt);else set.add(prompt);
  d.missed=[...set].slice(-3)
 })
}
export function notebook(v,id){
 const page=document.createElement('section');page.className='inkPage';page.lang='vi';
 const put=(p,tag,cls,text)=>{const e=document.createElement(tag);e.className=cls;if(text)e.textContent=text;p.append(e);return e};
 const hero=put(page,'div','inkHero'),intro=put(hero,'div','');
 put(intro,'small','inkTag',v.tag);put(intro,'strong','inkTitle',v.title);put(intro,'div','inkLead',v.lead);
 const art=put(hero,'div','inkArt');art.setAttribute('aria-hidden','true');
 art.innerHTML=`<svg viewBox="0 0 164 150" fill="none" stroke="#193464" stroke-linecap="round" stroke-linejoin="round" stroke-width="4">
 <path d="M20 44l-12-4m19-9-9-12m26 6L41 9M135 86l16-4m-16 15 12 5" stroke="#eaad32"/>
 <ellipse cx="81" cy="138" rx="58" ry="6" fill="#b8cafa" stroke="none"/>
 <path d="M74 38V18"/><circle cx="74" cy="14" r="8" fill="#ffcf48"/>
 <rect x="14" y="58" width="120" height="30" rx="13" fill="#91bfff"/>
 <rect x="27" y="35" width="94" height="68" rx="26" fill="#f8fcff"/>
 <rect x="39" y="49" width="70" height="38" rx="17" fill="#233f76"/>
 <path stroke="#a9fbec" d="M54 66v-5m39 5v-5M66 71q8 9 16 0"/>
 <path d="M42 134q1-28 32-28t32 28" fill="#8edfd2"/>
 <path d="M68 119l-7 6 7 6m13-12 7 6-7 6" stroke-width="3"/>
 <g transform="rotate(10 126 119)"><rect x="103" y="100" width="47" height="35" rx="7" fill="#ffdf76"/><path d="M116 117l8 7 13-16"/></g>
 <path d="M133 13l4 10 11 4-11 4-4 11-4-11-10-4 10-4z" fill="#ffb9cd" stroke-width="2.5"/></svg>`;
 const review=put(page,'aside','inkPart');
 function refresh(){
  review.replaceChildren();
  const d=recall(id),missed=Array.isArray(d.missed)?d.missed:[];
  review.hidden=!missed.length&&!(d.views>=2);
  if(review.hidden)return;
  put(review,'strong','','Ưu tiên ôn · trên thiết bị này');
  for(const q of missed)put(review,'div','inkRow','Từng trả lời sai · '+q);
  if(d.views>=2)put(review,'p','','Đã xem lời giải nhiều lần · '+v.question);
  const clear=put(review,'button','','Đã nhớ');clear.type='button';
  clear.onclick=()=>{recall(id,x=>{x.views=0;x.missed=[]});refresh()}
 }
 refresh();
 page.addEventListener('refreshRecall',refresh);
 const grid=put(page,'div','inkGrid');
 function part(n,title){
  const card=put(grid,'section','inkPart');
  const h=put(card,'h3','');put(h,'span','',n);put(h,'b','',title);return card
 }
 const one=part('01','So sánh nhanh');put(one,'div','inkGoal',v.goal);
 for(const [label,body] of v.compare){const row=put(one,'div','inkPair');put(row,'mark','',label);put(row,'div','',body)}
 const two=part('02','Từng bước');
 put(two,'small','inkHint','Chạm từng bước để khám phá');
 const flow=put(two,'div','inkFlow'),info=put(two,'div','inkExplain');info.setAttribute('aria-live','polite');
 const btns=v.steps.map(([label],i)=>{
  const b=put(flow,'button','',label);b.type='button';b.onclick=()=>select(i);return b
 });
 function select(i){btns.forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));info.textContent=v.steps[i][1]}
 select(0);
 const three=part('03','Ví dụ thực tế');
 for(const [label,body] of v.example){const row=put(three,'div','inkRow');put(row,'b','',label);put(row,'span','',body)}
 if(typeof v.code==='string'&&v.code.length<=160){
  const code=put(three,'code','inkExplain',v.code);code.style.cssText='display:block;overflow-wrap:anywhere;white-space:pre-wrap'
 }
 const four=part('04','Bạn sẽ làm gì?');put(four,'div','inkGoal',v.question);
 const reveal=put(four,'details','');put(reveal,'summary','','Xem cách xử lý');put(reveal,'div','',v.answer);
 let counted=false;
 reveal.ontoggle=()=>{if(reveal.open&&!counted){counted=true;recall(id,d=>{d.views=(Number(d.views)||0)+1});refresh()}};
 put(page,'div','inkTake',v.takeaway);
 return page
}