import {memory} from './learning-review.mjs?v=1';

// The caller supplies the Smart Review queue in its existing priority order.
// Recommendations never write to progress, activity or card schedules.
export function recommend(nodes,progress,due){
 const byId=new Map(nodes.map(n=>[n.lesson.id,n]));
 const result=[],used=new Set();
 function offer(node,action,reason){
  if(!node||used.has(node.lesson.id))return;
  used.add(node.lesson.id);
  result.push({course:node.course,lesson:node.lesson,action,reason});
 }
 for(const card of due){
  const signal=memory(card);
  if(signal.boost)offer(byId.get(card.id),'Revisit lesson',signal.label+' · A card from this lesson is due.');
 }
 const visited=nodes.filter(n=>progress[n.lesson.id]?.visitedAt>0)
  .sort((a,b)=>progress[b.lesson.id].visitedAt-progress[a.lesson.id].visitedAt);
 const unfinished=n=>!progress[n.lesson.id]?.completed;
 const recent=visited[0];
 const current=visited.find(unfinished);
 if(current)offer(current,'Continue lesson','Your most recently opened unfinished lesson.');
 if(recent){
  const next=nodes.find(n=>n.course.id===recent.course.id&&n.num>recent.num&&unfinished(n));
  const related=recent.links.filter(link=>!progress[link.lesson.id]?.completed);
  const same=related.find(link=>link.lesson.id===next?.lesson.id);
  if(next)offer(next,'Next in course',same?same.why:'Follows “'+recent.lesson.title+'” in your course.');
  for(const link of related)offer(byId.get(link.lesson.id),'Related lesson','From “'+recent.lesson.title+'” · '+link.why);
 }
 for(const n of visited)if(unfinished(n))offer(n,'Continue lesson','You opened this lesson earlier.');
 for(const n of nodes)if(unfinished(n))offer(n,'Start lesson',n.num===1?'First lesson in this course.':'Next available lesson in the course list.');
 return result;
}
