const appProjects=load("recording-groups",[]), savedMontages=load("project-montages",{});
let pauses=[], pauseRequest=null, montage=[];
const guides=load("preview-guides","");
$("#safe-area").value=guides;
$("#safe-area").onchange=()=>{save("preview-guides",$("#safe-area").value);drawOutput();};

function regionArrows(context,x,y,w,h,maxWidth,maxHeight){
  if(w>=54&&h>=54){
    context.save();context.translate(x+w/2,y+h/2);context.fillStyle="#17191d";
    context.beginPath();context.roundRect(-10,-10,20,20,5);context.fill();context.stroke();
    for(let i=0;i<4;i++){
      context.rotate(Math.PI/2);context.beginPath();context.moveTo(0,0);
      context.lineTo(0,-6);context.moveTo(-2,-4);context.lineTo(0,-6);context.lineTo(2,-4);context.stroke();
    }
    context.restore();
  }
  for(const dx of [-1,0,1]) for(const dy of [-1,0,1]){
    if(!dx&&!dy)continue;
    const tx=clamp(x+w*(dx+1)/2,10,maxWidth-10),ty=clamp(y+h*(dy+1)/2,10,maxHeight-10);
    context.save();
    context.translate(tx,ty);context.rotate(Math.atan2(dy,dx));
    const size=dx&&dy?7:9;
    context.beginPath();context.roundRect(-9,-9,18,18,5);
    context.fillStyle="#17191d";context.fill();context.stroke();
    context.beginPath();context.moveTo(-size+3,0);context.lineTo(size-3,0);
    context.moveTo(size-6,-3);context.lineTo(size-3,0);context.lineTo(size-6,3);
    context.stroke();context.restore();
  }
}
window.drawRegionHandles=regionArrows;
window.drawSafeArea=function(){
  const platform=$("#safe-area").value;
  const guides={shorts:[.09,.15,.19,.22],tiktok:[.08,.14,.20,.27],reels:[.08,.14,.18,.25]};
  if(!guides[platform]||out.height<=out.width)return;
  const [left,top,right,bottom]=guides[platform],w=out.width,h=out.height;
  const x=w*left,y=h*top,width=w*(1-left-right),height=h*(1-top-bottom);
  const c=out.getContext("2d");
  c.save();c.fillStyle="rgba(15,16,19,.51)";
  c.fillRect(0,0,w,y);c.fillRect(0,y+height,w,h-y-height);
  c.fillRect(0,y,x,height);c.fillRect(x+width,y,w-x-width,height);
  c.setLineDash([4,3]);c.strokeStyle="#f7f8fa";c.lineWidth=1;c.strokeRect(x+.5,y+.5,width,height);c.restore();
}
function moveRegion(key,resize,step=2){
  const current=editorCrop()[activeRegion];
  if(!source||!current)return;
  const dx=key==="ArrowLeft"?-step:key==="ArrowRight"?step:0,dy=key==="ArrowUp"?-step:key==="ArrowDown"?step:0;
  let [x,y,w,h]=current;
  if(resize){w=clamp(w+dx,2,source.width-x);h=clamp(h+dy,2,source.height-y);}
  else{x=clamp(x+dx,0,source.width-w);y=clamp(y+dy,0,source.height-h);}
  writeRegion([x,y,w,h]);saveProject();renderRegionStatus();
}
$$("[data-region-arrow]").forEach(button=>button.onclick=()=>moveRegion(button.dataset.regionArrow,$("#region-adjust-mode").value==="resize"));
overlay.onkeydown=e=>{
  if(!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key))return;
  e.preventDefault();moveRegion(e.key,e.shiftKey,e.altKey?20:2);
};

function addCut(from,to){
  if(!source||!Number.isFinite(from)||!Number.isFinite(to)||from<start||to>end||to-from<.1){
    toast("Choose a cut of at least 0.1 seconds inside the trim range.",true);return false;
  }
  const config={...editorConfig(),cuts:[...clipCuts,{start:from,end:to}]};
  const kept=ClipSequence.ranges(config);
  if(!kept.length||ClipSequence.segments(source,config).length>40){
    toast("Keep part of the clip and use at most 40 combined sections.",true);return false;
  }
  clipCuts=config.cuts.sort((a,b)=>a.start-b.start).reduce((merged,cut)=>{
    const last=merged.at(-1);
    if(last&&cut.start<=last.end)last.end=Math.max(last.end,cut.end);
    else merged.push({...cut});
    return merged;
  },[]);
  saveProject();updateTrim();renderTimelineTools();
  return true;
}
function rangeLabel(item){return clock(item.start,true)+" – "+clock(item.end,true);}
function workflowRow(label,buttons){
  return '<div class="workflow-row"><span>'+escapeHtml(label)+'</span>'+buttons+'</div>';
}
function workflowButton(action,value,label,disabled=false){
  return '<button type="button" class="button" data-'+action+'="'+escapeHtml(value)+'" '+(disabled?"disabled":"")+'>'+escapeHtml(label)+'</button>';
}
function decorateClipTimeline(){
  const total=source?.duration;
  const track=$("#timeline-edits");
  if(!total){track.replaceChildren();return;}
  const position=time=>clamp(100*time/total,0,100);
  track.innerHTML=clipCuts.map(range=>'<i class="timeline-cut" style="left:'+position(range.start)+'%;width:'+
    (position(range.end)-position(range.start))+'%"></i>').join("")+
    framePoints.map(point=>'<i class="timeline-framing" style="left:'+position(point.time)+'%"></i>').join("");
}
window.decorateClipTimeline=decorateClipTimeline;

function renderTimelineTools(){
  decorateClipTimeline();
  $("#add-cut").disabled=$("#add-framing-point").disabled=$("#compare-open").disabled=!source;
  $("#find-pauses").disabled=!source||!!pauseRequest;
  $("#cut-list").innerHTML=clipCuts.map((item,index)=>workflowRow(rangeLabel(item),
    workflowButton("review-cut",index,"Play")+workflowButton("remove-cut",index,"Restore"))).join("");
  $("#framing-list").innerHTML=framePoints.map((item,index)=>workflowRow(clock(item.time,true),
    workflowButton("seek-framing",index,"Edit")+workflowButton("remove-framing",index,"Remove"))).join("");
  $("#pause-list").innerHTML=pauses.map((item,index)=>workflowRow(rangeLabel(item),
    workflowButton("review-pause",index,"Play")+workflowButton("accept-pause",index,"Remove"))).join("");
}
$$("[data-cut-time]").forEach(button=>button.onclick=()=>$("#cut-"+button.dataset.cutTime).value=clock(playhead,true));
$("#add-cut").onclick=()=>addCut(parseClock($("#cut-start").value),parseClock($("#cut-end").value));
$("#cut-list").onclick=e=>{
  if(e.target.dataset.removeCut!==undefined){clipCuts.splice(+e.target.dataset.removeCut,1);saveProject();updateTrim();renderTimelineTools();}
  const item=clipCuts[+e.target.dataset.reviewCut];
  if(item)playSmartRange(item,"Removed section");
};
$("#find-pauses").onclick=async()=>{
  if(!source||pauseRequest||!$("#pause-minimum").reportValidity())return;
  const request={info:source,start,end,minimum:$("#pause-minimum").valueAsNumber};
  pauseRequest=request;renderTimelineTools();
  $("#pause-summary").textContent="Checking this trim for quiet audio…";
  try{
    const found=await call("detectPauses",{path:request.info.path,start:request.start,end:request.end,minimum:request.minimum});
    if(source!==request.info||start!==request.start||end!==request.end)return;
    pauses=found;
    $("#pause-summary").textContent=found.length?found.length+" quiet sections to review.":"No quiet sections found.";
  }catch(e){if(source===request.info)$("#pause-summary").textContent=e.message;}
  finally{pauseRequest=null;renderTimelineTools();}
};
$("#pause-list").onclick=e=>{
  const preview=pauses[+e.target.dataset.reviewPause],accepted=+e.target.dataset.acceptPause;
  if(preview)playSmartRange(preview,"Quiet section");
  if(pauses[accepted]&&addCut(pauses[accepted].start,pauses[accepted].end)){
    pauses.splice(accepted,1);renderTimelineTools();
  }
};
$("#add-framing-point").onclick=()=>{
  if(!source||playhead<start||playhead>=end){toast("Seek inside the trim to add a framing point.");return;}
  if(framePoints.length>=24){toast("Use up to 24 framing points per clip.");return;}
  const time=ClipSequence.ms(playhead);
  if(framePoints.some(key=>Math.abs(key.time-time)<.04))return toast("There is already a framing point here.");
  framePoints.push({time,crop:structuredClone(editorCrop())});
  framePoints.sort((a,b)=>a.time-b.time);saveProject();renderTimelineTools();renderRegionStatus();
};
$("#framing-list").onclick=e=>{
  const time=framePoints[+e.target.dataset.seekFraming]?.time;
  if(time!==undefined){
    setStudioView("edit");
    localVideo.pause();seek(time);$('[data-inspector="regions"]').click();renderRegionStatus();
    if(compactStudio.matches)setStudioView("tools");
  }
  if(e.target.dataset.removeFraming!==undefined){
    framePoints.splice(+e.target.dataset.removeFraming,1);saveProject();renderTimelineTools();renderRegionStatus();
  }
};
window.refreshEditTools=(newSource=false)=>{
  if(newSource){
    loadMontage();pauses=[];$("#pause-summary").textContent="";
    $("#cut-start").value=$("#cut-end").value="";
  }
  renderTimelineTools();renderRecordingProject();
};
const comparison=$("#compare-dialog");
function comparisonOptions(){
  return [{id:"current",title:"Current edit",config:editorConfig()},...sourceDrafts()];
}
function drawComparison(){
  if(!comparison.open||!source)return;
  const choices=comparisonOptions();
  for(const [key,field] of [["a","#compare-first"],["b","#compare-second"]]){
    const edit=choices.find(item=>item.id===$(field).value)||choices[0];
    paintOutput($("#compare-"+key),edit.config,playhead);
    $("#compare-"+key+"-time").textContent=rangeLabel(edit.config)+(ClipSequence.ranges(edit.config).some(r=>playhead>=r.start&&playhead<r.end)?"":" · outside kept footage");
  }
  $("#compare-seek").value=playhead;$("#compare-time").textContent=clock(playhead,true);
}
$("#compare-open").onclick=()=>{
  if(!source)return;
  if(!sourceDrafts().length)return toast("Create a draft in Markers & drafts to compare it with this edit.");
  const choices=comparisonOptions();
  for(const field of ["#compare-first","#compare-second"])$(field).replaceChildren(...choices.map(edit=>new Option(edit.title,edit.id)));
  $("#compare-second").selectedIndex=1;
  setStudioView("edit");localVideo.pause();clearSmartPreview();rangePlaying=false;
  $("#compare-seek").max=source.duration;comparison.showModal();drawComparison();
};
$("#compare-first").onchange=$("#compare-second").onchange=drawComparison;
$("#compare-seek").oninput=e=>{localVideo.pause();seek(+e.target.value);drawComparison();};
$("#compare-play").onclick=()=>$("#toggle-play").onclick();
comparison.onclose=()=>{localVideo.pause();cancelPlaybackPreview();};
window.drawClipComparison=drawComparison;

function activeRecordingProject(info=source){
  return info?appProjects.find(project=>project.recordings.some(item=>item.path===info.path)):null;
}
function writeRecordingProjects(){save("recording-groups",appProjects);}
function attachRecording(next){
  const previous=activeRecordingProject();
  if(previous===next)return;
  if(previous)previous.recordings=previous.recordings.filter(item=>item.path!==source.path);
  if(next)next.recordings.push({path:source.path,name:source.name,width:source.width,height:source.height,duration:source.duration});
  writeRecordingProjects();loadMontage();renderRecordingProject();renderInbox();
}
function projectDrafts(){
  if(!source)return [];
  return (activeRecordingProject()?.recordings||[source]).flatMap(info=>sourceDrafts(info.path).map(draft=>({info,draft})));
}
function montageKey(){return activeRecordingProject()?.id||source?.path;}
function rememberMontage(){
  if(!montageKey())return;
  savedMontages[montageKey()]=montage.map(({info,draft})=>({path:info.path,id:draft.id}));
  save("project-montages",savedMontages);
}
function loadMontage(){
  const list=projectDrafts();
  montage=(savedMontages[montageKey()]||[]).map(ref=>list.find(({info,draft})=>info.path===ref.path&&draft.id===ref.id)).filter(Boolean);
}
function renderRecordingProject(){
  const project=activeRecordingProject();
  $("#recording-project").replaceChildren(new Option("No project",""),...appProjects.map(item=>new Option(item.name,item.id)));
  $("#recording-project").value=project?.id||"";
  $("#recording-project").disabled=$("#recording-project-name").disabled=!source;
  $("#project-folder").disabled=!project;$("#project-folder-reset").disabled=!project?.folder;
  $("#project-output-label").textContent=project?.folder?"Exports go to "+project.folder+" / "+project.name+" / format.":"Choose an output folder to organize project exports.";
  $("#project-recordings").innerHTML=(project?.recordings||[]).map((item,index)=>workflowRow(item.name,
    workflowButton("open-project-source",index,item.path===source?.path?"Open now":"Open recording",item.path===source?.path))).join("");
  const variants=projectDrafts(),select=$("#montage-draft"),previous=select.value;
  select.replaceChildren(...variants.map(({info,draft})=>new Option(draft.title+" · "+info.name,draft.id)));
  if(variants.some(entry=>entry.draft.id===previous))select.value=previous;
  $("#montage-add").disabled=!variants.length;
  $("#montage-queue").disabled=montage.length<2;
  $("#montage-list").innerHTML=montage.map(({draft},index)=>'<li>'+workflowRow(draft.title,
    workflowButton("montage-up",index,"Up",index===0)+workflowButton("montage-down",index,"Down",index===montage.length-1)+
    workflowButton("montage-remove",index,"Remove"))+'</li>').join("");
}
window.refreshProjectWorkflows=renderRecordingProject;
$("#recording-project").onchange=e=>{if(source)attachRecording(appProjects.find(item=>item.id===e.target.value)||null);};
$("#new-recording-project").onsubmit=e=>{
  e.preventDefault();const name=$("#recording-project-name").value.trim();
  if(!source||!name)return;
  if(appProjects.some(project=>project.name.toLowerCase()===name.toLowerCase()))return toast("A project already has that name.");
  const next={id:uid(),name,folder:"",recordings:[]};appProjects.push(next);attachRecording(next);
  $("#recording-project-name").value="";
};
$("#project-recordings").onclick=async e=>{
  const next=activeRecordingProject()?.recordings[+e.target.dataset.openProjectSource];
  if(next&&await openRecording(next.path)){setStudioView("markers");$("#project-settings").open=true;}
};
$("#project-folder").onclick=async()=>{
  const project=activeRecordingProject();if(!project)return;
  try{const folder=await call("folder",{path:project.folder||prefs.folder});if(folder){project.folder=folder;writeRecordingProjects();renderRecordingProject();}}
  catch(e){error(e);}
};
$("#project-folder-reset").onclick=()=>{
  const project=activeRecordingProject();if(project){project.folder="";writeRecordingProjects();renderRecordingProject();}
};
async function projectOutputFolder(info,config,override=null){
  const project=activeRecordingProject(info);
  if(!project?.folder)return override||prefs.folder||info.path.slice(0,info.path.lastIndexOf("\\"));
  const names={shorts:"Shorts",reels:"Reels",tiktok:"TikTok",landscape:"Landscape"};
  const branded=config.preset==="landscape"?config.aspect==="16:9":config.aspect==="9:16";
  const category=config.mode==="audio"?"Audio":config.montage?"Montages":
    (branded&&names[config.preset])||config.aspect.replace(":","x");
  return call("projectDestination",{root:override||project.folder,project:clipFilename(project.name),category});
}
window.projectOutputFolder=projectOutputFolder;
window.recordingOutputRoot=info=>activeRecordingProject(info)?.folder;

$("#montage-add").onclick=()=>{
  const clip=projectDrafts().find(entry=>entry.draft.id===$("#montage-draft").value);
  if(clip&&montage.length<40){montage.push(clip);rememberMontage();renderRecordingProject();}
};
$("#montage-list").onclick=e=>{
  const {montageUp,montageDown,montageRemove}=e.target.dataset;
  if(montageRemove!==undefined)montage.splice(+montageRemove,1);
  else if(montageUp!==undefined||montageDown!==undefined){
    const index=+(montageUp??montageDown), next=montageUp!==undefined?index-1:index+1;
    if(next>=0&&next<montage.length)[montage[index],montage[next]]=[montage[next],montage[index]];
  }
  rememberMontage();renderRecordingProject();
};
$("#montage-queue").onclick=async()=>{
  if(montage.length<2||batchSelecting||!source)return;
  const selection=montage.map(({info,draft})=>({info,config:{...structuredClone(draft.config),mode:"render"},title:draft.title}));
  for(const {info,config,title} of selection){
    const problem=canExport(config,info);
    if(problem)return toast(title+" · "+problem,true);
  }
  const sequence=selection.flatMap(({info,config})=>ClipSequence.segments(info,config));
  if(sequence.length<2||sequence.length>40)return toast("Choose between 2 and 40 combined montage sections.",true);
  const first=selection[0], outputConfig={...first.config,aspect:$("#aspect").value,quality:$("#quality").value,encoder:$("#encoder").value,montage:true};
  const duration=sequence.reduce((total,item)=>total+item.duration,0);
  batchSelecting=true;
  try{
    const folder=await projectOutputFolder(source,outputConfig);
    const output=await call("save",{name:clipFilename(activeRecordingProject()?.name||source.name)+"-montage.mp4",folder,kind:"render"});
    if(!output)return;
    const job=queueJob(first.info,outputConfig,output,"Highlight montage");
    if(outputConfig.aspect==="Original")[job.width,job.height]=dimensions("Original",Number(outputConfig.quality),source);
    jobs.push({...job,sequence,duration,montage:true});persistJobs();go("queue");pump();
  }catch(e){error(e);}finally{batchSelecting=false;}
};
function knownMarkerRecording(marker){
  return marker.sourcePath||
    (marker.obsSession&&obsProjects.find(project=>project.session===marker.obsSession)?.path)||null;
}
window.isMarkerLinked=marker=>Boolean(knownMarkerRecording(marker));
window.markerBelongsElsewhere=marker=>{
  const linked=knownMarkerRecording(marker);
  return Boolean(activeRecordingProject()&&linked&&linked!==source?.path);
};
$("#link-markers-recording").onclick=()=>{
  if(!source)return;
  const eligible=visibleInbox().filter(marker=>inboxSelection.has(marker.id)&&!knownMarkerRecording(marker));
  if(!eligible.length)return toast("Choose markers without a recording link.");
  rememberMarkers();
  for(const marker of eligible)marker.sourcePath=source.path;
  updateMarkers();renderInbox();toast(eligible.length+(eligible.length===1?" marker linked.":" markers linked."));
};

renderTimelineTools();renderRecordingProject();
