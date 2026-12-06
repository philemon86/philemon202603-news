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
const PM_PLACES=['','1F展區','1F泡茶區','2F會堂','2F副堂','2F展區','3F展區'];
const PM_LEADERS=['','呂昕雅','黃琮道','洪上峰、林腓力','林非比','林玉瓊、林琦玉、林琦偉','黃畀予'];
const PM_ROUTES={1:[1,2,3],2:[2,3,1],3:[3,1,2]};
const pmNumber=p=>Number.isInteger(Number(p))&&Number(p)>=1&&Number(p)<=6?Number(p):0;
const pmTour=p=>pmNumber(p)?Math.ceil(pmNumber(p)/2):0;
function renderPmIdentity(){
 const p=pmNumber(me.pm),staff=me.team==='大哥姊',myStaffGroup=PM_LEADERS.findIndex((names,i)=>i>0&&names.split('、').includes(me.name));
 const g=staff?myStaffGroup:p;
 if(staff&&me.name==='張敏柔'){
  $('pm').textContent='下午｜大堂負責同工';
  $('pmPlace').textContent='伸港教會 2F會堂';
  $('pmTour').textContent='大堂課程及會堂活動支援，不帶領科系小組。';
  return;
 }
 if(g>0){
  if(!staff)sessionStorage.removeItem('campcheck_pending_pm');
  $('pm').textContent=(staff?'帶領科系第 ':'科系第 ')+g+' 組｜'+PM_LABELS[g];
  $('pmPlace').textContent='16:00–16:30｜'+PM_PLACES[g]+'｜帶領：'+PM_LEADERS[g];
  if($('pmTour'))$('pmTour').textContent=(staff?'14:30–15:30｜隨隊參展第 ':'14:30–15:30｜參展第 ')+pmTour(g)+' 大組（科系 '+(pmTour(g)*2-1)+'＋'+(pmTour(g)*2)+' 組）';
 }else{
  $('pm').textContent=staff?'大哥姊｜依同工安排':'科系小組待分配';
  $('pmPlace').textContent=staff?'下午請依完整帶領班表行動。':'請洽現場同工確認科系分組。';
  if($('pmTour')){const wanted=staff?0:Number(sessionStorage.getItem('campcheck_pending_pm')||0);$('pmTour').textContent=wanted>=1&&wanted<=6?'你自選第 '+wanted+' 組｜正式分組待確認':'';}
 }
}
let lastSchedule='';
function afternoonEntries(person){
 const p=pmNumber(person.pm),staff=person.team==='大哥姊',sg=staff?PM_LEADERS.findIndex((names,i)=>i>0&&names.split('、').includes(person.name)):p,t=pmTour(sg);
 const rows=(window.campEventSlots||[]).filter(s=>s[0]>='13:30').map(s=>s.slice());
 if(!rows.length)return [];
 const tourTimes=['14:30','14:50','15:10'];
 for(const row of rows){
   const i=tourTimes.indexOf(row[0]);
   if(i>=0&&t){const floor=PM_ROUTES[t][i];row[2]=(staff?'隨隊參展第 ':'參展第 ')+t+' 大組｜第 '+(i+1)+' 輪看展';row[3]='伸港 '+floor+'F'+(floor===3?' 展區':' 展區・語音導覽')+'｜聽敲鐘換樓層';}
   if(i>=0&&staff&&!t){if(person.name==='張敏柔'){row[2]='大堂負責｜會堂支援';row[3]='伸港 2F會堂';}else{row[2]='現場支援｜依同工安排';row[3]='伸港教會（依現場分工）';}}
   if(staff&&person.name==='張敏柔'&&['15:30','16:00','16:30'].includes(row[0])){row[2]=row[0]==='16:00'?'大堂負責｜會堂支援':'大堂負責｜'+row[2].replace('下半場｜','');row[3]='伸港 2F會堂';}
   if(row[0]==='16:00'&&sg>0){row[2]=(staff?'帶領':'討論')+'科系第 '+sg+' 組｜'+PM_LABELS[sg];row[3]=PM_PLACES[sg]+'｜'+PM_LEADERS[sg];}
 }
 return rows;
}
function compactPersonalEntry(entry){
 const [start,end,original,raw]=entry;
 const titles={'08:30':'報到','09:00':'專題講座','10:30':'全體大合照','10:40':'開場簡介','11:00':'第一輪導覽','11:20':'第二輪導覽','11:40':'第三輪導覽','12:00':'午餐','12:35':'集合禱告','12:40':'搭車前往伸港','13:30':'一樓大堂課程','14:30':'第一輪看展','14:50':'第二輪看展','15:10':'第三輪看展','15:30':'簡報課程','16:00':'科系分組討論','16:30':'報告、總結與禱告','17:00':'集合、準備上車','17:30':'返回總會'};
 let title=titles[start]||original,place=raw.split('｜')[0].replace(/・語音導覽$/,'').trim(),note='';
 if(start==='09:00')note=original.split('｜')[1]+'｜'+(raw.split('｜')[1]||'');
 if(start==='10:40')note=original.split('｜')[1]||'';
 if(start>='11:00'&&start<'12:00'){
   if(original.startsWith('接待'))title='接待各組';
   if(place.includes('4F'))note='4F導覽，3F自行拍照';
   if(original.includes('｜'))note+=(note?'；':'')+original.split('｜').slice(1).join('｜');
 }
 if(start==='12:00')note='12:35前用餐完畢；2F兩個印章移至B1';
 if(start==='12:40'){const parts=raw.split('｜');if(parts[1])title=parts[1]+' → 伸港';place=parts[0];}
 if(start==='13:30'){place='伸港 1F 大堂';note='下午行程順延30分鐘；先前禱告、合照與共同導覽依現場安排。';}
 if(start>='14:30'&&start<'15:30'){note='聽敲鐘換樓層'+(raw.includes('語音導覽')?'；使用語音導覽':'')+'；看展後歸還導覽機至2F服務台';}
 if(start==='16:00'){const p=original.match(/科系第\s*([1-6])\s*組/);if(p)title='科系第'+p[1]+'組｜分組討論';note=original+(raw.includes('｜')?'｜帶領：'+raw.split('｜')[1]:'');}
 if(original.startsWith('隨隊參展第 ')){title=original;}
 if(original.startsWith('大堂負責｜')||original.startsWith('現場支援｜')){title=original;note='';}
 if(start==='17:00'||start==='17:30'){const parts=raw.split('｜');place=start==='17:00'?'伸港教會｜集合上車':'返回總會途中';title=parts[1]||title;if(start==='17:30')note='17:30出發，預計18:30抵達臺灣總會。';}
 return {title,place,note};
}
function updateClock(){
 if(!me)return;
 const clock=eventClock();
 $('clock').textContent=clock.clock;
 const key=[clock.date,clock.time,me.team,me.am,me.pm,me.role,me.name].join('|');
 if(key===lastSchedule)return;
 lastSchedule=key;
 const entries=schedule(me.am).map(s=>s.slice());
 const hostFloor=me.role?.startsWith('7F')?'總會 7F':me.role?.includes('4F／3F')?'總會 4F + 3F':'';
 if(hostFloor&&!me.am){
   const hostSlot=entries.find(entry=>entry[0]==='11:00');
   if(hostSlot){hostSlot[2]='接待各組｜'+me.role;hostSlot[3]=hostFloor;}
 }
 const travel=entries.find(e=>e[0]==='12:40');if(travel){travel[1]='13:30';if(me.team!=='大哥姊')travel[3]='總會 1F正門｜'+(me.team==='彰真'?'彰真自駕車':['苗栗','羅以'].includes(me.team)?'苗栗、羅以自駕':['逢甲','中百合'].includes(me.team)?'第一車 KAA-2697':['中興','朝陽','東海','小羊'].includes(me.team)?'第二車 KAA-2537':'請洽同工確認車輛');}
 const pm=afternoonEntries(me);
 const returnVehicle=me.team==='大哥姊'?'依同工安排':['逢甲','中百合'].includes(me.team)?'第一車 KAA-2697':['中興','朝陽','東海','小羊'].includes(me.team)?'第二車 KAA-2537':['彰真','苗栗','羅以'].includes(me.team)?'自行開車':'請洽同工確認車輛';
 for(const row of pm){if(row[0]==='17:00'||row[0]==='17:30')row[3]='伸港教會｜'+returnVehicle+(row[0]==='17:30'?'・返回總會':'・準備上車');}
 const all=entries.concat(pm);
 const before=clock.date<'2026-12-06'||clock.date==='2026-12-06'&&clock.time<all[0][0];
 const finished=clock.date>'2026-12-06'||clock.date==='2026-12-06'&&clock.time>='18:30';
 const idx=before||finished?-1:all.findIndex(e=>e[0]<=clock.time&&clock.time<e[1]);
 const current=all[idx],next=before?all[0]:idx>=0?all[idx+1]:null;
 if($('personalSlotTime'))$('personalSlotTime').textContent=(current?current[0]+'–'+current[1]:before?'12/6 08:30 開始':'')+(current&&current[0]<'12:00'&&me.am?'｜上午第 '+me.am+' 組':'');
 $('current').replaceChildren();
 const short=current?compactPersonalEntry(current):null,nextShort=next?compactPersonalEntry(next):null;
 const heading=document.createElement('strong');heading.textContent=short?.place||(before?'活動尚未開始':finished?'活動已結束':'請依現場同工指引');$('current').append(heading);if(short)$('current').append(short.title);
 $('next').textContent=nextShort?'下一站 '+next[0]+'｜'+nextShort.place+'・'+nextShort.title:'';
 const stateKey=[me.name,me.team,me.am,me.pm,current?.[0],before,finished].join('|');
 if(window.campTimelineKey!==stateKey){
  window.campTimelineKey=stateKey;
  const park=$('timelineExtras');
  const bus=$('studentTransport'),discussion=$('pmDiscussion');
  const oldDiscussionOpen=$('timelineDiscussionDetail')?.open;
  if(park){if(bus)park.append(bus);if(discussion)park.append(discussion);}
  const render=rows=>rows.map(entry=>{
   const [start,end,title,place]=entry,active=entry===current,past=finished||(!before&&clock.time>=end);
   const group=start==='12:40'?'bus':start==='17:30'?'return':start==='16:00'?'discussion':'';
   const detail=group==='bus'?'<div class="timeline-extra" id="timelineBusDetail"><div id="timelineBusMount"></div></div>':group==='return'?'<div class="timeline-extra" id="timelineReturnDetail"><section class="panel transport-block" id="returnTransport"><h2>17:30｜返程乘車分配</h2><p>沿用中午搭乘車輛，請依現場同工指引上車。</p><div class="transport-list" id="returnTransportList"></div></section></div>':group==='discussion'?'<details class="timeline-extra" id="timelineDiscussionDetail" '+(oldDiscussionOpen?'open':'')+'><summary>查看本組討論題目</summary><div id="timelineDiscussionMount"></div></details>':'';
   const compact=compactPersonalEntry(entry);
   const notes=compact.note&&group!=='discussion'?'<details class="timeline-note"><summary>活動說明</summary><p>'+esc(compact.note)+'</p></details>':'';
   return '<article id="timeline-'+start.replace(':','')+'" class="slot timeline-slot '+(active?'active':past?'past':'future')+'" '+(active?'aria-current="step"':'')+'><time><b>'+esc(start)+'</b>'+(end?'<small>'+esc(end)+'</small>':'')+'</time><div class="timeline-content">'+(active?'<span class="timeline-current">現在</span>':'')+'<strong>'+esc(compact.place)+'</strong><small>'+esc(compact.title)+'</small>'+notes+((group==='bus'||group==='return')?'':detail)+'</div>'+((group==='bus'||group==='return')?detail:'')+'</article>';
  }).join('');
  $('amSchedule').innerHTML=render(entries);
  if($('pmSchedule'))$('pmSchedule').innerHTML=render(pm);
  if(bus&&$('timelineBusMount'))$('timelineBusMount').append(bus);
  if(window.campRenderReturnTransport)window.campRenderReturnTransport(me);
  if(discussion&&$('timelineDiscussionMount'))$('timelineDiscussionMount').append(discussion);
 }

}
const DISCUSSION_PHASES=[["第一階段｜我與聖靈的工作","16:00–16:05・5分鐘","從「我會什麼？」轉向「神可以使用我什麼？」",["身為基督徒，我與一般只追求專業成就的大學生有什麼不同？","在我的學習過程中，有沒有發現神賜給我的恩賜或感動？","如果聖靈要使用我的專業祝福別人，我認為會是什麼方式？"]],["第二階段｜神如何使用我的專業？","16:05–16:13・8分鐘","從「我要去哪裡服事？」轉向「我能帶著什麼專業去服事？」",["我的專業可以解決哪些社會、校園或弱勢群體的問題？","有哪些現有教會、團契或宣教事工，可以運用我的專業？","我能否不只是參加活動，而是用專業改善事工？"]],["第三階段｜使命與傳揚到地極","16:13–16:23・10分鐘","從「我在教會做什麼？」擴展到「神要透過我祝福哪些人？」",["我們的專業可以服事哪些尚未被關注的人群？","如何透過國際交流、跨文化服務或數位平台傳遞基督的愛？","如果神要我們這一組在未來一年開始一項事工，我們最想做什麼？"]]];
const DISCUSSION_TOPICS=[null,["用管理、資源與經營能力，使事工持續發展。",["宣教事工資源媒合平台","宣教機構募款與行銷","小型教會財務管理協助","結合公益、就業培力的社會企業"],"如果一個宣教機構有很明確的目標，卻缺乏管理和資源，我們可以怎麼幫助它？"],["用科技與工程改善生活，成為祝福人的器皿。",["教會影音、直播及網路設備支援","弱勢族群數位工具教學","宣教科技平台與數位教材","偏鄉教會設備改善"],"如果一個偏鄉教會因為缺乏設備與技術而限制福音傳播，我們能做什麼？"],["管理神所創造的世界，實踐受託的責任。",["教會環境教育及淨灘活動","綠色教會與節能計畫","偏鄉永續農業關懷","受造關懷與環境宣教營"],"如果照顧環境也是愛神、愛人的實踐，我們可以在校園或教會做出什麼改變？"],["透過醫治、關懷與生命尊嚴，彰顯基督的愛。",["社區健康教育","長者生命陪伴","偏鄉醫療關懷","全人健康與心靈關懷"],"我們能不能讓一個人在接受照顧時，不只感受到身體被照顧，也感受到被尊重、被接納與被愛？"],["用教育與陪伴，建立生命、傳遞盼望。",["兒童課業輔導與生命陪伴","偏鄉教育及營隊服務","青少年信仰與生涯陪伴","新住民家庭關懷"],"如果我們可以陪伴一個孩子或被照護者三年，而不只是辦一次營隊或福茶，我們可以如何改變他的生命？"],["用創意、故事與媒體，讓福音被看見、被聽見。",["福音短影音與生命見證","宣教故事紀錄片","多語言福音圖文與動畫","校園福音藝術創作展"],"如果一個從未進過教會的人，只透過一支影片、一張圖或一個故事認識耶穌，我們可以創作什麼？"]];
let discussionKey='';
function renderDiscussion(){
 if(!me)return;
 const staff=me.team==='大哥姊',group=pmNumber(me.pm);
 const key=[me.name,me.team,group].join('|');
 let host=$('pmDiscussion');
 if(!host){host=document.createElement('section');host.id='pmDiscussion';host.className='panel';$('participants').before(host);}
 if(discussionKey===key)return;discussionKey=key;
 const block=(s,open=false)=>'<details class="ticket-disclosure" '+(open?'open':'')+'><summary>'+esc(s[0])+' <small>'+esc(s[1])+'</small></summary><p>'+esc(s[2])+'</p><ol>'+s[3].map(q=>'<li>'+esc(q)+'</li>').join('')+'</ol></details>';
 const topic=(g,open=false)=>{const [focus,ideas,question]=DISCUSSION_TOPICS[g];return '<details class="ticket-disclosure" '+(open?'open':'')+'><summary>科系第 '+g+' 組｜'+esc(PM_LABELS[g])+' <small>'+esc(PM_PLACES[g])+'</small></summary><p class="muted">帶領：'+esc(PM_LEADERS[g])+'</p><p>'+esc(focus)+'</p><p><strong>可以投入的事工</strong></p><ul>'+ideas.map(i=>'<li>'+esc(i)+'</li>').join('')+'</ul><p><strong>討論挑戰</strong></p><p>'+esc(question)+'</p></details>';};
 const assigned=staff?PM_LEADERS.findIndex((v,i)=>i>0&&v.split('、').includes(me.name)):group;
 let html='<h2>下午科系討論｜16:00–16:30</h2><p class="muted">'+(staff?'大哥姊帶領版｜六組班表及討論題目':'學生版｜三個共通階段＋自己的科系專屬題目')+'</p>';
 if(staff)html+='<p class="muted">下午大堂：張敏柔｜2F會堂</p><h3>六組帶領班表</h3>'+PM_LABELS.slice(1).map((name,i)=>'<div class="slot"><span>第 '+(i+1)+' 組</span><div>'+esc(name)+'<br>'+esc(PM_PLACES[i+1])+'｜'+esc(PM_LEADERS[i+1])+'</div></div>').join('');
 html+=DISCUSSION_PHASES.map(s=>block(s)).join('');
 html+='<h3>第四階段｜16:23–16:30・7分鐘</h3>';
 if(staff)html+=PM_LABELS.slice(1).map((_,i)=>topic(i+1,assigned===i+1)).join('');
 else if(group)html+=topic(group,true);
 else html+='<p class="muted">科系小組待分配，請洽同工。</p>';
 host.innerHTML=html;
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
function show(j){$('login').hidden=true;me=assignStaffRole(j.me);roster=(j.roster||[]).map(assignStaffRole);if(me){$('check').hidden=true;$('ticket').hidden=false;$('person').textContent=me.name;$('personTeam').innerHTML=chip(me.team);$('at').textContent='報到時間 '+me.at.replace('T',' ').replace('+08:00','');$('am').textContent=me.am?'第 '+me.am+' 組｜'+AM_LEADERS[me.am]:me.role||'待同工分配';$('pm').textContent=me.pm?'第 '+me.pm+' 組｜'+PM_LABELS[me.pm]:me.role?'大哥姊':'待同工分配';renderPmIdentity();renderDiscussion();if(window.campRenderTransport)window.campRenderTransport(me,roster);renderRoster();updateClock();}else{$('ticket').hidden=true;$('topCount').hidden=true;$('check').hidden=false;$('email').textContent=j.email||'';if(j.open===false)msg('目前尚未開放報到。');else msg();}}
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
$('submit').onclick=async()=>{
 if(busy)return;
 const requested=onsite?Number($('onsitePm')?.value||0):0;
 if(onsite&&(!Number.isInteger(requested)||requested<1||requested>6)){msg('請選擇下午科系小組');$('onsitePm')?.focus();return;}
 const rawMajor=$('major').value.trim();
 // Old Apps Script versions persist major but ignore pm. Keep a recoverable choice in the existing log until the new server strips this suffix.
 const major=onsite?rawMajor+'｜自選下午第'+requested+'組':rawMajor;
 if(onsite&&major.length>100){msg('科系名稱過長，請簡化至85字以內');$('major').focus();return;}
 busy=true;$('checkinWait').hidden=false;$('submit').disabled=true;$('submit').textContent='報到處理中，請稍候…';msg();
 try{
  const j=await api('checkin',{name:$('name').value,team:$('staffCheck').checked?'大哥姊':selected,code:sessionStorage.getItem('campcheck_code')||'',onsite,school:$('school').value,major,pm:requested});
  if(j.onsiteRequired&&$('staffCheck').checked){msg('大哥姊名單找不到這個姓名，請核對姓名或洽活動同工。');return;}
  if(j.onsiteRequired){onsite=true;$('onsite').hidden=false;$('submit').textContent='現場加入並報到';}
  else{
   if(requested&&!Number(j.me?.pm))sessionStorage.setItem('campcheck_pending_pm',String(requested));else sessionStorage.removeItem('campcheck_pending_pm');
   show(j);sessionStorage.removeItem('campcheck_code');
   if(requested&&!Number(j.me?.pm))msg('已完成報到，下午第 '+requested+' 組的選擇已隨報到紀錄保留，正式分組尚待同工確認。');
   else if(requested&&Number(j.me?.pm)!==requested)msg('已完成報到。以系統正式分組第 '+j.me.pm+' 組為準，若需調整請洽同工。');
  }
 }catch(e){msg(e.message);$('message').scrollIntoView({block:'center',behavior:'smooth'});}
 finally{busy=false;$('checkinWait').hidden=true;$('submit').disabled=false;$('submit').textContent=onsite?'現場加入並報到':'完成報到';}
};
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
