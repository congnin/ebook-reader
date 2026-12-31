import assert from 'node:assert/strict';
import {serializeArticleDraft} from './article-editor-blocks.mjs';
const text=(text,marks)=>({type:'text',text,...(marks?{marks}:{})});
const p=(...content)=>({type:'paragraph',content});
const image={type:'image',attrs:{photoId:'photo-1',src:'blob:fixture'}};
const photo={url:'https://example.org/photo.png',caption:{en:'Caption'},localBlob:new Blob(['fixture'],{type:'image/png'})};
const documentJSON={type:'doc',content:[
 {type:'heading',attrs:{level:2},content:[text('Heading')]},
 p(text('Before ',[{type:'bold'}]),image,text('After ',[{type:'link',attrs:{href:'https://example.org/story'}}]),{type:'hardBreak'},text('Line', [{type:'link',attrs:{href:'javascript:alert(1)'}}])),
 {...p(text('Caption',[{type:'italic'}])),attrs:{readerCaption:true,readerCaptionSize:12,readerAlign:'center'}},
 {type:'orderedList',attrs:{start:3},content:[{type:'listItem',content:[p(text('First'))]},{type:'listItem',content:[p(text('Second'))]}]},
 {type:'blockquote',content:[p(text('Quote'))]},
 {type:'codeBlock',content:[text('a < b')]}
]};
const input={documentJSON,textLength:80,imageCount:1,getPhoto:n=>n.attrs.photoId==='photo-1'?photo:null};
const before=JSON.stringify(documentJSON),out=serializeArticleDraft(input);
assert.deepEqual(out.map(x=>x.type),['heading','paragraph','image','paragraph','paragraph','paragraph','paragraph','paragraph','code']);
assert.deepEqual(out.map(x=>x.id),out.map((_,i)=>'b'+(i+1)));
assert.equal(out[0].level,2);
assert.deepEqual(out[1].runs,[{start:0,end:7,marks:['bold']}]);
assert.equal(out[2].image.localBlob,photo.localBlob);
assert.notEqual(out[2].image,photo);
assert.equal(out[3].en,'After \nLine');
assert.deepEqual(out[3].runs,[{start:0,end:6,marks:['https://example.org/story']}]);
assert.equal(out[4].caption,true);assert.equal(out[4].captionSize,12);assert.equal(out[4].align,'center');
assert.deepEqual(out.slice(5,7).map(x=>x.bullet),['3.','4.']);
assert.equal(out[7].quote,true);assert.equal(out[8].en,'a < b');
assert.equal(JSON.stringify(documentJSON),before);
assert.throws(()=>serializeArticleDraft({...input,getPhoto:()=>null}),/photo could not be saved/);
assert.throws(()=>serializeArticleDraft({...input,imageCount:2}),/Photo count changed/);
assert.throws(()=>serializeArticleDraft({...input,textLength:200001}),/shorter article/);
assert.deepEqual(serializeArticleDraft({documentJSON:{type:'doc',content:[p(text(' '))]},textLength:1,imageCount:0,getPhoto:()=>null}),[]);
console.log('Article draft serialization: photo identity/order, captions, formatting, lists, links and failure guards passed');
