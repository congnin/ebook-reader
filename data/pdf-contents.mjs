// Resolve only internal PDF destinations, preserving the authored outline order.
export async function readPdfContents(pdf, {maxItems=5000,maxDepth=24}={}) {
 const outline=await pdf.getOutline();
 const entries=[];let count=0,limited=false;
 async function visit(items,depth=0) {
  if(!Array.isArray(items))return;
  if(depth>maxDepth){limited=true;return}
  for(const item of items){
   if(++count>maxItems){limited=true;return}
   if(!item||typeof item!=='object')continue;
   try{
    const dest=typeof item.dest==='string'?await pdf.getDestination(item.dest):item.dest;
    if(Array.isArray(dest)&&dest[0]!=null){
     const index=typeof dest[0]==='number'?dest[0]:await pdf.getPageIndex(dest[0]);
     if(Number.isInteger(index)&&index>=0&&index<pdf.numPages){
      entries.push({title:String(item.title||'Untitled section').trim().slice(0,300)||'Untitled section',page:index+1,depth});
     }
    }
   }catch{} // One malformed/unresolvable item must not hide the other chapters.
   if(item.items?.length)await visit(item.items,depth+1);
   if(count>maxItems)return;
  }
 }
 await visit(outline);
 return {entries,limited};
}
export function currentContentsIndex(entries,page){
 let best=-1;
 for(let i=0;i<entries.length;i++){
  const item=entries[i];
  if(item.page<=page&&(best===-1||item.page>=entries[best].page))best=i;
 }
 return best;
}
