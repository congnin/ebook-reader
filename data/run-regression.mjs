import './lesson-pack.test.mjs';
import './learning-recommend.test.mjs';
import './knowledge-map.test.mjs';
import './learning-week.test.mjs';
import './learning-review.test.mjs';
import './navigation.test.mjs';
import {runAppStateTests} from './app-state.test.mjs';
import './vocabulary-model.test.mjs';
import {runVocabularyControllerTests} from './vocabulary-controller.test.mjs';
import {runArticleReaderControllerTests} from './article-reader-controller.test.mjs';
import {runPdfReaderControllerTests} from './pdf-reader-controller.test.mjs';
import './article-editor-blocks.test.mjs';
import './frontend-boundaries.test.mjs';
import './explanation-focus.test.mjs';
import './article-dedupe.test.mjs';
import './smart-vocabulary.test.mjs';
import './regenerate.test.mjs';
import './mobile-reading.test.mjs';
// Run all pure-data suites with native ES modules and Web Crypto (Node 22+).
import './core.test.mjs';
import './repository.test.mjs';
import './backup.test.mjs';
import { runScrollAnchorTests } from './scroll-anchor.test.mjs';
import { runProjectionTests } from './indexed-metadata.test.mjs';
import { runActiveProjectionTests } from './active-metadata.test.mjs';
import { runCloudSyncTests } from './cloud-sync.test.mjs';
import { runCloudConflictTests } from './cloud-conflicts.test.mjs';
import { runCloudRuntimeTests } from './cloud-runtime.test.mjs';
import { runPhase5RegressionTests } from './phase5-regression.test.mjs';
import {runPdfPanTests} from './pdf-pan.test.mjs';
console.log(runPdfPanTests());
console.log(runScrollAnchorTests());
console.log(runProjectionTests());
console.log(runActiveProjectionTests());
for(const run of [runCloudSyncTests,runCloudConflictTests,runCloudRuntimeTests,runPhase5RegressionTests])console.log(await run());
console.log('All pure-data regression suites passed. Real IndexedDB/browser tests are separate.');

console.log(await runPdfReaderControllerTests());

console.log(await runArticleReaderControllerTests());

console.log(await runVocabularyControllerTests());

console.log(await runAppStateTests());
