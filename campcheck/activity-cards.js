/* Original pixel tiles for the event timeline. No external image requests. */
(function(){
"use strict";
const colors={ink:"#28483d",paper:"#fff5dc",gold:"#d2ad60",green:"#32876B",blue:"#417FAF",red:"#CF694A",shade:"#A3A99C"};
const R=(x,y,w,h,c)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+(colors[c]||c)+'"/>';
const person=(x,y,c)=>R(x+2,y,4,4,"gold")+R(x+1,y+4,6,5,c)+R(x+1,y+9,2,3,"ink")+R(x+5,y+9,2,3,"ink");
const designs={
 check:()=>R(5,4,14,17,"ink")+R(7,6,10,13,"paper")+R(9,2,6,4,"gold")+R(9,10,2,2,"green")+R(11,12,2,2,"green")+R(13,8,2,4,"green")+R(9,16,6,1,"shade"),
 class:()=>R(3,3,18,10,"ink")+R(5,5,14,6,"paper")+R(7,6,7,1,"green")+R(7,8,10,1,"gold")+R(11,13,2,3,"ink")+person(1,12,"blue")+person(14,12,"green"),
 photo:()=>R(3,7,18,12,"ink")+R(7,4,10,3,"ink")+R(5,9,14,8,"blue")+R(9,9,6,7,"ink")+R(10,10,4,5,"paper")+R(17,8,2,2,"gold")+R(1,3,3,2,"gold")+R(3,1,2,3,"gold"),
 hall:()=>R(2,8,20,2,"ink")+R(4,10,16,11,"ink")+R(6,12,12,7,"paper")+R(10,12,4,9,"green")+R(7,14,2,3,"blue")+R(15,14,2,3,"blue")+R(11,1,2,6,"gold")+R(8,3,8,2,"gold")+R(3,6,18,2,"green"),
 tour:()=>R(4,3,16,18,"ink")+R(6,5,12,14,"paper")+R(8,7,8,4,"blue")+R(9,9,2,2,"green")+R(13,8,2,3,"gold")+R(8,13,8,2,"green")+R(8,16,6,1,"shade")+R(1,21,22,1,"gold"),
 food:()=>R(6,9,12,10,"ink")+R(4,9,16,4,"ink")+R(6,8,12,5,"paper")+R(8,10,8,3,"gold")+R(8,14,8,3,"red")+R(10,19,4,2,"ink")+R(2,3,1,12,"ink")+R(4,3,1,5,"ink")+R(2,7,3,2,"ink")+R(21,3,2,12,"ink")+R(9,3,1,3,"shade")+R(14,2,1,4,"shade"),
 prayer:()=>R(11,2,2,4,"gold")+R(5,4,2,2,"gold")+R(17,4,2,2,"gold")+R(8,8,3,9,"ink")+R(13,8,3,9,"ink")+R(10,5,4,13,"ink")+R(10,7,2,8,"paper")+R(13,9,2,7,"gold")+R(7,16,5,5,"green")+R(12,16,5,5,"blue")+R(8,20,8,2,"ink"),
 bus:()=>R(2,5,19,13,"ink")+R(4,7,15,9,"green")+R(5,8,3,5,"paper")+R(9,8,3,5,"paper")+R(13,8,5,5,"blue")+R(4,14,15,2,"gold")+R(5,17,4,4,"ink")+R(15,17,4,4,"ink")+R(6,18,2,2,"shade")+R(16,18,2,2,"shade")+R(20,14,2,2,"gold"),
 car:()=>R(3,11,18,7,"ink")+R(7,6,10,6,"ink")+R(9,8,3,4,"blue")+R(13,8,3,4,"blue")+R(5,13,14,3,"red")+R(5,17,4,4,"ink")+R(15,17,4,4,"ink")+R(6,18,2,2,"shade")+R(16,18,2,2,"shade"),
 discuss:()=>R(2,3,13,7,"ink")+R(4,5,9,3,"paper")+R(5,10,3,2,"ink")+R(15,5,7,6,"green")+R(17,11,3,2,"green")+person(1,12,"blue")+person(8,12,"green")+person(15,12,"red"),
 report:()=>R(5,3,14,10,"ink")+R(7,5,10,6,"paper")+R(9,8,2,2,"gold")+R(12,6,2,4,"green")+person(1,11,"green")+R(9,15,12,2,"ink")+R(11,17,8,5,"gold"),
 finish:()=>R(11,2,2,19,"ink")+R(13,3,8,9,"green")+R(15,4,2,2,"paper")+R(19,4,2,2,"paper")+R(17,6,2,2,"paper")+R(15,8,2,2,"paper")+R(19,8,2,2,"paper")+R(6,21,12,2,"gold")
};
const schedule={"08:30":"check","09:00":"class","10:30":"photo","10:40":"hall","11:00":"tour","11:20":"tour","11:40":"tour","12:00":"food","12:35":"prayer","12:40":"bus","13:30":"class","14:30":"tour","14:50":"tour","15:10":"tour","15:30":"class","16:00":"discuss","16:30":"report","17:00":"bus","17:30":"bus"};
function kind(time,description){const k=schedule[time]||"finish";return k==="bus"&&/自駕/.test(description||"")?"car":k;}
function icon(k){return '<svg viewBox="0 0 24 24" shape-rendering="crispEdges" aria-hidden="true" focusable="false">'+designs[k]().replace(/y="24"/g,'y="23"')+'</svg>';}
function make(k){const el=document.createElement("span");el.className="activity-pixel";el.dataset.activity=k;el.setAttribute("aria-hidden","true");el.innerHTML=icon(k);return el;}
function rowKind(row){const time=row.querySelector('time')?.textContent?.slice(0,5);const text=row.querySelector('.timeline-content > small')?.textContent||row.querySelector(':scope > div > small')?.textContent||'';return time?kind(time,text):'finish';}
function attach(row){const time=row.querySelector("time")?.textContent?.slice(0,5);if(!time)return;const k=rowKind(row);const existing=row.querySelector(":scope > .activity-pixel");if(existing?.dataset.activity===k)return;if(existing)existing.remove();row.prepend(make(k));}
function hero(id,active,before){const host=document.getElementById(id);if(!host)return;const k=active?rowKind(active):before?"check":"finish";const existing=host.querySelector(":scope > .activity-pixel");if(existing?.dataset.activity===k)return;if(existing)existing.remove();host.prepend(make(k));}
const teamColors={"中百合":"#B8BDE5","中興":"#24634F","朝陽":"#E5E5D6","小羊":"#195B50","逢甲":"#F2C51A","東海":"#1F232B","羅以":"#304F57","彰真":"#1765B5","水沙連":"#202C30","苗栗":"#23343B","大哥姊":"#192D49","其他／未加入":"#E9E9E3"};
function luminance(hex){const a=hex.slice(1).match(/../g).map(x=>parseInt(x,16)/255).map(v=>v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4));return .2126*a[0]+.7152*a[1]+.0722*a[2];}
function palette(team){const bg=teamColors[team]||"#315C4D",l=luminance(bg),white=1.05/(l+.05),black=(l+.05)/.05;return {bg,fg:white>=black?"#FFFFFF":"#000000",edge:l>.45?"#4A554D":bg};}
function applyTeam(){const ticket=document.getElementById("ticket"),team=document.getElementById("personTeam")?.textContent.trim();if(!ticket||!team||ticket.dataset.activityTheme===team)return;const p=palette(team);ticket.dataset.activityTheme=team;ticket.style.setProperty("--activity-team",p.bg);ticket.style.setProperty("--activity-fg",p.fg);ticket.style.setProperty("--activity-edge",p.edge);}
function render(){applyTeam();const personal=[...document.querySelectorAll("#personalTimeline .timeline-slot")];personal.forEach(attach);hero("current",personal.find(r=>r.classList.contains("active")),personal.length===0||personal.some(r=>r.classList.contains("future")));}
const style=document.createElement("style");
style.textContent=`
.activity-pixel{display:grid;place-items:center;width:36px;height:36px;background:#e8e4d6;border:1px solid #d2cbbb;box-sizing:border-box;flex:none;align-self:start}
.activity-pixel svg{width:28px;height:28px;display:block;image-rendering:pixelated}
.activity-pixel[data-activity=check]{background:#e3e9ef}
.activity-pixel[data-activity=class]{background:#e0e5f7}
.activity-pixel[data-activity=photo]{background:#f8dfbf}
.activity-pixel[data-activity=hall]{background:#dcebd5}
.activity-pixel[data-activity=tour]{background:#e2dcef}
.activity-pixel[data-activity=food]{background:#fbe0cf}
.activity-pixel[data-activity=prayer]{background:#f5e6af}
.activity-pixel[data-activity=bus],.activity-pixel[data-activity=car]{background:#cce6ec}
.activity-pixel[data-activity=discuss]{background:#f0d7e7}
.activity-pixel[data-activity=report]{background:#dce5bb}
.camp-student #personalTimeline .timeline-slot{grid-template-columns:36px 66px minmax(0,1fr);gap:8px;align-items:start}
.camp-student #personalTimeline .timeline-slot:not(.active)>.activity-pixel{filter:saturate(.55);opacity:.88}
.camp-student #personalTimeline .timeline-slot.past>.activity-pixel{filter:saturate(.18);opacity:.55}
.camp-student #personalTimeline .timeline-slot.active>.activity-pixel{border:2px solid var(--activity-fg,#fff);filter:none;opacity:1}
#current>.activity-pixel{float:right;width:46px;height:46px;margin:0 0 3px 10px;border:2px solid var(--activity-fg,#fff)}
#current>.activity-pixel svg{width:34px;height:34px}
#current::after{content:"";display:block;clear:both}
.camp-student #ticket .personal-live{background:var(--activity-team,#315c4d);color:var(--activity-fg,#fff);border:2px solid var(--activity-edge,#315c4d);border-top-width:5px}
#ticket .personal-live :is(.clock,.live-time,.now,.now strong,#next,.live-kicker,.return-now){color:var(--activity-fg,#fff)}
#ticket .personal-live #next{border-color:currentColor}
#ticket .personal-live .return-now{border-color:currentColor}
.camp-student #personalTimeline .timeline-slot.active{background:var(--activity-team,#315c4d);color:var(--activity-fg,#fff);border:2px solid var(--activity-edge,#315c4d)}
#personalTimeline .timeline-slot.active:before{background:var(--activity-team,#315c4d);border:2px solid var(--activity-edge,#315c4d)}
#personalTimeline .timeline-slot.active .timeline-current{color:var(--activity-fg,#fff);border:1px solid currentColor;display:inline-block;padding:2px 6px;margin-bottom:4px}
#personalTimeline .timeline-slot.active :is(.timeline-note,.timeline-note p,.timeline-note summary,.timeline-extra summary){color:var(--activity-fg,#fff)}
#personalTimeline .timeline-slot.active .timeline-extra .panel{background:#fffdf6!important;color:#182b26;padding:10px!important}
#personalTimeline .timeline-slot.active .timeline-extra .panel :is(p,li,summary,.muted,h2,h3){color:#182b26}
@media(max-width:420px){.camp-student #personalTimeline .timeline-slot{grid-template-columns:30px 51px minmax(0,1fr);gap:5px}.activity-pixel{width:30px;height:30px}.activity-pixel svg{width:24px;height:24px}}
`;
document.head.append(style);
let queued=false;const queue=()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;render();});};
const observer=new MutationObserver(queue);
for(const id of ["personalTimeline","current","personTeam"]){const el=document.getElementById(id);if(el)observer.observe(el,{childList:true,subtree:true,attributes:true,attributeFilter:["class","aria-current"]});}
render();
})();