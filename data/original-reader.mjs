// Local Original Reader: never execute or insert source HTML into the visible DOM.
// The caller must confirm permitted personal use before fetching or saving.
export const ORIGINAL_LIMIT=200000;
const clean=s=>String(s||'').replace(/\r\n?/g,'\n').trim();
export function originalTextBlocks(text){
 const value=clean(text);
 if(!value||value.length>ORIGINAL_LIMIT)throw Error('Enter permitted English text (up to 200,000 characters).');
 return value.split(/\n\s*\n/).filter(x=>x.trim()).map((en,i)=>({id:'p'+(i+1),type:'paragraph',en:en.trim()}))
}
export function originalURL(raw,base){
 if(typeof raw!=='string'||!raw.trim())return null;
 try{const u=base?new URL(raw,base):new URL(raw);if(u.protocol!=='https:'||u.username||u.password)return null;u.hash='';return u.href}catch{return null}
}
export function extractOriginalHTML(html,url,doc=document){
 if(typeof html!=='string'||html.length>3000000)throw Error('Page is too large to import.');
 const template=doc.createElement('template');template.innerHTML=html;const root=template.content;
 // Fail closed for sources explicitly declaring restricted access. Do not strip a paywall.
 if([...root.querySelectorAll('script[type="application/ld+json"]')].some(el=>/"isAccessibleForFree"\s*:\s*(?:false|"false")/i.test(el.textContent))||root.querySelector('[data-paywall],.paywall-content,.paywall-overlay'))throw Error('This page declares restricted access. Open the official website instead.');
 const meta=(name)=>root.querySelector('meta[property="'+name+'"],meta[name="'+name+'"]')?.getAttribute('content')||'';
 const lang=meta('og:locale')||root.querySelector('article[lang],[itemprop="articleBody"][lang]')?.getAttribute('lang');
 if(lang&&!/^en(?:[-_]|$)/i.test(lang))throw Error('This source declares a non-English language. Use Translation Inbox instead.');
 const title=clean(meta('og:title')||root.querySelector('h1')?.textContent||root.querySelector('title')?.textContent);
 const author=clean(meta('author')||meta('article:author'));
 const published=clean(meta('article:published_time')||root.querySelector('time[datetime]')?.getAttribute('datetime'));
 const body=root.querySelector('[itemprop="articleBody"],.fck_detail,.article-body,.article-content')||root.querySelector('article');
 if(!body||!title)throw Error('No clear article body was found. Open the source and paste a permitted excerpt instead.');
 for(const el of body.querySelectorAll('script,style,noscript,iframe,form,nav,aside,footer,button,svg,canvas,video,audio,[hidden],[aria-hidden="true"],.advertisement,.ads,.related-news,.social-share,.comments'))el.remove();
 const blocks=[];let total=0;
 for(const el of body.querySelectorAll('h2,h3,h4,p,pre,blockquote,li,figure,img')){
  if(el.parentElement?.closest('p,pre,blockquote,li,figure'))continue;
  if(el.matches('figure,img')){
   const img=el.matches('img')?el:el.querySelector('img');if(!img)continue;
   const src=originalURL(img.getAttribute('data-src')||img.getAttribute('data-original')||img.getAttribute('src'),url);
   if(!src)continue;
   const caption=clean(el.querySelector('figcaption')?.textContent||img.getAttribute('alt')||'Source image');
   blocks.push({id:'b'+(blocks.length+1),type:'image',image:{url:src,caption:{en:caption},credit:'Image as attributed by the original publisher; see source',rights:'Source-linked preview only; no redistribution license asserted.',source_url:url}});continue
  }
  const en=clean(el.textContent);if(!en)continue;
  total+=en.length;if(total>ORIGINAL_LIMIT)throw Error('Article text is too large.');
  blocks.push({id:'b'+(blocks.length+1),type:el.matches('h2,h3,h4')?'heading':el.matches('pre')?'code':'paragraph',en})
 }
 if(total<80||!blocks.some(b=>b.type==='paragraph'))throw Error('No substantial article text was found. Paste a permitted excerpt instead.');
 return {title,author,published,blocks,text:blocks.filter(b=>b.type!=='image').map(b=>b.en).join('\n\n')}
}
export function makeLocalOriginal({id,title,url,author='',published='',category='other',blocks,date}){
 if(!clean(title)||clean(title).length>500)throw Error('Enter a title of 1–500 characters.');
 if(url&&!originalURL(url))throw Error('Use a valid HTTPS source URL.');
 if(!Array.isArray(blocks)||!blocks.some(b=>b.type==='paragraph'&&clean(b.en)))throw Error('No original text.');
 return {schema_version:1,id,category,kind:'original',title:{en:clean(title)},source:{name:url?new URL(url).hostname:'User-provided English text',url:url||null,published_at:published||null,language:'en',...(author?{author}: {})},created_at:date,local_original:true,editorial:{note:'Original wording imported for permitted personal reading. May be an excerpt, not the full article. No AI rewriting. Article text is stored only on this device; ordinary note and vocabulary sync remains separate.'},blocks}
}
