// One owner for shared in-memory session and committed learning data.
// ES module imports are live, read-only bindings. Controller views expose only what each needs.
// No DOM, credential storage, automatic rendering or extra persistence.
export let notes={},aiInbox=[],readingHistory={},cloudState=null;
export let pageNum=1,fileId='',readingMode='page',toolbarMode='sticky',articleActive=null,articleMode='tap';
export let openingBook=false,rendering=false,selectionDraft=null,githubBusy=false,cloudRunning=false,cloudApplying=false,metadataSuspended=false,reviewBusy=false;
export let prefs=Object.freeze({highlights:true,swipe:true,zoom:1,noteLang:'en',quickAdd:false});
export let articlePrefs=Object.freeze({font:19,line:1.7,images:true});
const sessionWriters={
 pageNum:v=>{pageNum=v},fileId:v=>{fileId=v},readingMode:v=>{readingMode=v},toolbarMode:v=>{toolbarMode=v},
 articleActive:v=>{articleActive=v},articleMode:v=>{articleMode=v},openingBook:v=>{openingBook=v},rendering:v=>{rendering=v},
 selectionDraft:v=>{selectionDraft=v},githubBusy:v=>{githubBusy=v},cloudRunning:v=>{cloudRunning=v},
 cloudApplying:v=>{cloudApplying=v},metadataSuspended:v=>{metadataSuspended=v},reviewBusy:v=>{reviewBusy=v}
};
const bool=v=>typeof v==='boolean',oneOf=(...values)=>v=>values.includes(v);
const sessionChecks={
 pageNum:v=>Number.isSafeInteger(v)&&v>=1,fileId:v=>typeof v==='string',readingMode:oneOf('page','scroll'),
 toolbarMode:oneOf('full','compact','sticky','hide'),articleActive:v=>v===null||typeof v==='object',
 articleMode:oneOf('tap','en','vi','both'),selectionDraft:v=>v===null||typeof v==='object',
 openingBook:bool,rendering:bool,githubBusy:bool,cloudRunning:bool,cloudApplying:bool,metadataSuspended:bool,reviewBusy:bool
};
function checkedPatch(patch,checks){
 const entries=Object.entries(patch);
 for(const [key,value] of entries)if(!Object.hasOwn(checks,key)||!checks[key](value))throw Error('Invalid state field: '+key);
 return entries
}
export function setSession(patch){
 const entries=checkedPatch(patch,sessionChecks);for(const [key,value] of entries)sessionWriters[key](value)
}
const pdfChecks={highlights:bool,swipe:bool,zoom:v=>Number.isFinite(v)&&v>=.65&&v<=3,noteLang:oneOf('en','vi'),quickAdd:bool};
const articleChecks={font:v=>Number.isFinite(v)&&v>=15&&v<=30,line:oneOf(1.45,1.7,2),images:bool,language:oneOf('tap','en','vi','both')};
export function updatePdfPrefs(patch){checkedPatch(patch,pdfChecks);prefs=Object.freeze({...prefs,...patch})}
export function updateArticlePrefs(patch){checkedPatch(patch,articleChecks);articlePrefs=Object.freeze({...articlePrefs,...patch})}
const learningKeys=new Set(['notes','inbox','history','cloud']);
function learningFields(fields){
 const keys=Object.keys(fields);for(const key of keys)if(!learningKeys.has(key))throw Error('Unknown learning field: '+key);return keys
}
function publishLearning(fields,keys){
 // No await, event or callback between bindings: readers see one committed generation.
 for(const key of keys)switch(key){case 'notes':notes=fields.notes;break;case 'inbox':aiInbox=fields.inbox;break;case 'history':readingHistory=fields.history;break;case 'cloud':cloudState=fields.cloud;break}
}
export function initializeLearningState(initial){const keys=learningFields(initial);if(keys.length!==learningKeys.size)throw Error('Incomplete learning state');publishLearning(initial,keys)}
export function learningSnapshot(){return Object.freeze({notes,inbox:aiInbox,history:readingHistory,cloud:cloudState})}
export async function commitLearningMetadata(repository,fields,positions=[],extra={},beforePublish=()=>{}){
 const keys=learningFields(fields);
 // The existing serialized metadata queue still owns transaction ordering and concurrency.
 // A failed repository commit cannot publish staged learning data.
 await repository.commit(fields,positions,extra);
 beforePublish();
 publishLearning(fields,keys)
}
export function createControllerStateViews({getDocument,getToken,isVerified,position}){
 const pdf=Object.freeze({
  get doc(){return getDocument()},get pageNum(){return pageNum},set pageNum(value){setSession({pageNum:value})},
  get fileId(){return fileId},get readingMode(){return readingMode},get toolbarMode(){return toolbarMode},
  get zoom(){return prefs.zoom},get rendering(){return rendering},set rendering(value){setSession({rendering:value})},
  get openingBook(){return openingBook},get cloudApplying(){return cloudApplying},get metadataSuspended(){return metadataSuspended},
  get selectionDraft(){return selectionDraft},history:id=>readingHistory[id],position
 });
 const article=Object.freeze({
  get active(){return articleActive},get mode(){return articleMode},get prefs(){return articlePrefs},updatePrefs:updateArticlePrefs,
  get toolbarMode(){return toolbarMode},get highlights(){return prefs.highlights},get githubToken(){return getToken()},
  get notes(){return notes},get inbox(){return aiInbox}
 });
 const vocabulary=Object.freeze({
  get notes(){return notes},get inbox(){return aiInbox},get fileId(){return fileId},get doc(){return getDocument()},
  get openingBook(){return openingBook},get githubBusy(){return githubBusy},get cloudRunning(){return cloudRunning},get reviewBusy(){return reviewBusy},
  get githubToken(){return getToken()},get githubVerified(){return isVerified()},get readingMode(){return readingMode}
 });
 return Object.freeze({pdf,article,vocabulary})
}
