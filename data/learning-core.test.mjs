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
