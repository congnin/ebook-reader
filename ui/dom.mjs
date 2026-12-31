// Safe shared DOM text construction; no feature dependencies.
export function appendText(parent,tag,cls,value){const el=document.createElement(tag);if(cls)el.className=cls;el.textContent=value;parent.append(el);return el}
