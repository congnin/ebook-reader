import assert from 'node:assert/strict';
import {stageRegenerate} from './repository.mjs';
import {stageResults,articleNoteKey} from './core.mjs';
for(const article of [false,true]){
 const book=article?'article:test':'sample.pdf-123',anchor={blockId:'p1',language:'en',start:0,end:4};
 const key=article?articleNoteKey(anchor,'read'):'1:read@10:12';
 const n={phrase:'read',context:'I read daily.',meaning:'old',en:{meaning:'old'},vi:{meaning:'cũ'},personalNote:'private',createdAt:'2026-01-01',rects:article?[]:[{x:.1,y:.2,w:.1,h:.1}],...(article?{anchor,articleTitle:'Test'}:{page:1})};
 const notes={[book]:{[key]:n}},before=JSON.stringify(notes);
 const {inbox}=stageRegenerate(notes,[],book,key,()=> 'fresh','2026-12-20');
 assert.equal(JSON.stringify(notes),before);
 assert.equal(inbox.length,1);assert.equal(inbox[0].noteKey,key);assert.equal(inbox[0].personalNote,undefined);
 assert.equal(stageRegenerate(notes,inbox,book,key,()=> 'dup','now').added,false);
 const result={id:'fresh',en:{meaning:'new'},vi:{meaning:'mới'}};
 for(const invalid of [{id:'fresh',meaning:'legacy'},{...result,id:'old'},{...result,vi:{meaning:' '}}]){
  const x=stageResults(notes,inbox,[invalid]);assert.equal(x.count,0);assert.deepEqual(x.notes,notes);assert.equal(x.inbox.length,1)
 }
 assert.equal(stageResults({},inbox,[result]).count,0);
 const x=stageResults(notes,inbox,[result]);assert.equal(x.count,1);assert.equal(x.inbox.length,0);
 assert.deepEqual(Object.keys(x.notes[book]),[key]);const updated=x.notes[book][key];
 assert.equal(updated.en.meaning,'new');assert.equal(updated.vi.meaning,'mới');
 for(const k of ['rects','personalNote','createdAt','context','page','anchor'])assert.deepEqual(updated[k],n[k]);
 assert.equal(JSON.stringify(notes),before);
}
console.log('Regenerate AI passed for PDF and article notes.');
