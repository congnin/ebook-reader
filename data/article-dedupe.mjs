// A request is a user intent, not just its randomly generated ID.
export function canonicalArticleURL(raw){
 try{
  const u=new URL(raw);
  if(u.protocol!=='https:'||u.username||u.password)return null;
  if(['m.gamek.vn','www.gamek.vn'].includes(u.hostname))u.hostname='gamek.vn';
  u.hash='';
  for(const k of [...u.searchParams.keys()])if(/^utm_/i.test(k)||['fbclid','gclid','dclid','msclkid'].includes(k.toLowerCase()))u.searchParams.delete(k);
  u.searchParams.sort();
  if(u.pathname!=='/')u.pathname=u.pathname.replace(/\/+$/,'')||'/';
  return u.href
 }catch{return null}
}
export function articleRequestKey(r){
 if(!r||r.reading_style==='adaptive')return null;
 if(['homepage','url'].includes(r.mode)){const url=canonicalArticleURL(r.url);return url?JSON.stringify([r.mode,url]):null}
 if(r.mode==='text'||r.mode==='topic'){
  const raw=r.mode==='text'?r.text:r.topic;
  if(typeof raw!=='string'||!raw.trim())return null;
  const value=raw.trim().replace(/\r\n/g,'\n');
  return JSON.stringify([r.mode,r.mode==='topic'?value.replace(/\s+/g,' ').toLowerCase():value])
 }
 return null
}
export function findDuplicateArticleRequest(payload,issues,parse,state){
 const key=articleRequestKey(payload);if(!key)return null;
 for(const issue of issues){
  if(issue.pull_request||!issue.title?.startsWith('[Article Tutor]'))continue;
  const r=parse(issue);if(!r||r.id===payload.id||articleRequestKey(r)!==key)continue;
  const status=state(issue);
  if(issue.state==='open'&&!['completed','completed_with_fallback','cancelled'].includes(status))return issue;
  // A completed individual URL is already in the library; a homepage may produce a new batch.
  if(payload.mode==='url'&&issue.state==='closed'&&['completed','completed_with_fallback'].includes(status))return issue
 }
 return null
}
