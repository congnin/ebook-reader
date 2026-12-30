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
export function publication(a,addedAt=0){
 const published=dateValue(a?.source?.published_at),created=dateValue(a?.created_at);
 // Recover the actual save time for legacy date-only originals, but never
 // substitute a download date for a known publication date.
 const added=Number.isFinite(addedAt)&&addedAt>0?addedAt:null;
 const saved=created===null?added:typeof a?.created_at==="string"&&a.created_at.trim().length===10&&added!==null&&day(added)===day(created)?added:created;
 return {time:published??saved??0,known:published!==null||saved!==null,published:published!==null};
}
export function comparePublication(a,b,addedA=0,addedB=0){
 return publication(b,addedB).time-publication(a,addedA).time||
 (dateValue(b?.created_at)??0)-(dateValue(a?.created_at)??0)||
 addedB-addedA||String(a?.id??"").localeCompare(String(b?.id??""));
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
const motifs={
 rocket:{bg:"#142d50",accent:"#b7dcff",art:'<path d="M60 12c-17 15-20 33-14 45h28c6-12 3-30-14-45ZM46 48 33 62l13-5m28-9 13 14-13-5M54 62l6 12 6-12"/><circle cx="60" cy="33" r="7"/><path d="M17 17h10m-5-5v10M91 23h10m-5-5v10"/>'},
 port:{bg:"#175768",accent:"#b8e6e9",art:'<path d="M10 63h100L99 73H22ZM19 58V17h45l13 16M64 17v40M44 21v28m-7 0h14"/><rect x="70" y="42" width="29" height="17" rx="2"/><path d="M77 46v9m8-9v9m7-9v9M22 39h13v20"/>'},
 trade:{bg:"#14564c",accent:"#c8f2cc",art:'<rect x="20" y="34" width="33" height="24" rx="3"/><rect x="67" y="34" width="33" height="24" rx="3"/><path d="M29 40v12m8-12v12m8-12v12m31-12v12m8-12v12m8-12v12M32 23h53l-7-7m7 7-7 7M88 68H35l7-7m-7 7 7 7"/>'},
 shopping:{bg:"#8b5638",accent:"#ffdfac",art:'<path d="M29 31h38l5 38H24l5-38Zm9 0v-8a10 10 0 0 1 20 0v8M72 36h28l-4 33H77"/><path d="M80 36v-7a6 6 0 0 1 12 0v7"/>'},
 robot:{bg:"#253d65",accent:"#96d6f3",art:'<rect x="30" y="25" width="60" height="39" rx="10"/><path d="M60 25V15m-24 25H23v13h7m54-13h13v13h-7M50 54h20"/><circle cx="46" cy="42" r="4"/><circle cx="74" cy="42" r="4"/><circle cx="60" cy="12" r="3"/>'},
 security:{bg:"#283b57",accent:"#9fe1c3",art:'<path d="M60 13 88 24v21c0 14-14 24-28 30-14-6-28-16-28-30V24Z"/><rect x="48" y="39" width="24" height="19" rx="3"/><path d="M53 39v-5a7 7 0 0 1 14 0v5M60 47v5"/>'},
 mountain:{bg:"#24576d",accent:"#d6f2f5",art:'<path d="M12 68 47 17 72 53 85 36 108 68ZM35 34l12-17 13 19-8-4-6 5-5-5Z"/><path d="M88 14v16m-8-8h16m-14-6 12 12m0-12L82 28"/>'},
 genome:{bg:"#4b3470",accent:"#dec9ff",art:'<path d="M40 12c43 18 43 43 0 60M80 12c-43 18-43 43 0 60M45 19h30M49 28h22M50 55h20M45 64h30"/>'},
 travel:{bg:"#24665d",accent:"#f0e4aa",art:'<path d="M13 67h94M56 61V24m0 2c-13-16-31-4-36 9 13-6 24-6 36-9m0 0c13-16 31-4 36 9-13-6-24-6-36-9M27 67l15-12h26l15 12"/><circle cx="96" cy="17" r="7"/>'},
 game:{bg:"#4b3670",accent:"#ded0fc",art:'<path d="M34 29h52c12 0 20 28 12 33-6 4-14-6-21-10H43c-7 4-15 14-21 10-8-5 0-33 12-33Z"/><path d="M36 40v13m-7-7h14"/><circle cx="78" cy="40" r="3"/><circle cx="89" cy="48" r="3"/>'},
 business:{bg:"#28614d",accent:"#d5f3d1",art:'<rect x="23" y="30" width="74" height="40" rx="6"/><path d="M45 30V21h30v9M23 46h74M53 44h14v7H53z"/>'},
 learning:{bg:"#40568b",accent:"#d6e7ff",art:'<path d="M19 25q22-8 41 6 19-14 41-6v39q-22-8-41 6-19-14-41-6ZM60 31v39M30 35l20 6m-20 4 20 6m20-10 20-6m-20 16 20-6"/>'},
 aircraft:{bg:"#30485e",accent:"#cfedff",art:'<path d="m60 10 6 23 31 18v9l-31-8-2 14 12 7H44l12-7-2-14-31 8v-9l31-18Z"/>'},
 audio:{bg:"#54384f",accent:"#ffc6dc",art:'<rect x="49" y="13" width="22" height="37" rx="11"/><path d="M41 38v5a19 19 0 0 0 38 0v-5M60 62v12m-13 0h26M23 28v23m-9-17v11m83-17v23m9-17v11"/>'},
 finance:{bg:"#285a50",accent:"#c7f2bb",art:'<circle cx="60" cy="43" r="29"/><path d="M69 31c-12-8-25 3-14 10l10 4c13 7 0 18-14 10M60 22v42"/>'}
};
export function categoryArt(category,style){
 const c=Object.hasOwn(motifs,style)?motifs[style]:Object.hasOwn(icons,category)?icons[category]:icons.other;
 const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 84"><rect width="120" height="84" rx="8" fill="'+c.bg+'"/><g fill="none" stroke="'+c.accent+'" color="'+c.accent+'" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">'+c.art+'</g></svg>';
 return "data:image/svg+xml,"+encodeURIComponent(svg);
}
