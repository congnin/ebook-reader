// Marked is used solely as a lexer. Never insert generated HTML or execute lesson text.
import {marked} from './marked-17.0.5.mjs';
import {resolveLearningAsset} from './learning-core.mjs';
const el=(tag,text)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node};
function safeLink(base,href){
 try{
  if(href.startsWith('#'))return null;
  if(/^https:\/\//i.test(href)){const u=new URL(href);return u.username||u.password?null:u.href}
  if(/^[:/\\]|[%\\]/.test(href))return null;
  const u=new URL(href,'https://github.com/congnin/second-brain/blob/main/'+base);
  return u.href.startsWith('https://github.com/congnin/second-brain/blob/main/03-Resources/')?u.href:null;
 }catch{return null}
}
function flowchart(code){
 const lines=code.trim().split(/\r?\n/),dir=lines.shift()?.trim();
 if(!/^flowchart (?:LR|RL|TD|TB|BT)$/.test(dir||'')||lines.length>25)return null;
 const labels=new Map(),edges=[];
 const node=v=>{const m=v.trim().match(/^([A-Za-z][\w-]*)(?:\[(.*?)\]|\((.*?)\)|\{(.*?)\})?$/);if(!m)return null;const label=m[2]??m[3]??m[4];if(label!==undefined)labels.set(m[1],label.replace(/^"|"$/g,''));return m[1]};
 for(const line of lines){if(!line.trim()||line.trim().startsWith('%%'))continue;const m=line.match(/^(.+?)\s*-->\s*(?:\|([^|]+)\|\s*)?(.+)$/);if(!m)return null;const a=node(m[1]),b=node(m[3]);if(!a||!b)return null;edges.push([a,b,m[2]||''])}
 if(!edges.length)return null;
 const box=el('div');box.className='learningDiagram';box.setAttribute('role','group');box.setAttribute('aria-label','Flowchart');
 for(const [a,b,label] of edges){const row=el('div');row.className='learningEdge';row.append(el('span',labels.get(a)||a),el('small',label?'→ '+label+' →':'→'),el('span',labels.get(b)||b));box.append(row)}
 return box
}
export function renderLearningMarkdown(markdown,base,loadImage){
 const root=el('div');let images=0,blocks=0;
 const inline=(parent,tokens=[])=>{for(const t of tokens){let node;
  if(t.type==='text'||t.type==='escape'){if(t.tokens)inline(parent,t.tokens);else parent.append(document.createTextNode(t.text||''));continue}
  if(t.type==='html'){parent.append(document.createTextNode(t.raw||t.text||''));continue}
  if(t.type==='br'){parent.append(el('br'));continue}
  if(t.type==='image'){const path=resolveLearningAsset(base,t.href);if(!path||++images>30){parent.append(el('span',t.text||'Image unavailable'));continue}node=el('img');node.alt=t.text||'Lesson illustration';node.decoding='async';loadImage(node,path);parent.append(node);continue}
  if(t.type==='link'){const href=safeLink(base,t.href);node=el(href?'a':'span');if(href){node.href=href;node.target='_blank';node.rel='noopener noreferrer'}inline(node,t.tokens||[{type:'text',text:t.text}]);parent.append(node);continue}
  const tag={strong:'strong',em:'em',del:'s',codespan:'code'}[t.type];
  if(tag){node=el(tag);if(t.tokens)inline(node,t.tokens);else node.textContent=t.text||'';parent.append(node)}
  else parent.append(document.createTextNode(t.raw||t.text||''));
 }};
 const render=(parent,tokens,depth=0)=>{if(depth>15)return;for(const t of tokens){if(++blocks>5000)break;let node;
  if(t.type==='space')continue;
  if(t.type==='heading'){node=el('h'+Math.max(2,Math.min(6,t.depth+1)));inline(node,t.tokens)}
  else if(t.type==='paragraph'||t.type==='text'){node=el('p');inline(node,t.tokens||[{type:'text',text:t.text}])}
  else if(t.type==='code'){node=t.lang==='mermaid'?flowchart(t.text):null;if(!node){node=el('pre');node.append(el('code',t.text))}}
  else if(t.type==='blockquote'){node=el('blockquote');render(node,t.tokens,depth+1)}
  else if(t.type==='hr')node=el('hr');
  else if(t.type==='list'){node=el(t.ordered?'ol':'ul');if(t.ordered&&Number.isInteger(t.start))node.start=t.start;for(const item of t.items){const li=el('li');render(li,item.tokens,depth+1);node.append(li)}}
  else if(t.type==='table'){node=el('div');node.className='learningTable';const table=el('table'),head=el('thead'),body=el('tbody');const row=(cells,tag)=>{const tr=el('tr');for(const c of cells){const cell=el(tag);inline(cell,c.tokens);tr.append(cell)}return tr};head.append(row(t.header,'th'));for(const cells of t.rows)body.append(row(cells,'td'));table.append(head,body);node.append(table)}
  else if(t.type==='html'){
   // Only literal details/summary is supported; no raw HTML is executed.
   const match=t.raw.trim().match(/^<details>\s*<summary>([\s\S]*?)<\/summary>\s*([\s\S]*?)<\/details>$/i);
   if(match){node=el('details');node.append(el('summary',match[1]));render(node,marked.lexer(match[2]),depth+1)}else node=el('p',t.raw)
  }else node=el('p',t.raw||t.text||'');
  parent.append(node)
 }};
 // Marked splits HTML blocks at blank lines; isolate exact details sections before lexing.
 const re=/<details>\s*<summary>([\s\S]*?)<\/summary>\s*([\s\S]*?)<\/details>/gi;
 let from=0;
 // Avoid preprocessing embedded details examples inside fenced code: use tokens for ordinary sections,
 // and only split details outside fenced code.
 const parts=markdown.split(/(^```[^\n]*\n[\s\S]*?^```[ \t]*$)/m);
 for(const part of parts){if(part.startsWith('```')){render(root,marked.lexer(part));continue}from=0;re.lastIndex=0;for(const match of part.matchAll(re)){render(root,marked.lexer(part.slice(from,match.index)));const details=el('details');details.append(el('summary',match[1]));render(details,marked.lexer(match[2]),1);root.append(details);from=match.index+match[0].length}render(root,marked.lexer(part.slice(from)))}
 return root
}
