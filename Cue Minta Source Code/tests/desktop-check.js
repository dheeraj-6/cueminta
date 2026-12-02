(async()=>{
  const output=OUTPUT;
  try{
    for(let n=0;n<45 && typeof source!=="undefined" && (!source || (!localVideo.videoWidth&&!frameImage.naturalWidth));n++)await new Promise(r=>setTimeout(r,150));
    if(typeof source==="undefined")throw new Error("Studio JavaScript did not initialize");
    if(!source || (!localVideo.videoWidth && !frameImage.naturalWidth))throw new Error("Local preview failed: "+$("#toast").textContent);
    for(const page of ["overview","marker","studio","clips","queue","settings"]){go(page);if($("#"+page).hidden)throw new Error("Navigation broke: "+page);}
    prefs.theme="light";theme();if(document.documentElement.dataset.theme!=="light")throw new Error("Theme failed");
    go("studio"); activeLayout="game";setRange(1,3);drawOutput();
    $("#quality").value="360";
    for(const [ratio,w,h] of [["9:16",360,640],["1:1",360,360],["4:5",360,450],["Original",640,360],["16:9",640,360]]){
      $("#aspect").value=ratio;$("#aspect").dispatchEvent(new Event("change"));
      if(dimensions().join("x")!==w+"x"+h || !$("#output-size").textContent.includes(w+" × "+h))throw new Error("The ratio picker did not apply "+ratio);
    }
    const chooseDefaultEncoder=value=>{
      $("#default-encoder").value=value;
      return $("#default-encoder").onchange();
    };
    $("#encoder").value="";
    await chooseDefaultEncoder("Cpu");
    if(queueJob(source,editorConfig(),output,"QA default").encoder!=="Cpu")throw Error("Clip Studio did not inherit the system-wide selection.");
    $("#encoder").value="Nvidia";$("#encoder").onchange();
    await chooseDefaultEncoder("Automatic");
    if($("#encoder").value!=="Nvidia"||queueJob(source,editorConfig(),output,"QA override").encoder!=="Nvidia")
      throw Error("The app default overrode a manual clip encoder.");
    $("#encoder").value="";$("#encoder").onchange();
    if(queueJob(source,editorConfig(),output,"QA reset").encoder!=="Automatic")throw Error("Automatic was not restored after clearing the clip override.");

    const [width,height]=dimensions();
    const id=crypto.randomUUID();
    jobs.push({id,name:"smoke-export.mp4",output,path:source.path,start:1,duration:2,face:"0,0,2,2",game:"0,0,640,360",width,height,encoder:"Automatic",layout:"game",framing:"fit",project:projects[source.path],state:"Queued",progress:0,createdAt:new Date().toISOString()});
    await pump();
    const job=jobs.find(j=>j.id===id);
    go("clips");

    const check=(ok,reason)=>{if(!ok)throw new Error(reason);};
    const wait=ms=>new Promise(r=>setTimeout(r,ms));
    async function until(predicate,reason){for(let i=0;i<150&&!predicate();i++)await wait(75);check(predicate(),reason);}
    go("marker");
    $("#stream-url").value="https://example.com/test";
    $("#stream-form").dispatchEvent(new Event("submit",{cancelable:true}));
    check($("#marker-message").textContent.includes("valid YouTube"),"Invalid URL was accepted.");
    const enterLink=(selector,value,inputType)=>{
      const input=$(selector);
      input.value=value;
      input.dispatchEvent(new InputEvent("input",{bubbles:true,inputType}));
    };
    enterLink("#stream-url","https://youtu.be/dQw4w9WgXc","insertText");
    await wait(425);
    check(!streamId,"An incomplete YouTube URL started loading.");
    enterLink("#stream-url","https://youtu.be/dQw4w9WgXcQ","insertText");
    await until(()=>streamId==="dQw4w9WgXcQ","Typing a complete URL did not load it automatically.");
    const nativeCall=call;
    try {
      call=(action,...args)=>action==="clipboardRead"?Promise.resolve("https://www.youtube.com/watch?v=jfKfPfyJRdk"):nativeCall(action,...args);
      await $("#paste").onclick();
      check(streamId==="jfKfPfyJRdk","The Paste button did not load the clipboard URL.");
    } finally { call=nativeCall; }
    const files=new DataTransfer();
    files.items.add(new File(['Name,Start,End,YouTube URL\nQA marker,00:00:01,00:00:03,https://youtu.be/M7lc1UVf-VE\n'],"qa.csv"));
    $("#marker-import").files=files.files;$("#marker-import").dispatchEvent(new Event("change"));
    await until(()=>highlights.some(h=>h.title==="QA marker"&&h.start===1&&h.end===3),"CueMinta CSV import failed.");
    await capture("undo");check(!highlights.some(h=>h.title==="QA marker"),"Undo failed.");
    go("studio");check(!setRange(3,1,true),"Invalid trim was accepted.");
    if(frameMode)await playFallback(0,3);
    await until(()=>localVideo.videoWidth>0,"MKV playback failed.");localVideo.pause();
    const good=jobs.find(j=>j.id===id);
    const retry={...good,id:uid(),output:output.replace(".mp4","-retry.mp4"),path:source.path+"-missing",state:"Queued"};
    jobs.push(retry);paused=true;await pump();check(retry.state==="Queued","Pause failed.");
    paused=false;await pump();check(retry.state==="Failed","Missing source was not reported.");
    retry.path=source.path;retry.state="Queued";await pump();check(retry.state==="Completed","Retry failed: "+retry.error);
    const cancelled={...good,id:uid(),output:output.replace(".mp4","-cancel.mp4"),width:2160,height:3840,duration:10,encoder:"Cpu",state:"Queued"};
    jobs.push(cancelled);const rendering=pump();await call("cancel",{job:cancelled.id});await rendering;
    check(cancelled.state==="Cancelled","Cancellation failed: "+cancelled.state);
    go("marker");
    await call("mini");await until(()=>mini,"Mini did not open.");
    for(const zoom of [1,1.25,1.5,1.75,2,2.5]){
      await call("testUiZoom",{zoom});
      await new Promise(resolve=>setTimeout(resolve,250));
      for(const selector of ["#mini","#mini-stream-form"]){
        const panel=$(selector);
        check(panel.scrollWidth<=panel.clientWidth+1,selector+" overflowed at "+zoom+"x.");
      }
    }
    await call("testUiZoom",{zoom:1});
    enterLink("#mini-stream-url","https://youtu.be/M7lc1UVf-VE","insertFromPaste");
    check(streamId==="M7lc1UVf-VE","Pasting a link into Mini did not load it automatically.");
    await until(()=>streamReady,"Loading YouTube from Mini failed.");
    check($("#stream-url").value.includes("M7lc1UVf-VE"),"Mini and Studio did not share the stream link.");
    await capture("mark");
    check(highlights.some(h=>h.videoId===streamId),"YouTube capture failed.");
    check((await samplePlayhead()).id===streamId,"Mini lost the player.");
    check(!$("#mini-player").hidden,"Mini did not show the player after loading a link.");
    $("#mini-toggle-player").click();
    check($("#mini-player").hidden,"Mini could not hide the player after starting playback.");
    $("#mini-recent [data-mini-marker]").click();
    check(miniReviewVideo&&!$("#mini-player").hidden,"Tapping a recent marker did not reveal replay.");
    await call("testCloseMini");await until(()=>!mini && currentPage==="marker","Closing Mini did not return to the previous Studio page.");

    go("studio");
    for(let i=0;i<11;i++){
      highlights.unshift({id:"draft-marker-"+i,title:"Marker "+i,start:i/2,end:i/2+1,videoId:"",createdAt:new Date(1700000000000+i*1000).toISOString()});
    }
    updateMarkers();
    $("#inbox-stream").value="local";$("#inbox-stream").dispatchEvent(new Event("change"));
    document.querySelector('[data-latest="10"]').click();
    check(inboxSelection.size===10&&!inboxSelection.has("draft-marker-0"),"Latest 10 selected the wrong timestamps.");
    document.querySelector('[data-latest="5"]').click();
    check(inboxSelection.size===5&&inboxSelection.has("draft-marker-10")&&!inboxSelection.has("draft-marker-5"),"Latest 5 did not use recent timestamps.");
    $("#create-drafts").click();
    check(sourceDrafts().length===5&&activeDraftId!==null,"Marker inbox did not create editable clips.");
    const list=sourceDrafts(), second=list[1], third=list[2];
    document.querySelector('[data-edit-draft="'+second.id+'"]').click();
    const previousStart=start;setRange(start+.25,end);
    document.querySelector('[data-edit-draft="'+list[0].id+'"]').click();
    check(second.config.start===previousStart+.25&&list[0].config.start!==second.config.start,"Draft trimming changed the wrong clip.");
    draftSelection.clear();draftSelection.add(list[0].id);draftSelection.add(second.id);renderDrafts();
    activeLayout="game";
    $("#export-preset").value="landscape";$("#export-preset").dispatchEvent(new Event("change"));
    check($("#aspect").value==="16:9"&&$("#quality").value==="1080","Platform preset did not update the output.");
    $("#quality").value="360";$("#quality").dispatchEvent(new Event("change"));
    const draftTimes=[list[0].config.start,second.config.start], untouched=third.config.quality;
    $("#apply-draft-settings").click();
    check(list[0].config.quality==="360"&&second.config.quality==="360"&&third.config.quality===untouched,"Batch settings changed the wrong drafts.");
    check(list[0].config.start===draftTimes[0]&&second.config.start===draftTimes[1],"Batch settings changed draft trim times.");
    const priorCount=jobs.length, actualCall=call;
    prefs.concurrency=2;
    try {
      call=(action,payload,files)=>action==="folder"?Promise.resolve(output.slice(0,output.lastIndexOf("\\"))):actualCall(action,payload,files);
      await $("#queue-drafts").onclick();
    } finally { call=actualCall; }
    const batched=jobs.slice(priorCount);
    check(batched.length===2&&batched.every(j=>j.width===640&&j.height===360),"Batch did not queue the selected landscape exports.");
    check(batched.every(j=>j.state==="Rendering"),"Concurrent exports did not both start.");
    await until(()=>batched.every(j=>j.state==="Completed"),"Batch exports did not complete.");
    go("studio");
    const activeSource=source;
    const freshSettings=editorConfig();
    $("#make-another").click();
    check(source===activeSource&&start===batched[1].start+batched[1].duration&&activeDraftId===null,"Make another did not open the next source range.");
    check(editorConfig().aspect===freshSettings.aspect&&editorConfig().layout===freshSettings.layout&&JSON.stringify(editorConfig().crop)===JSON.stringify(freshSettings.crop),"Make another lost edit settings.");


    const fromBeforeUndo=start, toBeforeUndo=end;
    const nextStart=start+.1;
    check(setRange(nextStart,end),"Could not make a trim edit to test undo.");
    $("#edit-undo").click();check(start===fromBeforeUndo&&end===toBeforeUndo,"Undo did not restore the previous trim.");
    $("#edit-redo").click();check(start===nextStart,"Redo did not restore the edited trim.");
    $("#store-preset").click();$("#preset-name").value="QA vertical";
    $("#save-preset-form").dispatchEvent(new Event("submit",{cancelable:true}));
    check(reusablePresets.some(p=>p.name==="QA vertical"),"Reusable preset was not saved.");
    const presetLayout=activeLayout;
    activeLayout="reaction";saveProject();
    $("#load-preset").click();check(activeLayout===presetLayout&&start===nextStart,"Applying reusable preset changed the trim or failed to restore layout.");
    check(document.querySelectorAll("[data-layout]").length===9 && !document.querySelector("[data-region=face2]"),"Facecam 2 and Dual Facecam should no longer appear.");
    await $("#show-waveform").onclick();
    await until(()=>!$("#audio-waveform").hidden&&$("#audio-waveform").naturalWidth>0,"Waveform image did not load.");
    const snapshot=output.replace(".mp4",".png");
    await call("saveFrame",{path:source.path,time:start,output:snapshot});
    highlights.unshift({id:"merge-a",title:"Moderator range A",start:1,end:3,videoId:"",moderator:"QA moderator",createdAt:new Date().toISOString()},
      {id:"merge-b",title:"Moderator range B",start:2,end:4,videoId:"",moderator:"QA moderator",createdAt:new Date().toISOString()});
    updateMarkers();$("#inbox-moderator").value="QA moderator";
    check(visibleInbox().length===2&&markerFlags(visibleInbox()).get("merge-b").has("Overlap"),"Moderator filter or overlap detection failed.");
    document.querySelector('[data-latest="all"]').click();$("#merge-overlaps").click();
    check(visibleInbox().length===1&&visibleInbox()[0].end===4,"Merge did not combine the overlapping ranges.");
    await capture("undo");check(visibleInbox().length===2,"Undo did not recover merged markers.");
    await capture("redo");check(visibleInbox().length===1,"Redo did not restore the merge.");

    check(await call("testPhone"),"Phone QR endpoint, token or callback failed.");
    const obsPort=await call("testObsPort");
    await call("obsConnect",{port:obsPort,password:"",remember:false});
    await until(()=>obs.recording&&obsStreamingLock&&obsProjects.some(p=>p.state==="Recording"),"OBS recording did not create a project.");
    await until(()=>obs.paused,"OBS pause was not detected.");
    await until(()=>obsProjects.some(p=>p.state==="Completed"&&p.path===source.path)&&!obsStreamingLock,"OBS completion did not link the recording or release the export hold.");
    await call("obsDisconnect");

    checkPlayerBridge();
    go("studio");
    const exportReceipt=await call("verifyExport",{job:good.id,path:good.output,mode:good.mode});
    check(exportReceipt&&exportReceipt.encoder,"Recovery did not recognize a confirmed export.");
    check(!await call("verifyExport",{job:uid(),path:good.output,mode:good.mode}),"Recovery accepted an unrelated existing video.");
    check(!await call("verifyExport",{job:good.id,path:retry.output,mode:good.mode}),"Recovery accepted another job's video.");
    const cached=[];
    for(let i=0;i<11;i++)cached.push(await call("frame",{path:source.path,time:i/10,purpose:"preview"}));
    check(!await call("testPreviewExists",{name:cached[0].split("/").at(-1)}) &&
      await call("testPreviewExists",{name:cached.at(-1).split("/").at(-1)}),"Old scrub frames did not expire or the current frame was evicted.");
    frameImage.src=cached.at(-1);
    setSource(source);
    check(!frameImage.getAttribute("src"),"A still from the previous source remained after reopening.");
    const videoIdForAlignment="M7lc1UVf-VE";
    highlights.unshift({id:"offset-test",start:2,end:4,videoId:videoIdForAlignment,createdAt:new Date().toISOString()});
    streamId=videoIdForAlignment;
    storeAlignment(2,videoIdForAlignment);
    $("#use-marker").click();
    check(start===4&&end===6,"Latest-marker shortcut ignored the saved recording offset.");
    const realObs=obs, realStream=streamId;
    highlights.unshift({id:"old-obs",start:7,end:null,videoId:"",obsSession:"another-recording"});
    streamId="";obs={connected:true,recording:true,paused:true,seconds:7,session:"current-recording"};
    await capture("mark");
    check(highlights.some(h=>h.obsSession==="current-recording"&&h.start===7),"An OBS marker in another session was rejected as a duplicate.");
    obs=realObs;streamId=realStream;
    const savedPlayback={source,proxy,start,end,rangePlaying,frameMode,playhead,playFallback,requestFrame};
    let continuation;
    localVideo.pause();
    source={...source,duration:230};proxy={start:0,end:90};start=0;end=200;rangePlaying=true;frameMode=false;
    playFallback=(position,length)=>{continuation=[position,length];};requestFrame=()=>{};
    localVideo.dispatchEvent(new Event("ended"));
    check(continuation?.join(",")==="90,90"&&rangePlaying,"A long preview did not continue to its next segment.");
    ({source,proxy,start,end,rangePlaying,frameMode,playhead,playFallback,requestFrame}=savedPlayback);
    setStudioView("edit");go("studio");localVideo.pause();
    const playbackCall=call, previewTimes=[];
    let finishStale;
    try{
      call=(action, payload, ...args)=>{
        if(action!=="previewVideo")return playbackCall(action,payload,...args);
        previewTimes.push(payload.time);
        if(previewTimes.length===1)return new Promise(resolve=>finishStale=resolve);
        return playbackCall(action,payload,...args);
      };
      const before=localVideo.src;
      const pending=playFallback(1,2);
      check(typeof finishStale==="function","The compatibility preview did not request the first range.");
      go("settings");go("studio");
      finishStale("https://preview.cueminta.test/stale-preview.mp4");
      await pending;
      check(localVideo.src===before,"A discarded preview started after navigating away and back.");
      previewTimes.length=0;
      const superseded=playFallback(1,2);
      playFallback(2,2);playFallback(3,2);
      localVideo.dispatchEvent(new Event("loadeddata"));
      finishStale("https://preview.cueminta.test/stale-preview.mp4");
      await superseded;
      check(previewTimes.join(",")==="1,3"&&proxy?.start===3,"Rapid playback changes did not retain the latest range: "+JSON.stringify({previewTimes,proxy,toast:$("#toast").textContent,mode:$("#preview-mode").textContent,duration:source.duration,error:localVideo.error?.message}));
    }finally{call=playbackCall;localVideo.pause();}
    check(await openRecording(source.path),"Could not restore the original recording after compatibility playback.");
    check(await call("testMediaRanges"),"The media backend returned an incomplete explicit or suffix range.");

    updateTrim();
    remotePairing=true;remoteExpiry=Date.now()-1;$("#remote-pair").hidden=false;$("#remote-url").value="expired";
    expireRemotePairing();
    check(!remotePairing&&$("#remote-pair").hidden&&!$("#remote-url").value,"An expired pairing still appeared active.");

    await call("testTrayClick");
    await until(()=>mini,"A single tray click did not open Mini.");
    await call("hide");
    check(!await call("testTrayVisible"),"Mini was not hidden before testing the tray click.");
    const singleClickWait=await call("testTrayClick");
    await new Promise(resolve=>setTimeout(resolve,singleClickWait+100));
    check(mini&&await call("testTrayVisible"),"A single tray click did not unhide Mini.");
    await call("testTrayClick");
    const doubleClickWait=await call("testTrayDoubleClick");
    await until(()=>!mini,"Double-clicking the tray icon did not restore Studio.");
    await new Promise(resolve=>setTimeout(resolve,doubleClickWait+75));
    check(!mini,"A pending single click reopened Mini after a double-click.");
    go("studio");
    const checkFit=()=>{
      const content=$("#content"), shell=$("#studio").getBoundingClientRect(), trim=$(".trim").getBoundingClientRect();
      check(content.scrollLeft===0 && content.scrollWidth<=content.clientWidth+1,"Clip Studio overflowed horizontally.");
      check(trim.bottom<=shell.bottom+.5 && trim.top>=shell.top,"Trim controls fell outside the fitted editor.");
      check($("#source-stage").getBoundingClientRect().height>55,"The source preview collapsed: "+JSON.stringify({width:innerWidth,height:innerHeight,shell:shell.height,trim:trim.height,workbench:$("#studio-workbench").offsetHeight,monitors:$(".monitor-pair").offsetHeight,stage:$("#source-stage").offsetHeight,tools:$(".monitor-tools").offsetHeight}));
    };
    for(const size of [{width:980,height:620},{width:640,height:430}]){
      await call("testFitSize",size);
      await new Promise(resolve=>setTimeout(resolve,275));
      setStudioView("edit");await call("testFitScreenshot");checkFit();
    }
    await call("testFitSize",{width:1120,height:660});
    await new Promise(resolve=>setTimeout(resolve,250));
    await call("testFitScreenshot");
    activeLayout="floating";selectedLayout();
    $("#create-template").click();
    check(templateDialog.open&&workingTemplate.face,"The template editor did not open.");
    const beforeMove=workingTemplate.face[0];
    document.querySelector('[data-template-region="face"]').dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowLeft",bubbles:true,cancelable:true}));
    check(workingTemplate.face[0]<beforeMove,"The template facecam could not move.");
    workingTemplate.game=[0,0,10000,10000];
    workingTemplate.face=[2500,2500,5000,5000];
    $("#template-name").value="QA template";
    $("#template-form").dispatchEvent(new Event("submit",{cancelable:true}));
    check(activeLayout==="custom"&&load("layout-templates",[]).some(t=>t.name==="QA template"),"Saving a custom template failed.");
    crop={face:[0,0,320,120],game:[0,180,640,180]};
    $("#aspect").value="9:16";$("#quality").value="360";
    $("#export-mode").value="render";$("#encoder").value="Cpu";
    $("#rotation").value="0";$("#mirror").checked=false;activeFraming="fill";
    check(setRange(1,3),"Could not prepare the custom template export.");
    const custom=queueJob(source,editorConfig(),output.replace("smoke-export.mp4","custom-template.mp4"),"QA template");
    jobs.push(custom);persistJobs();await pump();
    await until(()=>custom.state==="Completed","Custom template export did not complete: "+custom.error);
    go("clips");
    const scanSettings={from:0,to:12,duration:90,policy:"fixed",sensitivity:60,maximum:20};
    const controlled=Array.from({length:25},(_,i)=>[i*.48,-90,0,0,0,0,0]);
    check(!SmartScan.rank([{rows:controlled}],scanSettings).length,"Silence generated a recommendation.");
    controlled[8]=[3.84,-18,0,0,85,0,0];
    controlled[12]=[5.76,-21,0,0,80,0,0];
    const testHighlights=SmartScan.rank([{rows:controlled}],scanSettings);
    check(testHighlights.length===1&&testHighlights[0].start===0&&testHighlights[0].end===12,"Fixed duration or deduplication failed.");
    check(!SmartScan.rank([{rows:controlled}],scanSettings,[testHighlights[0]]).length,"Recalculation duplicated a protected range.");

    const smartMedia=SMART_FIXTURE;
    check(await openRecording(smartMedia),"Could not open the controlled speech recording.");
    setSource(source,{start:120,end:180});
    check(start===0&&end<=source.duration,"A replaced recording retained a trim outside its duration.");
    setStudioView("scan");
    await until(()=>!$("#scan-start").disabled,"Smart Scan could not inspect the audio track.");
    check($("#scan-duration").value==="90","The first scan did not use a 90-second preferred length.");
    scanPrefs.device="auto";
    const savedTrim=[start,end], startedScan=performance.now();
    await $("#scan-start").onclick();
    const scanElapsed=Math.round(performance.now()-startedScan);
    check(scanProject?.device,"The offline model did not run: "+$("#scan-state").textContent);
    const speechResult=scanProject.results.find(r=>r.category==="Speech");
    check(speechResult,"The actual models found no speech in the audio fixture: "+$("#scan-state").textContent);
    check(scanProject.hardware.timings.wasm.ms>=0,"CPU inference was not benchmarked.");
    check(!sourceDrafts().length,"Analysis created a draft without approval.");
    const beforeSmartJobs=jobs.length;
    const selectedRow=$$("[data-scan-row]").find(row=>row.dataset.scanRow===speechResult.id);
    selectedRow.querySelector("[data-scan-select]").click();
    check(scanSelection.has(speechResult.id),"The review checkbox did not select the suggestion.");
    $("#scan-filter").value="Approved";$("#scan-filter").dispatchEvent(new Event("change"));
    check(!scanSelection.size&&$("#scan-approve").disabled,"An approval action could still target a hidden highlight.");
    $("#scan-filter").value="all";$("#scan-filter").dispatchEvent(new Event("change"));
    const manual={id:uid(),title:"QA manual marker",start:speechResult.start+.4,end:speechResult.end-.3,sourcePath:smartMedia,videoId:"",createdAt:new Date().toISOString()};
    highlights.push(manual);updateMarkers();renderScan();
    const smartRow=()=>$$("[data-scan-row]").find(row=>row.dataset.scanRow===speechResult.id);
    await call("testScanScreenshot");
    check(smartRow().textContent.includes("Already marked"),"An overlapping linked marker was not labeled.");
    check(!smartRow().querySelector('[data-scan-action="approve"]'),"An overlapping suggestion silently bypassed marker comparison.");
    await until(()=>!frameMode&&localVideo.readyState>=2,"The test WebM could not open in the original source player.");
    localVideo.muted=true;
    smartRow().querySelector('[data-scan-action="play"]').click();
    await until(()=>smartPreview?.start===speechResult.start&&rangePlaying&&!localVideo.paused,"Original source range did not start playing: "+JSON.stringify({frameMode,paused:localVideo.paused,rangePlaying,ready:localVideo.readyState,review:smartPreview,mediaError:localVideo.error?.message,toast:$("#toast").textContent}));
    check(!proxy&&localVideo.src===source.url&&start===savedTrim[0]&&end===savedTrim[1],"Smart Scan preview modified the editor trim or created a compatibility video.");
    localVideo.currentTime=speechResult.end;
    await until(()=>localVideo.paused&&!rangePlaying,"Preview did not stop at the recommendation end.");
    setStudioView("scan");
    localVideo.muted=false;
    const automaticScan={backend:scanProject.device,gpu:scanProject.hardware.timings.webgpu??null,benchmarkMs:scanProject.hardware.timings.wasm.ms,elapsedMs:scanElapsed};
    const nativeScanCall=call;
    try{
      call=(action,...args)=>action==="scanAudio"?Promise.reject(Error("Unexpected repeated audio read.")):nativeScanCall(action,...args);
      $("#scan-duration").value="15";
      await $("#scan-refresh").onclick();
      check($("#scan-state").textContent.includes("saved detections"),"Changing duration did not reuse detection data.");
    }finally{call=nativeScanCall;}
    const rankingBridge=scanBridge;
    let finishRanking;
    try{
      scanBridge=(task,request,...args)=>request.action==="rank"
        ? new Promise(resolve=>finishRanking=()=>resolve(rankingBridge(task,request,...args)))
        : rankingBridge(task,request,...args);
      const pending=recalculateScan();
      await until(()=>typeof finishRanking==="function","A pending Smart Scan rescore did not start.");
      check($("#scan-start").disabled&&$("#scan-again").disabled,"A rescore left new scans enabled.");
      const originalProject=scanProject;
      await startSmartScan(true);
      check(scanProject===originalProject&&!scanTask,"A new analysis started while a rescore was in progress.");
      finishRanking();await pending;
    }finally{scanBridge=rankingBridge;}

    const realScanBridge=scanBridge;
    let fallbackTest="GPU unavailable";
    if(automaticScan.gpu){
      let gpuChunks=0, forcedGpuFailure=false;
      scanPrefs.device="gpu";
      try{
        scanBridge=(task,request,...args)=>{
          if(task.backend==="webgpu"&&request.action==="detect"&&++gpuChunks===2){
            forcedGpuFailure=true;return Promise.reject(Error("QA simulated GPU loss"));
          }
          return realScanBridge(task,request,...args);
        };
        await startSmartScan(true);
        const cached=await scanStore("readonly",store=>store.getAll(scanKeys(scanProject.key)));
        check(forcedGpuFailure&&scanProject.device.includes("GPU fallback")&&cached.length===2,"CPU fallback did not preserve and complete the GPU scan.");
        fallbackTest="CPU fallback preserved both chunks";
      }finally{scanBridge=realScanBridge;}
    }

    scanPrefs.device="cpu";scanPrefs.mode="fast";
    await $("#scan-start").onclick();
    check(scanProject?.device==="CPU"&&scanProject.hardware.provider==="wasm","The explicit CPU setting did not run Fast mode.");
    const newResult=scanProject.results.find(r=>r.category==="Speech");
    check(newResult,"Fast mode found no speech in the recording.");
    scanPrefs.device="auto";scanPrefs.mode="automatic";
    const movedMarker={...manual,id:uid(),start:newResult.start+.3,end:newResult.end-.2};
    const originalMarkerStart=movedMarker.start;
    highlights=highlights.filter(h=>h.id!==manual.id);highlights.push(movedMarker);updateMarkers();
    renderScan();
    const currentRow=()=>$$("[data-scan-row]").find(row=>row.dataset.scanRow===newResult.id);
    const choose=action=>currentRow().querySelector('[data-scan-action="'+action+'"]').click();
    choose("keep");
    check(movedMarker.start===originalMarkerStart&&newResult.status==="Rejected","Keeping the original marker changed the marker.");
    choose("reset");choose("update");
    check(movedMarker.start===newResult.start&&movedMarker.end===newResult.end,"A user-approved marker update did not use the recommended times.");
    choose("reset");choose("reject");
    check(newResult.status==="Rejected"&&movedMarker.start===newResult.start,"Dismiss failed or changed the manually updated marker.");
    choose("reset");
    activeLayout="original";$("#aspect").value="16:9";$("#quality").value="360";$("#encoder").value="Cpu";
    choose("separate");
    check(sourceDrafts().length===1&&sourceDrafts()[0].smartScanId===newResult.id,"Separate-clip approval did not create a draft.");
    check(jobs.length===beforeSmartJobs,"Smart Scan queued a render before confirmation.");
    draftSelection.add(sourceDrafts()[0].id);renderDrafts();
    try{
      call=(action,...args)=>action==="folder"?Promise.resolve(null):nativeScanCall(action,...args);
      await $("#queue-drafts").onclick();
      check(jobs.length===beforeSmartJobs,"Cancelling export confirmation still queued a render.");
      call=(action,...args)=>action==="folder"?Promise.resolve(output.slice(0,output.lastIndexOf("\\"))):nativeScanCall(action,...args);
      await $("#queue-drafts").onclick();
    }finally{call=nativeScanCall;}
    const smartJob=jobs.find(j=>j.path===smartMedia&&j.title===newResult.title);
    check(smartJob&&smartJob.start===newResult.start&&smartJob.duration===newResult.end-newResult.start,"The existing queue did not receive the approved range.");
    await until(()=>smartJob.state==="Completed","The approved Smart Scan export failed: "+smartJob.error);
    const smartSummary={...automaticScan,clips:scanProject.results.length,fallback:fallbackTest,approvedExport:smartJob.state};
    const pane=$("#studio-scan"), originalResults=scanProject.results, originalLimit=scanProject.settings.maximum;
    const sample=originalResults[0], testSource=source;
    scanProject.settings.maximum=35;
    scanProject.results=Array.from({length:35},(_,i)=>({...sample,id:"qa-scrolling-"+i,score:100-i,
      title:i===34?"Last recommendation "+"longtitle".repeat(18):"Recommendation "+(i+1),status:"Pending",markerChoice:"separate",drafted:null}));
    go("studio");setStudioView("scan");renderScan();
    $("#scan-top-count").value="20";$("#scan-select-top").click();
    check(scanSelection.size===20&&pane.querySelectorAll("[data-scan-row]").length===35,"Selecting Top 20 hid later recommendations.");
    $("#scan-top-count").value="all";$("#scan-select-top").click();
    check(scanSelection.size===35,"All visible did not select recommendations below Top 20.");
    scanSelection.clear();renderScan();
    const frames=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    for(const [width,height,zoom] of [[640,430,1],[980,620,1.25],[1280,800,1.5],[1280,800,2],[1440,900,1]]){
      await call("testFitSize",{width,height});
      await call("testUiZoom",{zoom});
      await new Promise(resolve=>setTimeout(resolve,180));
      for(const page of ["overview","marker","studio","clips","queue","settings"]){
        go(page);
        const content=$("#content"), rect=content.getBoundingClientRect();
        check(rect.bottom<=innerHeight+1&&rect.right<=innerWidth+1,"The shell exceeded the viewport on "+page+" at zoom "+zoom);
        check(content.scrollWidth<=content.clientWidth+2,"Horizontal overflow on "+page+" at zoom "+zoom+" ("+content.scrollWidth+"/"+content.clientWidth+"; "+innerWidth+"×"+innerHeight+")");
      }
      for(const key of ["#obs-form","#scan-settings-details","#privacy-options"]){
        const info=$(key).closest("details");
        info.querySelector("summary").click();
        const last=info.querySelectorAll("select,input,button");
        const action=last[last.length-1];
        action.scrollIntoView({block:"nearest"});
        await frames();
        const rect=action.getBoundingClientRect(), content=$("#content").getBoundingClientRect();
        check(info.open&&rect.bottom<=content.bottom+1&&rect.right<=content.right+1&&rect.height>0,"Expanded settings controls were clipped for "+key+" at zoom "+zoom);
        info.querySelector("summary").click();
      }
      go("studio");setStudioView("markers");
      const markers=$("#studio-markers").getBoundingClientRect();
      check(markers.height>0&&markers.bottom<=innerHeight+1&&markers.right<=innerWidth+1,"Markers & drafts exceeded the viewport.");
      setStudioView("scan");pane.scrollTop=0;
      const box=pane.getBoundingClientRect();
      check(box.height>0&&box.bottom<=innerHeight+1&&box.right<=innerWidth+1&&pane.scrollHeight>pane.clientHeight,
        "Smart Scan failed to make the long list scrollable at zoom "+zoom+" ("+box.height+"/"+pane.scrollHeight+")");
      check(pane.scrollWidth<=pane.clientWidth+2,"Smart Scan clipped the side of a long title at zoom "+zoom);
      await call("testUiWheel",{x:Math.round(box.left+box.width/2),y:Math.round((box.top+box.bottom)/2)});
      await until(()=>pane.scrollTop>0,"Mouse wheel did not scroll Smart Scan at zoom "+zoom);
      pane.scrollTop=0;pane.focus();
      await call("testUiPageDown");
      await until(()=>pane.scrollTop>0,"Page Down did not scroll Smart Scan at zoom "+zoom);
      const lastRow=pane.querySelector('[data-scan-row="qa-scrolling-34"]');
      lastRow.querySelector('[data-scan-action="edit"]').scrollIntoView({block:"nearest"});
      await frames();
      const rect=lastRow.querySelector('[data-scan-action="edit"]').getBoundingClientRect();
      check(rect.top>=box.top-1&&rect.bottom<=box.bottom+1,"The final recommendation action could not be reached.");
      const lastScroll=pane.scrollTop;
      setStudioView("edit");setStudioView("scan");
      check(Math.abs(pane.scrollTop-lastScroll)<=1,"Switching tabs reset the review position.");
      const checkbox=lastRow.querySelector("[data-scan-select]");
      const wasSelected=checkbox.checked;
      checkbox.focus({preventScroll:true});checkbox.click();
      check(scanSelection.has("qa-scrolling-34")!==wasSelected&&Math.abs(pane.scrollTop-lastScroll)<=1,
        "Selecting the last clip changed the review state at zoom "+zoom+" (scroll "+lastScroll+" → "+pane.scrollTop+").");
      check(document.activeElement.matches("[data-scan-select]"),"Re-rendering a selected result lost keyboard focus.");
    }
    await call("testScanScreenshot");
    $("#scan-limit-link").click();
    check(currentPage==="settings"&&$("#scan-settings-details").open&&document.activeElement===$("#scan-maximum"),"Recommendation limit did not open its Settings control.");
    const privacy=$("#privacy-options"), cache=$("#clear-scan-cache"), confirmation=$("#scan-cache-dialog");
    privacy.open=true;cache.scrollIntoView({block:"nearest"});
    cache.click();check(confirmation.open,"Privacy did not open its cache confirmation.");
    confirmation.querySelector('[value="cancel"]').click();
    await frames();
    const savedKey=scanProject.key, reviewed=scanProject.results.length;
    check((await scanStore("readonly",store=>store.getAll(scanKeys(savedKey)))).length>0,"Cancel removed cached detections.");
    const actualCallForPrivacy=call;
    let appDataOpened=false;
    try{
      call=(action,...args)=>action==="storage"?(appDataOpened=true,Promise.resolve()):actualCallForPrivacy(action,...args);
      await privacy.querySelector('[data-native="storage"]').onclick();
    }finally{call=actualCallForPrivacy;}
    check(appDataOpened,"Open app data was not wired to the desktop.");
    cache.click();confirmation.querySelector('[value="clear"]').click();
    await until(()=>$("#privacy-status").textContent==="Cached detections cleared.","Privacy did not report clearing detections.");
    check(!(await scanStore("readonly",store=>store.getAll(scanKeys(savedKey)))).length&&scanProject.results.length===reviewed&&source===testSource&&sourceDrafts().length===1,
      "Clearing detections did not preserve recommendations, the source, or drafts.");
    scanProject.results=originalResults;scanProject.settings.maximum=originalLimit;
    await call("testUiZoom",{zoom:1});

    go("clips");
    check($$("#clips .clip-card").length===6,"My Clips did not show every completed export, including the Smart Scan export.");
    const previousGallery=$$("#clips .clip-card").length;
    const profiles=[{count:10,seconds:40},{count:10,seconds:120}];
    const testAnchors=Array.from({length:22},(_,i)=>({id:"marker-"+i,time:90+i*195,title:"Moment "+(i+1)}));
    const detected=Array.from({length:9000},(_,i)=>[i*.48,-20,85,0,20,0,0]);
    const variants=SmartScan.rank([{rows:detected}],{from:0,to:4300,duration:90,maximum:20,variants:profiles,anchors:testAnchors});
    for(const group of profiles){
      const matches=variants.filter(hit=>hit.batchSeconds===group.seconds);
      check(matches.length===10&&matches.every(hit=>Math.abs(hit.end-hit.start-group.seconds)<.002),"The mixed-duration batch did not respect the exact clip lengths.");
    }
    check(await openRecording(smartMedia),"Could not open the creator workflow fixture.");
    start=0;end=18;activeLayout="game";activeFraming="fill";clipCuts=[];framePoints=[];
    $("#quality").value="360";$("#aspect").value="9:16";$("#encoder").value="Cpu";$("#export-mode").value="render";
    crop={face:[20,20,100,70],game:[0,0,300,160]};
    window.refreshEditTools?.();renderRegionStatus();
    setStudioView("edit");
    $('[data-region="face"]').click();$("#region-adjust-mode").value="move";
    $('[data-region-arrow="ArrowRight"]').click();
    check(crop.face[0]===22,"The visible Facecam move arrow did not move the rectangle.");
    $("#region-adjust-mode").value="resize";
    $('[data-region-arrow="ArrowDown"]').click();
    check(crop.face[3]===72,"The visible Facecam resize arrow did not resize the rectangle.");
    $("#safe-area").value="reels";$("#safe-area").onchange();
    check(load("preview-guides")==="reels","The safe-area option did not persist.");
    $("#pause-minimum").value="1";
    await $("#find-pauses").onclick();
    check(pauses.length>0,"Real audio pause detection did not return a reviewable cut: "+$("#pause-summary").textContent);
    $("#pause-list [data-accept-pause]").click();
    check(clipCuts.length===1,"Accepting a quiet section did not add a cut.");
    clipCuts=[];end=6;seek(3);
    $("#add-framing-point").click();
    check(framePoints[0]?.time===3,"The editor did not save a framing point.");
    $('[data-region="game"]').click();$("#region-adjust-mode").value="move";$('[data-region-arrow="ArrowRight"]').click();
    check(crop.game[0]===0&&editorCrop(4).game[0]===2,"The later Gameplay crop overwrote the base crop.");
    check(addCut(1,2),"The editor rejected a valid middle cut.");
    check(ClipSequence.ranges(editorConfig()).length===2,"The cut did not leave footage on both sides.");
    $("#compare-open").click();
    check($("#compare-dialog").open&&$("#compare-second").options.length>=2,"Compare did not open current and saved versions.");
    $("#compare-seek").value="3";
    $("#compare-seek").dispatchEvent(new Event("input"));
    check($("#compare-time").textContent==="00:00:03","The comparison did not seek both versions together.");
    $("#compare-dialog").close();
    const editedJob=queueJob(source,editorConfig(),output.replace("smoke-export.mp4","timeline-cut.mp4"),"Timeline edit");
    check(editedJob.sequence.length===3&&Math.abs(editedJob.duration-5)<.01,"The queue lost the cut or framing point.");
    jobs.push(editedJob);persistJobs();await pump();
    await until(()=>editedJob.state==="Completed","Timeline export did not complete: "+editedJob.error);

    setStudioView("markers");$("#recording-project-name").value="QA stream";
    $("#new-recording-project").dispatchEvent(new Event("submit",{cancelable:true}));
    const group=activeRecordingProject();
    check(group?.recordings.length===1,"Creating a project did not add the current recording.");
    const originalCall=call;
    try{
      call=(action,...args)=>action==="folder"?Promise.resolve(output.slice(0,output.lastIndexOf("\\"))):originalCall(action,...args);
      await $("#project-folder").onclick();
    }finally{call=originalCall;}
    const reelsFolder=await projectOutputFolder(source,{mode:"render",preset:"reels",aspect:"9:16"});
    check(reelsFolder.endsWith("\\QA stream\\Reels"),"The project did not organize the Reels output folder.");

    const anchor={id:uid(),videoId:"",title:"QA linked marker",start:5,end:null,createdAt:new Date().toISOString()};
    highlights.push(anchor);updateMarkers();
    $("#inbox-stream").value="all";$("#inbox-stream").dispatchEvent(new Event("change"));
    $("#inbox-moderator").value="";$("#inbox-date").value="";$("#inbox-favorites").checked=false;
    inboxSelection.clear();inboxSelection.add(anchor.id);renderInbox();
    $("#link-markers-recording").click();
    check(anchor.sourcePath===source.path,"The selected marker was not linked to the current recording.");
    setStudioView("scan");
    await until(()=>!$("#scan-start").disabled,"Could not run a linked-marker scan.");
    $("#scan-range").value="markers";scanPrefs.mode="fast";scanPrefs.device="cpu";
    await $("#scan-start").onclick();
    check(scanProject?.results.some(item=>item.anchorId===anchor.id&&item.start<=anchor.start&&item.end>anchor.start),"Smart Scan did not return a range around the linked marker: "+JSON.stringify({message:$("#scan-state").textContent,anchors:scanProject?.settings.anchors,results:scanProject?.results.map(r=>[r.anchorId,r.start,r.end])}));

    check(await openRecording(good.path),"Could not reopen the second source for the project.");
    $("#recording-project").value=group.id;$("#recording-project").dispatchEvent(new Event("change"));
    check(group.recordings.length===2&&activeRecordingProject()?.id===group.id,"The project could not hold two recordings.");
    check(!visibleInbox().some(marker=>marker.id===anchor.id),"A linked marker appeared on the wrong source recording.");
    const available=projectDrafts().filter(({info,draft})=>!canExport({...draft.config,mode:"render"},info));
    const firstMontage=available.find(entry=>entry.info.path===smartMedia),secondMontage=available.find(entry=>entry.info.path===good.path);
    check(firstMontage&&secondMontage,"The montage picker did not expose compatible drafts from both sources.");
    for(const entry of [firstMontage,secondMontage]){
      $("#montage-draft").value=entry.draft.id;$("#montage-add").click();
    }
    $("#montage-list [data-montage-up='1']").click();
    check(montage[0].info.path===good.path,"Montage order did not change.");
    $("#encoder").value="Cpu";$("#quality").value="360";$("#aspect").value="9:16";
    try{
      call=(action,...args)=>action==="save"?Promise.resolve(output.replace("smoke-export.mp4","highlight-montage.mp4")):originalCall(action,...args);
      await $("#montage-queue").onclick();
    }finally{call=originalCall;}
    const montageJob=jobs.find(job=>job.montage);
    check(montageJob?.sequence[0].path===good.path&&montageJob.sequence.at(-1).path===smartMedia,"The queued montage lost its order.");
    await until(()=>montageJob.state==="Completed","Montage export failed: "+montageJob.error);

    const result={creatorWorkflows:true,uiViewportMatrix:true,smartScanScrolling:true,privacySettings:true,smartScan:smartSummary,cancel:cancelled.state,retry:retry.state,importUndo:true,youtube:true,autoLoadYouTube:true,ratios:5,miniCloseRestored:true,markerDrafts:5,batchCompleted:2,makeAnother:true,phone:true,obsLifecycle:true,reviewRegressions:true,manualEncoderOverride:true,previewSupersession:true,mediaRanges:true,sourceTrimValidation:true,scanSelection:true,scanRescoreLock:true,trayClicks:true,editorFit:true,customTemplate:true,undoRedo:true,preset:true,waveform:true,merge:true,export:job.state,error:job.error,encoder:job.usedEncoder,gallery:previousGallery,preview:frameMode?"stills":"video",layouts:document.querySelectorAll("[data-layout]").length};
    await call("testResult",{result:JSON.stringify(result)});
  } catch(e){window.chrome.webview.postMessage({id:"test",action:"testResult",result:JSON.stringify({error:e.message})});}
})();
