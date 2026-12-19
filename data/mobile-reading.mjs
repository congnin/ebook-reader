// Measure visible ink on a small preview. Ignore isolated scan noise and keep a gutter.
export function contentWindow(data,width,height){
 let left=width,right=-1,ink=0
 for(let x=0;x<width;x++){
  let hits=0
  for(let y=0;y<height;y++){
   const i=4*(y*width+x)
   if(data[i+3]>80&&Math.min(data[i],data[i+1],data[i+2])<212)hits++
  }
  if(hits>=2){left=Math.min(left,x);right=x;ink+=hits}
 }
 if(ink<30||right-left<width*.2)return null
 const lo=Math.max(0,left/width-.025),hi=Math.min(1,(right+1)/width+.025)
 return {center:(lo+hi)/2,zoom:Math.min(1.85,1/(hi-lo))}
}
export function pageText(layer){
 let text=''
 const runs=[]
 for(const el of layer.querySelectorAll('span')){
  if(!el.firstChild||!el.textContent)continue
  const prev=runs.at(-1)?.el
  if(prev&&!/\s$/.test(text)&&!/^\s/.test(el.textContent)){
   const a=prev.getBoundingClientRect(),b=el.getBoundingClientRect()
   if(b.top-a.top>Math.max(a.height,b.height)*1.65)text+='\n\n'
   else if(Math.abs(b.top-a.top)>a.height*.6||b.left-a.right>1.5)text+=' '
  }
  runs.push({el,start:text.length,end:text.length+el.textContent.length})
  text+=el.textContent
 }
 return {text,runs}
}
export function originalRects(model,start,end,root){
 const box=root.getBoundingClientRect(),out=[]
 if(!box.width||!box.height)return out
 for(const run of model.runs){
  if(run.start>=end)break
  if(run.end<=start)continue
  const node=run.el.firstChild,r=document.createRange()
  r.setStart(node,Math.max(0,start-run.start));r.setEnd(node,Math.min(end,run.end)-run.start)
  for(const b of r.getClientRects())if(b.width&&b.height){
   const x=Math.max(0,(b.left-box.left)/box.width),y=Math.max(0,(b.top-box.top)/box.height)
   const w=Math.min(1-x,b.width/box.width),h=Math.min(1-y,b.height/box.height)
   if(w>0&&h>0)out.push({x,y,w,h})
  }
 }
 return out
}
export function matchingRange(model,note,root){
 const phrase=note.phrase?.trim();if(!phrase)return null
 const re=new RegExp(phrase.split(/\s+/).map(w=>w.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('\\s+'),'gi')
 let best=null,score=Infinity
 for(const m of model.text.matchAll(re)){
  const start=m.index,end=start+m[0].length,ref=note.rects?.[0]
  if(!ref){if(best)return null;best={start,end};continue}
  const r=originalRects(model,start,end,root)[0];if(!r)continue
  const distance=Math.hypot(ref.x-r.x,ref.y-r.y)
  if(distance<score&&distance<.05){score=distance;best={start,end}}
 }
 return best
}
