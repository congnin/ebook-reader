// Device-local reading anchor: normalized position at the reading line.
const clamp01=value=>Math.max(0,Math.min(1,value));
export function capturePageAnchor(slots,line){
 if(!slots.length||!Number.isFinite(line))return null;
 let low=0,high=slots.length-1,index=0;
 while(low<=high){const mid=(low+high)>>1;if(slots[mid].getBoundingClientRect().top<=line){index=mid;low=mid+1}else high=mid-1}
 const box=slots[index].getBoundingClientRect();
 if(!(box.height>0))return null;
 const offset=clamp01((line-box.top)/box.height),gap=line-box.top-offset*box.height;
 // A reading line can fall into the inter-page gap or above the first page.
 return {page:index+1,offset,...(Math.abs(gap)>.001?{gap}:{})}
}
export function anchorScrollTop(anchor,slot,line,scrollY){
 const box=slot.getBoundingClientRect();
 return Math.max(0,scrollY+box.top+clamp01(anchor.offset)*box.height+(anchor.gap??0)-line)
}
export function readValidScrollAnchor(value,page,progressAt=0){
 if(!value||value.page!==page||!Number.isInteger(value.page)||value.page<1||
 !Number.isFinite(value.offset)||value.offset<0||value.offset>1||
 !Number.isFinite(value.at)||value.at<progressAt||
 (value.gap!==undefined&&(!Number.isFinite(value.gap)||Math.abs(value.gap)>10000)))return null;
 return {page:value.page,offset:value.offset,at:value.at,...(value.gap!==undefined?{gap:value.gap}:{})}
}
// Recover the final page even if the tab closed before its asynchronous metadata commit.
// Only recover against the exact prior committed page and timestamp, never newer synced progress.
export function resumeScrollPage(value,page,progressAt,total){
 if(!value||!Number.isInteger(value.page)||value.page<1||value.page>total)return page;
 if(value.page===page)return page;
 return value.basePage===page&&value.baseProgressAt===progressAt&&value.at>=progressAt&&readValidScrollAnchor(value,value.page,progressAt)?value.page:page
}

// One reference line for all toolbar modes; its value never depends on header height.
export function viewportReadingLine(height){return Math.max(0,height)*.5}

// Change layout and compensate immediately in the same JS turn. Reading the rect
// forces layout, so no scroll handler can save an intermediate, incorrect page.
export function preserveViewportPosition(element,mutate,viewport=window){
 const before=element?.getBoundingClientRect().top;
 mutate();
 if(!element?.isConnected||!Number.isFinite(before))return;
 const shift=element.getBoundingClientRect().top-before;
 if(Math.abs(shift)>.5)viewport.scrollTo({top:Math.max(0,viewport.scrollY+shift),behavior:'auto'})
}
