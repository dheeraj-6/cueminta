const ClipSequence = (() => {
  const ms=value=>Math.round(value*1000)/1000;
  function cropAt(config,time){
    let result=config.crop;
    for(const key of config.framingKeys||[]){
      if(key.time>time+.00001)break;
      result=key.crop;
    }
    return result;
  }
  function ranges(config){
    const cuts=(config.cuts||[]).filter(c=>c.end>config.start&&c.start<config.end)
      .sort((a,b)=>a.start-b.start);
    const kept=[];
    let position=config.start;
    for(const cut of cuts){
      const boundary=Math.min(cut.start,config.end);
      if(boundary-position>=.04)kept.push({start:position,end:boundary});
      position=Math.max(position,cut.end);
    }
    if(config.end-position>=.04)kept.push({start:position,end:config.end});
    return kept;
  }
  function segments(info,config){
    return ranges(config).flatMap(range=>{
      const boundaries=[range.start,...(config.framingKeys||[]).map(k=>k.time)
        .filter(t=>t>range.start+.04&&t<range.end-.04),range.end];
      return boundaries.slice(0,-1).map((start,i)=>{
        const crop=cropAt(config,start);
        return {path:info.path,start,duration:ms(boundaries[i+1]-start),face:crop.face||[0,0,2,2],game:crop.game,
          layout:config.layout,framing:config.framing,rotation:config.rotation||0,mirror:!!config.mirror,
          faceSize:config.faceSize??32,faceX:config.faceX??100,faceY:config.faceY??100,template:config.template||null};
      });
    });
  }
  return {ms,cropAt,ranges,segments};
})();
