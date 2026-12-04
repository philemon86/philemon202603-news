let me=null,roster=[],selected='',onsite=false,filter='team',busy=false;
const hash=new URLSearchParams(location.hash.slice(1));if(hash.get('code')){sessionStorage.setItem('campcheck_code',hash.get('code'));history.replaceState(null,'',location.pathname+location.search);}
const STAFF_ROLES={
  黃琮道:[1,'第一組帶隊'],呂昕雅:[2,'第二組帶隊'],林彤穎:[3,'第三組帶隊'],
  黃畀予:[0,'7F 介紹'],蔡基秀:[0,'7F 介紹'],
  黃政偉:[0,'10:40 1F 開場、4F／3F 介紹'],黃韻涵:[0,'4F／3F 介紹']
};
function assignStaffRole(person){
  if(person?.team!=='大哥姊')return person;
  const [am,role]=STAFF_ROLES[person.name]||[0,'依同工安排'];
  return {...person,am,pm:0,role};
}
let lastSchedule='';
function updateClock(){
  if(!me)return;
  const clock=eventClock();
  $('clock').textContent=clock.clock;
  const key=[clock.date,clock.time,me.am,me.role].join('|');
  if(key===lastSchedule)return;
  lastSchedule=key;
  const {entries,current,next,state}=scheduleStatus(me.am,clock);
  const hostFloor=me.role?.startsWith('7F')?'總會 7F':me.role?.includes('4F／3F')?'總會 4F → 3F':'';
  if(hostFloor&&!me.am){
    const hostSlot=entries.find(entry=>entry[0]==='11:00');
    hostSlot[2]='接待各組｜'+me.role;
    hostSlot[3]=hostFloor;
  }
  const note=state==='before'?'活動尚未開始':state==='finished'?'活動已結束':'伸港教會詳細時程待公告';
  $('current').replaceChildren();
  const heading=document.createElement('strong');
  heading.textContent=current?.[3]||note;
  $('current').append(heading);
  if(current)$('current').append(current[2]);
  $('next').textContent=next?'下一站 '+next[0]+'｜'+next[2]+'・'+next[3]:'';
  $('amSchedule').innerHTML=entries.map(entry=>{
    const [start,end,title,place]=entry;
    return `<div class="slot ${entry===current?'active':''}"><span>${start}${end?'–'+end:''}</span><div>${esc(title)}<br><small class="muted">${esc(place)}</small></div></div>`;
  }).join('');
}
function renderRoster(){
  const query=$('search').value.trim().toLowerCase();
  $('clearSearch').hidden=!$('search').value;
  const openGroups=new Set(Array.from($('roster').querySelectorAll('details[open]'),group=>group.dataset.key));
  const groups=new Map();
  const checkedCount=roster.filter(person=>person.checked).length;
  const percent=roster.length?Math.round(checkedCount*100/roster.length):0;
  $('total').textContent='已報到 '+checkedCount+' / '+roster.length+' 人';
  $('topCount').textContent=$('total').textContent;
  $('topCount').hidden=false;
  $('rosterProgress').value=percent;
  $('rosterPercent').textContent=percent+'%';
  $('roster').dataset.view=filter;
  for(const person of roster){
    const isStaff=person.team==='大哥姊';
    const key=filter==='team'?person.team: isStaff?'staff':String(person[filter]||0);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(person);
  }
  const orderedKeys=filter==='team'
    ? [...new Set([...Object.keys(TEAMS),...groups.keys()])]
    : [...groups.keys()].sort((a,b)=>(Number(a)||Infinity)-(Number(b)||Infinity));
  const mine=filter==='team'?me?.team:me?.team==='大哥姊'?'staff':String(me?.[filter]||0);
  $('roster').innerHTML=orderedKeys.map(key=>{
    const members=groups.get(key);
    if(!members?.length)return '';
    const visible=members.filter(person=>[person.name,person.team].join(' ').toLowerCase().includes(query));
    if(!visible.length)return '';
    const checked=members.filter(person=>person.checked).length;
    const label=filter==='team'?key:key==='staff'?'大哥姊':key==='0'?'待分配':
      '第 '+key+' 組｜'+((filter==='am'?AM_LEADERS:PM_LABELS)[key]||'');
    const byTeam=filter==='team';
    const tileColor=byTeam?color(key):'';
    const open=query||openGroups.has(filter+':'+key)||key===mine&&!$('roster').querySelector('details[data-key^="'+filter+':"]');
    const group=members[0].am;
    const groupLabel=byTeam&&key!=='大哥姊'&&group&&members.every(person=>person.am===group)
      ? '<small>上午第 '+esc(group)+' 組</small>' : '';
    const progress=Math.round(checked*100/members.length);
    const summary=byTeam
      ? '<span class="glazed-tile" aria-hidden="true"></span><span class="team-summary"><span class="team-title"><strong>'+esc(label)+'</strong>'+groupLabel+'</span>'
        +'<span class="mini-progress" aria-hidden="true"><i style="width:'+progress+'%"></i></span></span>'
      : '<strong>'+esc(label)+'</strong>';
    return '<details class="roster-tile" data-key="'+esc(filter+':'+key)+'" '+(open?'open':'')+'>'
      +'<summary style="'+tileColor+'">'+summary+'<span class="roster-count" aria-label="已報到 '+checked+' / '+members.length+' 人">'+checked+' / '+members.length+'<span class="roster-arrow" aria-hidden="true"></span></span></summary>'
      +visible.map(person=>'<div class="person"><div><strong>'+esc(person.name)+'</strong> '+(byTeam?'':chip(person.team))
        +(person.role?'<small class="muted">'+esc(person.role)+'</small>':'')
        +'</div><span class="check-pill'+(person.checked?' checked':'')+'">'+(person.checked?'✓ 已報到':'尚未報到')+'</span></div>').join('')
      +'</details>';
  }).join('')||'<p class="muted">目前沒有符合條件的夥伴</p>';
}
function show(j){$('login').hidden=true;me=assignStaffRole(j.me);roster=(j.roster||[]).map(assignStaffRole);if(me){$('check').hidden=true;$('ticket').hidden=false;$('person').textContent=me.name;$('personTeam').innerHTML=chip(me.team);$('at').textContent='報到時間 '+me.at.replace('T',' ').replace('+08:00','');$('am').textContent=me.am?'第 '+me.am+' 組｜'+AM_LEADERS[me.am]:me.role||'待同工分配';$('pm').textContent=me.pm?'第 '+me.pm+' 組｜'+PM_LABELS[me.pm]:me.role?'大哥姊':'待同工分配';$('pmPlace').textContent='伸港教會詳細時程待公告。';renderRoster();updateClock();}else{$('ticket').hidden=true;$('topCount').hidden=true;$('check').hidden=false;$('email').textContent=j.email||'';if(j.open===false)msg('目前尚未開放報到。');else msg();}}
async function status(timeout){
  try{show(await api('status',{},timeout));}
  catch(error){
    if(error.status===401){me=null;roster=[];$('topCount').hidden=true;return false;}
    throw error;
  }
  return true;
}

const inAppBrowser=/\bLine\/|FBAN|FBAV|Instagram|MicroMessenger/i.test(navigator.userAgent);
const initialStatus=status(7000).catch(()=>{});
if(inAppBrowser){
  $('loginWait').hidden=true;
  $('loginState').textContent='目前在 App 內建瀏覽器，請改用 Safari 或 Chrome 登入。';
}else{
  startGoogle(async credential=>{
    $('loginState').textContent='正在確認 Google 帳號…';
    $('loginState').hidden=false;
    $('loginWait').hidden=false;
    await initialStatus;
    token=credential;
    try{
      if(!await status())$('loginState').textContent='Google 帳號登入未完成，請再試一次。';
    }catch(error){
      $('loginState').textContent=error.message;
      $('retryLogin').hidden=false;
    }finally{
      $('loginWait').hidden=true;
      token='';
    }
  }).then(()=>{
    if($('loginState').textContent==='正在載入 Google 登入…'){
      $('loginState').hidden=true;
      $('loginWait').hidden=true;
    }
  }).catch(error=>{
    $('loginWait').hidden=true;
    $('loginState').textContent=error.name==='AbortError'?'Google 登入載入逾時，請重試。':error.message;
    $('retryLogin').hidden=false;
  });
}
$('retryLogin').onclick=()=>location.reload();
$('copyCheckin').onclick=async()=>{
  const link=new URL('/campcheck/',location.origin).href;
  try{
    await navigator.clipboard.writeText(link);
    $('copyCheckinState').textContent='已複製。請切到 Safari 或 Chrome，貼到網址列開啟。';
  }catch{
    $('copyCheckinState').textContent='請長按複製這個網址：'+link;
  }
};
$('teams').innerHTML=Object.keys(TEAMS).filter(t=>t!=='大哥姊').map(t=>`<button type="button" class="team" data-team="${esc(t)}" style="${color(t)}" aria-pressed="false">${esc(t)}</button>`).join('');$('teams').addEventListener('click',e=>{let b=e.target.closest('button');if(!b)return;if(onsite&&selected!==b.dataset.team)$('cancelOnsite').click();selected=b.dataset.team;document.querySelectorAll('.team').forEach(x=>{x.classList.toggle('selected',x===b);x.setAttribute('aria-pressed',x===b?'true':'false');});});
$('submit').onclick=async()=>{if(busy)return;busy=true;$('checkinWait').hidden=false;$('submit').disabled=true;$('submit').textContent='報到處理中，請稍候…';msg();try{let j=await api('checkin',{name:$('name').value,team:$('staffCheck').checked?'大哥姊':selected,code:sessionStorage.getItem('campcheck_code')||'',onsite,school:$('school').value,major:$('major').value});if(j.onsiteRequired&&$('staffCheck').checked){msg('大哥姊名單找不到這個姓名，請核對姓名或洽活動同工。');return;}if(j.onsiteRequired){onsite=true;$('onsite').hidden=false;$('submit').textContent='現場加入並報到';}else{show(j);sessionStorage.removeItem('campcheck_code');}}catch(e){msg(e.message);$('message').scrollIntoView({block:'center',behavior:'smooth'});}finally{busy=false;$('checkinWait').hidden=true;$('submit').disabled=false;$('submit').textContent=onsite?'現場加入並報到':'完成報到';}};
$('cancelOnsite').onclick=()=>{onsite=false;$('onsite').hidden=true;$('submit').textContent='完成報到';};$('name').addEventListener('input',()=>{if(onsite)$('cancelOnsite').click();});$('switch').onclick=$('logout').onclick=logout;$('refresh').onclick=()=>status().catch(e=>msg(e.message));$('search').oninput=renderRoster;
$('clearSearch').onclick=()=>{
  $('search').value='';
  $('search').focus();
  renderRoster();
};
$('tabs').onclick=e=>{let b=e.target.closest('button');if(!b)return;filter=b.dataset.filter;document.querySelectorAll('#tabs button').forEach(x=>{x.classList.toggle('active',x===b);x.setAttribute('aria-pressed',x===b?'true':'false');});renderRoster();};setInterval(updateClock,1000);setInterval(()=>{if(me&&!document.hidden)status().catch(e=>msg(e.message));},30000);

$('staffCheck').onchange=()=>{
  $('teams').hidden=$('staffCheck').checked;
  if(onsite)$('cancelOnsite').click();
};
