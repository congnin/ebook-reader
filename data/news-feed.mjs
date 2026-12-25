// Direct browser-compatible feed only; no proxy or paywall bypass.
export function parseNewsFeed(xml,base,parse=(text)=>new DOMParser().parseFromString(text,'application/xml')){
 if(typeof xml!=='string'||xml.length>1000000)throw Error('Feed too large.');
 const doc=parse(xml);if(doc.querySelector('parsererror')||!['rss','feed','rdf'].includes(doc.documentElement.localName.toLowerCase()))throw Error('Use a public RSS or Atom feed URL.');
 const items=[],seen=new Set();
 for(const entry of doc.querySelectorAll('item,entry')){
  const title=entry.querySelector('title')?.textContent.trim();const links=[...entry.querySelectorAll('link')];const link=links.find(x=>x.getAttribute('rel')==='alternate')||links.find(x=>!x.getAttribute('rel'));let u;
  try{u=new URL(link?.getAttribute('href')||link?.textContent.trim(),base);if(u.protocol!=='https:'||u.username||u.password)continue;u.hash=''}catch{continue}
  if(!title||seen.has(u.href))continue;seen.add(u.href);
  const date=Date.parse(entry.querySelector('pubDate,published,updated,date')?.textContent||'');items.push({title:title.slice(0,500),url:u.href,date:Number.isFinite(date)?date:0});if(items.length>=100)break
 }
 return items.sort((a,b)=>b.date-a.date).slice(0,30)
}
