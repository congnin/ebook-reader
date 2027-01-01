// Only explicit self-ratings count. A bounded boost lets older cards catch up.
const day=86400000,offset=7*3600000;
function recent(card){
 return Array.isArray(card.recall)?card.recall.filter(x=>['again','hard','got'].includes(x)).slice(-5):[];
}
export function memory(card){
 const h=recent(card),last=h.at(-1);
 if(!last)return {label:card.reviewDay?'Reviewed':'New',boost:0};
 if(last==='again'&&h.slice(-3).filter(x=>x==='again').length>=2)return {label:'Struggling',boost:5};
 if(last==='again')return {label:'Forgot last time',boost:3};
 if(last==='hard')return {label:'Hard',boost:2};
 if(h.length>=3&&h.slice(-3).every(x=>x==='got'))return {label:'Remembered 3 in a row',boost:0};
 return {label:'Learning',boost:0};
}
export function dueQueue(cards,now){
 return cards.filter(c=>c.due<=now).map(card=>({card,rank:card.due-memory(card).boost*day}))
  .sort((a,b)=>a.rank-b.rank||a.card.due-b.card.due).map(x=>x.card);
}
export function gotDays(card){
 const prior=Number.isInteger(card.days)&&card.days>0?card.days:0;
 return Math.min(30,Math.max(3,prior*2));
}
export function rating(card,choice,now){
 if(!['again','hard','got'].includes(choice))throw Error('Invalid review rating');
 const days=choice==='again'?1:choice==='hard'?2:gotDays(card);
 const midnight=Math.floor((now+offset)/day)*day-offset;
 return {days,due:midnight+days*day,reviewDay:new Date(now+offset).toISOString().slice(0,10),recall:[...recent(card),choice].slice(-5)};
}
