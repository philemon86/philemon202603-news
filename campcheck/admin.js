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

/* Attendance reporting: aggregated snapshot only; local imports never leave this browser. */
(function(){
 const snapshot={"original":81,"canceled":13,"valid":68,"checkedOriginal":66,"onsite":2,"onsiteChecked":2,"staff":14,"staffChecked":7,"teams":[{"team":"小羊","original":1,"canceled":1,"checked":0,"onsite":0,"pending":0},{"team":"中百合","original":20,"canceled":1,"checked":19,"onsite":0,"pending":0},{"team":"中興","original":12,"canceled":3,"checked":10,"onsite":1,"pending":0},{"team":"東海","original":7,"canceled":1,"checked":5,"onsite":0,"pending":1},{"team":"苗栗","original":3,"canceled":0,"checked":3,"onsite":0,"pending":0},{"team":"逢甲","original":12,"canceled":1,"checked":11,"onsite":1,"pending":1},{"team":"朝陽","original":14,"canceled":2,"checked":12,"onsite":0,"pending":0},{"team":"彰真","original":10,"canceled":4,"checked":6,"onsite":0,"pending":0},{"team":"羅以","original":2,"canceled":0,"checked":2,"onsite":0,"pending":0}],"registrationDays":[["2026-11-09",2],["2026-11-11",10],["2026-11-15",1],["2026-11-16",8],["2026-11-17",5],["2026-11-18",4],["2026-11-19",3],["2026-11-20",38],["2026-11-22",1],["2026-11-23",3],["2026-11-25",1],["2026-11-30",2],["2026-12-05",3]],"checkinHours":[["2026-12-06 08",28],["2026-12-06 09",39],["2026-12-06 12",1]],"staffCheckinHours":[["2026-12-04 15",1],["2026-12-06 08",1],["2026-12-06 09",4],["2026-12-06 13",1]],"cancelDays":[["2026-12-05",5],["2026-12-06",8]]};
 const aggregate=function aggregate(rows){
 const students=rows.filter(x=>x[1]!=="大哥姊"),orig=students.filter(x=>x[2]==="原報名"),staff=rows.filter(x=>x[1]==="大哥姊");
 const count=(a,s)=>a.filter(x=>x[5]===s).length;
 const buckets=(a,k)=>Object.entries(a.reduce((o,x)=>{const v=k(x);if(v)o[v]=(o[v]||0)+1;return o;},{})).sort((a,b)=>a[0].localeCompare(b[0]));
 return {original:orig.length,canceled:count(orig,"已取消"),valid:orig.length-count(orig,"已取消"),checkedOriginal:count(orig,"已報到"),onsite:students.filter(x=>x[2]==="現場新增").length,onsiteChecked:count(students.filter(x=>x[2]==="現場新增"),"已報到"),staff:staff.length,staffChecked:count(staff,"已報到"),teams:[...new Set(students.map(x=>x[1]))].sort((a,b)=>a.localeCompare(b,"zh-Hant")).map(t=>{let a=students.filter(x=>x[1]===t),o=a.filter(x=>x[2]==="原報名");return {team:t,original:o.length,canceled:count(o,"已取消"),checked:count(a,"已報到"),onsite:a.filter(x=>x[2]==="現場新增").length,pending:count(a,"未報到")};}),registrationDays:buckets(orig,x=>x[3].slice(0,10)),checkinHours:buckets(students.filter(x=>x[5]==="已報到"),x=>x[4].slice(0,13)),staffCheckinHours:buckets(staff.filter(x=>x[5]==="已報到"),x=>x[4].slice(0,13)),cancelDays:buckets(orig.filter(x=>x[5]==="已取消"),x=>x[6].slice(0,10))};
};
 const date=s=>{if(!s)return "";let t=String(s);if(/(?:Z|[+-]\d{2}:\d{2})$/.test(t)){let d=new Date(t);if(!isNaN(+d))return new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Taipei",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).format(d);}return t.replace("T"," ").replace(/^(\d{4}-\d{2}-\d{2}) (\d):/,"$1 0$2:");};
 let details=[], current=snapshot;
 const pct=(n,d)=>d?(n/d*100).toFixed(1)+'%':'—';
 const bar=(pairs,hour=false)=>{const max=Math.max(1,...pairs.map(x=>x[1]));return pairs.length?pairs.map(([k,n])=>'<div class="attendance-bar"><span>'+esc(hour?k+':00':k)+'</span><span class="attendance-track"><i style="width:'+Math.round(n/max*100)+'%"></i></span><b>'+n+'</b></div>').join(''):'<p class="muted">尚無紀錄</p>';};
 function renderSummary(s,local=false){
  current=s;
  $('attendanceSource').textContent=local?'本機 CSV 匯入結果（不會上傳）':'12/6 活動期間資料庫快照；上方即時報到統計仍每30秒更新，時間分布及取消數需重新匯入才更新。';
  $('attendanceMetrics').innerHTML=[['原始報名（含取消）',s.original],['已取消',s.canceled],['取消率',pct(s.canceled,s.original)],['有效原報名',s.valid],['原報名報到率',pct(s.checkedOriginal,s.valid)],['原報名未報到',s.valid-s.checkedOriginal],['現場新增／已報到',s.onsite+'／'+s.onsiteChecked],['學生已報到合計',s.checkedOriginal+s.onsiteChecked],['大哥姊已報到／名單',s.staffChecked+'／'+s.staff]].map(x=>card(...x)).join('');
  $('attendanceTeams').innerHTML=s.teams.map(t=>'<tr><th scope="row">'+esc(t.team)+'</th><td>'+t.original+'</td><td>'+t.canceled+'</td><td>'+pct(t.canceled,t.original)+'</td><td>'+t.onsite+'</td><td>'+t.checked+'</td><td>'+t.pending+'</td></tr>').join('');
  $('registrationBars').innerHTML=bar(s.registrationDays);
  $('checkinBars').innerHTML=bar(s.checkinHours,true);
  $('staffCheckinBars').innerHTML=bar(s.staffCheckinHours,true);
  $('cancellationBars').innerHTML=bar(s.cancelDays);
 }
 function parseCsv(text){
  let rows=[],row=[],cell='',quoted=false;
  text=text.replace(/^\uFEFF/,'');
  for(let i=0;i<text.length;i++){const ch=text[i];if(quoted){if(ch==='"'&&text[i+1]==='"'){cell+='"';i++;}else if(ch==='"')quoted=false;else cell+=ch;}else if(ch==='"'&&cell==='')quoted=true;else if(ch===','){row.push(cell);cell='';}else if(ch==='\r'||ch==='\n'){if(ch==='\r'&&text[i+1]==='\n')i++;row.push(cell);if(row.some(x=>x!==''))rows.push(row);row=[];cell='';}else cell+=ch;}
  if(quoted)throw Error('CSV 引號未結束，請重新下載原始表格。');row.push(cell);if(row.some(x=>x!==''))rows.push(row);return rows;
 }
 function renderDetails(){
  const q=$('attendanceSearch').value.trim().toLowerCase(),state=$('attendanceStatus').value,team=$('attendanceTeam').value,sort=$('attendanceSort').value;
  const a=details.filter(x=>(!q||x.slice(0,2).join(' ').toLowerCase().includes(q))&&(!state||x[5]===state)&&(!team||x[1]===team));
  if(sort==='reg'||sort==='check'||sort==='cancel'){const i={reg:3,check:4,cancel:6}[sort];a.sort((x,y)=>(x[i]||'9999').localeCompare(y[i]||'9999'));}else a.sort((x,y)=>x[1].localeCompare(y[1],'zh-Hant')||x[0].localeCompare(y[0],'zh-Hant'));
  $('attendanceDetailCount').textContent='顯示 '+a.length+'／'+details.length+' 人';
  $('attendanceDetailRows').innerHTML=a.map(x=>'<tr>'+x.map((v,i)=>'<td'+(i===5?' class="attendance-state" data-state="'+esc(v)+'"':'')+'>'+esc(v||'—')+'</td>').join('')+'</tr>').join('');
 }
 async function importFiles(){
  const files=[...$('attendanceFiles').files];
  if(!files.length)return;
  try{
   let reg,log,can,merged;
   for(const file of files){
    const data=parseCsv(await file.text()),head=(data.shift()||[]).map(x=>x.trim());
    if(['姓名','團契','來源','報名時間','報到時間','狀態','取消時間'].every((v,i)=>head[i]===v)){if(merged)throw Error('請僅選一份整合明細。');merged=data.filter(x=>x[0]).map(x=>[x[0],x[1],x[2],date(x[3]),date(x[4]),x[5],date(x[6])]);}
    else if(head[0]==='報名編號'&&head[1]==='送出時間'&&head[16]==='取消時間'){if(can)throw Error('選取了重複的取消名單。');can=data.filter(x=>x[0]);}
    else if(head[0]==='報名編號'&&head[1]==='送出時間'&&head[3]==='姓名'){if(reg)throw Error('選取了重複的報名名單。');reg=data.filter(x=>x[0]);}
    else if(head[0]==='報名編號'&&head[1]==='姓名'&&head[7]==='報到時間'&&head[8]==='狀態'){if(log)throw Error('選取了重複的報到名單。');log=data.filter(x=>x[0]);}
    else throw Error('無法辨識 CSV 欄位：'+file.name);
   }
   if(merged){if(files.length!==1)throw Error('整合明細請單獨匯入。');details=merged;}
   else{
    if(!reg||!log||!can)throw Error('請一次選取報名名單、活動報到20261206、取消報名20261206三份 CSV。');
    const ids=new Set(reg.map(x=>x[0])),cids=new Set(can.map(x=>x[0])),byId=new Map(log.map(x=>[x[0],x]));
    details=[...reg.filter(x=>!cids.has(x[0])).map(x=>{let y=byId.get(x[0]);return [x[3],x[2],'原報名',date(x[1]),date(y?.[7]),y?.[8]==='已報到'?'已報到':'未報到',''];}),...log.filter(x=>!ids.has(x[0])&&!cids.has(x[0])).map(x=>[x[1],x[2],x[2]==='大哥姊'?'大哥姊':'現場新增','',date(x[7]),x[8]==='已報到'?'已報到':'未報到','']),...can.map(x=>[x[3],x[2],'原報名',date(x[1]),'','已取消',date(x[16])])];
   }
   $('attendanceImportMsg').textContent='匯入完成：'+details.length+'筆。僅保存在目前頁面記憶體。';
   $('attendanceTeam').innerHTML='<option value="">全部團契</option>'+[...new Set(details.map(x=>x[1]))].sort().map(x=>'<option value="'+esc(x)+'">'+esc(x)+'</option>').join('');
   $('attendanceLocalDetails').hidden=false;renderSummary(aggregate(details),true);renderDetails();
  }catch(e){$('attendanceImportMsg').textContent=e.message;}
  finally{$('attendanceFiles').value='';}
 }
 function csvCell(x){return '"'+String(x??'').replace(/"/g,'""')+'"';}
 $('attendanceFiles').addEventListener('change',importFiles);
 for(const id of ['attendanceSearch','attendanceStatus','attendanceTeam','attendanceSort'])$(id).addEventListener(id==='attendanceSearch'?'input':'change',renderDetails);
 $('attendanceExport').onclick=()=>{if(!details.length)return;const data=[['姓名','團契','來源','報名時間','報到時間','狀態','取消時間'],...details].map(x=>x.map(csvCell).join(',')).join('\r\n');const url=URL.createObjectURL(new Blob(['\uFEFF'+data],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='福音成功嶺-報到明細.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 $('attendanceClear').onclick=()=>{details=[];$('attendanceLocalDetails').hidden=true;$('attendanceDetailRows').innerHTML='';$('attendanceImportMsg').textContent='已清除本機明細。';renderSummary(snapshot);};
 renderSummary(snapshot);
})();
