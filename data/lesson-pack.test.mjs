import assert from 'node:assert/strict';
import {lessonPack} from './lesson-pack.mjs';
const sample="<!-- study-pack-v1 -->\n## Quick Check\n\n### Q1 How many wheels on two bicycles?\n\n- A. 2\n- B. 4\n- C. 6\n- D. 8\n\n<details><summary>Show answer</summary> Answer: B\n\n- A. One bicycle.\n- B. Two pairs.\n- C. Three pairs.\n- D. Four pairs.\n\n</details>\n<!-- /study-pack -->";
const parsed=lessonPack('Before'+sample+'After');
assert.equal(parsed.body,'BeforeAfter');
assert.equal(parsed.quiz[0][1],1);
assert.equal(parsed.quiz[0][3][1],'Two pairs.');
for(const bad of ['Plain text',sample.slice(0,-3),sample.replace('Answer: B','Answer: X'),sample.replace('- A.','- Z.')]){
 assert.deepEqual(lessonPack(bad),{body:bad,quiz:[]});
}
