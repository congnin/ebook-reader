import {capturePageAnchor,anchorScrollTop,readValidScrollAnchor,resumeScrollPage,viewportReadingLine,preserveViewportPosition} from './scroll-anchor.mjs?v=2';
export function runScrollAnchorTests(){
const assert={equal(a,b){if(!Object.is(a,b))throw Error('Scroll anchor: expected '+b+', got '+a)},deepEqual(a,b){if(JSON.stringify(a)!==JSON.stringify(b))throw Error('Scroll anchor: expected '+JSON.stringify(b)+', got '+JSON.stringify(a))}};
const slots=(heights,scroll=0)=>{let top=100-scroll;return heights.map(height=>{const box={top,height};top+=height+18;return {getBoundingClientRect:()=>box}})};
const initial=slots([800,800,800],1000),anchor=capturePageAnchor(initial,180);
assert.equal(anchor.page,2);assert.equal(anchor.offset,262/800);
assert.equal(anchorScrollTop(anchor,initial[1],180,1000),1000);
const resized=slots([1000,600,800],1000);
assert.equal(anchorScrollTop(anchor,resized[1],180,1000),100+1018+anchor.offset*600-180);
assert.equal(anchorScrollTop(anchor,slots([1000,800,800],1000)[1],180,1000),1200);
assert.deepEqual(capturePageAnchor(slots([800],0),0),{page:1,offset:0,gap:-100});
assert.deepEqual(capturePageAnchor(slots([800],0),2000),{page:1,offset:1,gap:1100});
assert.equal(capturePageAnchor([],180),null);
assert.equal(anchorScrollTop({page:1,offset:0},slots([800])[0],180,0),0);
const saved={page:2,offset:.42,at:100};
assert.deepEqual(readValidScrollAnchor(saved,2,100),saved);
assert.equal(readValidScrollAnchor(saved,3,0),null);
assert.equal(readValidScrollAnchor(saved,2,101),null);
for(const offset of [-.1,1.1,NaN,Infinity,'0.5'])assert.equal(readValidScrollAnchor({...saved,offset},2),null);
const pending={page:3,offset:.32,at:101,basePage:2,baseProgressAt:100};
assert.equal(resumeScrollPage(pending,2,100,10),3);
assert.equal(resumeScrollPage(pending,2,102,10),2);
assert.equal(resumeScrollPage(pending,1,100,10),1);
assert.equal(resumeScrollPage(pending,2,100,2),2);
assert.equal(resumeScrollPage({...pending,offset:9},2,100,10),2);
// Preserve the true viewport coordinate even when a toolbar changes document flow.
let y=2000,flow=170;
const viewport={get scrollY(){return y},scrollTo({top}){y=top}};
const element={isConnected:true,getBoundingClientRect(){return {top:2500+flow-y}}};
const initialTop=element.getBoundingClientRect().top;
for(const height of [45,0,220,45,0,170]){
 preserveViewportPosition(element,()=>{flow=height},viewport);
 assert.equal(element.getBoundingClientRect().top,initialTop)
}
assert.equal(y,2000);
assert.equal(viewportReadingLine(800),400);
const gap=capturePageAnchor(slots([800,800],0),910);
assert.deepEqual(gap,{page:1,offset:1,gap:10});
assert.equal(anchorScrollTop(gap,slots([800,800],0)[0],910,0),0);
assert.deepEqual(readValidScrollAnchor({...saved,gap:10},2),{...saved,gap:10});
assert.equal(readValidScrollAnchor({...saved,gap:Infinity},2),null);
return 'Scroll anchor geometry, toolbar transitions, storage validation and pending-page recovery passed.'
}
