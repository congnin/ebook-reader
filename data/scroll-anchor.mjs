// Device-local reading anchor: normalized position at the reading line.
const clamp01=value=>Math.max(0,Math.min(1,value));
export function capturePageAnchor(slots,line){
 if(!slots.length||!Number.isFinite(line))return null;
 let low=0,high=slots.length-1,index=0;
 while(low<=high){const mid=(low+high)>>1;if(slots[mid].getBoundingClientRect().top<=line){index=mid;low=mid+1}else high=mid-1}
 const box=slots[index].getBoundingClientRect();
 return box.height>0?{page:index+1,offset:clamp01((line-box.top)/box.height)}:null
}
export function anchorScrollTop(anchor,slot,line,scrollY){
 const box=slot.getBoundingClientRect();
 return Math.max(0,scrollY+box.top+clamp01(anchor.offset)*box.height-line)
}
export function readValidScrollAnchor(value,page,progressAt=0){
 if(!value||value.page!==page||!Number.isInteger(value.page)||value.page<1||
 !Number.isFinite(value.offset)||value.offset<0||value.offset>1||
 !Number.isFinite(value.at)||value.at<progressAt)return null;
 return {page:value.page,offset:value.offset,at:value.at}
}
// Recover the final page even if the tab closed before its asynchronous metadata commit.
// Only recover against the exact prior committed page and timestamp, never newer synced progress.
export function resumeScrollPage(value,page,progressAt,total){
 if(!value||!Number.isInteger(value.page)||value.page<1||value.page>total)return page;
 if(value.page===page)return page;
 return value.basePage===page&&value.baseProgressAt===progressAt&&value.at>=progressAt&&readValidScrollAnchor(value,value.page,progressAt)?value.page:page
}
