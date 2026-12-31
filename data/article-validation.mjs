// Article schema and image/URL validation shared by import, sync and reader.
import {normalizeWord} from './core.mjs?v=5';
const ARTICLE_ROOT='03-Resources/English/articles';
const ARTICLE_CATEGORIES={technology:'Technology',economics:'Economics & Investing','world-news':'World News',science:'Science',lifestyle:'Lifestyle',other:'Other'};
const articleID=x=>typeof x==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,100}$/.test(x);
const articleText=x=>typeof x==='string'&&x.trim().length>0;
const articlePair=x=>!!x&&articleText(x.en)&&(x.vi===undefined||articleText(x.vi));
const articleKind=x=>['summary','translation','original','adaptation'].includes(x);
function safeArticleURL(value){try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password?url.href:null}catch{return null}}
function articlePath(category,id){return ARTICLE_ROOT+'/'+category+'/'+id+'/article.json'}
function articleImagePath(a,p){return typeof p==='string'&&p.startsWith(ARTICLE_ROOT+'/'+a.category+'/'+a.id+'/images/')&&/^[a-zA-Z0-9_-]+\.(?:jpe?g|png|webp|gif)$/i.test(p.slice((ARTICLE_ROOT+'/'+a.category+'/'+a.id+'/images/').length))}
function validArticleEntry(a){return !!a&&articleID(a.id)&&Object.hasOwn(ARTICLE_CATEGORIES,a.category)&&a.path===articlePath(a.category,a.id)&&articlePair(a.title)&&articleKind(a.kind)&&articleText(a.created_at)}
function validateArticleIndex(x){if(x?.schema_version!==1||!Array.isArray(x.articles)||!x.articles.every(validArticleEntry)||new Set(x.articles.map(a=>a.id)).size!==x.articles.length)throw Error('Invalid article index');return x.articles}
function validReadingPractice(p){
 const str=(x,max)=>typeof x==='string'&&!!x.trim()&&x.length<=max;
 return !!p&&p.schema_version===1&&Array.isArray(p.targets)&&p.targets.length>=1&&p.targets.length<=5&&p.targets.every(x=>str(x,160))&&new Set(p.targets.map(normalizeWord)).size===p.targets.length&&Array.isArray(p.questions)&&p.questions.length===p.targets.length&&new Set(p.questions.map(q=>normalizeWord(q?.expression))).size===p.targets.length&&p.questions.every(q=>q&&str(q.expression,160)&&p.targets.some(x=>normalizeWord(x)===normalizeWord(q.expression))&&str(q.context,1200)&&Array.isArray(q.options)&&q.options.length>=2&&q.options.length<=4&&q.options.every(x=>str(x,300))&&new Set(q.options.map(normalizeWord)).size===q.options.length&&Number.isInteger(q.answer)&&q.answer>=0&&q.answer<q.options.length&&str(q.explanation,1000))
}
function validateArticle(a,entry){
 if(a?.schema_version!==1||a.id!==entry.id||a.category!==entry.category||a.kind!==entry.kind||!articlePair(a.title)||!articleText(a.created_at)||!articleText(a.source?.name)||!['en','vi'].includes(a.source.language)||(a.source.url!=null&&!safeArticleURL(a.source.url))||!Array.isArray(a.blocks)||!a.blocks.length)throw Error('Invalid article '+entry.id);
 if(a.practice!==undefined&&!validReadingPractice(a.practice))throw Error('Invalid adaptive practice '+a.id);
 const seen=new Set();
 for(const b of a.blocks){if(!articleID(b?.id)||seen.has(b.id))throw Error('Invalid article block ID');seen.add(b.id);
  if(['paragraph','heading','code'].includes(b.type)){if(!articlePair(b))throw Error('Missing English text block')}
  else if(b.type==='image'){const i=b.image;if(!i||!articlePair(i.caption)||!articleText(i.credit)||!articleText(i.rights)||(!safeArticleURL(i.url)&&!articleImagePath(a,i.path)&&!(a.local_original&&raster(i.localBlob)))||(i.path!=null&&!articleImagePath(a,i.path))||(i.source_url!=null&&!safeArticleURL(i.source_url)))throw Error('Invalid or uncredited image in '+a.id)}
  else throw Error('Unsupported article block type')
 }
 return a
}
function raster(blob){return blob instanceof Blob&&/^image\/(png|jpeg|webp|gif|avif)$/i.test(blob.type)&&blob.size>0&&blob.size<=25000000}
function pasteSource(raw,base){
 try{
  if(!raw)return null;
  const u=new URL(raw,base||undefined);
  if(u.protocol!=='https:'||u.username||u.password||u.port||!u.hostname.includes('.')||/(^|\.)(localhost|local|internal)$|^(0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(u.hostname))return null;
  return u.href
 }catch{return null}
}

export {ARTICLE_ROOT,ARTICLE_CATEGORIES,articleID,articleText,articlePair,articleKind,safeArticleURL,articlePath,articleImagePath,validArticleEntry,validateArticleIndex,validReadingPractice,validateArticle,raster,pasteSource};
