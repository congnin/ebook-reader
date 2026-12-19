// Zoomed PDF touch pan. A stationary tap or long press on text stays native.
export function beginPdfPan(touch,at,onText=false){
 return {id:touch.identifier,startX:touch.clientX,startY:touch.clientY,x:touch.clientX,y:touch.clientY,at,onText,dragging:false}
}
export function stepPdfPan(gesture,touch,at,blocked=false){
 if(!gesture||!touch||touch.identifier!==gesture.id||blocked)return {gesture:null};
 const x=touch.clientX,y=touch.clientY;
 if(!gesture.dragging){
  if(Math.hypot(x-gesture.startX,y-gesture.startY)<7)return {gesture};
  if(gesture.onText&&at-gesture.at>420)return {gesture:null};
 }
 return {gesture:{...gesture,x,y,dragging:true},delta:{dx:x-gesture.x,dy:y-gesture.y}}
}
export function movePdfViewport(surface,viewport,{dx,dy}){
 if(dx)surface.scrollLeft-=dx;
 if(dy)viewport.scrollTo({top:Math.max(0,viewport.scrollY-dy),behavior:'auto'})
}
