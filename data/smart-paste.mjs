// Filter only the pasted fragment. No fetch, no AI, no execution of source markup.
// Mozilla Readability is a fallback for page-sized fragments with no clear article container.
import Readability from './vendor/readability.mjs';
const NOISE='nav,footer,aside,[role="navigation"],[role="banner"],[role="contentinfo"],[role="complementary"],.ads,.advertisement,.ad-container,.social-share,.share-buttons,.related-news,.related-posts,.related-articles,.recommended-articles,.comments,.comment-section,.newsletter,.cookie-banner,.breadcrumb,.breadcrumbs,.site-header,.site-footer,[hidden],[aria-hidden="true"],script,style,iframe,noscript,form,button,svg,object,template';
const ARTICLE='[itemprop="articleBody"],.fck_detail,.article-body,.article-content,.story-body,.entry-content,.post-content,article';
const length=e=>String(e.textContent||'').trim().length;
const paragraphs=e=>[...e.querySelectorAll('p')].filter(p=>length(p)>=35);
export function smartPasteHTML(html,doc=document){
 const t=doc.createElement('template');t.innerHTML=html;const root=t.content;
 const title=(root.querySelector('article h1,main h1')||root.querySelector('h1'))?.textContent.trim()||'';
 const fullPage=!!root.querySelector('nav,footer,header,[role="navigation"],[role="banner"],[role="contentinfo"],.related-news,.related-posts,.site-header,.site-footer');
 let removed=0;
 for(const el of root.querySelectorAll(NOISE)){if(root.contains(el)){el.remove();removed++}}
 // Preserve article titles/bylines; only site-level header wrappers are noise.
 for(const el of root.querySelectorAll('header'))if(!el.closest('article')&&!el.querySelector('h1')){el.remove();removed++}
 const candidates=[...root.querySelectorAll(ARTICLE)].filter(e=>paragraphs(e).length>=2);
 candidates.sort((a,b)=>paragraphs(b).reduce((n,p)=>n+length(p),0)-paragraphs(a).reduce((n,p)=>n+length(p),0));
 const best=candidates[0];
 let extracted=false;
 if(best&&length(best)>=150&&length(best)>=length(root)*.35){
  const chosen=best.cloneNode(true);
  if(title&&!chosen.querySelector('h1')&&!chosen.textContent.trim().startsWith(title)){const h=doc.createElement('h1');h.textContent=title;chosen.prepend(h)}
  root.replaceChildren(chosen);extracted=true;
 }else if(fullPage&&html.length<3000000&&paragraphs(root).length>=4){
  try{
   const detached=doc.implementation.createHTMLDocument('');
   detached.body.append(detached.importNode(root,true));
   const result=new Readability(detached,{charThreshold:200,keepClasses:false}).parse();
   if(result?.content&&result.length>=200&&result.length>=length(root)*.45){
    t.innerHTML=result.content;extracted=true;
   }
  }catch{/* keep conservative cleaned fragment */}
 }
 if(!length(root)&&!root.querySelector('img'))return {html,title:'',changed:false};
 return {html:t.innerHTML,title,changed:extracted||removed>0};
}
