// Serialize the editor's document without DOM, network, or persistence.
import {safeArticleURL} from './article-validation.mjs?v=1';
export function serializeArticleDraft({documentJSON,textLength,imageCount,getPhoto}){
 const blocks=[];function add(b){blocks.push({...b,id:'b'+(blocks.length+1)})}
 function addImage(node){const image=getPhoto(node);if(!image)throw Error('An editor photo could not be saved. The draft is still here; paste that photo again.');add({type:'image',image:{...image}})}
 function visit(node,layout={}){
  if(node.type==='image'){addImage(node);return}
  if(['paragraph','heading','codeBlock'].includes(node.type)){
   let en='',runs=[];
   function flush(){if(en.trim())add({type:node.type==='heading'?'heading':node.type==='codeBlock'?'code':'paragraph',en,runs,level:node.attrs?.level,...(node.attrs?.readerCaption?{caption:true}:{}),...(node.attrs?.readerAlign?{align:node.attrs.readerAlign}:{}),...(node.attrs?.readerCaptionSize?{captionSize:node.attrs.readerCaptionSize}:{}),...layout});en='';runs=[]}
   for(const child of node.content||[]){
    if(child.type==='image'){flush();addImage(child);continue}
    const start=en.length;en+=child.type==='hardBreak'?'\n':(child.text||'');
    const marks=(child.marks||[]).map(m=>m.type==='link'?safeArticleURL(m.attrs.href):m.type).filter(Boolean);
    if(marks.length)runs.push({start,end:en.length,marks})
   }flush();return
  }
  (node.content||[]).forEach((c,i)=>visit(c,node.type==='orderedList'?{bullet:String(i+(node.attrs.start||1))+'.'}:node.type==='bulletList'?{bullet:'•'}:node.type==='blockquote'?{quote:true}:layout))
 }
 visit(documentJSON);if(textLength>200000)throw Error('Paste a shorter article.');if(blocks.filter(b=>b.type==='image').length!==imageCount)throw Error('Photo count changed during save. Your draft has been kept.');return blocks
}
