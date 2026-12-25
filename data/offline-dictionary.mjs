// Import a user-supplied, licensed EN→VI JSON mapping. No network lookup.
export const DICTIONARY_KEY='reader-offline-dictionary-v1';
const normalize=s=>String(s||'').normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');
export function parseDictionary(text){
 if(typeof text!=='string'||text.length>500000)throw Error('Dictionary must be a JSON file under 500 KB.');
 const data=JSON.parse(text);if(!data||Array.isArray(data)||typeof data!=='object')throw Error('Expected a JSON object: English expression → Vietnamese meaning.');
 const out=Object.create(null);
 for(const [raw,value] of Object.entries(data)){
  const key=normalize(raw);if(!key||key.length>160||typeof value!=='string'||!value.trim()||value.length>1000||Object.hasOwn(out,key))throw Error('Invalid or duplicate dictionary entry.');
  out[key]=value.trim()
 }
 if(!Object.keys(out).length)throw Error('Dictionary contains no entries.');return out
}
export function dictionaryMeaning(data,phrase){const key=normalize(phrase);return Object.hasOwn(data||{},key)?data[key]:''}
