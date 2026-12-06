let stats, lastRender='';
const card=(name,value,extra='')=>`<div class="stat"><span>${esc(name)}</span><strong>${esc(value)}</strong>${extra}</div>`;
function render(){
  const clock=eventClock();
  $('clock').textContent=clock.clock;
  if(!stats)return;
  const key=clock.date+' '+clock.time+' '+stats.serverNow;
  if(lastRender===key)return;
  lastRender=key;
  const staff=stats.staff||stats.teams.find(t=>t.team==='大哥姊')||{checked:0,total:0};
  $('stats').innerHTML=[['學生已到／原報名',stats.original-stats.missing+'／'+stats.original],['學生未到',stats.missing],
    ['學生現場新增',stats.onsite-(stats.staff?0:staff.total)],['大哥姊已到／名單',staff.checked+'／'+staff.total]]
    .map(([name,value])=>card(name,value)).join('');
  $('teams').innerHTML=stats.teams.filter(t=>t.team!=='大哥姊').map(t=>card(t.team,t.checked+'／'+t.total,'<span class="glazed-tile" aria-hidden="true" style="'+color(t.team)+'"></span>')).join('');
  $('morning').innerHTML=stats.am.filter(g=>g.group).map(g=>{
    const {current,next}=scheduleStatus(g.group,clock);
    const label='第 '+g.group+' 組｜'+AM_LEADERS[g.group];
    const details=(current?'現在 '+current[3]+'｜'+current[2]:'')+(next?'　下一站 '+next[0]+' '+next[3]:'');
    return card(label,g.checked+'／'+g.total,`<small>${esc(details)}</small>`);
  }).join('');
  const pmPlaces=['','1F展區','1F泡茶區','2F會堂','2F副堂','2F展區','3F展區'];
  const hallLead='張敏柔｜下午大堂（2F會堂）';
  const pmLeaders=['','呂昕雅','黃琮道','洪上峰、林腓力','林非比','林玉瓊、林琦玉、林琦偉','黃畀予'];
  const pmGroups=stats.pm.filter(g=>Number(g.group)>=1&&Number(g.group)<=6);
  const tourCards=[1,2,3].map(n=>{
    const members=pmGroups.filter(g=>Math.ceil(Number(g.group)/2)===n);
    const checked=members.reduce((sum,g)=>sum+Number(g.checked||0),0),total=members.reduce((sum,g)=>sum+Number(g.total||0),0);
    const route=[[1,2,3],[2,3,1],[3,1,2]][n-1].map(x=>x+'F').join(' → ');
    return card('參展第 '+n+' 大組（'+(n*2-1)+'＋'+(n*2)+'）',checked+'／'+total,'<small>14:00–15:00｜'+esc(route)+'</small>');
  }).join('');
  const discussionCards=stats.pm.filter(g=>Number(g.group)>=0&&Number(g.group)<=6).sort((a,b)=>(Number(a.group)||7)-(Number(b.group)||7))
    .map(g=>{const n=Number(g.group);return card(n?'科系第 '+n+' 組｜'+PM_LABELS[n]:'待分配',g.checked+'／'+g.total,n?'<small>15:30–16:00｜'+esc(pmPlaces[n])+'<br>帶領：'+esc(pmLeaders[n])+'</small>':'');}).join('');
  $('afternoon').innerHTML=tourCards+discussionCards+'<p class="muted" style="grid-column:1/-1">'+esc(hallLead)+'</p>';
}
async function refresh(){
  try{
    stats=await api('publicStats');
    $('updated').textContent='更新於 '+eventClock().clock+'，每 30 秒更新';
    msg(); render();
  }catch(error){
    if(!stats)$('updated').textContent='暫時無法載入，系統會自動重試。';
    msg(error.message);
  }finally{
    $('dashboardWait').hidden=true;
  }
}
refresh();
setInterval(refresh,30000);
setInterval(render,1000);
