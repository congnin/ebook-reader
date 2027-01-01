// Owns the rich editor, local draft photo URLs, clipboard, formatting and trim/undo.
// The composition root owns the article save/load workflow and persistent state.
import {Editor,StarterKit,Image as RichImage} from '../data/rich-editor.mjs';
import {raster,pasteSource,safeArticleURL} from '../data/article-validation.mjs?v=1';
import {originalTextBlocks} from '../data/original-reader.mjs?v=2';
import {uid} from '../data/core.mjs?v=5';
import {serializeArticleDraft} from '../data/article-editor-blocks.mjs?v=1';
export function createArticleEditor({isBusy,onDraftChange,articleError,originalStatus}){
 const $=id=>document.getElementById(id);
 const photos=new Map(),draftPhotoURLs=new Set();
 const photoType=RichImage.configure({inline:true,allowBase64:false}).extend({
  addAttributes(){return {...this.parent(),photoId:{default:null,parseHTML:el=>el.getAttribute('data-photo'),renderHTML:a=>({'data-photo':a.photoId,referrerpolicy:'no-referrer'})}}}
 });
 function resetPhotos(){for(const url of draftPhotoURLs)URL.revokeObjectURL(url);draftPhotoURLs.clear();photos.clear()}
 function photoNode(img){
  const src=raster(img.localBlob)?URL.createObjectURL(img.localBlob):pasteSource(img.url);
  if(!src)return null;
  const photoId=uid();if(src.startsWith('blob:'))draftPhotoURLs.add(src);photos.set(photoId,img);
  return {type:'image',attrs:{src,photoId,alt:img.caption?.en||'Article image'}}
 }
 // Local-only counts: do not retain or transmit clipboard contents.
 let lastPasteDiagnostic=null;
 function showPasteDiagnostic(){
  const el=$('pasteDiagnostic'),d=lastPasteDiagnostic;el.hidden=!d;if(!d){el.textContent='';return}
  const imgs=[...$('originalText').querySelectorAll('img[data-photo]')];
  const loaded=imgs.filter(i=>i.complete&&i.naturalWidth>0).length,failed=imgs.filter(i=>i.complete&&i.naturalWidth===0).length,pending=imgs.length-loaded-failed;
  const lines=['Last paste · Text: '+(d.text?'yes':'no')+' · HTML: '+(d.html?'yes':'no'),'Clipboard: '+d.tags+' image tag(s), '+d.files+' image file(s)'+(d.unsupported?' ('+d.unsupported+' unsupported)':'')];
  if(!d.tags&&!d.files)lines.push('No images received from the browser.');
  else if(d.processed)lines.push('Import: '+d.accepted+' accepted, '+d.unavailable+' unavailable, '+d.filtered+' filtered.');
  if(d.cleaned)lines.push('Skipped '+d.cleaned+' menu or ad blocks.');
  if(d.blocked)lines.push('Paste exceeded the size limit.');
  lines.push('Editor photos: '+loaded+' loaded, '+failed+' failed'+(pending?', '+pending+' loading':'')+'.');
  el.textContent=lines.join('\n')
 }
 let suggestedTitle='';
 $('originalTitle').addEventListener('input',()=>{suggestedTitle=null});
 $('originalReaderForm').addEventListener('reset',()=>{suggestedTitle=''});
 function suggestTitle(){
  const field=$('originalTitle');
  if(suggestedTitle===null||field.value!==suggestedTitle)return;
  suggestedTitle=editor.getText().trim().split(/\r?\n/)[0].slice(0,80);
  field.value=suggestedTitle;
 }
 function pasteRich(html,files,diagnostic=null){
  const t=document.createElement('template');t.innerHTML=html;
  const root=t.content,base=$('originalURL').value.trim()||root.querySelector('base[href]')?.getAttribute('href');
  // Always sanitize, even when the optional cleanup is disabled.
  root.querySelectorAll('script,style,iframe,noscript,button,form,svg,object,template,[hidden]').forEach(n=>n.remove());
  if($('pasteClean').checked){
   const noise=[...root.querySelectorAll('nav,[role="navigation"],[role="menu"],[role="menubar"],[data-ad-slot],.advertisement,.ad-container,.ad-banner,.social-share,.share-buttons,.cookie-banner,[aria-label="Advertisement" i]')];
   // Never discard the entire selection or strip a standalone photo.
   const article=[...root.querySelectorAll('p,h1,h2,blockquote,li,article')].some(n=>n.textContent.trim()&&!noise.some(x=>x.contains(n)));
   if(article){
    const targets=noise.filter(n=>!n.querySelector('article,main'));
    targets.forEach(n=>n.remove());
    if(diagnostic)diagnostic.cleaned=targets.length;
   }
  }
  // Keep semantic image captions as small, selectable paragraphs instead of normal body text.
  const captionSelector='figcaption,[itemprop="caption"],p.Image,p.image-caption,p.img-caption,p.caption,.photo-caption,.image_caption,.image-caption,.img-caption,.figcaption,.caption-text,.photo_caption,.image-description,.photo-description,td.image-caption,.wp-caption-text';
  const captionNodes=new Set([...root.querySelectorAll(captionSelector)].filter(e=>!e.querySelector('img')&&e.textContent.trim()));
  function nearbyCaption(el){
   const fig=el?.closest('figure');
   const near=[fig?.querySelector(captionSelector),el?.nextElementSibling,el?.closest('p,div')?.nextElementSibling,el?.closest('table')?.querySelector(captionSelector)];
   return near.find(x=>captionNodes.has(x))?.textContent.trim()||'';
  }
  // Browser layout collapses ordinary HTML whitespace. Do not preserve copied spacing artifacts.
  // Keep preformatted text intact and never trim individual inline spans (which would join words).
  const walker=root.ownerDocument.createTreeWalker(root,NodeFilter.SHOW_TEXT);
  while(walker.nextNode()){const n=walker.currentNode;if(!n.parentElement?.closest('pre,code'))n.nodeValue=n.nodeValue.replace(/\u00a0/g,' ')}
  const images=root.querySelectorAll('img');let missing=0,accepted=0;if(diagnostic)diagnostic.filtered=Math.max(0,diagnostic.tags-images.length);
  function picture(el,file){
   const candidates=[el?.getAttribute('data-original'),el?.getAttribute('data-src'),el?.getAttribute('data-lazy-src'),el?.getAttribute('src')].filter(Boolean);
   const sets=[el?.getAttribute('data-srcset'),el?.getAttribute('srcset'),...Array.from(el?.closest('picture')?.querySelectorAll('source')||[],e=>e.getAttribute('srcset'))].filter(Boolean);
   const variants=sets.flatMap(set=>set.startsWith('data:')?[]:set.split(',').map(x=>x.trim().split(/\s+/)[0])).filter(Boolean);
   const raw=[...candidates,...variants].find(x=>/^data:image\/(png|jpeg|webp|gif|avif);base64,/i.test(x))||'';
   const resolve=x=>pasteSource(x.startsWith('//')?'https:'+x:x,base);
   let url=[...candidates,...variants].map(resolve).find(Boolean)||null,localBlob=raster(file)?file:null;
   if(/^data:image\/(png|jpeg|webp|gif|avif);base64,/i.test(raw)&&raw.length<33500000){
    try{localBlob=new Blob([Uint8Array.from(atob(raw.split(',')[1]),c=>c.charCodeAt(0))],{type:raw.slice(5,raw.indexOf(';'))})}catch{}
   }
   const caption=nearbyCaption(el)||el?.alt||'Article image';
   const node=photoNode({url,caption:{en:caption.slice(0,1000)},credit:url?new URL(url).hostname:'Clipboard',rights:'Personal reading',showCaption:false,localBlob});
   if(!node){missing++;el?.remove();return}accepted++;
   const img=root.ownerDocument.createElement('img');img.referrerPolicy='no-referrer';img.alt=caption;img.setAttribute('data-photo',node.attrs.photoId);img.src=node.attrs.src;
   if(el)el.replaceWith(img);else root.append(img)
  }
  // Pair clipboard files only when correspondence is unambiguous.
  const matched=images.length>0&&images.length===files.length;
  for(const [i,el] of Array.from(images).entries())picture(el,matched?files[i]:null);
  if(!matched)for(const file of files)picture(null,file);
  // Convert only explicitly identified captions. Keep the text even if its image was unavailable.
  for(const el of captionNodes){
   if(!root.contains(el)||[...captionNodes].some(parent=>parent!==el&&parent.contains(el)))continue;
   // Retain inline caption formatting, rather than replacing it with plain text.
   const p=root.ownerDocument.createElement('p');
   const style=el.style;
   if(style){p.style.fontWeight=style.fontWeight;p.style.fontStyle=style.fontStyle;p.style.textAlign=style.textAlign;p.style.fontSize=style.fontSize}
   // A figcaption can contain block children; flatten those into inline content with explicit breaks.
   for(const child of [...el.querySelectorAll('p,div')].reverse()){
    const span=root.ownerDocument.createElement('span');span.style.cssText=child.style.cssText;span.append(...child.childNodes);
    const br=root.ownerDocument.createElement('br');if(child.previousElementSibling?.matches('p,div'))child.before(br);child.replaceWith(span)
   }
   p.append(...el.childNodes);p.setAttribute('data-reader-caption','1');el.replaceWith(p)
  }
  for(const el of [...root.querySelectorAll('*')].reverse()){
   if(el.matches('img'))continue;
   const caption=el.getAttribute('data-reader-caption')==='1';
   const align=el.matches('p,h1,h2,h3,h4,h5,h6')&&['left','center','right','justify'].includes(el.style?.textAlign)?el.style.textAlign:null;
   const size=caption&&/^\d+(?:\.\d+)?px$/.test(el.style?.fontSize||'')?Math.max(11,Math.min(18,parseFloat(el.style.fontSize))):null;
   const href=el.matches('a')&&safeArticleURL(el.getAttribute('href'));
   const bold=el.style?.fontWeight==='bold'||Number(el.style?.fontWeight)>=600,italic=el.style?.fontStyle==='italic';
   for(const a of [...el.attributes])el.removeAttribute(a.name);
   if(caption)el.setAttribute('data-reader-caption','1');
   if(align)el.setAttribute('data-reader-align',align);
   if(size)el.setAttribute('data-reader-caption-size',String(size));
   if(href)el.setAttribute('href',href);
   if(bold)el.style.fontWeight='bold';if(italic)el.style.fontStyle='italic';
   if(!el.matches('p,div,section,article,figure,h1,h2,h3,h4,h5,h6,li,ul,ol,blockquote,br,strong,b,i,em,span,a,pre,code,u,s'))el.replaceWith(...el.childNodes)
  }
  // Inline image nodes need a text block if they were copied as standalone figures.
  for(const img of root.querySelectorAll('img[data-photo]'))if(!img.closest('p,h1,h2,h3,h4,h5,h6,li,blockquote')){const p=root.ownerDocument.createElement('p');img.replaceWith(p);p.append(img)}
  if(t.innerHTML&&!editor.commands.insertContent(t.innerHTML))throw Error('The editor could not insert the pasted content.');
  if(missing)articleError(missing+' image(s) unavailable. Paste separately.');else originalStatus('');
  if(diagnostic){diagnostic.processed=true;diagnostic.accepted=accepted;diagnostic.unavailable=missing;showPasteDiagnostic();requestAnimationFrame(showPasteDiagnostic)}
 }
 const ReaderStarterKit=StarterKit.extend({addGlobalAttributes(){return [{types:['paragraph','heading'],attributes:{
  readerCaption:{default:false,parseHTML:el=>el.getAttribute('data-reader-caption')==='1',renderHTML:attrs=>attrs.readerCaption?{'data-reader-caption':'1'}:{}},
  readerAlign:{default:null,parseHTML:el=>['left','center','right','justify'].includes(el.getAttribute('data-reader-align'))?el.getAttribute('data-reader-align'):null,renderHTML:attrs=>attrs.readerAlign?{'data-reader-align':attrs.readerAlign,style:'text-align:'+attrs.readerAlign}:{}},
  readerCaptionSize:{default:null,parseHTML:el=>{const n=Number(el.getAttribute('data-reader-caption-size'));return n>=11&&n<=18?n:null},renderHTML:attrs=>attrs.readerCaptionSize?{'data-reader-caption-size':attrs.readerCaptionSize,style:'font-size:'+attrs.readerCaptionSize+'px'}:{}}
  }}]}});
 const editor=new Editor({element:$('originalHost'),extensions:[ReaderStarterKit.configure({link:{openOnClick:false,autolink:false,linkOnPaste:false},horizontalRule:false}),photoType],
  editorProps:{attributes:{id:'originalText',role:'textbox','aria-label':'Article content','aria-multiline':'true'},
  handleDrop:()=>true,
  handlePaste(view,event){
   if(isBusy()||trimActive){articleError('Finish the current action before pasting.');return true}
   const d=event.clipboardData;if(!d)return false;
   const html=d.getData('text/html'),allFiles=Array.from(d.files),files=allFiles.filter(raster);
   const diag=lastPasteDiagnostic={text:!!d.getData('text/plain'),html:!!html,tags:0,files:allFiles.filter(f=>f.type.startsWith('image/')).length,unsupported:allFiles.filter(f=>f.type.startsWith('image/')&&!raster(f)).length,accepted:0,unavailable:0,filtered:0};
   if(html.length>35000000){diag.blocked=true;showPasteDiagnostic();articleError('Paste is too large. Copy a smaller selection.');return true}
   if(html){const t=document.createElement('template');t.innerHTML=html;diag.tags=t.content.querySelectorAll('img').length}
   if(!html&&!files.length){showPasteDiagnostic();requestAnimationFrame(showPasteDiagnostic);originalStatus('Text only. Paste a photo between paragraphs to add it.');return false}
   if(!$('originalURL').value.trim()){const source=d.getData('text/uri-list').split(/\r?\n/).find(x=>!x.startsWith('#')&&pasteSource(x));if(source)$('originalURL').value=source}
   try{pasteRich(html,files,diag)}catch(e){articleError('Paste failed: '+e.message)}return true
  }},
  onUpdate(){suggestTitle();onDraftChange();$('originalPermission').checked=false;updateTools();if(!trimWriting)clearTrimUndo()}
 });
 const controls=[];
 // Trim by top-level editor blocks, not by clipboard HTML or character ranges.
 // Keep the exact ProseMirror nodes (including image IDs, marks and nested lists).
 let trimFirst=null,trimLast=null,trimBackup=null,trimWriting=false,trimActive=false;
 function clearTrimUndo(){trimBackup=null;$('trimUndo').hidden=true}
 function trimBlocks(){
  const blocks=[],children=[...editor.view.dom.children];
  editor.state.doc.forEach((node,offset,index)=>{
   const dom=editor.view.nodeDOM(offset)||children[index];
   blocks.push({index,offset,end:offset+node.nodeSize,dom})
  });
  return blocks
 }
 function paintTrim(){
  const a=trimFirst==null?-1:Math.min(trimFirst,trimLast??trimFirst),b=trimFirst==null?-1:Math.max(trimFirst,trimLast??trimFirst);
  for(const block of trimBlocks()){const el=block.dom;if(el?.nodeType!==1)continue;el.classList.toggle('trimKeep',trimActive&&a>=0&&block.index>=a&&block.index<=b);el.classList.toggle('trimOutside',trimActive&&trimLast!=null&&(block.index<a||block.index>b))}
  $('trimHint').textContent=trimFirst==null?'1. Tap the first block to keep.':trimLast==null?'2. Scroll and tap the last block (tap the same block to keep just one).':'Selected range · Keep selection trims; Save & read keeps all current content.';
  $('trimApply').disabled=trimLast==null;
 }
 function stopTrim(){
  if(!trimActive)return;trimActive=false;trimFirst=trimLast=null;
  $('originalText').classList.remove('trimMode');paintTrim();$('trimControls').hidden=true;$('trimActions').hidden=false;editor.setEditable(!isBusy(),false);
  $('originalSave').disabled=isBusy();
 }
 // Keep the editor focused until the click handler runs: on touch screens,
 // losing focus earlier collapses the toolbar and can move the button mid-tap.
 $('trimStart').addEventListener('pointerdown',e=>{if(e.isPrimary&&e.button===0)e.preventDefault()});
 $('trimStart').onclick=()=>{
  if(isBusy()||trimActive)return;
  try{
   if(trimBlocks().length<2){articleError('Only one content block. Nothing to trim.');return}
   trimActive=true;trimFirst=trimLast=null;
   editor.view.dom.blur();editor.setEditable(false,false);
   editor.view.dom.classList.add('trimMode');$('trimActions').hidden=true;$('trimControls').hidden=false;$('originalSave').disabled=false;paintTrim()
  }catch(e){trimActive=false;trimFirst=trimLast=null;editor.view.dom.classList.remove('trimMode');$('trimActions').hidden=false;$('trimControls').hidden=true;try{editor.setEditable(true,false)}catch{}articleError('Could not start Trim: '+e.message)}
 };
 $('originalHost').addEventListener('click',e=>{
  if(!trimActive||!editor.view.dom.contains(e.target))return;e.preventDefault();e.stopPropagation();
  const block=trimBlocks().find(x=>x.dom?.nodeType===1&&x.dom.contains(e.target));
  if(!block)return;if(trimFirst==null)trimFirst=block.index;else trimLast=block.index;paintTrim()
 },true);
 $('trimCancel').onclick=stopTrim;
 $('trimApply').onclick=()=>{
  if(!trimActive||trimFirst==null||trimLast==null)return;
  const blocks=trimBlocks(),a=Math.min(trimFirst,trimLast),b=Math.max(trimFirst,trimLast),start=blocks[a].offset,end=blocks[b].end;
  const before=editor.getJSON(),content=editor.state.doc.content.cut(start,end);
  stopTrim();trimWriting=true;
  try{const ok=editor.commands.command(({tr,dispatch})=>{if(dispatch)tr.replaceWith(0,tr.doc.content.size,content);return true});if(!ok)throw Error('Could not trim content');trimBackup=before;$('trimUndo').hidden=false;originalStatus('Content trimmed. Photos and formatting inside the selection are unchanged.')}
  catch(e){articleError('Trim failed: '+e.message)}finally{trimWriting=false}
 };
 $('trimUndo').onclick=()=>{
  if(!trimBackup||isBusy()||trimActive)return;
  const before=trimBackup;trimWriting=true;try{editor.commands.setContent(before);clearTrimUndo();originalStatus('Trim undone.')}catch(e){articleError('Undo trim failed: '+e.message)}finally{trimWriting=false}
 };

 function updateTools(){
  let n=0;editor.state.doc.descendants(node=>{if(node.type.name==='image')n++});
  const cleaned=lastPasteDiagnostic?.cleaned;
  $('pasteSummary').textContent=[n?n+' image'+(n===1?'':'s')+' · select a photo to remove it':'',cleaned?'Skipped '+cleaned+' menu or ad blocks':''].filter(Boolean).join(' · ');
  if(lastPasteDiagnostic)requestAnimationFrame(showPasteDiagnostic);
  for(const [button,type,attrs] of controls)if(type)button.setAttribute('aria-pressed',editor.isActive(type,attrs))
 }
 editor.on('selectionUpdate',updateTools);
 $('originalText').addEventListener('load',e=>{if(e.target.matches?.('img[data-photo]'))showPasteDiagnostic()},true);
 $('originalText').addEventListener('error',e=>{if(e.target.matches?.('img[data-photo]'))showPasteDiagnostic()},true);
 for(const [label,title,action,type,attrs] of [
  ['B','Bold',c=>c.toggleBold(),'bold'],['I','Italic',c=>c.toggleItalic(),'italic'],
  ...[1,2].map(level=>['H'+level,'Heading '+level,c=>c.toggleHeading({level}),'heading',{level}]),
  ['• ≡','Bullet list',c=>c.toggleBulletList(),'bulletList'],['1.','Numbered list',c=>c.toggleOrderedList(),'orderedList'],
  ['Link','Edit link',c=>{const v=prompt('HTTPS link · clear to remove',editor.getAttributes('link').href||'');if(v==null)return;if(!v.trim())return c.extendMarkRange('link').unsetLink();const href=safeArticleURL(v.trim());if(!href){articleError('Enter a valid HTTPS link.');return}return editor.state.selection.empty&&!editor.isActive('link')?c.insertContent({type:'text',text:href,marks:[{type:'link',attrs:{href}}]}):c.extendMarkRange('link').setLink({href})},'link'],
  ['+ Photo','Add photo',()=>{$('addPhoto').click()}],['Remove','Remove selected photo',c=>editor.isActive('image')?c.deleteSelection():null,'image'],
  ['↶','Undo',c=>c.undo()],['↷','Redo',c=>c.redo()]
 ]){
  const b=document.createElement('button');b.type='button';b.title=title;b.setAttribute('aria-label',title);b.textContent=label;
  b.onmousedown=e=>e.preventDefault();b.onclick=()=>{if(!isBusy())action(editor.chain().focus())?.run()};
  $('richTools').append(b);controls.push([b,type,attrs])
 }
 $('pasteAddPhoto').onclick=()=>{if(!isBusy()&&!trimActive)$('addPhoto').click()};
 $('addPhoto').onchange=e=>{const files=Array.from(e.target.files).filter(raster);if(files.length){try{pasteRich('',files)}catch(err){articleError('Add photo failed: '+err.message)}}else articleError('Choose a supported image up to 25 MB.');e.target.value=''};
 function setDraft(blocks){
  stopTrim();clearTrimUndo();lastPasteDiagnostic=null;showPasteDiagnostic();resetPhotos();
  const content=blocks.flatMap(b=>{
   if(b.type==='image'){
    const node=photoNode(b.image);if(!node)return [];
    const caption=b.image.caption?.en;
    return [{type:'paragraph',content:[node]},...(caption&&b.image.showCaption!==false?[{type:'paragraph',attrs:{readerCaption:true},content:[{type:'text',text:caption}]}]:[])]
   }
   return [{type:b.type==='heading'?'heading':b.type==='code'?'codeBlock':'paragraph',attrs:b.type==='heading'?{level:b.level||2}:b.caption?{readerCaption:true}:undefined,content:b.en?[{type:'text',text:b.en}]:[]}]
  });
  editor.commands.setContent({type:'doc',content:content.length?content:[{type:'paragraph'}]},{emitUpdate:false});
  const {doc,plugins}=editor.state;
  editor.view.updateState(editor.state.constructor.create({doc,plugins}));updateTools()
 }
 Object.defineProperty($('originalText'),'value',{get:()=>editor.getText().trim(),set:v=>setDraft(v?originalTextBlocks(v):[])});
 function pastedBlocks(){
  let imageCount=0;editor.state.doc.descendants(node=>{if(node.type.name==='image')imageCount++});
  return serializeArticleDraft({documentJSON:editor.getJSON(),textLength:editor.getText().length,imageCount,getPhoto:node=>photos.get(node.attrs?.photoId)||photos.get(node.attrs?.src)})
 }
 function hasPhoto(){let found=false;editor.state.doc.descendants(node=>{if(node.type.name==='image')found=true});return found}
 return Object.freeze({setDraft,stopTrim,resetPhotos,pastedBlocks,hasPhoto,isTrimming:()=>trimActive,hasText:()=>!!editor.state.doc.textContent.trim(),setEditable:value=>editor.setEditable(value,false)});

}
