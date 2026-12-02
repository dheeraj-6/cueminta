"use strict";
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const native = window.chrome?.webview;
const playerOrigin = "https://player.cueminta.test";
const requests = new Map();
const samples = new Map();
const paths = {
  logo:'<path d="M5 5v14l14-7z"/><path d="m13 14 5 5"/>',
  overview:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  live:'<circle cx="12" cy="12" r="2"/><path d="M7 7a7 7 0 0 0 0 10m10-10a7 7 0 0 1 0 10M4 4a11 11 0 0 0 0 16m16-16a11 11 0 0 1 0 16"/>',
  studio:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18m-12-5 3 5m3-5 3 5M8 15h8"/>',
  clips:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3z"/>',
  queue:'<path d="M8 6h13M8 12h13M8 18h13M3 6h.1M3 12h.1M3 18h.1"/>',
  settings:'<circle cx="12" cy="12" r="3"/><path d="m10 3 4 0 1 3 3 1 2-1 2 4-2 2v2l2 2-2 4-3-1-2 1-1 2h-4l-1-2-2-1-3 1-2-4 2-2v-2l-2-2 2-4 2 1 3-1z"/>',
  arrow:'<path d="M4 12h14m-5-5 5 5-5 5"/>',
  mini:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 13h6v4h-6z"/>',
  link:'<path d="m10 13 4-4m-6 6-2 2a3 3 0 0 1-4-4l4-4a3 3 0 0 1 4 0m4 6a3 3 0 0 0 4 0l4-4a3 3 0 0 0-4-4l-2 2"/>',
  folder:'<path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  export:'<path d="M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5"/>',
  play:'<path d="m8 5 12 7-12 7z"/>',
  pause:'<path d="M9 5v14m6-14v14"/>',
  back:'<path d="M5 5v14m13-14-10 7 10 7z"/>',
  next:'<path d="M19 5v14M6 5l10 7-10 7z"/>',
  expand:'<path d="M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6"/>',
  theme:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M5 19l2-2m10-10 2-2"/>',
  keys:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 9h.1m4 0h.1m4 0h.1M7 13h.1m4 0h.1m4 0h.1M8 16h8"/>',
  trash:'<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13m-8 3v6m4-6v6"/>',
  down:'<path d="M4 14h16"/>'
};
const icon = key => '<svg viewBox="0 0 24 24" aria-hidden="true">'+(paths[key] || paths.overview)+'</svg>';
$$("[data-icon]").forEach(el => el.innerHTML = icon(el.dataset.icon));
$$("[data-symbol]").forEach(el => {
  el.setAttribute("aria-label",el.textContent.trim()); el.title=el.textContent.trim();
  el.insertAdjacentHTML("afterbegin",icon(el.dataset.symbol));
});
const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const key = name => "cueminta."+name;
function load(name, fallback) {
  try { return JSON.parse(localStorage.getItem(key(name))) ?? fallback; } catch { return fallback; }
}
function save(name, value) {
  try { localStorage.setItem(key(name),JSON.stringify(value)); }
  catch { toast("Local storage is full. Export a backup of your highlights.", true); }
}
const prefs = { theme:"system", deferStreaming:true, concurrency:1, mini:true, miniVideo:false, sound:false, closeTray:false, keys:false, encoder:"Automatic", folder:"", exportAspect:"9:16", exportQuality:"1080", ...load("preferences",{}) };
const encoderLabels={Nvidia:"NVIDIA NVENC",Amd:"AMD AMF",Intel:"Intel Quick Sync",Cpu:"CPU"};
const encoderLabel=value=>encoderLabels[value]||value;
const recentProjects = load("projects",[]);
let highlights = load("highlights",[]);
let jobs = load("jobs",[]).map(j => j.state === "Rendering" ? {...j,state:"Interrupted",error:"Studio closed during export."} : j);
let paused = jobs.some(j=>j.state==="Queued");
let runningExports=0;
let currentPage="overview", mini=false, noticeTimer;
const thumbs = new Map();
const uid = () => crypto.randomUUID();
function call(action, payload={},files=null) {
  if (!native) return Promise.reject(new Error("Open CueMinta Studio to access Windows features."));
  const id=uid();
  return new Promise((resolve,reject)=>{
    requests.set(id,{resolve,reject});
    if(files) native.postMessageWithAdditionalObjects({id,action,...payload},files);
    else native.postMessage({id,action,...payload});
  });
}
function toast(message,error=false){
  const el=$("#toast"); el.textContent=message; el.className=error?"error":""; el.hidden=false;
  clearTimeout(noticeTimer); noticeTimer=setTimeout(()=>el.hidden=true,3500);
}
function error(e){ toast(e.message || String(e),true); }
function run(action,payload){ return call(action,payload).catch(error); }
function go(page){
  if (!$("#"+page)?.classList.contains("page")) return;
  if(currentPage==="studio" && page!=="studio"){rememberScanScroll();cancelPlaybackPreview();localVideo.pause();}
  currentPage=page;
  $$(".page").forEach(el=>el.hidden=el.id!==page);
  $$("nav [data-go]").forEach(el=>el.dataset.go===page?el.setAttribute("aria-current","page"):el.removeAttribute("aria-current"));
  $("#content").scrollTop=$("#content").scrollLeft=0;
  if(page==="overview"){renderRecent();renderObsProjects();}
  if(page==="clips") renderGallery();
  if(page==="queue") renderQueue();
  if(page==="settings") expireRemotePairing();
  if(page==="studio"){restoreScanScroll();requestAnimationFrame(()=>{drawOverlay();drawOutput();});}
  placePlayer();
}
$$("[data-go]").forEach(el=>el.onclick=()=>go(el.dataset.go));
$$("[data-native]").forEach(el=>el.onclick=()=>run(el.dataset.native));
$("#mini-studio").onclick=()=>run("restore",{page:"studio"});
function mode(value,page){
  if(value)rememberScanScroll();
  mini=value;
  if(!mini){miniReviewVideo=false;miniPlayerHidden=false;}
  $("#shell").hidden=mini;
  $("#mini").hidden=!mini;
  if(!mini)restoreScanScroll();
  if(mini){cancelPlaybackPreview();localVideo.pause();}
  if(page) go(page);
  placePlayer();
}
function clock(seconds, precision=false){
  seconds=Math.max(0,Number(seconds)||0);
  const h=Math.floor(seconds/3600),m=Math.floor(seconds/60)%60,s=Math.floor(seconds)%60;
  const base=[h,m,s].map(v=>String(v).padStart(2,'0')).join(':');
  return precision && seconds%1 ? base+"."+String(Math.floor((seconds%1)*1000+0.00001)).padStart(3,'0').replace(/0+$/,'') : base;
}
function parseClock(text){
  const match=/^(\d{1,5}):([0-5]\d):([0-5]\d(?:\.\d{1,3})?)$/.exec(text.trim());
  return match ? (+match[1]*3600 + +match[2]*60 + +match[3]) : NaN;
}
function basename(path){ return (path||"").split(/[\\/]/).at(-1); }
function formatDate(value){ return new Date(value).toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"}); }
const profile=matchMedia("(prefers-color-scheme: dark)");
function theme(){
  const dark=prefs.theme==="dark" || (prefs.theme==="system" && profile.matches);
  document.documentElement.dataset.theme=dark?"dark":"light";
  if(native) run("theme",{dark});
}
profile.addEventListener("change",theme);
for(const [editor,setting] of [["aspect","default-aspect"],["quality","default-quality"]]){
  $("#"+setting).replaceChildren(...Array.from($("#"+editor).options, option=>new Option(option.text,option.value)));
}
const settings=[
  ["theme","theme"],["mini-on-minimize","mini"],["mini-video","miniVideo"],["mini-sound","sound"],["close-to-tray","closeTray"],["defer-stream-exports","deferStreaming"],["global-keys","keys"],["default-encoder","encoder"],["default-aspect","exportAspect"],["default-quality","exportQuality"]
];
settings.forEach(([id,name])=>{
  const el=$("#"+id);
  const checkbox=el.type==="checkbox";
  if(checkbox) el.checked=prefs[name]; else el.value=prefs[name];
  el.onchange=async()=>{
    const old=prefs[name];
    prefs[name]=checkbox?el.checked:el.value;
    try{
      if(name==="keys") await registerShortcuts(prefs.keys);
      if(name==="mini") await call("miniPreference",{value:prefs.mini});
      if(name==="closeTray") await call("closeTray",{value:prefs.closeTray});
      save("preferences",prefs);
      if(name==="theme") theme();
      if(name==="miniVideo") placePlayer();
      if(name==="encoder") updateEncoderSummary();
      if(name==="deferStreaming") {renderQueue();pump();}
    }catch(e){ prefs[name]=old; if(checkbox) el.checked=old; else el.value=old; error(e); }
  };
});
loadExportSettings();
function displayOutputFolder(){
  $("#output-folder-label").textContent=prefs.folder||"Exports start in the source folder.";
  $("#clear-folder").disabled=!prefs.folder;
}
$("#default-folder").onclick=async()=>{
  try{const folder=await call("folder",{path:prefs.folder});if(folder){prefs.folder=folder;save("preferences",prefs);displayOutputFolder();}}
  catch(e){error(e);}
};
$("#clear-folder").onclick=()=>{prefs.folder="";save("preferences",prefs);displayOutputFolder();};
displayOutputFolder();
let mediaToolsReady=false;
const mediaSetup=$("#media-setup");
function showMediaSetup(){
  if(!mediaSetup.open)mediaSetup.showModal();
}
function requireMediaTools(){
  if(mediaToolsReady)return true;
  showMediaSetup();
  return false;
}
mediaSetup.addEventListener("close",()=>save("media-setup-seen",true));
$("#media-setup-later").onclick=()=>{mediaSetup.close();go("marker");};
$("#show-media-setup").onclick=$("#studio-media-setup").onclick=showMediaSetup;
let mediaSetupConfigured=false;
let mediaSetupBusy=false;
const mediaSetupActions={
  "media-setup-download":"downloadMediaTools",
  "media-setup-retry":"retryMediaTools",
  "media-setup-choose":"chooseMediaTools",
  "choose-media-tools":"chooseMediaTools",
  "clear-media-tools":"clearMediaTools"
};
function setMediaSetupMessage(message){
  $("#media-setup-result").textContent=$("#media-tools-status").textContent=message;
}
for(const [id,action] of Object.entries(mediaSetupActions)){
  $("#"+id).onclick=async()=>{
    if(mediaSetupBusy)return;
    mediaSetupBusy=true;
    for(const button of Object.keys(mediaSetupActions))$("#"+button).disabled=true;
    setMediaSetupMessage(action==="downloadMediaTools"?"Preparing FFmpeg download…":"Checking FFmpeg compatibility…");
    try{
      await call(action);
      await refreshStatus(false,true);
      if(mediaToolsReady&&mediaSetup.open)mediaSetup.close();
    }catch(e){
      setMediaSetupMessage(e.message);
      error(e);
    }finally{
      mediaSetupBusy=false;
      for(const button of Object.keys(mediaSetupActions))
        $("#"+button).disabled=button==="clear-media-tools"&&!mediaSetupConfigured;
    }
  };
}
async function refreshStatus(firstLaunch=false,showSetupResult=false){
  try{
    const s=await call("status");
    $("#obs-state").textContent=s.obs?"OBS is open. CueMinta limits export processing threads.":"OBS isn’t running.";
    $("#sidebar-status").textContent=s.obs?"OBS open":"Local workspace";
    $("#launch-at-login").checked=s.startup;
    mediaToolsReady=s.tools;
    mediaSetupConfigured=s.mediaToolsConfigured;
    $("#clear-media-tools").disabled=mediaSetupBusy||!mediaSetupConfigured;
    const message=s.tools?"FFmpeg and FFprobe "+s.mediaToolsVersion+" are ready.":s.mediaToolsMessage;
    if(!mediaSetupBusy||showSetupResult)setMediaSetupMessage(message);
    $("#studio-media-detail").textContent=message;
    $("#studio-media-notice").hidden=s.tools;
    for(const id of ["overview-import","import-recording","export-clip"])$("#"+id).disabled=!s.tools;
    $("#overview-status").textContent=s.tools?"Ready to work locally":"FFmpeg needed for local editing";
    renderQueue();
    window.renderScan?.();
    if(s.tools)pump();
    else if(firstLaunch&&!load("media-setup-seen",false)&&!mini)showMediaSetup();
  }catch(e){ $("#obs-state").textContent=e.message; }
}
let obs = {connected:false,received:0};
$("#obs-form").onsubmit=async e=>{
  e.preventDefault();
  const password=$("#obs-password");
  try{await call("obsConnect",{port:$("#obs-port").valueAsNumber,password:password.value,remember:$("#obs-remember").checked});password.value="";}
  catch(err){error(err);}
};
$("#obs-disconnect").onclick=async()=>{await run("obsDisconnect");obsStreamingLock=false;renderQueue();pump();};
$("#launch-at-login").onchange=async e=>{
  try{await call("startup",{value:e.target.checked});}
  catch(err){e.target.checked=!e.target.checked;error(err);}
};
function obsTime(){return obs.seconds+(obs.paused?0:(Date.now()-obs.received)/1000);}
function obsActive(){return obs.connected&&(obs.recording||obs.streaming);}
function obsMessage(value){
  if(value.connected)obsStreamingLock=Boolean(value.streaming);
  obs={...value,received:Date.now()};
  $("#obs-state").textContent=value.message;
  if(value.port)$("#obs-port").value=value.port;
  $("#sidebar-status").textContent=value.connected?"OBS connected":"Local workspace";
  if(!streamId) $("#mini-state").textContent=obsActive()?value.message:"No stream loaded";
  updateTraySession();renderQueue();if(!obsStreamingLock)pump();
}
setInterval(()=>{if(!streamId&&obsActive()&&mini)$("#mini-clock").textContent=clock(obsTime());},500);
native?.addEventListener("message",event=>{
  const m=event.data;
  if(m.type==="reply"){
    const req=requests.get(m.id);
    if(!req)return;
    requests.delete(m.id);
    m.error?req.reject(new Error(m.error)):req.resolve(m.data);
  }else if(m.type==="mode") mode(m.mini,m.page);
  else if(m.type==="obs") obsMessage(m);
  else if(m.type==="obsRecording") observeRecording(m);
  else if(m.type==="remoteMark") capture(m.action);
  else if(m.type==="notice") toast(m.message);
  else if(m.type==="mediaToolsProgress"&&mediaSetupBusy) setMediaSetupMessage(m.message);
  else if(m.type==="hotkey") capture(m.action==="last30"?"30":"mark");
  else if(m.type==="progress" || m.type==="complete" || m.type==="failed") updateJob(m);
});
let youtube=null, streamId="", streamReady=false, ytLength=0, manualStart=null, playerState="No stream loaded";
let lastSnapshot=null, undoStack=[], redoMarkers=[], requestedReplay=null, miniReviewVideo=false, miniPlayerHidden=false;
function videoId(value){
  try{
    const u=new URL(value);
    if(!["https:","http:"].includes(u.protocol))return "";
    let id="";
    if(u.hostname==="youtu.be") id=u.pathname.split("/")[1];
    else if(u.hostname==="youtube.com" || u.hostname.endsWith(".youtube.com"))
      id=/^\/(?:live|shorts|embed)\//.test(u.pathname)?u.pathname.split("/")[2]:u.searchParams.get("v");
    return /^[\w-]{11}$/.test(id||"")?id:"";
  }catch{return "";}
}
function playerMessage(data){ youtube?.contentWindow.postMessage(data,playerOrigin); }
function loadStream(id){
  const url="https://www.youtube.com/watch?v="+id;
  $("#stream-url").value=$("#mini-stream-url").value=url;
  $("#mini-load").open=false;
  $("#mini-load-label").textContent="Change stream";
  $("#mini-stream-error").textContent="";
  if(id===streamId && streamReady){placePlayer();return;}
  streamId=id; streamReady=false; lastSnapshot=null; ytLength=0; manualStart=null;
  $("#precise").textContent="Set start"; PlayerStatus("Loading stream…"); $("#marker-message").textContent="";
  if(!youtube){
    youtube=document.createElement("iframe");
    youtube.src=playerOrigin+"/player.html";
    youtube.title="YouTube video player";
    youtube.allow="autoplay; encrypted-media; picture-in-picture; fullscreen";
    youtube.allowFullscreen=true;
    youtube.style.position="fixed";
    youtube.style.zIndex=3;
    document.body.insertBefore(youtube,$("#toast"));
  }else playerMessage({type:"load",id});
  placePlayer();
  renderHighlights();
}
function PlayerStatus(text){ playerState=text; $("#stream-state").textContent=text; $("#mini-state").textContent=text; }
function placePlayer(){
  if(!youtube)return;
  const visible=mini ? (prefs.miniVideo||miniReviewVideo)&&!miniPlayerHidden : currentPage==="marker";
  const toggle=$("#mini-toggle-player");
  toggle.hidden=!mini||!streamId;
  toggle.textContent=visible?"Hide player":"Show player";
  toggle.setAttribute("aria-pressed",String(visible));
  $("#mini-player").hidden=!mini||!visible;
  const target=mini?$("#mini-player"):$("#youtube-host");
  target.classList.toggle("player-present",visible);
  const bounds=target.getBoundingClientRect();
  Object.assign(youtube.style, visible && bounds.width ?
    {left:bounds.left+"px",top:bounds.top+"px",width:bounds.width+"px",height:bounds.height+"px",pointerEvents:"auto",visibility:"visible"} :
    {left:"-400px",top:"0",width:"320px",height:"220px",pointerEvents:"none",visibility:"hidden"});
  youtube.tabIndex=visible?0:-1;
}
new ResizeObserver(placePlayer).observe($("#youtube-host"));
new ResizeObserver(placePlayer).observe($("#mini-player"));
window.addEventListener("resize",placePlayer);
$("#content").addEventListener("scroll",placePlayer,{passive:true});
$("#mini").addEventListener("scroll",placePlayer,{passive:true});
function connectStreamInput(form, input, message, inMini=false){
  let pending;
  function loadInput(reportInvalid=false){
    clearTimeout(pending);
    const id=videoId(input.value.trim());
    if(!id){
      if(reportInvalid)message.textContent="Enter a valid YouTube live or replay URL.";
      return;
    }
    requestedReplay=null;
    if(inMini){
      miniReviewVideo=true;
      miniPlayerHidden=false;
    }
    loadStream(id);
  }
  form.onsubmit=e=>{e.preventDefault();loadInput(true);};
  input.addEventListener("input",e=>{
    clearTimeout(pending);
    const value=input.value;
    if(e.isComposing||!videoId(value.trim()))return;
    if(e.inputType==="insertFromPaste")loadInput();
    else pending=setTimeout(()=>{
      if(input.value===value)loadInput();
    },350);
  });
  return loadInput;
}
const streamInput=$("#stream-url");
const loadMainStream=connectStreamInput($("#stream-form"),streamInput,$("#marker-message"));
connectStreamInput($("#mini-stream-form"),$("#mini-stream-url"),$("#mini-stream-error"),true);
$("#mini-toggle-player").onclick=()=>{
  miniPlayerHidden=!$("#mini-player").hidden;
  if(!miniPlayerHidden)miniReviewVideo=true;
  placePlayer();
};
$("#mini-highlights").onclick=()=>run("restore",{page:"marker"});
function replayMarker(marker, showInMini=false){
  if(!marker.videoId)return toast("This marker has no YouTube link.");
  if(markerStatus(marker)==="New"){rememberMarkers();marker.status="Reviewed";updateMarkers();}
  if(showInMini){miniReviewVideo=true;miniPlayerHidden=false;placePlayer();}
  if(marker.videoId===streamId&&streamReady)playerMessage({type:"seek",time:marker.start});
  else{
    requestedReplay=marker;
    loadStream(marker.videoId);
  }
  if(showInMini)$("#mini-player").scrollIntoView({block:"nearest"});
}
$("#mini-recent").onclick=e=>{
  const button=e.target.closest("[data-mini-marker]");
  const marker=button&&highlights.find(h=>h.id===button.dataset.miniMarker);
  if(marker)replayMarker(marker,true);
};
$("#paste").onclick=async()=>{
  try{
    streamInput.value=await call("clipboardRead");
    loadMainStream(true);
  }catch{toast("Use Ctrl + V to paste the link.");}
  streamInput.focus();
};
window.addEventListener("message",e=>{
  if(e.origin!==playerOrigin || e.source!==youtube?.contentWindow)return;
  const m=e.data;
  if(m.type==="bridge"){playerMessage({type:"load",id:streamId});return;}
  if(m.type==="sample"){
    const sample=samples.get(m.request);
    if(sample){samples.delete(m.request);clearTimeout(sample.timer);sample.resolve(m);}
  }
  if(m.id!==streamId)return;
  if(m.type==="ready" || m.type==="position"){
    streamReady=true;
    if(requestedReplay?.videoId===streamId){
      const marker=requestedReplay;
      requestedReplay=null;
      playerMessage({type:"seek",time:marker.start});
    }
  }
  if(m.type==="error"){
    streamReady=false;
    const message=m.code===153?"YouTube could not verify the embedded player.":m.code==="network"?"Could not reach YouTube.":"This video may be private or may not allow embedded playback.";
    requestedReplay=null;
    $("#marker-message").textContent=$("#mini-stream-error").textContent=message;
    if(mini)$("#mini-load").open=true;
    PlayerStatus("Playback unavailable");return;
  }
  if(m.type==="state" || m.type==="position"){
    PlayerStatus(({0:"Ended",1:"Playing",2:"Paused",3:"Buffering",5:"Ready"})[m.state]||"Ready");
  }
  if(m.type==="position"){
    ytLength=Number(m.duration)||0;lastSnapshot=m;
    $("#yt-clock").textContent=$("#mini-clock").textContent=clock(m.time);
  }
});
function samplePlayhead(){
  if(!streamReady || !youtube)return Promise.reject(new Error("Load a YouTube video before marking."));
  if(lastSnapshot && lastSnapshot.id!==streamId)return Promise.reject(new Error("Wait for the video to load."));
  const request=uid();
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{samples.delete(request);reject(new Error("The player did not respond."));},1800);
    samples.set(request,{resolve,reject,timer});
    playerMessage({type:"sample",request});
  });
}
function rememberMarkers(){redoMarkers.length=0;undoStack.push(highlights.map(x=>({...x})));if(undoStack.length>25)undoStack.shift();}
function updateMarkers(){save("highlights",highlights);renderHighlights();renderRecent();renderObsProjects();updateTraySession();}
function sound(){
  if(!prefs.sound)return;
  try{
    const ac=new AudioContext(); const o=ac.createOscillator(),g=ac.createGain();
    o.connect(g);g.connect(ac.destination);o.frequency.value=670;g.gain.value=.045;
    o.start();g.gain.exponentialRampToValueAtTime(.001,ac.currentTime+.12);o.stop(ac.currentTime+.14);o.onended=()=>ac.close();
  }catch{}
}
let capturing=false;
async function capture(mode){
  if(mode==="redo"){
    if(!redoMarkers.length)return toast("No marker changes to redo.");
    undoStack.push(structuredClone(highlights));highlights=redoMarkers.pop();updateMarkers();toast("Marker change redone.");return;
  }
  if (mode==="undo") {
    if (!undoStack.length) return toast("No marker changes to undo.");
    redoMarkers.push(structuredClone(highlights));highlights=undoStack.pop();updateMarkers();toast("Marker change undone.");return;
  }
  if(capturing)return;
  capturing=true;
  try{
    const usingObs=!streamId && obsActive();
    const pos=usingObs?{id:"",time:obsTime()}:await samplePlayhead();
    if(pos.id!==streamId || !Number.isFinite(pos.time))throw new Error("Wait for the video to load.");
    const now=Math.max(0,Math.floor(pos.time));
    const session=(usingObs||obs.recording)?obs.session||"":"";
    const group=markerGroup({videoId:streamId,obsSession:session});
    let start=now,end=null,title="Highlight";
    if(mode==="precise"){
      if(manualStart?.group!==group){manualStart={time:now,group};$("#precise").textContent="Set end";toast("Start set at "+clock(now));return;}
      if(now<=manualStart.time)throw new Error("Move the playhead forward before setting the end.");
      start=manualStart.time;end=now;
    }else if(mode==="custom"){
      const before=$("#range-before").valueAsNumber,after=$("#range-after").valueAsNumber;
      if(!Number.isFinite(before)||!Number.isFinite(after)||before<0||after<0||before>7200||after>7200||before+after===0)
        throw new Error("Enter a valid before and after range.");
      start=Math.max(0,now-before);end=now+after;
    }else if(mode!=="mark"){
      const amt=Number(mode); start=Math.max(0,now-Math.abs(amt));end=amt<0?now+Math.abs(amt):now;
    }
    if(end!==null && ytLength>0 && ytLength>=now)end=Math.min(end,ytLength);
    if(end!==null && end<=start)throw new Error("There’s no playable range at that position.");
    if(highlights.some(h=>markerGroup(h)===group && h.start===start && h.end===end))throw new Error("That marker is already saved.");
    rememberMarkers();
    highlights.unshift({id:uid(),start,end,title,videoId:streamId,videoUrl:streamId?"https://www.youtube.com/watch?v="+streamId:"",obsSession:session,createdAt:new Date().toISOString()});
    if(mode==="precise") {manualStart=null;$("#precise").textContent="Set start";}
    updateMarkers();sound();toast("Highlight saved at "+clock(start));
  }catch(e){error(e);}finally{capturing=false;}
}
$$("[data-capture]").forEach(el=>el.onclick=()=>capture(el.dataset.capture));
const selected=new Set();
function visibleMarkers(){return streamId?highlights.filter(h=>!h.videoId || h.videoId===streamId):highlights;}
function renderHighlights(){
  const visible=visibleMarkers();
  $("#highlight-count").textContent=visible.length;
  $("#mini-recent").innerHTML=visible.slice(0,2).map(h=>h.videoId?
    '<button type="button" class="button quiet" data-mini-marker="'+escapeHtml(h.id)+'" title="Replay marker"><time>'+clock(h.start)+'</time><span>'+escapeHtml(h.title)+'</span></button>':
    '<div>'+clock(h.start)+' · '+escapeHtml(h.title)+'</div>').join("") || "No recent highlights";
  renderInbox();
  $("#highlights").innerHTML=visible.length?visible.map(h=>
    '<div class="highlight-row" data-id="'+escapeHtml(h.id)+'"><input type="checkbox" aria-label="Select highlight" '+(selected.has(h.id)?'checked':'')+
    '><div class="highlight-main"><input type="text" aria-label="Highlight name" value="'+escapeHtml(h.title)+
    '"><small>'+clock(h.start)+(h.end!==null?' – '+clock(h.end)+' · '+clock(h.end-h.start):' · Point marker')+
    (h.moderator?' · '+escapeHtml(h.moderator):'')+'</small></div><div class="actions"><button class="icon-button" title="Preview marker" aria-label="Preview marker" data-marker-action="preview">'+icon("play")+
    '</button><button class="button" data-marker-action="edit">Edit</button><button class="button" data-marker-action="duplicate">Duplicate</button><button class="icon-button" title="Delete marker" aria-label="Delete marker" data-marker-action="delete">'+icon("trash")+'</button></div></div>').join("") :
    '<div class="empty"><strong>No highlights yet</strong><span>Mark a moment while watching a stream, or import existing timestamps.</span></div>';
}
$("#highlights").onchange=e=>{
  const item=e.target.closest("[data-id]"); if(!item)return;
  const h=highlights.find(x=>x.id===item.dataset.id); if(!h)return;
  if(e.target.type==="checkbox"){ e.target.checked?selected.add(h.id):selected.delete(h.id);return;}
  if(e.target.type==="text"){rememberMarkers();h.title=e.target.value.trim()||"Highlight";updateMarkers();}
};
$("#highlights").onclick=e=>{
  const button=e.target.closest("[data-marker-action]");
  if(!button)return;
  const h=highlights.find(x=>x.id===button.closest("[data-id]").dataset.id);
  if(!h)return;
  if(button.dataset.markerAction==="edit"){ editMarker(h); return; }
  if(button.dataset.markerAction==="preview")replayMarker(h);
  else{
    rememberMarkers();
    if(button.dataset.markerAction==="delete"){highlights=highlights.filter(x=>x.id!==h.id);selected.delete(h.id);}
    else highlights.unshift({...h,id:uid(),title:h.title+" copy",createdAt:new Date().toISOString()});
    updateMarkers();
  }
};
function editMarker(item){
  const box=$("#marker-dialog"),from=$("#marker-edit-start"),to=$("#marker-edit-end");
  from.value=clock(item.start,true);
  to.value=item.end===null?"":clock(item.end,true);
  $("#marker-edit-moderator").value=item.moderator||"";
  to.setCustomValidity("");
  $("#marker-edit-form").onsubmit=e=>{
    e.preventDefault();
    const start=parseClock(from.value),end=to.value.trim()?parseClock(to.value):null;
    if(!Number.isFinite(start)||(end!==null&&(!Number.isFinite(end)||end<=start))){
      to.setCustomValidity("Enter valid timestamps with the end after the start.");
      to.reportValidity();
      return;
    }
    rememberMarkers();item.start=start;item.end=end;item.moderator=$("#marker-edit-moderator").value.trim();box.close();updateMarkers();
  };
  from.oninput=to.oninput=()=>to.setCustomValidity("");
  box.showModal();
}
function csvRows(text){
  const rows=[];let row=[],cell="",quoted=false;
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}
    else if(c===","&&!quoted){row.push(cell);cell="";}
    else if(c==="\n"&&!quoted){row.push(cell.replace(/\r$/,""));rows.push(row);row=[];cell="";}
    else cell+=c;
  }
  if(cell||row.length){row.push(cell.replace(/\r$/,""));rows.push(row);}
  return rows;
}
function markerTime(value){return value!==""&&value!=null&&Number.isFinite(Number(value))?Number(value):parseClock(String(value||"").length<6?"00:"+value:String(value||""));}
async function readMarkerFile(file){
  const text=await file.text();
  let rows;
  if(file.name.toLowerCase().endsWith(".csv")){
    const [header,...cells]=csvRows(text);
    if(!header)throw new Error("Empty CSV");
    rows=cells.map(row=>Object.fromEntries(header.map((name,i)=>[name.trim().toLowerCase(),row[i]])));
  }else{
    const data=JSON.parse(text);
    rows=Array.isArray(data)?data:data?.clips||data?.highlights;
  }
  if(!Array.isArray(rows))throw new Error("Expected a CueMinta marker file");
  return rows.flatMap(v=>{
    if(!v||typeof v!=="object")return [];
    const start=markerTime(v.start??v.seconds),endValue=v.end;
    const end=endValue==null||endValue===""?null:markerTime(endValue);
    if(!Number.isFinite(start)||start<0||(end!==null&&(!Number.isFinite(end)||end<=start)))return [];
    const link=v.videoUrl||v["youtube url"]||v.url||"",key=v.videoId||v["video id"]||"";
    const id=videoId(link)||(/^[\w-]{11}$/.test(key)?key:"");
    const date=Date.parse(v.createdAt||v.createdat||v.marked_utc);
    return [{id:uid(),start,end,title:String(v.title||v.name||"Highlight"),moderator:String(v.moderator||v["created by"]||v.author||"").trim(),
      status:markerStatuses.includes(v.status)?v.status:"New",category:markerCategories.includes(v.category)?v.category:"",
      favorite:v.favorite===true||v.favorite==="true",videoId:id,obsSession:typeof v.obsSession==="string"?v.obsSession:"",
      videoUrl:id?"https://www.youtube.com/watch?v="+id:"",createdAt:Number.isFinite(date)?new Date(date).toISOString():new Date().toISOString()}];
  });
}
$("#marker-import").onchange=async e=>{
  const files=[...e.target.files];if(!files.length)return;
  try{
    const results=await Promise.allSettled(files.map(readMarkerFile));
    const imported=results.flatMap(entry=>entry.status==="fulfilled"?entry.value:[]);
    const skipped=results.filter(entry=>entry.status==="rejected"||!entry.value.length).length;
    if(!imported.length)throw new Error("No valid timestamps found in the selected files.");
    rememberMarkers();
    highlights=imported.concat(highlights);updateMarkers();
    toast("Imported "+imported.length+" highlights."+(skipped?" "+skipped+" file"+(skipped===1?" was":"s were")+" skipped.":""));
  }catch(e){error(e);}finally{e.target.value="";}
};
$("#inbox-import").onchange=$("#marker-import").onchange;
function chosenMarkers(){const visible=visibleMarkers();return selected.size?visible.filter(h=>selected.has(h.id)):visible;}
$("#marker-export").onclick=()=>{
  const clips=chosenMarkers(); if(!clips.length)return toast("No highlights to export.");
  const format=$("#marker-format").value;
  const csv=q=>'"'+String(q??"").replace(/"/g,'""')+'"';
  const data=format==="json"?JSON.stringify({app:"CueMinta",version:1,clips},(key,value)=>key==="sourcePath"?undefined:value,2):format==="losslesscut"?clips.map(h=>[h.start,h.end,csv(h.title)].join(",")).join("\r\n"):format==="csv"?
    ["title,start,end,youtube url,created by,category,status,favorite,createdAt",...clips.map(h=>[h.title,h.start,h.end,h.videoUrl,h.moderator,h.category,markerStatus(h),Boolean(h.favorite),h.createdAt].map(csv).join(","))].join("\r\n"):
    clips.map(h=>clock(h.start)+(h.end!==null?" – "+clock(h.end):"")+" · "+h.title+(h.videoId?" · https://youtu.be/"+h.videoId+"?t="+Math.floor(h.start):"")).join("\n");
  const url=URL.createObjectURL(new Blob([data],{type:format==="json"?"application/json":"text/plain"}));
  const a=document.createElement("a");a.href=url;a.download="cueminta-highlights."+(format==="losslesscut"?"csv":format);a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
$("#marker-share").onclick=async()=>{
  const list=chosenMarkers();
  if(!list.length)return toast("No highlights to copy.");
  try{await call("clipboardWrite",{text:list.map(h=>h.title+" · "+clock(h.start)+(h.end!==null?"–"+clock(h.end):"")+(h.videoId?" · https://youtu.be/"+h.videoId+"?t="+Math.floor(h.start):"")).join("\n")});toast("Highlights copied.");}
  catch{toast("Clipboard unavailable. Export the highlights as JSON.",true);}
};


const localVideo=$("#local-video"), frameImage=$("#local-frame"), overlay=$("#region-overlay"), out=$("#output-canvas"), stage=$("#source-stage");
const layouts=[["top","Facecam top"],["bottom","Facecam bottom"],["floating","Floating"],["split","Equal split"],["game","Gameplay only"],["original","Original"],["blur","Blurred backdrop"],["reaction","Reaction"],["side","Side by side"]];
let smartPreview=null, clipCuts=[], framePoints=[];
let source=null, playhead=0, start=0, end=60, frameMode=false, rangePlaying=false, activeRegion="face", crop={face:null,game:null};
let activeLayout="top", activeFraming="fit", frameVersion=0, frameBusy=false, framePending=null, drag=null;
let projects = load("editor-projects",{});
let proxy=null, previewRequest=null, previewBusy=false, zoom=1;
function even(value){return Math.floor(value/2)*2;}
function geometry(name,w,h,options={}){
  const game=[0,0,w,h], result=[["game",game]];
  if(name==="original")return [["original",game]];
  if(name==="game")return result;
  if(name==="blur")return [["blur",game],["game",game]];
  if(name==="side"){
    const gw=even(w*.6);
    return [["game",[0,0,gw,h]],["face",[gw,0,w-gw,h]]];
  }
  if(name==="custom"&&options.template?.game){
    const boxes=[["game",templateBox(options.template.game,w,h)]];
    if(options.template.face)boxes.push(["face",templateBox(options.template.face,w,h)]);
    return boxes;
  }
  if(name==="floating"){
    const size=options.faceSize??32;
    const fw=even(w*size/100),fh=even(h*size/160),margin=even(w*.035);
    const x=margin+even((w-fw-2*margin)*(options.faceX??100)/100);
    const y=margin+even((h-fh-2*margin)*(options.faceY??100)/100);
    return [...result,["face",[x,y,fw,fh]]];
  }
  const face=even(h*(name==="split"?.5:name==="reaction"?.7:.25));
  return name==="bottom"?[["game",[0,0,w,h-face]],["face",[0,h-face,w,face]]]:
    [["face",[0,0,w,face]],["game",[0,face,w,h-face]]];
}
function dimensions(ratio=$("#aspect").value,q=Number($("#quality").value),info=source){
  if(ratio==="Original" && info) {
    const scale=Math.min(q/Math.min(info.width,info.height),4096/Math.max(info.width,info.height));
    return [Math.min(4096,Math.max(144,even(info.width*scale))),Math.min(4096,Math.max(144,even(info.height*scale)))];
  }
  const [x,y]=(ratio==="Original"?"9:16":ratio).split(":").map(Number);
  const long=2*Math.round((q*Math.max(x,y)/Math.min(x,y))/2);
  return x>=y?[long,q]:[q,long];
}


function selectedLayout(){
  updateLayoutControls();renderTemplates(activeTemplate?.id);
  $("#layouts").innerHTML=layouts.map(([id,label])=>{
    const tiles=geometry(id,100,120).map(([kind,[x,y,w,h]])=>'<i class="'+(kind.startsWith("face")?"face":"")+
      '" style="left:'+x+'%;top:'+y/1.2+'%;width:'+w+'%;height:'+h/1.2+'%"></i>').join("");
    return '<button class="layout-choice" data-layout="'+id+'" aria-pressed="'+(id===activeLayout)+'"><span class="layout-diagram">'+tiles+'</span><span>'+label+'</span></button>';
  }).join("");
}
$("#layouts").onclick=e=>{
  const button=e.target.closest("[data-layout]");if(!button)return;
  activeLayout=button.dataset.layout;activeTemplate=null;renderTemplates();
  selectedLayout();saveProject();drawOutput();
};
$$("[data-framing]").forEach(el=>el.onclick=()=>{
  activeFraming=el.dataset.framing;
  $$("[data-framing]").forEach(b=>b.setAttribute("aria-pressed",String(b===el)));
  saveProject();drawOutput();
});
$("#export-preset").onchange=()=>{
  const preset=$("#export-preset").value;
  if(preset!=="custom"){
    $("#aspect").value=preset==="landscape"?"16:9":"9:16";
    $("#quality").value="1080";
  }
  saveProject();drawOutput();
};
["aspect","quality","encoder"].forEach(id=>$("#"+id).onchange=()=>{
  if(id!=="encoder")$("#export-preset").value="custom";
  saveProject();drawOutput();
});
function loadExportSettings(config){
  $("#export-preset").value=config?.preset||"custom";
  $("#aspect").value=config?.aspect||prefs.exportAspect;
  $("#quality").value=config?.quality||prefs.exportQuality;
  $("#encoder").value=config?.encoder??"";
}
$("#use-export-defaults").onclick=()=>{
  loadExportSettings();
  saveProject();drawOutput();
};
function saveProject(skipHistory=false){
  if(!source||trimGesture)return;
  const config=editorConfig();
  const draft=sourceDrafts().find(d=>d.id===activeDraftId);
  if(draft){
    if(!skipHistory)recordEditorChange(draft.config,config);
    draft.config=config;saveDraftLibrary();
    const details=$('#draft-list [data-draft-row="'+CSS.escape(draft.id)+'"] small');
    if(details)details.textContent=clock(config.start,true)+" – "+clock(config.end,true)+" · "+config.aspect;
  }else{
    if(!skipHistory)recordEditorChange(projects[source.path],config);
    projects[source.path]=config;
    save("editor-projects",projects);
  }
  showHistory();
}
function setSource(info, importedSettings=null){
  activeDraftId=null;draftSelection.clear();
  cancelPlaybackPreview();localVideo.pause();rangePlaying=false;proxy=null;frameVersion++;framePending=null;
  const project=importedSettings||projects[info.path];
  setStudioView("edit");source=info;frameMode=false;playhead=0;setZoom(1);$("#audio-waveform").hidden=true;
  frameImage.hidden=true;frameImage.removeAttribute("src");
  const initialEnd=Math.min(info.duration||60,60);
  start=project?.start??0;
  end=Math.min(project?.end??initialEnd,info.duration||Infinity);
  if(!Number.isFinite(start)||!Number.isFinite(end)||start<0||end-start<.001){start=0;end=initialEnd;}
  playhead=start;
  crop={face:project?.crop?.face??null,game:project?.crop?.game??[0,0,info.width,info.height]};
  clipCuts=structuredClone(project?.cuts||[]);framePoints=structuredClone(project?.framingKeys||[]);
  restoreLayout(project);activeFraming=project?.framing||"fit";
  loadMode(project);loadLayoutOptions(project);
  loadExportSettings(project);
  $("#source-title").textContent=info.name+" · "+info.width+" × "+info.height+(info.duration?" · "+clock(info.duration):"");
  $("#source-empty").hidden=true;overlay.hidden=false;frameImage.hidden=true;localVideo.hidden=false;
  $("#preview-mode").textContent="";
  localVideo.src=info.url;
  $("#scrub").max=info.duration||1;
  const i=recentProjects.findIndex(p=>p.path===info.path);if(i>=0)recentProjects.splice(i,1);
  recentProjects.unshift({path:info.path,name:info.name,width:info.width,height:info.height,duration:info.duration,updated:new Date().toISOString()});
  if(recentProjects.length>20)recentProjects.length=20;
  save("projects",recentProjects);
  selectedLayout();renderRegionStatus();updateTrim();updateClock();renderDrafts();updateMakeAnother();updateAlignment();go("studio");
  scanScroll=0;
  $("#studio-scan").scrollTop=0;
  window.refreshSmartScan?.();
  window.refreshEditTools?.(true);
  clearSmartPreview();
  showFilmstrip(info);
  if(!projects[info.path])saveProject(true);
  setPresetButtons();showHistory();
  $$("[data-framing]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.framing===activeFraming)));
  drawOutput();
}
async function chooseRecording(){
  if(!requireMediaTools())return;
  try{const result=await call("pick");if(result)setSource(result);}
  catch(e){error(e);}
}
$("#overview-import").onclick=chooseRecording;
$("#import-recording").onclick=chooseRecording;
stage.addEventListener("dragover",e=>{if(e.dataTransfer.types.includes("Files"))e.preventDefault();});
stage.addEventListener("drop",async e=>{
  e.preventDefault();
  if(!requireMediaTools())return;
  if(!native?.postMessageWithAdditionalObjects)return chooseRecording();
  if(e.dataTransfer.files.length!==1)return toast("Drop one recording.");
  try{const info=await call("drop",{},[e.dataTransfer.files[0]]);if(info)setSource(info);}
  catch(err){error(err);}
});
async function openRecording(path, project){
  if(!requireMediaTools())return false;
  try{const result=await call("openSource",{path});setSource(result,project);return true;}
  catch(e){error(e);return false;}
}
localVideo.addEventListener("loadeddata",()=>{
  if(!source||frameMode)return;
  if(!proxy&&!previewRequest) seek(start);
  drawOutput();
});
localVideo.addEventListener("error",()=>{
  if(!source || (localVideo.getAttribute("src")!==source.url && !proxy))return;
  const failedProxy=Boolean(proxy);proxy=null;if(failedProxy)toast("This preview could only load a still frame.",true);
  frameMode=true;localVideo.hidden=true;frameImage.hidden=!frameImage.getAttribute("src");
  $("#preview-mode").textContent="Frame preview";
  requestFrame(playhead);
});
localVideo.addEventListener("play",()=>{
  $("#toggle-play").innerHTML=icon("pause");
  const tick=()=>{
    if(localVideo.paused)return;drawOutput();
    localVideo.requestVideoFrameCallback?localVideo.requestVideoFrameCallback(tick):requestAnimationFrame(tick);
  };
  tick();
});
localVideo.addEventListener("pause",()=>{$("#toggle-play").innerHTML=icon("play");drawOutput();});
localVideo.addEventListener("timeupdate",()=>{
  if(frameMode||!source)return;
  playhead=(proxy?.start||0)+localVideo.currentTime;
  const removed=!smartPreview&&rangePlaying&&clipCuts.find(item=>playhead>=item.start&&playhead<item.end);
  if(removed){if(removed.end>=end)finishRangePreview();else continueRangePreview(removed.end);return;}
  if(rangePlaying && playhead>=(smartPreview?.end??end)){
    finishRangePreview();
    return;
  }
  updateClock();
  drawOutput();
});
localVideo.addEventListener("seeked",drawOutput);
function continueRangePreview(position){
  seek(position);
  if(frameMode)playFallback(position,Math.min(90,(smartPreview?.end??end)-position));
  else if(localVideo.paused)localVideo.play().catch(error);
}
function finishRangePreview(){
  if($("#loop-range").checked){
    const from=smartPreview?.start??(clipCuts.length?ClipSequence.ranges({start,end,cuts:clipCuts})[0]?.start:start);
    if(from!==undefined){continueRangePreview(from);return;}
  }
  localVideo.pause();
  rangePlaying=false;
  seek(smartPreview?.end??end);
}
localVideo.addEventListener("ended",()=>{
  const reached=proxy?Math.min(proxy.end,source?.duration||proxy.end):playhead;
  if(rangePlaying){
    if(proxy&&reached+.001<(smartPreview?.end??end))continueRangePreview(reached);
    else finishRangePreview();
  }else if(proxy){playhead=reached;updateClock();}
});
frameImage.onload=()=>{if(frameMode){frameImage.hidden=false;drawOverlay();drawOutput();}};
function updateClock(){
  if(framePoints.length)drawOverlay();
  $("#media-clock").textContent=clock(playhead)+" / "+clock(source?.duration||0);
  $("#scrub").value=playhead;
}
function seek(position){
  if(!source)return;
  cancelPlaybackPreview();
  playhead=Math.max(0,Math.min(source.duration||position,position));
  updateClock();
  if(proxy && (playhead<proxy.start || playhead>=proxy.end)){
    localVideo.pause();proxy=null;frameMode=true;localVideo.hidden=true;frameImage.hidden=false;
  }
  if(frameMode)requestFrame(playhead);
  else if(localVideo.readyState>=1)localVideo.currentTime=playhead-(proxy?.start||0);
}
async function requestFrame(position){
  if(!source)return;
  framePending={path:source.path,purpose:"preview",time:Math.max(0,Math.min(position,source.duration?source.duration-0.05:position))};
  if(frameBusy)return;
  frameBusy=true;
  while(framePending){
    const req=framePending; framePending=null;const version=frameVersion;
    try{
      const url=await call("frame",req);
      if(version===frameVersion && !framePending){frameImage.src=url;}
    }catch(e){if(version===frameVersion&&!framePending)error(e);}
  }
  frameBusy=false;
}
async function playFallback(position, limit){
  if(!source)return;
  const length=Math.min(limit,source.duration?source.duration-position:limit);
  if(length<=0)return toast("The playhead is at the end of the recording.");
  previewRequest={info:source,position,length};
  $("#preview-mode").textContent="Preparing playback…";
  if(previewBusy)return;
  previewBusy=true;
  try{
    while(previewRequest){
      const request=previewRequest,{info,position,length}=request;
      try{
        const url=await call("previewVideo",{path:info.path,time:position,length});
        if(previewRequest!==request)continue;
        if(source!==info||currentPage!=="studio"||studioView!=="edit"||mini)continue;
        proxy={start:position,end:position+length};frameMode=false;
        frameImage.hidden=true;localVideo.hidden=false;localVideo.src=url;
        $("#preview-mode").textContent="Playback preview";
        await localVideo.play();
      }catch(e){
        if(previewRequest===request){
          $("#preview-mode").textContent=proxy?"Playback preview":"Frame preview";
          error(e);
        }
      }finally{
        if(previewRequest===request)previewRequest=null;
      }
    }
  }finally{previewBusy=false;}
}
function cancelPlaybackPreview(){
  if(!previewRequest)return;
  previewRequest=null;
  $("#preview-mode").textContent=proxy?"Playback preview":frameMode?"Frame preview":"";
}
$("#toggle-play").onclick=async()=>{
  if(!source)return toast("Import a recording first.");
  if(previewRequest){cancelPlaybackPreview();rangePlaying=false;return;}
  if(smartPreview && localVideo.paused){
    if(!rangePlaying)return playSmartRange(smartPreview,smartPreview.title);
    return continueRangePreview(playhead);
  }
  if(smartPreview){localVideo.pause();return;}
  if(frameMode || (proxy && localVideo.ended)){rangePlaying=false;return playFallback(playhead,30);}
  try{rangePlaying=false;if(localVideo.paused)await localVideo.play();else localVideo.pause();}catch(e){error(e);}
};
$("#step-back").onclick=()=>{clearSmartPreview();localVideo.pause();seek(playhead-1/(source?.fps||30));};
$("#step-next").onclick=()=>{clearSmartPreview();localVideo.pause();seek(playhead+1/(source?.fps||30));};
$("#media-fullscreen").onclick=()=>stage.requestFullscreen().catch(error);
$("#scrub").oninput=e=>{clearSmartPreview();localVideo.pause();seek(Number(e.target.value));};
function clearSmartPreview(){
  if(!smartPreview)return;
  smartPreview=null;rangePlaying=false;$("#scan-reviewing").hidden=true;
}
async function playSmartRange(range,title){
  if(!markerRange(range,source?.duration)||!source)return;
  localVideo.pause();setStudioView("edit");
  const review={start:range.start,end:range.end,title};
  smartPreview=review;
  $("#scan-reviewing").textContent="Reviewing "+title;
  $("#scan-reviewing").hidden=false;
  seek(review.start);
  rangePlaying=true;
  if(frameMode)return playFallback(review.start,Math.min(90,review.end-review.start));
  try{await localVideo.play();}
  catch(e){if(smartPreview===review){rangePlaying=false;error(e);}}
}
$("#preview-range").onclick=async()=>{
  clearSmartPreview();
  if(!source)return toast("Import a recording first.");
  const from=clipCuts.length?ClipSequence.ranges({start,end,cuts:clipCuts})[0]?.start:start;
  if(from===undefined)return toast("Restore part of the clip before previewing.");
  seek(from);
  if(frameMode){rangePlaying=true;return playFallback(from,Math.min(90,end-from));}
  rangePlaying=true;try{await localVideo.play();}catch(e){rangePlaying=false;error(e);}
};
async function showFilmstrip(info){
  const container=$("#filmstrip");
  container.hidden=true;container.replaceChildren();
  if(!info.duration)return;
  await new Promise(r=>setTimeout(r,350));
  for(let i=0;i<6 && source===info;i++){
    try{
      const url=await call("frame",{path:info.path,purpose:"strip",time:info.duration*i/6});
      if(source!==info)return;
      const img=document.createElement("img");img.src=url;img.alt="";container.append(img);container.hidden=false;
    }catch{return;}
  }
}
function updateTrim(){
  window.decorateClipTimeline?.();
  const wave=$("#audio-waveform");
  if(wave.dataset.range!==start+":"+end)wave.hidden=true;
  $("#clip-start").value=clock(start,true);$("#clip-end").value=clock(end,true);
  $("#clip-duration").textContent=clock(clipCuts.length?ClipSequence.ranges({start,end,cuts:clipCuts}).reduce((total,part)=>total+part.end-part.start,0):end-start,true);
  updateExportSummary(...dimensions());
  const total=source?.duration||Math.max(end,1);
  const from=100*Math.min(1,start/total),to=100*Math.min(1,end/total);
  $("#selected-range").style.left=from+"%";$("#selected-range").style.width=Math.max(0,to-from)+"%";
  $('[data-handle="start"]').style.left=from+"%";$('[data-handle="end"]').style.left=to+"%";
}
function setRange(from,to,quiet=false){
  if(!Number.isFinite(from)||!Number.isFinite(to)||from<0||to<=from||(source?.duration&&to>source.duration+.00001)){
    if(!quiet)toast("Enter a start before the end, within the recording.",true);
    updateTrim();return false;
  }
  start=from;end=to;updateTrim();saveProject();return true;
}
$("#clip-start").onchange=e=>setRange(parseClock(e.target.value),end);
$("#clip-end").onchange=e=>setRange(start,parseClock(e.target.value));
$$("[data-set-time]").forEach(b=>b.onclick=()=>b.dataset.setTime==="start"?setRange(playhead,end):setRange(start,playhead));
$$("[data-adjust]").forEach(b=>b.onclick=()=>setRange(start,Math.min(source?.duration||Infinity,end+Number(b.dataset.adjust)*Number($("#trim-step").value))));
$$("[data-handle]").forEach(handle=>{
  const adjust=position=>handle.dataset.handle==="start"?setRange(Math.max(0,Math.min(end-.001,position)),end,true):setRange(start,Math.max(start+.001,Math.min(source.duration,position)),true);
  handle.onpointerdown=e=>{if(source?.duration){trimGesture=true;handle.setPointerCapture(e.pointerId);}};
  handle.onlostpointercapture=()=>{if(trimGesture){trimGesture=false;saveProject();}};
  handle.onpointermove=e=>{
    if(!handle.hasPointerCapture(e.pointerId)||!source?.duration)return;
    const box=$("#timeline").getBoundingClientRect();adjust((e.clientX-box.left)/box.width*source.duration);
  };
  handle.onkeydown=e=>{
    if(!source?.duration||!["ArrowLeft","ArrowRight"].includes(e.key))return;
    e.preventDefault();adjust((handle.dataset.handle==="start"?start:end)+(e.key==="ArrowLeft"?-1:1)*(e.shiftKey?5:1));
  };
});
$("#use-marker").onclick=()=>{
  if(!source)return toast("Open the matching recording first.");
  const item=visibleMarkers().filter(marker=>marker.videoId).sort((a,b)=>(Date.parse(b.createdAt)||0)-(Date.parse(a.createdAt)||0))[0];
  if(!item)return toast("Save or import a YouTube marker first.");
  const range=markerForSource(item);
  const to=range.end??Math.min(source.duration||Infinity,range.start+(end-start));
  if(setRange(range.start,to)){seek(range.start);toast("Marker applied to the recording.");}
};
function fullCrop(){return source?[0,0,source.width,source.height]:[0,0,2,2];}
function renderRegionStatus(){
  $("#region-status").textContent=editorCrop().face?"Facecam and gameplay set":source?"Gameplay ready":"";
  $$("[data-region]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.region===activeRegion)));
  drawOverlay();drawOutput();
}
$$("[data-region]").forEach(b=>b.onclick=()=>{activeRegion=b.dataset.region;renderRegionStatus();});
$("#reset-region").onclick=()=>{if(!source)return;writeRegion(activeRegion==="game"?fullCrop():null);saveProject();renderRegionStatus();};
function setZoom(value){
  zoom=Math.max(1,Math.min(3,value));
  localVideo.style.transform=frameImage.style.transform="scale("+zoom+")";
  $("#zoom-reset").textContent=Math.round(zoom*100)+"%";
  drawOverlay();
}
$("#zoom-out").onclick=()=>setZoom(zoom-.25);
$("#zoom-in").onclick=()=>setZoom(zoom+.25);
$("#zoom-reset").onclick=()=>setZoom(1);
function viewport(){
  const w=overlay.clientWidth,h=overlay.clientHeight;
  const scale=Math.min(w/source.width,h/source.height)*zoom;
  return {x:(w-source.width*scale)/2,y:(h-source.height*scale)/2,s:scale};
}
function editorCrop(time=playhead){
  return ClipSequence.cropAt({crop,framingKeys:framePoints},time);
}
function writeRegion(rect){writeRegions({[activeRegion]:rect});}
function writeRegions(changes){
  const point=framePoints.find(item=>Math.abs(item.time-playhead)<.04);
  if(point)Object.assign(point.crop,changes);
  else if(framePoints.length&&playhead>=framePoints[0].time){
    if(framePoints.length>=24)return;
    const updated={...structuredClone(editorCrop()),...changes};
    framePoints.push({time:ClipSequence.ms(playhead),crop:updated});
    framePoints.sort((a,b)=>a.time-b.time);
  }else Object.assign(crop,changes);
}

function drawOverlay(){
  if(!source||!overlay.clientWidth)return;
  const w=overlay.clientWidth,h=overlay.clientHeight,dpr=devicePixelRatio;
  if(overlay.width!==Math.round(w*dpr)||overlay.height!==Math.round(h*dpr)){overlay.width=Math.round(w*dpr);overlay.height=Math.round(h*dpr);}
  const ctx=overlay.getContext("2d"),v=viewport();
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
  for(const key of ["game","face"]){
    const rect=editorCrop()[key];if(!rect)continue;
    const [x,y,cw,ch]=rect;const left=v.x+x*v.s,top=v.y+y*v.s,rw=cw*v.s,rh=ch*v.s;
    ctx.strokeStyle=ctx.fillStyle=key==="face"?"#ff365b":"#60a5fa";
    ctx.lineWidth=key===activeRegion?2:1;
    ctx.strokeRect(left,top,rw,rh);
    if(key===activeRegion)window.drawRegionHandles?.(ctx,left,top,rw,rh,w,h);
  }
}
function pointer(e){
  const box=overlay.getBoundingClientRect(),v=viewport();
  const x=(e.clientX-box.left-v.x)/v.s,y=(e.clientY-box.top-v.y)/v.s;
  return {x:Math.round(x),y:Math.round(y),t:12/v.s};
}
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
function regionEdges(p,rect){
  if(!rect)return null;
  const [x,y,w,h]=rect;
  if(p.x<x-p.t||p.x>x+w+p.t||p.y<y-p.t||p.y>y+h+p.t)return null;
  return [Math.abs(p.x-x)<p.t?-1:Math.abs(p.x-x-w)<p.t?1:0,
    Math.abs(p.y-y)<p.t?-1:Math.abs(p.y-y-h)<p.t?1:0];
}

overlay.onpointerdown=e=>{
  if(!source||e.button!==0)return;
  const p=pointer(e);
  if(p.x<0||p.y<0||p.x>source.width||p.y>source.height)return;
  localVideo.pause();
  const rect=editorCrop()[activeRegion]?.slice();
  let kind="new",edgeX=0,edgeY=0;
  if(rect){
    const [x,y,w,h]=rect;
    if(p.x>=x-p.t&&p.x<=x+w+p.t&&p.y>=y-p.t&&p.y<=y+h+p.t){
      edgeX=Math.abs(p.x-x)<p.t?-1:Math.abs(p.x-x-w)<p.t?1:0;
      edgeY=Math.abs(p.y-y)<p.t?-1:Math.abs(p.y-y-h)<p.t?1:0;
      kind=edgeX||edgeY?"resize":"move";
      if(activeRegion==="game"&&x===0&&y===0&&w===source.width&&h===source.height&&kind==="move")kind="new";
    }
  }
  drag={p,rect,kind,edgeX,edgeY};
  overlay.setPointerCapture(e.pointerId);
};
overlay.onpointermove=e=>{
  if(!source)return;
  if(!drag||!overlay.hasPointerCapture(e.pointerId)){
    const edge=regionEdges(pointer(e),editorCrop()[activeRegion]);
    const [x,y]=edge||[0,0];
    overlay.style.cursor=x&&y?(x===y?"nwse-resize":"nesw-resize"):x?"ew-resize":y?"ns-resize":edge?"move":"crosshair";
    return;
  }
  const p=pointer(e),dx=p.x-drag.p.x,dy=p.y-drag.p.y;
  let rect;
  if(drag.kind==="new"){
    const x=clamp(p.x,0,source.width),y=clamp(p.y,0,source.height);
    rect=[Math.min(x,drag.p.x),Math.min(y,drag.p.y),Math.abs(x-drag.p.x),Math.abs(y-drag.p.y)];
  }else{
    const [x,y,w,h]=drag.rect;
    if(drag.kind==="move")rect=[clamp(x+dx,0,source.width-w),clamp(y+dy,0,source.height-h),w,h];
    else{
      const l=drag.edgeX<0?clamp(x+dx,0,x+w-2):x, r=drag.edgeX>0?clamp(x+w+dx,x+2,source.width):x+w;
      const t=drag.edgeY<0?clamp(y+dy,0,y+h-2):y,b=drag.edgeY>0?clamp(y+h+dy,y+2,source.height):y+h;
      rect=[l,t,r-l,b-t];
    }
  }
  if(rect[2]>=2&&rect[3]>=2){writeRegion(rect);renderRegionStatus();}
};
overlay.onlostpointercapture=()=>{if(drag){drag=null;saveProject();window.refreshEditTools?.();}};
new ResizeObserver(()=>{drawOverlay();drawOutput();}).observe(stage);
function drawOutput(){
  const [w,h]=dimensions();
  updateExportSummary(w,h);
  paintOutput(out,source?editorConfig():null,playhead);
  if(source)window.drawSafeArea?.();
  window.drawClipComparison?.();
}
function paintOutput(canvas,config,time){
  const [w,h]=config?dimensions(config.aspect,Number(config.quality),source):dimensions();
  const scale=390/Math.max(w,h);
  if(canvas.width!==Math.round(w*scale)||canvas.height!==Math.round(h*scale)){
    canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);
  }
  const c=canvas.getContext("2d");
  c.fillStyle="#090a0d";c.fillRect(0,0,canvas.width,canvas.height);
  if(!source||!config)return;
  const image=frameMode?frameImage:localVideo,iw=frameMode?image.naturalWidth:image.videoWidth,ih=frameMode?image.naturalHeight:image.videoHeight;
  if(!iw||!ih||(!frameMode&&localVideo.readyState<2))return;
  const regions=ClipSequence.cropAt(config,time), flipAxes=config.rotation===90||config.rotation===270;
  c.save();
  if(config.mirror){c.translate(canvas.width,0);c.scale(-1,1);}
  if(config.rotation===90){c.translate(canvas.width,0);c.rotate(Math.PI/2);}
  if(config.rotation===180){c.translate(canvas.width,canvas.height);c.rotate(Math.PI);}
  if(config.rotation===270){c.translate(0,canvas.height);c.rotate(-Math.PI/2);}
  for(const [kind,target] of geometry(config.layout,flipAxes?h:w,flipAxes?w:h,config)){
    const selection=kind==="original"?fullCrop():kind==="blur"?regions.game:regions[kind];
    if(!selection)continue;
    const [x,y,cw,ch]=selection, tx=target[0]*scale,ty=target[1]*scale,tw=target[2]*scale,th=target[3]*scale;
    const useFit=kind!=="blur"&&(config.layout==="blur"||config.framing==="fit");
    const ratio=(useFit?Math.min:Math.max)(tw/cw,th/ch);
    const dw=cw*ratio,dh=ch*ratio;
    c.save();c.beginPath();c.rect(tx,ty,tw,th);c.clip();
    if(config.layout!=="blur")c.fillRect(tx,ty,tw,th);
    if(kind==="blur")c.filter="blur(8px)";
    c.drawImage(image,x*iw/source.width,y*ih/source.height,cw*iw/source.width,ch*ih/source.height,tx+(tw-dw)/2,ty+(th-dh)/2,dw,dh);
    c.restore();
  }
  c.restore();
}


const inboxSelection=new Set(), draftSelection=new Set();
const draftLibrary=load("clip-drafts",{});
let activeDraftId=null;
function sourceDrafts(path=source?.path){return path&&Array.isArray(draftLibrary[path])?draftLibrary[path]:[];}
function saveDraftLibrary(){save("clip-drafts",draftLibrary);}
function visibleInbox(){
  const filter=$("#inbox-stream").value;
  return highlights.filter(h=>!window.markerBelongsElsewhere?.(h)).filter(h=>filter==="all"||(filter.startsWith("session:")?"session:"+h.obsSession===filter:(h.videoId||"local")===filter)).filter(markerMatchesReviewFilters)
    .sort((a,b)=>(Date.parse(b.createdAt)||0)-(Date.parse(a.createdAt)||0));
}
function renderInbox(){
  const filter=$("#inbox-stream"),previous=filter.value;
  const sources=new Map(highlights.map(h=>[h.videoId||"local",h.videoId?"YouTube · "+h.videoId:"Local / OBS"]));
  for(const p of obsProjects)sources.set("session:"+p.session,p.path?basename(p.path):"OBS session · "+formatDate(p.createdAt));
  filter.replaceChildren(new Option("All sources","all"),...[...sources].map(([id,label])=>new Option(label,id)));
  filter.value=sources.has(previous)?previous:"all";
  renderMarkerFilters();
  const visible=visibleInbox(),flags=markerFlags(visible);
  $("#inbox-list").innerHTML=visible.length?visible.map(h=>'<div class="highlight-row">'+
    '<input type="checkbox" aria-label="Select marker" data-inbox-marker="'+escapeHtml(h.id)+'" '+(inboxSelection.has(h.id)?"checked":"")+'><span class="row-text">'+
    '<strong>'+escapeHtml(h.title)+'</strong><small>'+clock(h.start,true)+(h.end===null?" · Point marker":" – "+clock(h.end,true))+'</small></span>'+reviewControls(h,flags.get(h.id))+'</div>').join(""):
    '<p class="muted">Import highlights or capture them in Live Marker. Point markers become clips up to 30 seconds long.</p>';
  updateInboxControls();
}
function updateInboxControls(){
  $("#link-markers-recording").disabled=!source||!visibleInbox().some(marker=>inboxSelection.has(marker.id)&&!window.isMarkerLinked?.(marker));
  const list=visibleInbox();
  const count=list.filter(h=>inboxSelection.has(h.id)).length;
  updateAlignment();
  $("#merge-overlaps").disabled=count<2;
  $("#create-drafts").disabled=!count;
  $("#create-drafts").textContent=count?"Create "+count+(count===1?" clip":" clips"):"Create selected clips";
  $$("[data-latest]").forEach(button=>button.disabled=!list.length);
}
$("#inbox-stream").onchange=()=>{inboxSelection.clear();renderInbox();};
$("#inbox-list").onchange=e=>{
  if(editInboxClassification(e))return;
  const id=e.target.dataset.inboxMarker;if(!id)return;
  if(e.target.checked)inboxSelection.add(id);else inboxSelection.delete(id);
  updateInboxControls();
};
$$("[data-latest]").forEach(button=>button.onclick=()=>{
  inboxSelection.clear();visibleInbox().slice(0,button.dataset.latest==="all"?Infinity:Number(button.dataset.latest)).forEach(h=>inboxSelection.add(h.id));renderInbox();
});
function markerRange(marker, length){
  const from=marker.start,to=marker.end??Math.min(length||Infinity,from+30);
  if(!Number.isFinite(from)||!Number.isFinite(to)||from<0||to-from<.001||(length&&to>length+.000001))return null;
  return {start:from,end:to};
}
$("#create-drafts").onclick=()=>{
  if(!source)return toast("Import the recording that matches these markers.",true);
  const chosen=visibleInbox().filter(h=>inboxSelection.has(h.id));
  const list=sourceDrafts(), settings=editorConfig();
  const created=[];let skipped=0;
  for(const marker of chosen){
    const range=markerRange(markerForSource(marker),source.duration);
    if(!range||list.some(d=>d.markerId===marker.id)){skipped++;continue;}
    const draft={id:uid(),markerId:marker.id,title:marker.title,config:{...structuredClone(settings),...range}};
    list.push(draft);created.push(draft);
  }
  if(!created.length)return toast("These markers already have drafts or fall outside the recording.",true);
  draftLibrary[source.path]=list;
  saveDraftLibrary();
  rememberMarkers();
  for(const item of created){
    const marker=highlights.find(h=>h.id===item.markerId);
    if(marker&&markerStatus(marker)!=="Exported")marker.status="Ready";
    if(marker&&!window.isMarkerLinked?.(marker))marker.sourcePath=source.path;
  }
  updateMarkers();
  inboxSelection.clear();
  draftSelection.clear();created.forEach(d=>draftSelection.add(d.id));
  editDraft(created[0]);
  renderInbox();
  toast(created.length+" clip"+(created.length===1?"":"s")+" created."+(skipped?" "+skipped+" already existed or fell outside the recording.":""));
};
function editorConfig(){
  return {start,end,layout:activeLayout,framing:activeFraming,crop:structuredClone(crop),cuts:structuredClone(clipCuts),framingKeys:structuredClone(framePoints),...layoutOptions(),
    mode:$("#export-mode").value,threads:$("#render-threads").value,preset:$("#export-preset").value,aspect:$("#aspect").value,quality:$("#quality").value,encoder:$("#encoder").value};
}
function loadEditorConfig(config){
  start=config.start;end=config.end;
  crop={face:config.crop?.face??null,game:config.crop?.game??fullCrop()};
  clipCuts=structuredClone(config.cuts||[]);framePoints=structuredClone(config.framingKeys||[]);
  restoreLayout(config);activeFraming=config.framing||"fit";
  loadMode(config);loadLayoutOptions(config);
  loadExportSettings(config);
  $$("[data-framing]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.framing===activeFraming)));
  selectedLayout();updateTrim();renderRegionStatus();window.refreshEditTools?.();
}
function renderDrafts(){
  const list=sourceDrafts();
  $("#draft-panel").hidden=!list.length;
  $("#draft-count").textContent=list.length;
  $("#draft-list").innerHTML=list.map(d=>'<div class="highlight-row" data-draft-row="'+escapeHtml(d.id)+'">'+
    '<input type="checkbox" aria-label="Select '+escapeHtml(d.title)+'" data-draft-select="'+escapeHtml(d.id)+'" '+(draftSelection.has(d.id)?"checked":"")+'>'+
    '<div class="row-text"><strong>'+escapeHtml(d.title)+'</strong><small>'+clock(d.config.start,true)+' – '+clock(d.config.end,true)+' · '+escapeHtml(d.config.aspect)+'</small></div>'+
    '<button class="button" data-edit-draft="'+escapeHtml(d.id)+'" aria-pressed="'+(activeDraftId===d.id)+'">'+(activeDraftId===d.id?"Editing":"Edit")+'</button><button class="button quiet" data-duplicate-draft="'+escapeHtml(d.id)+'">Duplicate</button></div>').join("");
  updateDraftControls();
  window.refreshProjectWorkflows?.();
}
function checkedDrafts(){return sourceDrafts().filter(d=>draftSelection.has(d.id));}
function updateDraftControls(){
  $("#apply-draft-settings").disabled=!checkedDrafts().length;
  $("#queue-drafts").disabled=!checkedDrafts().length;
}
function editDraft(draft){
  setStudioView("edit");
  activeDraftId=draft.id;
  loadEditorConfig(structuredClone(draft.config));
  localVideo.pause();
  seek(start);
  renderDrafts();showHistory();
}
$("#draft-list").onchange=e=>{
  const id=e.target.dataset.draftSelect;if(!id)return;
  if(e.target.checked)draftSelection.add(id);else draftSelection.delete(id);
  updateDraftControls();
  window.refreshProjectWorkflows?.();
};
$("#draft-list").onclick=e=>{
  const duplicate=e.target.closest("[data-duplicate-draft]")?.dataset.duplicateDraft;
  if(duplicate){
    const draft=sourceDrafts().find(d=>d.id===duplicate);
    if(draft){
      const next={...structuredClone(draft),id:uid(),title:draft.title+" · copy"};
      sourceDrafts().push(next);saveDraftLibrary();editDraft(next);
    }
    return;
  }
  const id=e.target.closest("[data-edit-draft]")?.dataset.editDraft;
  const draft=sourceDrafts().find(d=>d.id===id);
  if(draft)editDraft(draft);
};
$("#apply-draft-settings").onclick=()=>{
  const list=checkedDrafts();if(!list.length)return;
  const {layout,aspect,quality,framing,encoder,preset,mode,threads,crop:regions,faceSize,faceX,faceY,rotation,mirror,template}=editorConfig();
  for(const draft of list){
    const before=structuredClone(draft.config);
    Object.assign(draft.config,{layout,aspect,quality,framing,encoder,preset,mode,threads,faceSize,faceX,faceY,rotation,mirror,template:structuredClone(template)});
    if($("#apply-draft-regions").checked)draft.config.crop=structuredClone(regions);
    recordEditorChange(before,draft.config,draft.id);
  }
  saveDraftLibrary();
  renderDrafts();
  toast("Output settings applied to "+list.length+(list.length===1?" clip.":" clips."));
};
function canExport(config,info=source){
  if(!mediaToolsReady)return "Set up FFmpeg before exporting.";
  const edited=config.cuts?.length||config.framingKeys?.length;
  if(edited&&config.mode!=="render")return "Timeline cuts and framing points require Video export.";
  if(edited){
    const sections=ClipSequence.segments(info,config);
    if(!sections.length||sections.length>40)return "Keep between 1 and 40 combined sections.";
  }
  if(config.mode!=="instant"&&config.mode!=="audio"){
    if(config.layout==="custom"&&!config.template?.game)return "Choose a saved template.";
    const needsFace=config.layout==="custom"?Boolean(config.template.face):!["game","original","blur"].includes(config.layout);
    if(needsFace&&(!ClipSequence.cropAt(config,config.start)?.face||config.framingKeys?.some(key=>key.time>config.start&&key.time<config.end&&!key.crop.face)))return "Draw a facecam region or choose a layout without facecam.";
  }
  if(!markerRange({start:config.start,end:config.end},info?.duration))return "Choose a valid trim range.";
  return "";
}
function queueJob(info,config,output,title,markerId){
  const [width,height]=config.mode==="instant"?[info.width,info.height]:dimensions(config.aspect,Number(config.quality),info);
  const sequence=config.cuts?.length||config.framingKeys?.length?ClipSequence.segments(info,config):null;
  return {id:uid(),sequence,name:basename(output),title,markerId,output,path:info.path,start:config.start,duration:sequence?sequence.reduce((total,item)=>total+item.duration,0):config.end-config.start,
    face:(config.crop.face||[0,0,2,2]).join(","),game:config.crop.game.join(","),width,height,encoder:config.encoder||prefs.encoder,layout:config.layout,
    templateGame:config.template?.game?.join(","),templateFace:config.template?.face?.join(","),faceSize:config.faceSize,faceX:config.faceX,faceY:config.faceY,rotation:config.rotation,mirror:config.mirror,
    mode:config.mode||"render",threads:Number(config.threads)||0,sourceDuration:info.duration||0,
    framing:config.framing,aspect:config.aspect,project:structuredClone(config),state:"Queued",progress:0,createdAt:new Date().toISOString()};
}
function clipFilename(title){
  const cleaned=String(title||"Clip").replace(/[<>:"/\\|?*\u0000-\u001f]/g,"-").trim().replace(/[. ]+$/,"").slice(0,75);
  return cleaned||"Clip";
}
let batchSelecting=false;
$("#queue-drafts").onclick=async()=>{
  if(!source||batchSelecting)return;
  const list=checkedDrafts();
  if(!list.length)return;
  for(const draft of list){
    const problem=canExport(draft.config);
    if(problem)return toast(draft.title+" · "+problem,true);
  }
  const info=source,snap=structuredClone(list);
  batchSelecting=true;
  try{
    const folder=await call("folder",{path:window.recordingOutputRoot?.(info)||prefs.folder||info.path.slice(0,info.path.lastIndexOf("\\"))});
    if(!folder)return;
    const extras=$$('[data-ratio-variant]:checked').map(input=>input.dataset.ratioVariant);
    const entries=[];
    for(const draft of snap){
      const ratios=draft.config.mode==="render"?[...new Set([draft.config.aspect,...extras])]:[draft.config.aspect];
      for(const aspect of ratios){
        const config={...draft.config,aspect};
        const directory=await (window.projectOutputFolder?.(info,config,folder)||folder);
        const prefix=directory.replace(/[\\/]+$/,"")+"\\";
        const output=prefix+clipFilename(draft.title)+"-"+aspect.replace(":","x")+"-"+uid().slice(0,8)+exportExtension(config);
        entries.push(queueJob(info,config,output,draft.title,draft.markerId));
      }
    }
    jobs.push(...entries);
    persistJobs();go("queue");toast(entries.length+" exports added to the queue.");pump();
  }catch(e){error(e);}finally{batchSelecting=false;}
};
function completedForSource(){
  return source&&[...jobs].reverse().find(job=>job.path===source.path&&job.state==="Completed"&&!job.montage);
}
function updateMakeAnother(){
  $("#make-another").hidden=!completedForSource();
}
function beginAnother(job){
  if(job.montage){setStudioView("markers");$("#montage-settings").open=true;return;}
  const duration=job.duration||30,limit=source.duration;
  activeDraftId=null;
  clipCuts=[];framePoints=[];
  const next=job.project?.end??job.start+duration;
  const canContinue=!limit || next+.001<limit;
  const from=canContinue?next:0,to=Math.min(limit||Infinity,from+duration);
  if(!setRange(from,to))return;
  seek(from);renderDrafts();setStudioView("edit");go("studio");
  $("#clip-start").focus();
  toast(canContinue?"Ready to make another clip.":"End of recording reached. Pick another range.");
}
async function makeAnotherFromJob(job){
  if(source?.path!==job.path){
    if(!await openRecording(job.path,job.project))return;
  }else if(job.project)loadEditorConfig(structuredClone(job.project));
  beginAnother(job);
}
$("#make-another").onclick=()=>{const job=completedForSource();if(job)beginAnother(job);};

$("#export-clip").onclick=async()=>{
  if(!source)return toast("Import a recording first.");
  const config=editorConfig();
  const problem=canExport(config);
  if(problem)return toast(problem,true);
  const info=source,draft=sourceDrafts().find(d=>d.id===activeDraftId);
  try{
    const defaultFolder=await (window.projectOutputFolder?.(info,config)||prefs.folder||info.path.slice(0,info.path.lastIndexOf("\\")));
    const output=await call("save",{name:clipFilename(draft?.title||info.name+"-clip")+"-"+clock(config.start).replaceAll(":","-")+exportExtension(config),kind:config.mode,folder:defaultFolder});
    if(!output)return;
    jobs.push(queueJob(info,config,output,draft?.title,draft?.markerId));
    persistJobs();toast(paused?"Added to the paused queue.":"Added to the export queue.");pump();
  }catch(e){error(e);}
};
function isTerminal(j){return ["Completed","Failed","Cancelled","Interrupted"].includes(j.state);}
function persistJobs(){save("jobs",jobs);renderQueue();updateMakeAnother();if(currentPage==="clips")renderGallery();}
function updateJob(event){
  const job=jobs.find(j=>j.id===event.job);
  if(!job)return;
  if(event.type==="progress"){job.progress=event.progress;renderQueue();return;}
  if(event.type==="complete"){job.state="Completed";job.progress=1;job.usedEncoder=event.encoder;job.actualStart=event.actualStart;if(job.markerId){const h=highlights.find(x=>x.id===job.markerId);if(h){h.status="Exported";updateMarkers();}}toast(job.mode==="instant"&&event.actualStart<job.start?"Instant Cut started at keyframe "+clock(event.actualStart,true)+".":"Clip exported.");}
  if(event.type==="failed"){job.state=event.cancelled?"Cancelled":"Failed";job.error=event.error;if(!event.cancelled)toast(event.error,true);}
  persistJobs();
}
async function pump(){
  if(!mediaToolsReady||window.smartScanUsesResources?.()||runningExports>=prefs.concurrency||paused||(prefs.deferStreaming&&obsStreamingLock))return;
  const job=jobs.find(j=>j.state==="Queued");
  if(!job)return;
  runningExports++;
  job.state="Rendering";job.progress=0;job.error="";persistJobs();
  try{
    const {start,duration,path,output,face,game,width,height,encoder,layout,framing,mode,threads,sourceDuration,face2,templateGame,templateFace,faceSize,faceX,faceY,rotation,mirror,sequence}=job;
    const work=call("export",{job:job.id,start,duration,path,output,face,game,width,height,encoder,layout,framing,mode,threads,sourceDuration,face2,templateGame,templateFace,faceSize,faceX,faceY,rotation,mirror,sequence});
    if(runningExports<prefs.concurrency)pump();
    await work;
    if(job.state==="Rendering"){job.state="Failed";job.error="The export ended without a result.";}
  }catch(e){job.state="Failed";job.error=e.message;error(e);}
  finally{runningExports--;persistJobs();pump();}
}
function renderQueue(){
  const queued=jobs.filter(j=>j.state==="Queued"||j.state==="Rendering").length;
  $("#queue-count").hidden=!queued;$("#queue-count").textContent=queued;
  const completed=jobs.filter(j=>j.state==="Completed").length;
  $("#queue-summary").textContent=!mediaToolsReady&&jobs.some(j=>j.state==="Queued")?"Waiting for FFmpeg setup":prefs.deferStreaming&&obsStreamingLock&&jobs.some(j=>j.state==="Queued")?"Waiting for OBS stream to end":jobs.length?completed+" of "+jobs.length+" completed":"No exports yet";
  $("#batch-progress").value=jobs.length?jobs.reduce((total,j)=>total+(j.state==="Completed"?1:j.state==="Rendering"?j.progress:0),0)/jobs.length:0;
  $("#pause-queue").textContent=paused?"Resume queue":"Pause queue";
  $("#retry-interrupted").hidden=!jobs.some(j=>j.state==="Interrupted");
  $("#cancel-queue").disabled=!jobs.some(j=>j.state==="Queued"||j.state==="Rendering");
  const parent=$("#jobs"), focus=document.activeElement?.dataset?.jobAction, focusId=document.activeElement?.closest("[data-job]")?.dataset.job;
  parent.innerHTML=jobs.length?[...jobs].reverse().map(j=>{
    const rendering=j.state==="Rendering",queued=j.state==="Queued";
    const buttons=rendering?'<button class="button" data-job-action="cancel">Cancel</button>':queued?
      '<button class="button" data-job-action="remove">Remove</button>':j.state==="Completed"?
      '<button class="button" data-job-action="open">Open clip</button><button class="button" data-job-action="another">Make another clip</button>':'<button class="button" data-job-action="retry">Retry</button><button class="button quiet" data-job-action="remove">Remove</button>';
    return '<article class="card panel" data-job="'+escapeHtml(j.id)+'"><div class="job-title"><div><strong>'+escapeHtml(j.name)+'</strong><p>'+jobFormat(j)+' · '+escapeHtml(encoderLabel(j.usedEncoder||j.encoder))+'</p></div>'+
      '<span class="pill">'+escapeHtml(j.state)+(rendering?' · '+Math.round(j.progress*100)+'%':'')+'</span></div>'+
      (rendering?'<progress max="1" value="'+j.progress+'"></progress>':'')+
      (j.mode==="instant"&&j.actualStart!=null&&j.actualStart<j.start?'<p class="muted">Keyframe start · '+clock(j.actualStart,true)+'</p>':'')+
      (j.error?'<p class="job-error">'+escapeHtml(j.error)+'</p>':'')+
      '<div class="actions job-actions">'+buttons+'</div></article>';
  }).join(""):'<div class="card empty"><span class="feature-icon">'+icon("queue")+'</span><strong>No exports yet</strong><span>Clips you export will appear here.</span></div>';
  if(focus && focusId && currentPage==="queue")
    parent.querySelector('[data-job="'+CSS.escape(focusId)+'"] [data-job-action="'+CSS.escape(focus)+'"]')?.focus({preventScroll:true});
}
$("#pause-queue").onclick=()=>{paused=!paused;renderQueue();if(!paused)pump();};
$("#cancel-queue").onclick=()=>{
  const active=jobs.filter(j=>j.state==="Rendering");
  jobs.forEach(j=>{if(j.state==="Queued")j.state="Cancelled";});
  persistJobs();
  active.forEach(job=>run("cancel",{job:job.id}));
};
$("#jobs").onclick=async e=>{
  const button=e.target.closest("[data-job-action]");if(!button)return;
  const j=jobs.find(x=>x.id===button.closest("[data-job]").dataset.job);if(!j)return;
  switch(button.dataset.jobAction){
    case "cancel":button.disabled=true;await run("cancel",{job:j.id});break;
    case "remove":jobs=jobs.filter(x=>x!==j);persistJobs();break;
    case "open":run("open",{path:j.output});break;
    case "another":makeAnotherFromJob(j);break;
    case "retry":if(isTerminal(j)){j.state="Queued";j.progress=0;j.error="";persistJobs();pump();}break;
  }
};
function thumb(path,alt=""){
  const url=thumbs.get(path);
  return typeof url==="string"?'<img data-cached-thumb="'+escapeHtml(path)+'" alt="'+escapeHtml(alt)+'" src="'+escapeHtml(url)+'">':'<span data-thumb="'+escapeHtml(path)+'">'+icon("clips")+'</span>';
}
async function loadThumbs(paths){
  if(!native||!mediaToolsReady)return;
  for(const path of new Set(paths)){
    if(thumbs.has(path))continue;
    thumbs.set(path,null);
    try{
      const result=await call("frame",{path,purpose:"thumb",time:0});
      thumbs.set(path,result);
      for(const node of $$("[data-thumb]").filter(el=>el.dataset.thumb===path)) {
        const image=document.createElement("img");image.dataset.cachedThumb=path;image.src=result;image.alt="";node.replaceWith(image);
      }
    }catch{}
  }
}
document.addEventListener("error",e=>{
  const path=e.target?.dataset?.cachedThumb;
  if(!path)return;
  thumbs.delete(path);
  const fallback=document.createElement("span");
  fallback.dataset.thumb=path;fallback.innerHTML=icon("video");
  e.target.replaceWith(fallback);
},true);
function renderRecent(){
  const element=$("#recents");
  element.innerHTML=recentProjects.length?recentProjects.slice(0,6).map(p=>{
    const linked=jobs.filter(j=>j.path===p.path&&j.state==="Completed").length;
    return '<div class="recent-row" data-path="'+escapeHtml(p.path)+'">'+thumb(p.path)+
    '<div class="row-text"><strong>'+escapeHtml(p.name)+'</strong><small>'+p.width+' × '+p.height+' · '+clock(p.duration)+' · '+linked+' exports · '+formatDate(p.updated)+'</small></div>'+
    '<div class="actions"><button class="button" data-project-action="open">Open</button><button class="button quiet" data-project-action="location">Location</button><button class="button quiet" data-project-action="relink">Relink</button></div></div>';
  }).join(""):'<div class="empty"><span class="feature-icon">'+icon("folder")+'</span><strong>No recent projects</strong><span>Open a recording and it’ll appear here.</span></div>';
  if(currentPage==="overview")loadThumbs(recentProjects.slice(0,6).map(p=>p.path));
}
$("#recents").onclick=e=>{
  const button=e.target.closest("[data-project-action]");if(!button)return;
  const path=button.closest("[data-path]").dataset.path;
  if(button.dataset.projectAction==="open")openRecording(path);
  else if(button.dataset.projectAction==="relink")relinkRecording(path);
  else run("open",{path,location:true});
};
const dialog=$("#clip-dialog");
const dialogVideo=$("#clip-dialog-video");
dialog.addEventListener("close",()=>{dialogVideo.pause();dialogVideo.removeAttribute("src");dialogVideo.load();});
async function showClip(job){
  try{
    $("#clip-dialog-title").textContent=job.title||job.name;
    $("#clip-dialog-status").textContent="";
    dialogVideo.src=await call("previewClip",{path:job.output});
    $("#clip-external").onclick=()=>run("open",{path:job.output});
    dialog.showModal();
  }catch(e){error(e);}
}
dialogVideo.addEventListener("error",()=>{$("#clip-dialog-status").textContent="This video can be opened in your default player.";});
function renameClip(job){
  const box=$("#rename-dialog"),input=$("#rename-field");
  input.value=job.title||job.name;
  $("#rename-form").onsubmit=e=>{
    e.preventDefault();
    const next=input.value.trim();if(!next)return;
    job.title=next;box.close();persistJobs();
  };
  box.showModal();input.select();
}
function removeClip(job){
  const box=$("#remove-dialog");
  const remove=()=>{jobs=jobs.filter(j=>j!==job);box.close();persistJobs();};
  $("#remove-confirm").onclick=remove;
  $("#recycle-confirm").onclick=async()=>{
    const confirm=$("#recycle-confirm");
    confirm.disabled=true;
    try{await call("recycle",{path:job.output,source:job.path});remove();}
    catch(e){box.close();error(e);}
    finally{confirm.disabled=false;}
  };
  box.showModal();
}
async function relinkRecording(path){
  const project=recentProjects.find(p=>p.path===path);
  if(jobs.some(j=>j.path===path&&j.state==="Rendering"))return toast("Finish the active export before relinking this recording.",true);
  try{
    const info=await call("pick");if(!info)return;
    if(info.path.toLowerCase()===path.toLowerCase())return setSource(info);
    if(project&&(project.width!==info.width||project.height!==info.height||Math.abs(project.duration-info.duration)>1))
      return toast("Choose the same recording at its new location.",true);
    if(recentProjects.some(p=>p.path===info.path))
      return toast("The selected file is already in a different project.",true);
    if(project){
      const i=recentProjects.indexOf(project);recentProjects.splice(i,1);
    }
    for(const [key,map] of [["editor-projects",projects],["clip-drafts",draftLibrary],["marker-offsets",markerOffsets]]){
      if(map[path]){map[info.path]=map[path];delete map[path];save(key,map);}
    }
    Object.keys(editorHistory).filter(key=>key===path||key.startsWith(path+"\n")).forEach(key=>{
      editorHistory[info.path+key.slice(path.length)]=editorHistory[key];delete editorHistory[key];
    });
    save("editor-history",editorHistory);
    obsProjects.filter(p=>p.path===path).forEach(p=>p.path=info.path);save("obs-projects",obsProjects);
    jobs.filter(j=>j.path===path).forEach(j=>j.path=info.path);persistJobs();
    setSource(info);toast("Recording relinked.");
  }catch(e){error(e);}
}
function renderGallery(){
  const query=$("#clip-search").value.toLowerCase().trim(), sort=$("#clip-sort").value;
  const visible=jobs.filter(j=>j.state==="Completed"&&(j.title||j.name).toLowerCase().includes(query));
  visible.sort(sort==="length"?(a,b)=>b.duration-a.duration:sort==="name"?(a,b)=>(a.title||a.name).localeCompare(b.title||b.name):(a,b)=>b.createdAt.localeCompare(a.createdAt));
  const element=$("#gallery");
  element.classList.toggle("list",$("#clip-list-view").checked);
  element.innerHTML=visible.length?visible.map(j=>'<article class="card clip-card" data-clip="'+escapeHtml(j.id)+'"><div class="clip-thumb">'+thumb(j.output)+'</div><div class="clip-body"><h2>'+
    escapeHtml(j.title||j.name)+'</h2><p>'+clock(j.duration,true)+' · '+jobFormat(j)+'</p><div class="actions wrap"><button class="button" data-clip-action="preview">'+icon("play")+'Preview</button>'+
    '<button class="button" data-clip-action="location">'+icon("folder")+'Location</button><button class="button quiet" data-clip-action="edit">Re-edit</button><button class="button quiet" data-clip-action="another">Make another clip</button><button class="button quiet" data-clip-action="rename">Rename</button><button class="button quiet" data-clip-action="remove">Remove</button></div></div></article>').join(""):
    '<div class="card empty"><span class="feature-icon">'+icon("clips")+'</span><strong>'+(query?"No matching clips":"No exported clips")+'</strong><span>'+(query?"Try another search.":"Your completed exports appear here.")+'</span></div>';
  loadThumbs(visible.filter(j=>j.mode!=="audio").map(j=>j.output));
}
$("#clip-search").oninput=renderGallery;
$("#clip-sort").onchange=$("#clip-list-view").onchange=renderGallery;
$("#gallery").onclick=e=>{
  const button=e.target.closest("[data-clip-action]");if(!button)return;
  const j=jobs.find(x=>x.id===button.closest("[data-clip]").dataset.clip);if(!j)return;
  if(button.dataset.clipAction==="edit")openRecording(j.path,j.project);
  else if(button.dataset.clipAction==="another")makeAnotherFromJob(j);
  else if(button.dataset.clipAction==="preview")showClip(j);
  else if(button.dataset.clipAction==="rename")renameClip(j);
  else if(button.dataset.clipAction==="remove")removeClip(j);
  else run("open",{path:j.output,location:true});
};


function exportExtension(config){return config.mode==="audio"?".m4a":".mp4";}
function jobFormat(job){return job.mode==="audio"?"AAC · M4A":job.width+" × "+job.height+" · MP4";}
function loadMode(config){
  $("#export-mode").value=config?.mode||"render";
  $("#render-threads").value=String(config?.threads??0);
}
function updateEncoderSummary(){
  const selection=$("#encoder");
  const mode=$("#export-mode").value;
  selection.disabled=mode!=="render";
  $("#render-threads").disabled=mode!=="render";
  if(mode!=="render"){
    $("#encoder-note").textContent="Video encoding settings apply to video exports.";
    return;
  }
  const selected=selection.value||prefs.encoder;
  $("#encoder-note").textContent=selected==="Automatic"
    ? "Tests this output and uses CPU if hardware encoding fails."
    : "Uses "+encoderLabel(selected)+(selection.value? " for this clip.":" from your app settings.");
}

function updateExportSummary(width,height){
  updateEncoderSummary();
  const mode=$("#export-mode").value, seconds=clipCuts.length?ClipSequence.ranges({start,end,cuts:clipCuts}).reduce((total,part)=>total+part.end-part.start,0):Math.max(0,end-start);
  $("#mode-note").textContent=mode==="instant"?"Keeps the original streams. Start may move back to a keyframe; layout and scaling do not apply.":
    mode==="audio"?"Exports the first audio track as AAC.":"";
  $("#output-size").textContent=mode==="audio"?"AAC audio · M4A":mode==="instant"?(source?source.width+" × "+source.height+" · Source quality":"Original quality · MP4"):width+" × "+height+" · MP4";
  if(!source){$("#export-estimate").textContent="";return;}
  const mb=mode==="audio"?seconds*.024:mode==="instant"?(source.bytes&&source.duration?source.bytes*Math.min(1,(seconds+2)/source.duration)/1e6:null):seconds*Math.max(.2,width*height*.0000007);
  $("#export-estimate").textContent=mb===null?"File size depends on the source bitrate and keyframe.":"Estimated size · about "+(mb<10?mb.toFixed(1):Math.round(mb))+" MB";
}
["export-mode","render-threads"].forEach(id=>$("#"+id).onchange=()=>{saveProject();drawOutput();});
$("#save-diagnostics").onclick=()=>run("diagnostics");
$("#trim-more").onclick=event=>{
  const button=event.currentTarget;
  button.setAttribute("aria-expanded",button.getAttribute("aria-expanded")!=="true");
};
document.addEventListener("click",event=>{
  if(!event.target.closest(".trim-toolbar"))$("#trim-more").setAttribute("aria-expanded","false");
});
$("#trim-extras").addEventListener("keydown",event=>{
  if(event.key==="Escape"){
    $("#trim-more").setAttribute("aria-expanded","false");
    $("#trim-more").focus();
  }
});
$("#save-frame").onclick=async()=>{
  if(!source)return toast("Import a recording first.");
  const info=source, time=playhead;
  try{
    const output=await call("save",{kind:"frame",name:clipFilename(info.name)+"-"+clock(time).replaceAll(":","-")+".png",folder:prefs.folder});
    if(output){await call("saveFrame",{path:info.path,time,output});toast("Frame saved.");}
  }catch(e){error(e);}
};
$("#reset-regions").onclick=()=>{
  if(!source)return;
  writeRegions({face:null,game:fullCrop()});
  saveProject();renderRegionStatus();
};
const reusablePresets=load("reusable-presets",[]);
function renderPresets(selected=""){
  const select=$("#saved-preset");
  select.replaceChildren(new Option("Choose a preset",""),...reusablePresets.map(p=>new Option(p.name,p.id)));
  select.value=selected;
  setPresetButtons();
}
function setPresetButtons(){
  $("#load-preset").disabled=!$("#saved-preset").value || !source;
  $("#delete-preset").disabled=!$("#saved-preset").value;
  $("#store-preset").disabled=!source;
}
$("#saved-preset").onchange=setPresetButtons;
$("#store-preset").onclick=()=>{
  if(!source)return;
  $("#preset-name").value="";
  $("#save-preset-dialog").showModal();
};
$("#save-preset-form").onsubmit=e=>{
  e.preventDefault();if(!source)return;
  const name=$("#preset-name").value.trim();if(!name)return;
  if(reusablePresets.some(p=>p.name.toLowerCase()===name.toLowerCase()))return toast("Choose a different preset name.",true);
  const {start:from,end:to,crop:regions,...config}=editorConfig();
  const normalized=Object.fromEntries(Object.entries(regions).map(([key,rect])=>[key,rect?
    rect.map((n,i)=>n/(i%2?source.height:source.width)):null]));
  const preset={id:uid(),name,config,regions:normalized};
  reusablePresets.push(preset);save("reusable-presets",reusablePresets);
  $("#save-preset-dialog").close();renderPresets(preset.id);toast("Preset saved.");
};
function denormalizeRegion(rect){
  if(!rect)return null;
  const [x,y,w,h]=rect.map((v,i)=>Math.round(v*(i%2?source.height:source.width)));
  const left=clamp(x,0,source.width-2),top=clamp(y,0,source.height-2);
  return [left,top,clamp(w,2,source.width-left),clamp(h,2,source.height-top)];
}
$("#load-preset").onclick=()=>{
  const preset=reusablePresets.find(p=>p.id===$("#saved-preset").value);if(!preset||!source)return;
  const regions=Object.fromEntries(Object.entries(preset.regions).map(([key,rect])=>[key,denormalizeRegion(rect)]));
  loadEditorConfig({...editorConfig(),...preset.config,crop:regions});
  saveProject();toast("Preset applied.");
};
$("#delete-preset").onclick=()=>{
  const i=reusablePresets.findIndex(p=>p.id===$("#saved-preset").value);if(i<0)return;
  reusablePresets.splice(i,1);save("reusable-presets",reusablePresets);renderPresets();
};
const editorHistory=load("editor-history",{});
let trimGesture=false;
function historyFor(create=false,draftId=activeDraftId){
  if(!source)return null;
  const path=source.path+(draftId?"\n"+draftId:"");
  if(!editorHistory[path]&&create)editorHistory[path]={undo:[],redo:[]};
  return editorHistory[path];
}
function recordEditorChange(previous,next,draftId=activeDraftId){
  if(!previous||JSON.stringify(previous)===JSON.stringify(next))return;
  const entry=historyFor(true,draftId);
  entry.undo.push(structuredClone(previous));
  if(entry.undo.length>120)entry.undo.shift();
  entry.redo.length=0;
  save("editor-history",editorHistory);
}
function showHistory(){
  const history=historyFor();
  $("#edit-undo").disabled=!history?.undo.length;
  $("#edit-redo").disabled=!history?.redo.length;
}
function moveHistory(which){
  const history=historyFor(), before=history?.[which].pop();
  if(!before)return;
  history[which==="undo"?"redo":"undo"].push(editorConfig());
  loadEditorConfig(before);
  saveProject(true);
  save("editor-history",editorHistory);
  localVideo.pause();seek(start);
}
$("#edit-undo").onclick=()=>moveHistory("undo");
$("#edit-redo").onclick=()=>moveHistory("redo");


const obsProjects=load("obs-projects",[]);
const markerOffsets=load("marker-offsets",{});
let obsStreamingLock=false, lastTrayLabel="";
function observeRecording(event){
  if(!event.session)return;
  let project=obsProjects.find(p=>p.session===event.session);
  if(!project){
    project={session:event.session,createdAt:new Date().toISOString()};
    obsProjects.unshift(project);
    if(obsProjects.length>100)obsProjects.length=100;
  }
  project.state=event.state;
  if(event.path)project.path=event.path;
  save("obs-projects",obsProjects);
  renderObsProjects();
  if(event.state==="Completed"&&event.path)toast("OBS recording linked to its highlights.");
}
function renderObsProjects(){
  $("#obs-projects-heading").hidden=$("#obs-projects").hidden=!obsProjects.length;
  $("#obs-projects").innerHTML=obsProjects.slice(0,10).map(p=>{
    const count=highlights.filter(h=>h.obsSession===p.session).length;
    return '<div class="recent-row"><div class="row-text"><strong>'+escapeHtml(p.path?basename(p.path):"OBS recording")+'</strong><small>'+
      escapeHtml(p.state)+' · '+count+' marker'+(count===1?"":"s")+' · '+formatDate(p.createdAt)+'</small></div>'+
      (p.path?'<button class="button" data-obs-project="'+escapeHtml(p.session)+'">Open recording</button>':p.state!=="Recording"?'<button class="button" data-obs-project="'+escapeHtml(p.session)+'">Link recording</button>':'')+'</div>';
  }).join("");
}
$("#obs-projects").onclick=async e=>{
  const session=e.target.closest("[data-obs-project]")?.dataset.obsProject;
  const project=obsProjects.find(p=>p.session===session);
  if(!project)return;
  if(!project.path){
    try {
      const info=await call("pick");if(!info)return;
      project.path=info.path;project.state="Linked";save("obs-projects",obsProjects);setSource(info);
    } catch(e){error(e);return;}
  }else if(!await openRecording(project.path))return;
  const filter=$("#inbox-stream");
  if([...filter.options].some(o=>o.value==="session:"+session)){filter.value="session:"+session;inboxSelection.clear();renderInbox();}
};
function updateTraySession(){
  const active=obsActive();
  const count=active?highlights.filter(h=>h.obsSession===obs.session).length:streamId?highlights.filter(h=>h.videoId===streamId).length:0;
  const next=active?"CueMinta · "+clock(obsTime())+" · "+count+" markers":streamId?"CueMinta · "+count+" stream markers":"CueMinta Studio";
  if(next!==lastTrayLabel){lastTrayLabel=next;if(native)run("trayStatus",{value:next});}
}
function markerForSource(marker){
  const offset=marker.videoId?markerOffsets[source?.path]?.[marker.videoId]||0:0;
  return {start:marker.start+offset,end:marker.end===null?null:marker.end+offset};
}
function alignmentStream(){
  const selected=visibleInbox().filter(h=>inboxSelection.has(h.id)&&h.videoId);
  const ids=[...new Set(selected.map(h=>h.videoId))];
  if(ids.length>1)return "";
  return ids[0]||($("#inbox-stream").value!=="all"?$("#inbox-stream").value:"")||"";
}
function updateAlignment(){
  const target=alignmentStream();
  $("#marker-offset").value=markerOffsets[source?.path]?.[target]||0;
  $("#marker-offset").disabled=!source||!/^[\w-]{11}$/.test(target)||target==="local";
}
function storeAlignment(value,id){
  if(!source||!Number.isFinite(value)||Math.abs(value)>172800||!/^[\w-]{11}$/.test(id))return false;
  if(!markerOffsets[source.path])markerOffsets[source.path]={};
  markerOffsets[source.path][id]=Math.round(value*1000)/1000;
  save("marker-offsets",markerOffsets);updateAlignment();return true;
}
$("#marker-offset").onchange=e=>{
  if(!storeAlignment(e.target.valueAsNumber,alignmentStream()))toast("Choose one YouTube stream and enter a valid offset.",true);
};
$("#align-marker").onclick=()=>{
  const list=visibleInbox().filter(h=>inboxSelection.has(h.id)&&h.videoId);
  if(list.length!==1||!source)return toast("Select one YouTube marker and seek the recording to the same moment.",true);
  storeAlignment(playhead-list[0].start,list[0].videoId);
  toast("Alignment saved for this recording and stream.");
};


const markerCategories=["Funny","Action","Fail","Achievement"], markerStatuses=["New","Reviewed","Ready","Exported"];
const markerStatus=marker=>markerStatuses.includes(marker.status)?marker.status:"New";
function markerGroup(marker){return marker.videoId?"video:"+marker.videoId:marker.obsSession?"session:"+marker.obsSession:"local";}
function markerFlags(list){
  const flags=new Map(), groups=new Map();
  const add=(h,label)=>{if(!flags.has(h.id))flags.set(h.id,new Set());flags.get(h.id).add(label);};
  for(const h of list){
    const key=markerGroup(h);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(h);
  }
  for(const group of groups.values()){
    let longest=null;
    const ranges=new Map();
    for(const h of group.sort((a,b)=>a.start-b.start)){
      const key=h.start+":"+(h.end??"point"), previous=ranges.get(key);
      if(previous){add(previous,"Duplicate");add(h,"Duplicate");}else ranges.set(key,h);
      if(longest&&h.start<longest.end){add(longest,"Overlap");add(h,"Overlap");}
      if(h.end!==null&&(!longest||h.end>longest.end))longest=h;
    }
  }
  return flags;
}
function renderMarkerFilters(){
  const filter=$("#inbox-moderator"),previous=filter.value;
  const names=[...new Set(highlights.map(h=>(h.moderator||"").trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
  filter.replaceChildren(new Option("All moderators",""),...names.map(name=>new Option(name,name)));
  filter.value=names.includes(previous)?previous:"";
}
function markerMatchesReviewFilters(marker){
  const moderator=$("#inbox-moderator").value, date=$("#inbox-date").value;
  if(moderator&&marker.moderator!==moderator)return false;
  if($("#inbox-favorites").checked&&!marker.favorite)return false;
  if(date){
    const timestamp=new Date(marker.createdAt);
    if(!Number.isFinite(timestamp.getTime()))return false;
    const key=[timestamp.getFullYear(),timestamp.getMonth()+1,timestamp.getDate()].map(n=>String(n).padStart(2,"0")).join("-");
    if(key!==date)return false;
  }
  return true;
}
["inbox-moderator","inbox-date","inbox-favorites"].forEach(id=>$("#"+id).onchange=()=>{inboxSelection.clear();renderInbox();});
$("#inbox-list").onclick=e=>{
  const favorite=e.target.closest("[data-inbox-favorite]");
  const h=favorite&&highlights.find(item=>item.id===favorite.dataset.inboxFavorite);
  if(h){rememberMarkers();h.favorite=!h.favorite;updateMarkers();}
};
function editInboxClassification(e){
  const id=e.target.dataset.markerClassification;
  if(!id)return false;
  const h=highlights.find(item=>item.id===id);if(!h)return true;
  const field=e.target.dataset.field;
  rememberMarkers();
  if(field==="category" && (markerCategories.includes(e.target.value)||!e.target.value))h.category=e.target.value;
  if(field==="status" && markerStatuses.includes(e.target.value))h.status=e.target.value;
  updateMarkers();return true;
}
function reviewControls(h, flags){
  const id=escapeHtml(h.id);
  const options=(list,selected)=>list.map(value=>'<option'+(selected===value?' selected':'')+'>'+escapeHtml(value)+'</option>').join("");
  return '<div class="actions wrap marker-review-actions"><button class="button quiet favorite-marker" data-inbox-favorite="'+id+'" aria-pressed="'+Boolean(h.favorite)+'" title="Favorite" aria-label="Favorite '+escapeHtml(h.title)+'">'+(h.favorite?'★':'☆')+'</button>'+
    '<select aria-label="Category" data-marker-classification="'+id+'" data-field="category"><option value="">Category</option>'+options(markerCategories,h.category)+'</select>'+
    '<select aria-label="Status" data-marker-classification="'+id+'" data-field="status">'+options(markerStatuses,markerStatus(h))+'</select>'+
    (flags?.size?'<small class="pill">'+[...flags].join(" · ")+'</small>':"")+'</div>';
}
$("#merge-overlaps").onclick=()=>{
  const groups=new Map(), removed=new Set(), merged=[];
  for(const h of visibleInbox().filter(x=>inboxSelection.has(x.id)&&x.end!==null)){
    const key=markerGroup(h);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(h);
  }
  for(const rows of groups.values()){
    let part=[], end=-1;
    const flush=()=>{
      if(part.length<2)return;
      part.forEach(h=>removed.add(h.id));
      merged.push({...part[0],id:uid(),start:part[0].start,end,title:part[0].title+" · merged",
        favorite:part.some(h=>h.favorite),status:"New",createdAt:new Date().toISOString()});
    };
    for(const row of rows.sort((a,b)=>a.start-b.start)){
      if(row.start>=end){flush();part=[];end=-1;}
      part.push(row);end=Math.max(end,row.end);
    }
    flush();
  }
  if(!merged.length)return toast("Select at least two overlapping ranges from the same stream.",true);
  rememberMarkers();
  highlights=merged.concat(highlights.filter(h=>!removed.has(h.id)));
  inboxSelection.clear();merged.forEach(h=>inboxSelection.add(h.id));updateMarkers();
  toast("Created "+merged.length+(merged.length===1?" merged highlight.":" merged highlights."));
};


function layoutOptions(){
  return {faceSize:Number($("#float-size").value),faceX:Number($("#float-x").value),faceY:Number($("#float-y").value),
    rotation:Number($("#rotation").value),mirror:$("#mirror").checked,template:activeTemplate?structuredClone(activeTemplate):null};
}
function loadLayoutOptions(config){
  $("#float-size").value=config?.faceSize??32;
  $("#float-x").value=config?.faceX??100;
  $("#float-y").value=config?.faceY??100;
  $("#rotation").value=String(config?.rotation??0);
  $("#mirror").checked=Boolean(config?.mirror);
}
function updateLayoutControls(){
  $("#floating-placement").hidden=activeLayout!=="floating";
  for(const [id,suffix] of [["float-size","%"],["float-x","%"],["float-y","%"]])$("#"+id+"-value").textContent=$("#"+id).value+suffix;
}
["float-size","float-x","float-y","rotation","mirror"].forEach(id=>{
  $("#"+id).oninput=()=>{updateLayoutControls();drawOutput();};
  $("#"+id).onchange=()=>saveProject();
});

let remotePairing=false,remoteExpiry=0,remoteTimer;
const remoteToggle=$("#remote-toggle");
function clearRemotePairing(){
  clearTimeout(remoteTimer);
  remotePairing=false;remoteExpiry=0;
  $("#remote-pair").hidden=true;
  $("#remote-qr").removeAttribute("src");
  $("#remote-url").value="";
  remoteToggle.textContent="Start phone pairing";
}
function expireRemotePairing(){
  if(!remotePairing)return;
  const remaining=remoteExpiry-Date.now();
  if(remaining>0){clearTimeout(remoteTimer);remoteTimer=setTimeout(expireRemotePairing,remaining);return;}
  clearRemotePairing();
  toast("Phone pairing expired. Start pairing for a new link.");
}
window.addEventListener("focus",expireRemotePairing);
remoteToggle.onclick=async()=>{
  remoteToggle.disabled=true;
  try{
    if(remotePairing){await call("remoteStop");clearRemotePairing();}
    else{
      const remote=await call("remoteStart");
      remoteExpiry=Date.parse(remote.expires);
      if(!Number.isFinite(remoteExpiry))throw new Error("Phone pairing did not report an expiry.");
      $("#remote-qr").src=remote.image;
      $("#remote-url").value=remote.url;
      $("#remote-pair").hidden=false;
      remotePairing=true;
      remoteToggle.textContent="Stop phone pairing";
      expireRemotePairing();
    }
  }catch(e){error(e);}finally{remoteToggle.disabled=false;}
};
$("#copy-remote").onclick=()=>run("clipboardWrite",{text:$("#remote-url").value});
const concurrencySelect=$("#render-concurrency");
concurrencySelect.value=String(prefs.concurrency);
concurrencySelect.onchange=()=>{
  prefs.concurrency=Number(concurrencySelect.value);
  save("preferences",prefs);pump();
};
$("#retry-interrupted").onclick=()=>{
  for(const job of jobs.filter(j=>j.state==="Interrupted")){job.state="Queued";job.progress=0;job.error="";}
  paused=false;persistJobs();pump();
};
async function verifyInterrupted(){
  const interrupted=jobs.filter(j=>j.state==="Interrupted");
  for(const job of interrupted){
    try{
      const receipt=await call("verifyExport",{job:job.id,path:job.output,mode:job.mode});
      if(receipt){job.state="Completed";job.progress=1;job.error="";job.actualStart=receipt.actualStart;job.usedEncoder=receipt.encoder;}
    }catch{}
  }
  if(interrupted.length)persistJobs();
}
$("#show-waveform").onclick=async()=>{
  if(!source)return toast("Open a recording first.");
  const info=source, position=start, length=end-start, button=$("#show-waveform"), image=$("#audio-waveform");
  if(length>120)return toast("Select up to two minutes to preview the waveform.",true);
  button.disabled=true;
  try{
    const waveform=await call("waveform",{path:info.path,time:position,length});
    if(source===info&&start===position&&end-start===length){image.src=waveform;image.dataset.range=start+":"+end;image.hidden=false;}
  }catch(e){error(e);}finally{button.disabled=false;}
};

const defaultKeys={mark:{code:"KeyM",key:77,mods:6},last30:{code:"Digit1",key:49,mods:6}};
const configuredKeys={...defaultKeys,...load("shortcut-bindings",{})};
function shortcutKey(e){
  if(/^Key[A-Z]$/.test(e.code))return e.code.at(-1).charCodeAt(0);
  if(/^Digit[0-9]$/.test(e.code))return e.code.at(-1).charCodeAt(0);
  if(/^F(?:[1-9]|1[0-2])$/.test(e.code))return 111+Number(e.code.slice(1));
  return 0;
}
function modifiers(e){return (e.altKey?1:0)|(e.ctrlKey?2:0)|(e.shiftKey?4:0)|(e.metaKey?8:0);}
function shortcutLabel(combo){
  return [combo.mods&2?"Ctrl":"",combo.mods&4?"Shift":"",combo.mods&1?"Alt":"",combo.mods&8?"Win":"",
    combo.code.replace(/^Key|^Digit/,"")].filter(Boolean).join(" + ");
}
function showShortcuts(){
  $("#key-mark").value=shortcutLabel(configuredKeys.mark);
  $("#key-last30").value=shortcutLabel(configuredKeys.last30);
}
function registerShortcuts(value){
  return call("shortcuts",{value,markKey:configuredKeys.mark.key,markMods:configuredKeys.mark.mods,
    lastKey:configuredKeys.last30.key,lastMods:configuredKeys.last30.mods});
}
for(const [id,action] of [["key-mark","mark"],["key-last30","last30"]]){
  $("#"+id).onkeydown=async e=>{
    if(["Tab","Escape"].includes(e.code))return;
    e.preventDefault();
    const key=shortcutKey(e),mods=modifiers(e);
    if(!key||!mods)return;
    const other=configuredKeys[action==="mark"?"last30":"mark"];
    if(key===other.key&&mods===other.mods)return toast("Choose a different shortcut for each action.",true);
    const previous=configuredKeys[action];
    configuredKeys[action]={code:e.code,key,mods};
    try{
      if(prefs.keys)await registerShortcuts(true);
      save("shortcut-bindings",configuredKeys);showShortcuts();toast("Shortcut saved.");
    }catch(e){
      configuredKeys[action]=previous;showShortcuts();error(e);
      if(prefs.keys)registerShortcuts(true).catch(error);
    }
  };
}
$("#restore-default-keys").onclick=async()=>{
  const old={...configuredKeys};
  Object.assign(configuredKeys,defaultKeys);
  try{
    if(prefs.keys)await registerShortcuts(true);
    save("shortcut-bindings",configuredKeys);showShortcuts();
  }catch(e){Object.assign(configuredKeys,old);if(prefs.keys)registerShortcuts(true).catch(error);error(e);}
};
document.addEventListener("keydown",e=>{
  if(e.defaultPrevented||prefs.keys||e.repeat)return;
  const match=Object.entries(configuredKeys).find(([,combo])=>combo.code===e.code&&combo.mods===modifiers(e));
  if(match){e.preventDefault();capture(match[0]==="mark"?"mark":"30");}
});
call("releaseInfo").then(info=>{
  if(!info?.version)return;
  $("#release-version").textContent="Version "+info.version+" · "+info.publisher+" · Windows";
  $("#sidebar-version").textContent=info.version;
}).catch(()=>{});
$("#update-check").onclick=async()=>{
  const button=$("#update-check"), status=$("#update-result");
  button.disabled=true;
  $("#update-download").hidden=true;
  try{
    const result=await call("checkUpdate");
    $("#update-download").hidden=!result.downloadable;
    if(!result.published)status.textContent="No public release is available yet.";
    else if(!result.available)status.textContent="No newer version of CueMinta Studio is available.";
    else if(result.downloadable)status.textContent="Version "+result.version+" is available.";
    else status.textContent="Version "+result.version+" is available on GitHub. A verifiable portable ZIP is unavailable.";
  }catch(e){status.textContent=e.message;}finally{button.disabled=false;}
};
$("#update-download").onclick=async()=>{
  const button=$("#update-download"), check=$("#update-check"), status=$("#update-result");
  const previous=status.textContent;
  button.disabled=true;
  check.disabled=true;
  status.textContent="Ready to download after confirmation.";
  try{
    const path=await call("downloadUpdate");
    status.textContent=path?"ZIP SHA-256 verified. Open downloads, extract the ZIP to a new folder, and open CueMinta Studio.exe.":previous;
    if(path)$("#update-folder").hidden=false;
  }catch(e){status.textContent=e.message;}finally{button.disabled=false;check.disabled=false;}
};


const savedTemplates=load("layout-templates",[]);
let activeTemplate=null, editingTemplate=null, workingTemplate=null, templateDrag=null;
const templateDialog=$("#template-dialog"),templateStage=$("#template-stage");

function templateBox(rect,w,h){
  const x=Math.min(w-2,even(w*rect[0]/10000)),y=Math.min(h-2,even(h*rect[1]/10000));
  return [x,y,Math.max(2,Math.min(w-x,even(w*rect[2]/10000))),Math.max(2,Math.min(h-y,even(h*rect[3]/10000)))];
}
function restoreLayout(config){
  if(config?.layout==="custom"&&config.template?.game){
    activeTemplate=structuredClone(config.template);
    activeLayout="custom";
  }else{
    activeTemplate=null;
    activeLayout=config?.layout==="dual"?"split":config?.layout||"top";
  }
}
function renderTemplates(preferred){
  const select=$("#saved-template"), previous=preferred??select.value;
  select.replaceChildren(new Option("Choose a template",""),...savedTemplates.map(t=>new Option(t.name,t.id)));
  select.value=savedTemplates.some(t=>t.id===previous)?previous:"";
  const template=savedTemplates.find(t=>t.id===select.value);
  for(const id of ["apply-template","edit-template","remove-template"])$("#"+id).disabled=!template;
  $("#active-template-name").textContent=activeLayout==="custom"&&activeTemplate?"Using "+activeTemplate.name:"";
}
function applyTemplate(template){
  activeTemplate=structuredClone(template);activeLayout="custom";
  renderTemplates(template.id);selectedLayout();saveProject();drawOutput();
}
function defaultTemplateRegions(){
  const regions=geometry(activeLayout,10000,10000,layoutOptions());
  return {
    game:regions.find(([kind])=>kind==="game"||kind==="original")?.[1]||[0,0,10000,10000],
    face:regions.find(([kind])=>kind==="face")?.[1]||null
  };
}
function editTemplate(template=null){
  editingTemplate=template;
  workingTemplate=structuredClone(template||defaultTemplateRegions());
  workingTemplate.faceBackup=workingTemplate.face||[6200,7000,3200,2400];
  $("#template-heading").textContent=template?"Edit template":"New template";
  $("#template-name").value=template?.name||"";
  $("#template-face").checked=Boolean(workingTemplate.face);
  templateDrag=null;
  templateDialog.showModal();
  drawTemplateStage();
}
function drawTemplateStage(){
  if(!templateDialog.open||!workingTemplate)return;
  let [w,h]=dimensions();
  if([90,270].includes(Number($("#rotation").value)))[w,h]=[h,w];
  const room=templateStage.parentElement.clientWidth-14;
  const scale=Math.min(Math.max(1,room)/w,Math.min(345,window.innerHeight*.46)/h);
  templateStage.style.width=Math.round(w*scale)+"px";
  templateStage.style.height=Math.round(h*scale)+"px";
  for(const box of $$("[data-template-region]")){
    const r=workingTemplate[box.dataset.templateRegion];
    box.hidden=!r;
    if(r){
      const values=r.map(n=>n/100+"%");
      [box.style.left,box.style.top,box.style.width,box.style.height]=values;
    }
  }
}
function adjustTemplateRegion(region,rect,dx,dy,resize){
  let [x,y,w,h]=rect;
  if(resize){w=clamp(w+dx,400,10000-x);h=clamp(h+dy,400,10000-y);}
  else{x=clamp(x+dx,0,10000-w);y=clamp(y+dy,0,10000-h);}
  workingTemplate[region]=[x,y,w,h];
  drawTemplateStage();
}
$$("[data-template-region]").forEach(box=>{
  const region=box.dataset.templateRegion;
  box.onpointerdown=e=>{
    if(e.button!==0||!workingTemplate?.[region])return;
    box.focus();box.setPointerCapture(e.pointerId);
    templateDrag={region,rect:[...workingTemplate[region]],x:e.clientX,y:e.clientY,resize:e.target.hasAttribute("data-resize-template")};
  };
  box.onpointermove=e=>{
    if(!templateDrag||templateDrag.region!==region||!box.hasPointerCapture(e.pointerId))return;
    const canvas=templateStage.getBoundingClientRect();
    adjustTemplateRegion(region,templateDrag.rect,Math.round((e.clientX-templateDrag.x)*10000/canvas.width),
      Math.round((e.clientY-templateDrag.y)*10000/canvas.height),templateDrag.resize);
  };
  box.onlostpointercapture=()=>{templateDrag=null;};
  box.onkeydown=e=>{
    const vector={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
    if(!vector||!workingTemplate?.[region])return;
    e.preventDefault();
    adjustTemplateRegion(region,workingTemplate[region],vector[0]*100,vector[1]*100,e.shiftKey);
  };
});
$("#template-face").onchange=e=>{
  if(e.target.checked)workingTemplate.face=workingTemplate.faceBackup;
  else{workingTemplate.faceBackup=workingTemplate.face;workingTemplate.face=null;}
  drawTemplateStage();
};
$("#create-template").onclick=()=>editTemplate();
$("#saved-template").onchange=e=>renderTemplates(e.target.value);
$("#edit-template").onclick=()=>{const template=savedTemplates.find(t=>t.id===$("#saved-template").value);if(template)editTemplate(template);};
$("#apply-template").onclick=()=>{const template=savedTemplates.find(t=>t.id===$("#saved-template").value);if(template)applyTemplate(template);};
$("#remove-template").onclick=()=>{
  const index=savedTemplates.findIndex(t=>t.id===$("#saved-template").value);
  if(index<0)return;
  savedTemplates.splice(index,1);save("layout-templates",savedTemplates);renderTemplates("");
  toast("Template removed from the library.");
};
$("#template-form").onsubmit=e=>{
  e.preventDefault();
  const name=$("#template-name").value.trim(),id=editingTemplate?.id||uid();
  if(!name)return;
  if(savedTemplates.some(t=>t.id!==id&&t.name.toLowerCase()===name.toLowerCase()))return toast("Choose a different template name.",true);
  const template={id,name,game:[...workingTemplate.game],face:workingTemplate.face?[...workingTemplate.face]:null};
  const index=savedTemplates.findIndex(t=>t.id===id);
  if(index<0)savedTemplates.push(template);else savedTemplates[index]=template;
  save("layout-templates",savedTemplates);
  templateDialog.close();applyTemplate(template);
  toast("Template saved and applied.");
};
window.addEventListener("resize",drawTemplateStage);

let studioView="edit", scanScroll=0;
function rememberScanScroll(){
  if(currentPage==="studio"&&!mini&&studioView==="scan")scanScroll=$("#studio-scan").scrollTop;
}
function restoreScanScroll(){
  if(currentPage==="studio"&&!mini&&studioView==="scan")$("#studio-scan").scrollTop=scanScroll;
}
const compactStudio=matchMedia("(max-width:740px)");
function setStudioView(name){
  rememberScanScroll();
  studioView=name==="tools"&&!compactStudio.matches?"edit":name;
  $("#studio").dataset.view=studioView;
  $("#studio-workbench").hidden=studioView==="markers"||studioView==="scan";
  $("#studio-scan").hidden=studioView!=="scan";
  $("#studio-markers").hidden=studioView!=="markers";
  restoreScanScroll();
  $$("[data-studio-view]").forEach(button=>button.setAttribute("aria-selected",String(button.dataset.studioView===studioView)));
  if(studioView==="edit")requestAnimationFrame(()=>{drawOverlay();drawOutput();});
  else{cancelPlaybackPreview();if(!localVideo.paused)localVideo.pause();}
}
$$("[data-studio-view]").forEach(button=>button.onclick=()=>setStudioView(button.dataset.studioView));
compactStudio.addEventListener("change",()=>setStudioView(studioView));
$$("[data-inspector]").forEach(button=>button.onclick=()=>{
  const section=button.dataset.inspector;
  $$("[data-inspector]").forEach(tab=>tab.setAttribute("aria-selected",String(tab===button)));
  $$("[data-inspector-panel]").forEach(panel=>panel.hidden=panel.dataset.inspectorPanel!==section);
  $("#inspector-content").scrollTop=0;
});

async function initialize(){
  setStudioView("edit");
  showShortcuts();
  selectedLayout();
  renderPresets();
  renderHighlights();renderQueue();updateTrim();renderRegionStatus();go("overview");
  if(!native){theme();return;}
  try{
    const info=await call("ready");
    theme();
    run("miniPreference",{value:prefs.mini});
    run("closeTray",{value:prefs.closeTray});
    if(prefs.keys)registerShortcuts(true).catch(error);
    await refreshStatus(true);verifyInterrupted();
    if(info)setSource(info);
  }catch(e){error(e);}
}
initialize();
