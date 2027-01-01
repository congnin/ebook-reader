import {memory} from './learning-review.mjs?v=1';

// Explicit topic pairs. Course order is displayed separately and never implies prerequisites.
const pairs=[
 [/rotated rectangle/i,/perspective transform/i,'Use detected corners to straighten a tilted image.'],
 [/ROI mean/i,/histogram/i,'Compare average brightness with the distribution of pixel values.'],
 [/histogram(?! equalization)/i,/CLAHE/i,'See how contrast adjustment changes the distribution.'],
 [/inflation/i,/banking system/i,'Trace how lending affects spending.'],
 [/thinking in english/i,/at home and with family/i,'Practice everyday thoughts in conversation.'],
 [/work, bugs/i,/bug assistant/i,'Describe a bug in English before investigating it.'],
 [/bug assistant/i,/android test automation/i,'Use failed tests as evidence for a bug report.'],
 [/AI agent/i,/queue.*worker/i,'Run longer agent tasks in a background worker.'],
 [/\bRAG\b/i,/database.*cache/i,'Check the freshness of retrieved data.'],
 [/\bMCP\b/i,/\bRAG\b/i,'Consider who can access the retrieved documents.'],
 [/queue.*worker/i,/idempotency/i,'Handle a job delivered more than once.'],
 [/idempotency/i,/android test automation/i,'Retry a failed test job without duplicating its results.']
];
export function knowledge(courses,progress,cards,now){
 const nodes=new Map();
 for(const course of courses)course.lessons.forEach((lesson,i)=>{
  const p=progress[lesson.id];
  nodes.set(lesson.id,{course,lesson,num:i+1,state:p?.completed?'Completed':p?.visitedAt?'In progress':'Not started',weak:[],due:0,links:[]})
 });
 for(const card of cards){
  const n=nodes.get(card.id);if(!n)continue;
  if(card.due<=now)n.due++;
  const m=memory(card);
  if(m.boost)n.weak.push({prompt:card.prompt,label:m.label,boost:m.boost})
 }
 for(const n of nodes.values()){
  n.weak.sort((a,b)=>b.boost-a.boost);
  const seen=new Set([n.lesson.id]);
  for(const [a,b,why] of pairs){
   const other=a.test(n.lesson.title)?b:b.test(n.lesson.title)?a:null;
   if(!other)continue;
   for(const x of nodes.values()){
    if(n.links.length>=3)break;
    if(!seen.has(x.lesson.id)&&other.test(x.lesson.title)){
     n.links.push({course:x.course,lesson:x.lesson,why});seen.add(x.lesson.id)
    }
   }
  }
 }
 return [...nodes.values()]
}
