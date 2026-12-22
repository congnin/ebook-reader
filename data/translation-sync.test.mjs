import test from 'node:test';
import assert from 'node:assert/strict';
import {TranslationSweep, translationPollInterval, translationFailure} from './translation-sync.mjs';
test('scan sent requests in batches, coalesce hints without starving later requests',()=>{
 const s=new TranslationSweep(),issues=[1,2,3,4,5,6,7,8,9,10,11,11,0,null];
 s.mark();s.mark();
 assert.deepEqual(s.batch(issues),[1,2,3,4,5]);
 s.mark();s.mark(); // notice during network request
 s.complete([1,2,3,4,5]);assert.ok(s.urgent);
 assert.deepEqual(s.batch(issues),[6,7,8,9,10]);s.complete([6,7,8,9,10]);
 assert.deepEqual(s.batch(issues),[11]);s.complete([11]);assert.ok(s.urgent);
 assert.deepEqual(s.batch(issues),[1,2,3,4,5]);s.complete([1,2,3,4,5]);
 assert.deepEqual(s.batch([6,7,8,11]),[6,7,8,11]);s.complete([6,7,8,11]);
 assert.equal(s.urgent,false);
});
test('an interrupted scan retains unread issues; cancelled requests are removed',()=>{
 const s=new TranslationSweep();
 assert.deepEqual(s.batch([1,2,3]),[1,2,3]);
 s.complete([1]);assert.deepEqual(s.batch([1,2]),[2]);
 s.clear();assert.equal(s.urgent,false);
 assert.deepEqual(s.batch([]),[]);
});
test('connected safety poll and fallback poll, auth pause, and rate delay',()=>{
 assert.equal(translationPollInterval(true),300000);assert.equal(translationPollInterval(false),45000);
 assert.equal(translationFailure({status:401},1,0).blocked,true);
 assert.equal(translationFailure({status:403},1,0).blocked,true);
 assert.deepEqual(translationFailure({status:403,rateLimited:true,retryAfterMs:123000},1,1000),{blocked:false,rate:true,retryAt:124000});
 assert.equal(translationFailure({status:429},1,0).retryAt,60000);
 assert.equal(translationFailure({cloudNetwork:true},20,0).retryAt,900000);
});
