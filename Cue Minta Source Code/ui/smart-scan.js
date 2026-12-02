const scanPrefs={mode:"automatic",device:"auto",duration:90,policy:"flexible",sensitivity:60,maximum:20,holdObs:true,...load("smart-preferences",{})};
const scanReview=load("smart-review",[]);
let scanRecalculating=false, scanClearing=false;
let scanInfo=null, scanTask=null, scanProject=null, scanSelection=new Set(), scanMessage="";
const scanElements={
  mode:$("#scan-mode"),device:$("#scan-device"),duration:$("#scan-default-duration"),policy:$("#scan-policy"),
  sensitivity:$("#scan-sensitivity"),maximum:$("#scan-maximum"),holdObs:$("#scan-hold-obs")
};
for(const [key, control] of Object.entries(scanElements)){
  if(control.type==="checkbox")control.checked=scanPrefs[key];
  else control.value=scanPrefs[key];
  control.onchange=()=>{
    scanPrefs[key]=control.type==="checkbox"?control.checked:control.type==="number"?control.valueAsNumber:control.value;
    if(!control.checkValidity()){
      scanPrefs[key]=({duration:90,sensitivity:60,maximum:20})[key];
      control.value=scanPrefs[key];
    }
    save("smart-preferences",scanPrefs);
  };
}
let scanDb;
function scanStore(mode, action){
  scanDb??=new Promise((resolve,reject)=>{
    const request=indexedDB.open("CueMintaSmartScan",1);
    request.onupgradeneeded=()=>request.result.createObjectStore("audio",{keyPath:["key","index"]});
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
  return scanDb.then(db=>new Promise((resolve,reject)=>{
    const tx=db.transaction("audio",mode);
    const request=action(tx.objectStore("audio"));
    tx.oncomplete=()=>resolve(request.result);
    tx.onabort=()=>reject(tx.error||Error("Could not save Smart Scan data."));
  }));
}
const scanKeys=identity=>IDBKeyRange.bound([identity,0],[identity,Number.MAX_SAFE_INTEGER]);
function renderScanHardware(){
  const hardware=load("smart-hardware",null);
  const label=$("#scan-hardware-status");
  if(!hardware?.timings?.wasm){label.textContent="Benchmarks run on the first scan.";return;}
  const cpu="CPU "+hardware.timings.wasm.ms+" ms";
  const gpu=hardware.timings.webgpu?"GPU "+hardware.timings.webgpu.ms+" ms":"GPU not verified";
  label.textContent=cpu+" · "+gpu+" per benchmark sample";
}

const waitScan=()=>new Promise(resolve=>setTimeout(resolve,250));
const scanBlocked=()=>scanPrefs.holdObs&&obsStreamingLock;
window.smartScanUsesResources=()=>Boolean(scanTask?.working);

function rememberScan(){
  save("smart-review",scanReview);
}
window.refreshSmartScan=()=>{
  scanInfo=null;scanProject=null;scanSelection.clear();scanMessage="";
  $("#scan-duration").value=scanPrefs.duration;
  $("#scan-range").value="all";scanBatches=[];renderScanBatches();
  $("#scan-track").replaceChildren(new Option("Automatic","0"));
  renderScan();
  if(!source?.duration)return;
  const input=source;
  call("scanInspect",{path:input.path}).then(info=>{
    if(source!==input)return;
    scanInfo=info;
    scanProject=scanReview.find(p=>p.path===input.path&&p.fingerprint===info.fingerprint)||null;
    const options=info.tracks.map((track,i)=>new Option(
      "Track "+(i+1)+(track.tags?.title?" · "+track.tags.title:track.tags?.TITLE?" · "+track.tags.TITLE:"")+" · "+track.codec_name,i));
    $("#scan-track").replaceChildren(...(options.length?options:[new Option("No audio tracks","0")]));
    $("#scan-track").value=String(scanProject?.track??0);
    if(scanProject){
      $("#scan-duration").value=scanProject.settings.duration;
      if(scanProject.settings.anchors)$("#scan-range").value="markers";
      scanBatches=structuredClone(scanProject.settings.variants||[]);
      $("#scan-batches").open=!!scanBatches.length;
      renderScanBatches();
    }
    scanMessage=!info.tracks.length?"This recording has no audio tracks.":scanProject?.finished===false?"Previous scan can resume from saved audio analysis.":"";
    renderScan();
  }).catch(e=>{if(source===input){scanMessage=e.message;renderScan();}});
};
function scanBridge(task,data,transfer=[]){
  return new Promise((resolve,reject)=>{
    const worker=task.worker;
    const finish=(callback,value)=>{
      clearTimeout(timer);task.reject=null;
      worker.onmessage=null;worker.onerror=null;
      callback(value);
    };
    const fail=error=>finish(reject,error);
    const timer=setTimeout(()=>{
      worker.terminate();task.worker=null;
      fail(Error("The analysis device stopped responding."));
    },30000);
    task.reject=fail;
    worker.onmessage=e=>e.data.error?fail(Error(e.data.error)):finish(resolve,e.data.result);
    worker.onerror=e=>fail(Error(e.message||"The Smart Scan worker could not start."));
    worker.postMessage(data,transfer);
  });
}
async function configureScanTask(task,audio,settings,preference){
  task.worker?.terminate();
  task.worker=new Worker("smart-scan-worker.js");
  const sample=new Float32Array(32000);
  sample.set(audio.subarray(0,sample.length));
  const backend=await scanBridge(task,{action:"configure",precision:settings.mode==="automatic",preference,
    known:load("smart-hardware",null),sample:sample.buffer},[sample.buffer]);
  task.device=backend.device;task.backend=backend.provider;
  task.project.hardware=backend;
  save("smart-hardware",backend);
  renderScanHardware();
}

function pcmFloat(base64){
  const bytes=atob(base64), samples=new Float32Array(bytes.length/2);
  for(let i=0;i<samples.length;i++){
    const code=bytes.charCodeAt(i*2)|(bytes.charCodeAt(i*2+1)<<8);
    samples[i]=(code<<16>>16)/32768;
  }
  return samples;
}
let scanBatches=[];
function renderScanBatches(){
  $("#scan-batch-rows").innerHTML=scanBatches.map((row,i)=>
    '<div class="actions wrap"><label>Clips<input type="number" value="'+row.count+'" min="1" max="100" data-batch-count="'+i+'"></label>'+
    '<label>Seconds each<input type="number" value="'+row.seconds+'" min="10" max="180" data-batch-seconds="'+i+'"></label>'+
    '<button class="text-button" data-remove-batch="'+i+'">Remove</button></div>').join("");
  $("#add-scan-batch").disabled=scanBatches.length>=8;
}
$("#add-scan-batch").onclick=()=>{
  scanBatches.push({count:10,seconds:scanBatches.length?120:40});$("#scan-batches").open=true;renderScanBatches();
};
$("#scan-batch-rows").onchange=e=>{
  const index=e.target.dataset.batchCount??e.target.dataset.batchSeconds;
  if(index!==undefined)scanBatches[+index][e.target.dataset.batchCount!==undefined?"count":"seconds"]=e.target.valueAsNumber;
};
$("#scan-batch-rows").onclick=e=>{
  if(e.target.dataset.removeBatch!==undefined){scanBatches.splice(+e.target.dataset.removeBatch,1);renderScanBatches();}
};
function requestedBatches(){
  const totals=new Map();
  for(const row of scanBatches){
    if(!Number.isInteger(row.count)||row.count<1||row.count>100||!Number.isInteger(row.seconds)||row.seconds<10||row.seconds>180){
      toast("Use 1–100 clips and a length from 10–180 seconds in each batch.",true);return null;
    }
    totals.set(row.seconds,(totals.get(row.seconds)||0)+row.count);
  }
  if(scanBatches.reduce((sum,row)=>sum+row.count,0)>100){toast("Use up to 100 clips across all lengths.",true);return null;}
  return [...totals].map(([seconds,count])=>({count,seconds}));
}
function anchorsForSource(){
  return highlights.filter(recordingMarkerMatch).map(marker=>{
    const range=markerRange(markerForSource(marker),source.duration);
    return range?{id:marker.id,time:range.start,title:marker.title||"Marked moment"}:null;
  }).filter(Boolean).sort((a,b)=>a.time-b.time);
}
function recordingMarkerMatch(marker){
  const path=source?.path;
  if(!path)return false;
  if(marker.sourcePath)return marker.sourcePath===path;
  const linked=marker.obsSession&&obsProjects.find(item=>item.session===marker.obsSession)?.path;
  if(linked)return linked===path;
  return sourceDrafts().some(draft=>draft.markerId===marker.id)||
    !!(marker.videoId&&Object.hasOwn(markerOffsets[path]||{},marker.videoId));
}
function scanWindows(settings){
  if(!settings.anchors?.length)return [{start:settings.from,end:settings.to}];
  const windows=[];
  for(const {time} of settings.anchors){
    const window={start:Math.max(settings.from,time-120),end:Math.min(settings.to,time+140)};
    const previous=windows.at(-1);
    if(previous&&previous.end>=window.start)previous.end=Math.max(previous.end,window.end);
    else windows.push(window);
  }
  return windows;
}
function planScan(settings){
  return scanWindows(settings).flatMap(window=>{
    const count=Math.ceil((window.end-window.start)/SmartScan.block);
    return Array.from({length:count},(_,index)=>{
      const first=window.start+index*SmartScan.block,offset=index===0?0:.96;
      const position=first-offset, length=Math.min(SmartScan.block,window.end-first);
      return {position,offset,length,readLength:Math.min(window.end-position,offset+length+.96)};
    });
  });
}

function currentScanSettings(variants){
  const selected=$("#scan-range").value==="selection";
  return {
    from:selected?start:0,to:selected?end:source.duration,
    anchors:$("#scan-range").value==="markers"?anchorsForSource():null,variants,
    duration:Math.round($("#scan-duration").valueAsNumber)||scanPrefs.duration,
    policy:scanPrefs.policy,sensitivity:scanPrefs.sensitivity,maximum:scanPrefs.maximum,
    mode:scanPrefs.mode
  };
}
function scanIdentity(path,fingerprint,track,settings){
  return JSON.stringify([SmartScan.version,path,fingerprint,track,settings.mode,settings.from,settings.to,...(settings.anchors?[settings.anchors.map(marker=>[marker.id,marker.time])]:[])]);
}
async function applyScanRanking(project,chunks,settings=project.settings){
  if(!chunks.length)return;
  const protectedResults=()=>project.results.filter(r=>r.edited||r.status!=="Pending");
  const ranking={worker:new Worker("smart-scan-worker.js")};
  let ranked;
  try{
    ranked=await scanBridge(ranking,{action:"rank",chunks,settings,preserved:protectedResults()});
  }finally{ranking.worker?.terminate();}
  project.settings=settings;
  const preserved=protectedResults();
  project.results=[...preserved,...ranked.filter(r=>!preserved.some(p=>p.id===r.id||SmartScan.sameVersion(p,r)&&SmartScan.iou(p,r)>=.70))]
    .sort((a,b)=>b.score-a.score||a.start-b.start);
  rememberScan();
}

function getScanProject(info,track,settings,key){
  if(!scanProject){
    scanProject={path:source.path,fingerprint:info.fingerprint,results:[]};
    scanReview.push(scanProject);
  }
  Object.assign(scanProject,{track,settings,key});
  scanSelection.clear();
  rememberScan();
  return scanProject;
}
async function startSmartScan(reanalyze=false){
  if(!requireMediaTools())return;
  if(scanTask||scanRecalculating||scanClearing||!source?.duration||!scanInfo?.tracks.length)return;
  if(!$("#scan-duration").reportValidity())return;
  const variants=requestedBatches();if(!variants)return;
  const info=scanInfo,input=source,track=Number($("#scan-track").value),settings=currentScanSettings(variants);
  if(settings.anchors&&!settings.anchors.length)return toast("Link markers to this recording in Markers & drafts before scanning them.",true);
  if(!reanalyze&&$("#scan-range").value!=="markers"&&scanProject?.finished===false&&!scanProject.settings.anchors&&scanProject.track===track&&scanProject.settings.mode===settings.mode){
    settings.from=scanProject.settings.from;settings.to=scanProject.settings.to;
  }
  const identity=scanIdentity(input.path,info.fingerprint,track,settings);
  const project=getScanProject(info,track,settings,identity);
  const task={project,progress:0,working:false,cancelled:false,paused:false};
  project.finished=false;rememberScan();
  scanTask=task;scanMessage="";renderScan();
  const requestAudio=(position,seconds)=>call("scanAudio",{path:input.path,fingerprint:info.fingerprint,track,start:position,seconds});
  try{
    if(reanalyze)await scanStore("readwrite",store=>store.delete(scanKeys(identity)));
    const chunks=await scanStore("readonly",store=>store.getAll(scanKeys(identity)));
    const schedule=planScan(settings),count=schedule.length;
    const indexed=new Map(chunks.map(c=>[c.index,c]));
    for(let index=0;index<count;index++){
      if(task.cancelled)break;
      if(indexed.has(index)){task.progress=(index+1)/count;continue;}
      while(!task.cancelled&&(task.paused||scanBlocked()||runningExports)){
        task.working=false;
        task.stage=task.paused?"Paused":scanBlocked()?"Waiting for OBS to stop streaming":"Waiting for exports";
        renderScan(true);pump();await waitScan();
      }
      if(task.cancelled)break;
      task.working=true;task.stage="Reading audio";renderScan(true);
      const {position,offset,length,readLength}=schedule[index];
      const audio=pcmFloat(await requestAudio(position,readLength));
      if(task.cancelled)break;
      if(!task.worker){
        task.stage="Checking analysis hardware";renderScan(true);
        try{await configureScanTask(task,audio,settings,scanPrefs.device);}
        catch(e){
          if(task.cancelled||scanPrefs.device==="cpu")throw e;
          await configureScanTask(task,audio,settings,"cpu");
          task.device="CPU · Hardware fallback";
        }
      }
      task.stage="Detecting audio events";renderScan(true);
      const block={action:"detect",samples:audio.buffer,position,offset,length};
      let result;
      try{result=await scanBridge(task,block);}
      catch(e){
        if(task.cancelled||task.backend!=="webgpu")throw e;
        await configureScanTask(task,audio,settings,"cpu");
        result=await scanBridge(task,block);
        result.device="CPU · GPU fallback";
      }

      if(task.cancelled)break;
      task.device=result.device;
      project.device=result.device;
      const chunk={key:identity,index,rows:result.rows};
      await scanStore("readwrite",store=>store.put(chunk));
      indexed.set(index,chunk);task.progress=(index+1)/count;
      if((index+1)%Math.max(5,Math.ceil(count/10))===0){
        await applyScanRanking(project,[...indexed.values()].sort((a,b)=>a.index-b.index));
        renderScan();
      }
    }
    await applyScanRanking(project,[...indexed.values()].sort((a,b)=>a.index-b.index));
    if(scanProject===project)scanMessage=task.cancelled?"Scan stopped. Completed audio analysis was saved.":project.results.length
      ?"Analysis complete.": "Analysis complete. No strong highlights were detected.";
    project.finished=!task.cancelled;rememberScan();
    if(!task.cancelled)toast("Smart Scan finished.");
  }catch(e){
    if(scanProject===project)scanMessage=task.cancelled?"Scan stopped. Completed audio analysis was saved.":e.message;
  }finally{
    task.worker?.terminate();scanTask=null;renderScan();pump();
  }
}
async function recalculateScan(){
  if(!scanProject?.key||scanTask||scanRecalculating||scanClearing||!$("#scan-duration").reportValidity())return;
  const project=scanProject;
  const variants=requestedBatches();if(!variants)return;
  const settings={...project.settings,variants,duration:$("#scan-duration").valueAsNumber,
    policy:scanPrefs.policy,sensitivity:scanPrefs.sensitivity,maximum:scanPrefs.maximum};
  scanRecalculating=true;
  renderScan();
  try{
    const chunks=await scanStore("readonly",store=>store.getAll(scanKeys(project.key)));
    if(project!==scanProject)return;
    if(!chunks.length){scanMessage="Scan some audio before recalculating ranges.";return;}
    await applyScanRanking(project,chunks,settings);
    if(project===scanProject)scanMessage="Recommendations updated from saved detections.";
  }catch(e){if(scanProject===project)error(e);}
  finally{scanRecalculating=false;renderScan();}
}
function scanMarker(rec){
  if(!source)return null;
  let best=null,bestOverlap=.5;
  for(const marker of highlights){
    if(!recordingMarkerMatch(marker))continue;
    const range=markerRange(markerForSource(marker),source.duration);
    if(!range)continue;
    const amount=rec.anchorId===marker.id?2:SmartScan.overlap(rec,range);
    if(amount>=bestOverlap){bestOverlap=amount;best={marker,range};}
  }
  return best;
}
function renderScan(progressOnly=false){
  const task=scanTask, matching=task?.project===scanProject;
  const items=scanProject?.results||[];
  $("#scan-start").disabled=!mediaToolsReady||Boolean(task)||scanRecalculating||scanClearing||!scanInfo?.tracks.length||!source?.duration;
  $("#scan-start").textContent=scanProject?.finished===false&&!task?"Resume analysis":"Analyze video";
  $("#scan-again").disabled=$("#scan-start").disabled||!scanProject?.key;
  $("#scan-refresh").disabled=Boolean(task)||scanRecalculating||scanClearing||!scanProject?.key;
  $("#clear-scan-cache").disabled=Boolean(task)||scanRecalculating||scanClearing;
  $("#scan-progress").hidden=!task;
  $("#scan-progress").value=task?.progress||0;
  $("#scan-pause").hidden=$("#scan-cancel").hidden=!task;
  $("#scan-pause").textContent=task?.paused?"Resume":"Pause";
  $("#scan-state").textContent=task
    ? [matching?task.stage:"Analyzing another recording",task.device,Math.floor(task.progress*100)+"%"].filter(Boolean).join(" · ")
    : scanRecalculating?"Recalculating ranges…":scanMessage||(!source?.duration?"Import a recording to enable Smart Scan.":!scanInfo?"Checking audio tracks…":
      scanProject?.device?"Processed with "+scanProject.device:"Ready to scan.");
  if(progressOnly===true)return;
  const filter=$("#scan-filter").value;
  const visible=items.filter(r=>filter==="all"||r.status===filter);
  $("#scan-count").textContent=items.length+" found · "+items.filter(r=>r.status==="Approved").length+" approved";
  const limit=scanProject?.settings.variants?.reduce((sum,r)=>sum+r.count,0)||scanProject?.settings.maximum;
  $("#scan-limit-link").hidden=!limit||items.length<limit;
  $("#scan-limit-link").textContent=scanBatches.length?"Edit batch lengths":"Recommendation limit";
  $("#scan-select-top").disabled=!visible.length;
  $("#scan-approve").disabled=!items.some(r=>scanSelection.has(r.id)&&r.status==="Pending"&&(r.markerChoice||!scanMarker(r)));
  $("#scan-reject").disabled=!items.some(r=>scanSelection.has(r.id)&&r.status!=="Rejected");
  $("#scan-drafts").disabled=!items.some(r=>scanSelection.has(r.id)&&r.status==="Approved"&&!r.drafted);
  const results=$("#scan-results"), pane=$("#studio-scan");
  const previousScroll=pane.scrollTop;
  const active=document.activeElement;
  const focusedRow=active.closest("[data-scan-row]");
  const focusedAction=active.dataset.scanAction;
  const wasCheckbox=active.matches("[data-scan-select]");
  results.innerHTML=visible.map(r=>{
    const match=r.markerChoice?null:scanMarker(r);
    const id=escapeHtml(r.id),title=escapeHtml(r.title);
    const range=clock(r.start,true)+" – "+clock(r.end,true);
    return '<article class="card scan-result" data-scan-row="'+id+'">'+
      '<div class="actions wrap"><input type="checkbox" data-scan-select aria-label="Select '+title+'" '+(scanSelection.has(r.id)?"checked":"")+'>'+
      '<button class="text-button" data-scan-action="play" title="Play source range">'+icon("play")+title+'</button><span class="pill">'+escapeHtml(r.status)+'</span>'+
      (match?'<span class="pill">Already marked</span>':'')+'</div>'+
      '<p class="muted">'+range+' · '+clock(r.end-r.start)+' · '+escapeHtml(r.category)+' · Score '+r.score+'</p>'+
      (match?'<p>Existing marker · '+escapeHtml(match.marker.title)+' · '+clock(match.range.start,true)+' – '+clock(match.range.end,true)+'</p>'+
        '<div class="actions wrap"><button class="button" data-scan-action="play-marker">Play existing</button><button class="button" data-scan-action="keep">Keep existing</button>'+
        '<button class="button" data-scan-action="update">Update marker</button><button class="button" data-scan-action="separate">Save as separate clip</button>'+
        '<button class="text-button" data-scan-action="reject">Dismiss</button></div>':
        '<div class="actions wrap">'+(r.status!=="Approved"?'<button class="button" data-scan-action="approve">Approve</button>':'')+
        (r.status!=="Rejected"?'<button class="text-button" data-scan-action="reject">Reject</button>':'')+
        '</div>')+
      (r.status!=="Pending"&&!r.drafted?'<button class="text-button" data-scan-action="reset">Reset to pending</button>':'')+
      '<button class="text-button" data-scan-action="edit">Edit title and range</button></article>';
  }).join("") || '<p class="muted">'+(items.length?"No highlights match this filter.":"No recommendations to review yet.")+'</p>';
  if(focusedRow){
    const replacement=[...results.children].find(row=>row.dataset.scanRow===focusedRow.dataset.scanRow);
    const control=wasCheckbox?replacement?.querySelector("[data-scan-select]"):
      replacement?.querySelector('[data-scan-action="'+focusedAction+'"]')||replacement?.querySelector('[data-scan-action="play"]');
    (control||pane).focus({preventScroll:true});
  }
  pane.scrollTop=previousScroll;
}
function setScanDecision(rec,status){
  if(rec.drafted)return toast("This suggestion has a clip draft. Edit it in Markers & drafts.");
  if(status==="Approved"&&!rec.markerChoice&&scanMarker(rec))return toast("Compare this range with the existing marker first.");
  rec.status=status;
}
function createScanDrafts(recommendations){
  if(!source||!scanProject)return;
  const approved=recommendations.filter(r=>r.status==="Approved"&&!r.drafted&&(r.markerChoice||!scanMarker(r))&&markerRange(r,source.duration));
  if(!approved.length)return;
  const list=sourceDrafts(), settings=editorConfig();
  for(const r of approved){
    const draft={id:uid(),title:r.title,smartScanId:r.id,config:{...structuredClone(settings),start:r.start,end:r.end,cuts:[],framingKeys:[]}};
    list.push(draft);r.drafted=draft.id;
  }
  draftLibrary[source.path]=list;
  saveDraftLibrary();rememberScan();renderDrafts();renderScan();
  toast(approved.length===1?"Approved clip added to drafts.":"Approved clips added to drafts.");
}
function resolveScanMarker(rec,action){
  const match=scanMarker(rec);
  if(!match)return;
  const {marker,range}=match;
  if(action==="update"){
    const offset=range.start-marker.start;
    if(rec.start-offset<0)return toast("The updated range is outside the marker’s timeline.",true);
    rememberMarkers();
    marker.start=rec.start-offset;marker.end=rec.end-offset;
    updateMarkers();
  }
  rec.markerChoice=action;
  if(action==="separate"){rec.status="Approved";createScanDrafts([rec]);}
  else rec.status="Rejected";
}
let scanEdit;
$("#scan-results").onclick=e=>{
  const action=e.target.closest("[data-scan-action]")?.dataset.scanAction;
  const row=e.target.closest("[data-scan-row]");
  const rec=scanProject?.results.find(r=>r.id===row?.dataset.scanRow);
  if(!rec||!action)return;
  if(action==="play"||action==="play-marker"){
    const range=action==="play-marker"?scanMarker(rec)?.range:rec;
    if(range)playSmartRange(range,action==="play-marker"?"Existing marker":rec.title);
    return;
  }
  if(action==="edit"){
    scanEdit={rec,project:scanProject};
    $("#scan-edit-title").value=rec.title;
    $("#scan-edit-start").value=clock(rec.start,true);$("#scan-edit-end").value=clock(rec.end,true);
    $("#scan-edit-dialog").showModal();return;
  }
  if(action==="approve")setScanDecision(rec,"Approved");
  if(action==="reject")setScanDecision(rec,"Rejected");
  if(action==="reset"){setScanDecision(rec,"Pending");rec.markerChoice=null;}
  if(["keep","update","separate"].includes(action))resolveScanMarker(rec,action);
  rememberScan();renderScan();
};
$("#scan-edit-form").onsubmit=e=>{
  e.preventDefault();
  if(e.submitter?.value==="cancel"||scanEdit?.project!==scanProject)return $("#scan-edit-dialog").close();
  const rec=scanEdit.rec, title=$("#scan-edit-title").value.trim();
  const range=markerRange({start:parseClock($("#scan-edit-start").value),end:parseClock($("#scan-edit-end").value)},source?.duration);
  if(!title||!range)return toast("Enter a title and a valid range within the recording.",true);
  if(rec.drafted)return toast("Edit this range in its clip draft.",true);
  if(range.start<scanProject.settings.from||range.end>scanProject.settings.to)return toast("Choose timestamps within the scanned range.",true);
  Object.assign(rec,range,{title,edited:true});
  if(rec.status==="Approved"&&!rec.markerChoice&&scanMarker(rec))rec.status="Pending";
  rememberScan();$("#scan-edit-dialog").close();renderScan();
};
$("#scan-results").onchange=e=>{
  if(!e.target.matches("[data-scan-select]"))return;
  const id=e.target.closest("[data-scan-row]").dataset.scanRow;
  if(e.target.checked)scanSelection.add(id);else scanSelection.delete(id);
  renderScan();

};
$("#scan-filter").onchange=()=>{scanSelection.clear();renderScan();};
$("#scan-select-top").onclick=()=>{
  const limit=$("#scan-top-count").value;
  scanSelection=new Set($$("#scan-results [data-scan-row]").slice(0,limit==="all"?Infinity:Number(limit)).map(row=>row.dataset.scanRow));
  renderScan();
};
$("#scan-approve").onclick=()=>{
  for(const rec of scanProject.results)if(scanSelection.has(rec.id)&&rec.status==="Pending"&&(rec.markerChoice||!scanMarker(rec)))setScanDecision(rec,"Approved");
  rememberScan();renderScan();
};
$("#scan-reject").onclick=()=>{
  for(const rec of scanProject.results)if(scanSelection.has(rec.id)&&rec.status!=="Rejected"&&!rec.drafted)setScanDecision(rec,"Rejected");
  rememberScan();renderScan();
};
$("#scan-drafts").onclick=()=>createScanDrafts(scanProject.results.filter(r=>scanSelection.has(r.id)));
renderScanHardware();
const cacheDialog=$("#scan-cache-dialog");
$("#clear-scan-cache").onclick=()=>{
  cacheDialog.returnValue="";
  cacheDialog.showModal();
};
cacheDialog.onclose=async()=>{
  if(cacheDialog.returnValue!=="clear"||scanTask||scanRecalculating||scanClearing)return;
  scanClearing=true;renderScan();
  const status=$("#privacy-status");
  status.textContent="Clearing cached detections…";
  try{
    await scanStore("readwrite",store=>store.clear());
    for(const project of scanReview){
      project.key=null;
      project.finished=true;
    }
    rememberScan();
    scanMessage=scanProject?"Cached detections cleared. Analyze video to scan the audio again.":scanMessage;
    status.textContent="Cached detections cleared.";
  }catch(e){
    status.textContent="Could not clear cached detections. "+e.message;
  }finally{
    scanClearing=false;
    renderScan();
  }
};
$("#scan-limit-link").onclick=()=>{
  if(scanBatches.length){
    const section=$("#scan-batches");
    section.open=true;section.querySelector("summary").focus({preventScroll:true});
    section.scrollIntoView({block:"nearest"});return;
  }
  go("settings");
  $("#scan-settings-details").open=true;
  const limit=$("#scan-maximum");
  limit.focus({preventScroll:true});
  limit.scrollIntoView({block:"center"});
};

$("#scan-start").onclick=()=>startSmartScan();
$("#scan-again").onclick=()=>startSmartScan(true);
$("#scan-refresh").onclick=recalculateScan;
$("#scan-pause").onclick=()=>{if(scanTask){scanTask.paused=!scanTask.paused;renderScan();}};
$("#scan-cancel").onclick=()=>{
  if(!scanTask)return;
  scanTask.cancelled=true;scanTask.worker?.terminate();scanTask.reject?.(Error("Scan stopped."));
  run("scanCancel");
};
renderScan();
