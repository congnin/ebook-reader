import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateLearningCatalog,resolveLearningAsset,allowedPath,readLearningProgress,writeLearningProgress,resumeLesson} from './learning-core.mjs';
const l={id:'lesson-one',title:'Lesson 1',path:'03-Resources/OpenCV/lessons/01.md',sha:'1'.repeat(40)};
const c={id:'opencv',title:'OpenCV',category:'Technology',description:'Examples',lessons:[l,{...l,id:'lesson-two',path:'03-Resources/OpenCV/lessons/02.md'}]};
test('catalog IDs, path scope, duplicate/revision validation',()=>{
 assert.equal(validateLearningCatalog({schema_version:1,courses:[c]}).courses[0].lessons.length,2);
 for(const patch of [{id:'bad/ID'},{path:'03-Resources/English/articles/secret.md'},{path:'03-Resources/OpenCV/../../AGENTS.md'},{sha:'bad'}])assert.throws(()=>validateLearningCatalog({schema_version:1,courses:[{...c,lessons:[{...l,...patch}]}]}));
 assert.throws(()=>validateLearningCatalog({schema_version:1,courses:[c,c]}));
 assert.equal(resolveLearningAsset(l.path,'../images/histogram.svg'),'03-Resources/OpenCV/images/histogram.svg');
 for(const href of ['https://example.com/x.svg','../../English/visuals/x.svg','../images/%2e%2e.svg','../../../token.svg','../images/x.html'])assert.equal(resolveLearningAsset(l.path,href),null);
});
test('progress records remain explicit, resume skips a finished lesson, device-local merge',()=>{
 const store={data:new Map(),getItem(k){return this.data.get(k)},setItem(k,v){this.data.set(k,v)}};
 let p=writeLearningProgress(store,l.id,{visitedAt:10,scroll:20});assert.equal(p[l.id].completed,false);assert.equal(resumeLesson([c],p).lesson.id,l.id);
 p=writeLearningProgress(store,l.id,{completed:true});assert.equal(resumeLesson([c],p).lesson.id,'lesson-two');
 p=writeLearningProgress(store,'lesson-two',{visitedAt:Date.now()+1,scroll:15});assert.equal(readLearningProgress(store)[l.id].completed,true);assert.equal(resumeLesson([c],p).lesson.id,'lesson-two');
});

import {resolveLessonRevision,learningSectionRanges} from './learning-core.mjs';
const fresh={...l,sha:'2'.repeat(40)};
const indexFile={sha:'3'.repeat(40),encoding:'base64',content:Buffer.from(JSON.stringify({schema_version:1,courses:[{...c,lessons:[fresh,c.lessons[1]]}]})).toString('base64')};
test('stale catalog refreshes automatically and uses the exact matching lesson revision',async()=>{
 let catalogCalls=0,lessonCalls=0;
 const result=await resolveLessonRevision({lesson:l,fetchLesson:async()=>{lessonCalls++;return {sha:fresh.sha}},fetchCatalog:async()=>{catalogCalls++;return {file:indexFile,etag:'new'}}});
 assert.equal(result.lesson.sha,fresh.sha);assert.equal(result.update.course.id,c.id);assert.equal(result.update.etag,'new');assert.equal(lessonCalls,1);assert.equal(catalogCalls,1);
});
test('matching revision does not need catalog fetch',async()=>{
 const r=await resolveLessonRevision({lesson:l,fetchLesson:async()=>({sha:l.sha}),fetchCatalog:async()=>{throw Error('unexpected')}});
 assert.equal(r.update,null);
});
test('revision races are retried once and unverifiable content is rejected',async()=>{
 let calls=0;
 const options={lesson:l,fetchLesson:async()=>({sha:++calls===1?'4'.repeat(40):fresh.sha}),fetchCatalog:async()=>({file:indexFile})};
 assert.equal((await resolveLessonRevision(options)).file.sha,fresh.sha);assert.equal(calls,2);
 await assert.rejects(resolveLessonRevision({...options,fetchLesson:async()=>({sha:'4'.repeat(40)})}),/being updated/);
});
test('reading modes separate only explicit paired top-level headings',()=>{
 const n=(tagName,textContent)=>({tagName,textContent});
 assert.deepEqual(learningSectionRanges([n('H2','Title'),n('H3','Quick Review — Ôn nhanh'),n('P','Summary'),n('H3','Deep Learning — Story'),n('P','Full')]),{quick:1,full:3});
 assert.equal(learningSectionRanges([n('H3','Quick Review'),n('P','Deep Learning')]),null);
 assert.equal(learningSectionRanges([n('H3','Deep Learning'),n('H3','Quick Review')]),null);
});
