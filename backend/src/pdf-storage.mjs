import {ORIGIN,validSecret,equalSecret} from './realtime-auth.mjs';
export const CAP=9_000_000_000, MAX_FILE=25_000_000, MAX_READS=20000, MAX_WRITES=5000;
const cors={'Access-Control-Allow-Origin':ORIGIN,Vary:'Origin','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const json=(data,status=200)=>Response.json(data,{status,headers:cors});
const hashPath=/^\/pdf\/([a-f0-9]{64})$/;
export async function pdfIngress(req,env){
 if(req.headers.get('Origin')!==ORIGIN)return json({error:'forbidden'},403);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{...cors,'Access-Control-Allow-Methods':'GET, PUT, DELETE, OPTIONS','Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Max-Age':'600'}});
 const secret=env.READER_EVENT_SECRET,token=/^Bearer ([A-Za-z0-9_-]{32,128})$/.exec(req.headers.get('Authorization')||'')?.[1];
 if(!validSecret(secret)||secret===env.GITHUB_WEBHOOK_SECRET||!await equalSecret(secret,token))return json({error:'unauthorized'},401);
 if(!env.READER_PDFS||!env.READING_EVENT_HUB)return json({error:'storage_not_configured'},503);
 const u=new URL(req.url);if(u.search||!(u.pathname==='/pdf/status'||hashPath.test(u.pathname)))return json({error:'invalid_request'},400);
 if(!['GET','PUT','DELETE'].includes(req.method))return json({error:'method_not_allowed'},405);
 if(req.method==='PUT'&&!hashPath.test(u.pathname)||req.method==='DELETE'&&!hashPath.test(u.pathname))return json({error:'invalid_request'},400);
 const headers=new Headers();if(req.method==='PUT')headers.set('Content-Type','application/pdf');
 const stub=env.READING_EVENT_HUB.get(env.READING_EVENT_HUB.idFromName('pdf-storage-v1'));
 return stub.fetch(new Request('https://hub.internal'+u.pathname,{method:req.method,headers,...(req.method==='PUT'?{body:req.body,duplex:'half'}:{})}));
}
async function readBounded(req){
 if(!req.body)throw Error('missing_file');const reader=req.body.getReader(),chunks=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_FILE){await reader.cancel();throw Error('file_too_large')}chunks.push(value)}}finally{reader.releaseLock()}
 const buffer=new Uint8Array(size);let offset=0;for(const chunk of chunks){buffer.set(chunk,offset);offset+=chunk.length}return buffer;
}
const sha=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
// All mutations serialize in one Durable Object. Reserve size AND operation before R2 calls.
// Failed writes retain reservations, conservatively limiting cost until retry or explicit removal.
export class PdfStorage{
 constructor(storage,bucket,{cap=CAP,reads=MAX_READS,writes=MAX_WRITES,now=()=>new Date()}={}){Object.assign(this,{storage,bucket,cap,reads,writes,now});this.queue=Promise.resolve()}
 handle(req){const work=this.queue.then(()=>this.run(req));this.queue=work.catch(()=>{});return work.catch(()=>json({error:'storage_operation_failed'},503))}
 async run(req){
  if(!this.bucket)return json({error:'storage_not_configured'},503);
  const path=new URL(req.url).pathname,month=this.now().toISOString().slice(0,7);
  const state=await this.storage.get('pdf-budget')||{bytes:0,month,reads:0,writes:0};
  if(state.month!==month){state.month=month;state.reads=0;state.writes=0}
  if(path==='/pdf/status'&&req.method==='GET')return json({...state,capacity:this.cap,maxFile:MAX_FILE,maxReads:this.reads,maxWrites:this.writes});
  const hash=hashPath.exec(path)?.[1];if(!hash)return json({error:'not_found'},404);
  const key='pdf:'+hash,object='pdf/'+hash+'.pdf',entry=await this.storage.get(key);
  if(req.method==='GET'){
   if(!entry)return json({error:'not_found'},404);
   if(state.reads>=this.reads)return json({error:'read_limit'},429);
   state.reads++;await this.storage.put('pdf-budget',state);
   const data=await this.bucket.get(object);if(!data)return json({error:'not_found'},404);
   return new Response(data.body,{headers:{...cors,'Content-Type':'application/pdf','Content-Length':String(data.size)}});
  }
  if(req.method==='DELETE'){
   if(!entry)return json({removed:false});
   if(state.writes>=this.writes)return json({error:'write_limit'},429);
   state.writes++;await this.storage.put('pdf-budget',state);await this.bucket.delete(object);
   state.bytes-=entry.size;await this.storage.transaction(async tx=>{await tx.delete(key);await tx.put('pdf-budget',state)});return json({removed:true});
  }
  if(req.method!=='PUT')return json({error:'method_not_allowed'},405);
  if(entry?.ready)return json({stored:true,duplicate:true});
  if(state.writes>=this.writes)return json({error:'write_limit'},429);
  let bytes;try{bytes=await readBounded(req)}catch(e){return json({error:e.message==='file_too_large'?'file_too_large':'invalid_file'},413)}
  if(bytes.length<5||new TextDecoder().decode(bytes.slice(0,5))!=='%PDF-'||await sha(bytes)!==hash)return json({error:'invalid_pdf_or_hash'},400);
  if(entry&&entry.size!==bytes.length)return json({error:'invalid_reservation'},409);
  if(!entry&&state.bytes+bytes.length>this.cap)return json({error:'storage_limit'},507);
  state.writes++;if(!entry)state.bytes+=bytes.length;
  await this.storage.transaction(async tx=>{await tx.put(key,{size:bytes.length,ready:false});await tx.put('pdf-budget',state)});
  await this.bucket.put(object,bytes,{httpMetadata:{contentType:'application/pdf'}});
  await this.storage.put(key,{size:bytes.length,ready:true});return json({stored:true,duplicate:false});
 }
}
