import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readPdfContents,currentContentsIndex} from './pdf-contents.mjs';
const ref={num:9,gen:0};
const pdf={numPages:10,getOutline:async()=>[
 {title:'Start',dest:[0],items:[{title:'Nested',dest:'section'}]},
 {title:'External',url:'https://example.com'},
 {title:'Malformed',dest:'missing',items:[{title:'Still valid',dest:[4]}]},
 {title:'Back matter',dest:[8]},
 {title:'Out of order',dest:[5]},
 {title:'Invalid',dest:[10]},
],getDestination:async name=>name==='section'?[ref]:null,getPageIndex:async r=>{assert.equal(r,ref);return 2}};
test('internal, named and nested destinations; skip invalid/external; preserve authored order',async()=>{
 const {entries,limited}=await readPdfContents(pdf);
 assert.deepEqual(entries.map(e=>[e.title,e.page,e.depth]),[['Start',1,0],['Nested',3,1],['Still valid',5,1],['Back matter',9,0],['Out of order',6,0]]);
 assert.equal(limited,false);
 assert.equal(currentContentsIndex(entries,7),4);
 assert.equal(currentContentsIndex(entries,3),1);
 assert.equal(currentContentsIndex(entries,0),-1);
});
test('no outline and bounded traversal',async()=>{
 assert.deepEqual(await readPdfContents({...pdf,getOutline:async()=>null}),{entries:[],limited:false});
 const result=await readPdfContents(pdf,{maxItems:2});
 assert.equal(result.entries.length,2);assert.equal(result.limited,true);
 assert.equal((await readPdfContents(pdf,{maxDepth:0})).limited,true);
});
