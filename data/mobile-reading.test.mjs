import assert from 'node:assert/strict'
import {contentWindow,pageText,matchingRange} from './mobile-reading.mjs'
const sample=new Uint8ClampedArray(100*100*4).fill(255)
assert.equal(contentWindow(sample,100,100),null)
for(let x=20;x<80;x++)for(let y=12;y<70;y++)sample[4*(y*100+x)]=0
sample[0]=0
const fit=contentWindow(sample,100,100)
assert.ok(Math.abs(fit.center-.5)<.001&&Math.abs(fit.zoom-1/.65)<.001)
const span=(textContent,top)=>({textContent,firstChild:{},getBoundingClientRect:()=>({top,left:12,right:250,height:20})})
const model=pageText({querySelectorAll:()=>[span('A small',0),span('book.',21),span('A small test.',75)]})
assert.equal(model.text,'A small book.\n\nA small test.')
assert.deepEqual(matchingRange(model,{phrase:'small book.'}),{start:2,end:13})
assert.equal(matchingRange(model,{phrase:'A small'}),null)
assert.equal(matchingRange(model,{phrase:'book?'}),null)
console.log('Fit Content, reflow and ambiguous phrase tests passed.')
