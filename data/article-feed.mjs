// News presentation only; never changes reading data or source metadata.
const ZONE="Asia/Ho_Chi_Minh";
const dayFmt=new Intl.DateTimeFormat("en-CA",{timeZone:ZONE,year:"numeric",month:"2-digit",day:"2-digit"});
const labelFmt=new Intl.DateTimeFormat("en-GB",{timeZone:ZONE,day:"numeric",month:"short",year:"numeric"});
function day(ms){const p=Object.fromEntries(dayFmt.formatToParts(ms).map(x=>[x.type,x.value]));return p.year+"-"+p.month+"-"+p.day}
function dateValue(v){
 if(typeof v!=="string"||!v.trim())return null;
 // Date-only values are interpreted as Vietnam calendar dates, not UTC instants.
 const s=v.trim();
 if(!/^\d{4}-\d{2}-\d{2}(?:$|T)/.test(s))return null;
 const ms=Date.parse(s.length===10?s+"T00:00:00+07:00":s);
 if(!Number.isFinite(ms))return null;
 if(s.length===10&&day(ms)!==s)return null;
 return ms;
}
export function publication(a){
 const published=dateValue(a?.source?.published_at),created=dateValue(a?.created_at);
 return {time:published??created??0,known:published!==null||created!==null,published:published!==null};
}
export function comparePublication(a,b){
 return publication(b).time-publication(a).time||String(a?.id??"").localeCompare(String(b?.id??""));
}
export function dateGroup(a,now=Date.now()){
 const p=publication(a);if(!p.known)return "Date unavailable";
 const d=day(p.time);
 return d===day(now)?"Today · "+labelFmt.format(p.time):d===day(now-86400000)?"Yesterday · "+labelFmt.format(p.time):labelFmt.format(p.time);
}
export function dateLabel(a){
 const p=publication(a);return p.known?(p.published?"":"Added ")+labelFmt.format(p.time):"Date unavailable";
}
export function excerpt(text,max=150){
 if(typeof text!=="string")return "";
 const s=text.replace(/\s+/g," ").trim();if(s.length<=max)return s;
 const cut=s.slice(0,max),stop=cut.lastIndexOf(" ");
 return (stop>max*.65?cut.slice(0,stop):cut).trimEnd()+"…";
}
export function preview(a){
 const para=a?.blocks?.find(b=>b.type==="paragraph"&&b.role!=="provenance"&&typeof b.en==="string"&&b.en.trim());
 return excerpt(a?.summary?.en?.trim?.()||para?.en||"",170);
}
export function safeThumbnailURL(value){
 try{const u=new URL(value);return u.protocol==="https:"&&!u.username&&!u.password?u.href:null}catch{return null}
}
export function thumbnail(a){
 const valid=i=>i&&typeof i.credit==="string"&&i.credit.trim()&&typeof i.rights==="string"&&i.rights.trim()&&safeThumbnailURL(i.url);
 const i=valid(a?.thumbnail)?a.thumbnail:a?.blocks?.find(b=>b.type==="image"&&valid(b.image))?.image;
 return i?{url:safeThumbnailURL(i.url),credit:i.credit}:null;
}
// Local original vector artwork for categories, not documentary/event photos.
const icons={
 technology:{bg:"#17365a",accent:"#8bd8ef",art:'<rect x="27" y="21" width="66" height="40" rx="5"/><path d="M18 70h84M47 61l-4 9m30-9 4 9M51 34l-9 8 9 8m18-16 9 8-9 8"/>'},
 economics:{bg:"#175a4e",accent:"#a6e8b7",art:'<path d="M24 18v54h79M35 62V48h13v14M56 62V37h13v25M77 62V24h13v38M32 38l24-17 14 5 23-14"/>'},
 science:{bg:"#43356b",accent:"#d5bdfc",art:'<ellipse cx="60" cy="43" rx="38" ry="17" transform="rotate(45 60 43)"/><ellipse cx="60" cy="43" rx="38" ry="17" transform="rotate(-45 60 43)"/><circle cx="60" cy="43" r="5" fill="currentColor"/>'},
 "world-news":{bg:"#264f74",accent:"#b7d9ff",art:'<circle cx="60" cy="44" r="29"/><ellipse cx="60" cy="44" rx="13" ry="29"/><path d="M31 44h58M36 28h48M36 60h48"/>'},
 lifestyle:{bg:"#805137",accent:"#ffe1ac",art:'<path d="M60 67C28 47 22 21 44 20c9 0 13 6 16 12 3-6 7-12 16-12 22 1 16 27-16 47Z"/>'},
 other:{bg:"#475569",accent:"#dbeafe",art:'<path d="M25 25q21-6 35 8 14-14 35-8v38q-21-6-35 8-14-14-35-8zM60 33v38M34 36l17 5m-17 5 17 5m18-10 17-5m-17 15 17-5"/>'}
};
export function categoryArt(category){
 const c=icons[category]||icons.other;
 const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 84"><rect width="120" height="84" rx="8" fill="'+c.bg+'"/><g fill="none" stroke="'+c.accent+'" color="'+c.accent+'" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">'+c.art+'</g></svg>';
 return "data:image/svg+xml,"+encodeURIComponent(svg);
}
