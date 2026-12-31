// Use the same CSS served by the actual reader in isolated layout fixtures.
export async function loadReaderFixture(){
 const response=await fetch(new URL('../pdf.html',import.meta.url),{cache:'no-store'});
 if(!response.ok)throw Error('Cannot load reader layout');
 const source=new DOMParser().parseFromString(await response.text(),'text/html');
 const styles=[];
 for(const node of source.querySelectorAll('style,link[rel="stylesheet"]')){
  if(node.tagName==='STYLE'){styles.push(node.outerHTML);continue}
  const url=new URL(node.getAttribute('href'),response.url);
  if(url.origin!==new URL(response.url).origin)throw Error('Unexpected external fixture stylesheet');
  const css=await fetch(url,{cache:'no-store'});
  if(!css.ok)throw Error('Cannot load reader stylesheet');
  styles.push('<style>'+await css.text()+'</style>');
 }
 if(!styles.length)throw Error('Missing reader styles');
 return {source,css:styles.join('')};
}
