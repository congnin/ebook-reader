import {beginPdfPan,stepPdfPan,movePdfViewport} from './pdf-pan.mjs?v=1';
export function runPdfPanTests(){
 const check=(ok,msg)=>{if(!ok)throw Error('PDF pan: '+msg)};
 const finger=(clientX,clientY,identifier=1)=>({clientX,clientY,identifier});
 const start=beginPdfPan(finger(100,120),0,true);
 check(!stepPdfPan(start,finger(102,123),40).delta,'small motion should remain tap/selection');
 check(stepPdfPan(start,finger(80,100),500).gesture===null,'long press on text stays native');
 check(stepPdfPan(start,finger(80,100),80,true).gesture===null,'existing selection blocks pan');
 check(stepPdfPan(start,finger(80,100,2),80).gesture===null,'different finger is rejected');
 let p=stepPdfPan(start,finger(80,100),70);
 check(p.gesture.dragging&&p.delta.dx===-20&&p.delta.dy===-20,'diagonal drag');
 let next=stepPdfPan(p.gesture,finger(91,90),90);
 check(next.delta.dx===11&&next.delta.dy===-10,'incremental drag and reverse direction');
 const surface={scrollLeft:20},viewport={scrollY:300,scrollTo({top}){this.scrollY=top}};
 movePdfViewport(surface,viewport,p.delta);
 check(surface.scrollLeft===40&&viewport.scrollY===320,'finger drag moves both axes');
 movePdfViewport(surface,viewport,next.delta);
 check(surface.scrollLeft===29&&viewport.scrollY===330,'drag reverses horizontally without vertical drift');
 check(stepPdfPan(beginPdfPan(finger(100,120),0,false),finger(90,120),700).delta.dx===-10,'blank page drag after hold');
 return 'PDF touch pan: 9 gesture cases passed (tap, long press, selection guard, diagonal pan, reverse).'
}
