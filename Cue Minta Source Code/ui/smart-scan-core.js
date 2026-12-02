const SmartScan = (() => {
  const hop=.48, block=12, version="yamnet1-silero6.2.2-v1";
  const labels=["Speech","Music change","Laughter","Reaction","Sound effect"];
  const priorities=[.48,.56,.91,.86,.77];

  function overlap(a,b){
    const intersection=Math.min(a.end,b.end)-Math.max(a.start,b.start);
    return Math.max(0,intersection)/Math.max(.001,Math.min(a.end-a.start,b.end-b.start));
  }
  function iou(a,b){
    const intersection=Math.min(a.end,b.end)-Math.max(a.start,b.start);
    return Math.max(0,intersection)/Math.max(.001,Math.max(a.end,b.end)-Math.min(a.start,b.start));
  }
  const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
  const round=n=>Math.round(n*1000)/1000;
  function sameVersion(a,b){return (a.batchSeconds||0)===(b.batchSeconds||0)&&(a.anchorId||null)===(b.anchorId||null);}
  function rank(chunks,settings,preserved=[]){
    if(!settings.variants?.length)return rankSingle(chunks,settings,preserved.filter(r=>!r.batchSeconds));
    return settings.variants.flatMap(({count,seconds})=>{
      const saved=preserved.filter(r=>r.batchSeconds===seconds);
      return rankSingle(chunks,{...settings,duration:seconds,policy:"fixed",maximum:Math.max(0,count-saved.length),idSuffix:"-"+seconds},saved)
        .map(item=>({...item,batchSeconds:seconds,title:item.title+" · "+seconds+"s"}));
    });
  }

  function markerCandidates(rows,settings){
    const items=[];
    for(const marker of settings.anchors||[]){
      const near=lowerBound(rows,marker.time);
      const chosen=near>0&&(near===rows.length||marker.time-rows[near-1][0]<rows[near][0]-marker.time)?near-1:near;
      if(!rows[chosen]||Math.abs(rows[chosen][0]-marker.time)>1)continue;
      const clip=boundaries(rows,chosen,settings,marker.time);
      if(!clip||(settings.idSuffix&&clip.end-clip.start<settings.duration-.002))continue;
      const score=Math.max(...rows.slice(Math.max(0,chosen-6),chosen+7).flatMap(row=>row.slice(2)));
      items.push({id:"marker-"+marker.id+(settings.idSuffix||""),...clip,title:marker.title,category:"Manual marker",score,anchorId:marker.id,status:"Pending"});
    }
    return items;
  }

  function lowerBound(rows,time){
    let lo=0,hi=rows.length;
    while(lo<hi){
      const middle=(lo+hi)>>1;
      if(rows[middle][0]<time)lo=middle+1;else hi=middle;
    }
    return lo;
  }

  function rankSingle(chunks, settings, preserved=[]){
    const rows=chunks.flatMap(c=>c.rows);
    if(!rows.length||settings.maximum<1)return [];
    const active=rows.filter(row=>row[1]>=-55);
    if(!active.length&&!settings.anchors?.length)return [];
    const levels=active.map(row=>row[1]).sort((a,b)=>a-b);
    const median=levels[Math.floor(levels.length*.5)];
    const thresholds=[40,55,22,29,32];
    const candidates=settings.anchors?.length?markerCandidates(rows,settings):[];
    const sensitivity=(settings.sensitivity??60)/100;
    const from=settings.from,to=settings.to;
    for(let i=0;!settings.anchors?.length&&i<rows.length;i++){
      const [time,db,...prob]=rows[i];
      if(db< -55)continue;
      const previous=rows[i-1], next=rows[i+1];
      let best=0, category=-1;
      for(let c=0;c<labels.length;c++){
        if(prob[c]<thresholds[c]*(1.35-sensitivity))continue;
        const before=previous?.[c+2]??0, after=next?.[c+2]??0;
        if(c===1 && (prob[c]-before<24 || after<24))continue;
        if(c!==1 && (prob[c]<before || prob[c]<after || (prob[c]===before && prob[c]===after)))continue;
        const novelty=Math.max(0,prob[c]-before)/100;
        const emphasis=clamp((db-median)/20,0,1);
        const weight=priorities[c]*prob[c]/100+novelty*.19+emphasis*.12;
        if(weight>best){best=weight;category=c;}
      }
      if(category<0 || best < .32-sensitivity*.19)continue;
      const clip=boundaries(rows,i,settings);
      if(!clip||(settings.idSuffix&&clip.end-clip.start<settings.duration-.002))continue;
      const id=category+"-"+Math.round(time*1000)+(settings.idSuffix||"");
      candidates.push({id,...clip,category:labels[category],title:labels[category],score:Math.min(100,Math.round(best*100)),status:"Pending"});
    }
    const result=[];
    const checked=new Set(preserved.map(r=>r.id));
    candidates.sort((a,b)=>b.score-a.score||a.start-b.start);
    for(const item of candidates){
      if(checked.has(item.id)||preserved.some(r=>(r.anchorId||null)===(item.anchorId||null)&&iou(item,r)>=.70)||result.some(r=>(r.anchorId||null)===(item.anchorId||null)&&iou(item,r)>=.70))continue;
      result.push(item);
      if(result.length>=settings.maximum)break;
    }
    return result;
  }

  function boundaries(rows,index,{from,to,duration,policy},anchor=rows[index][0]){
    const within=(start,end)=>({
      start:Math.max(from,round(start)),end:Math.min(to,round(end))
    });
    const time=anchor;
    const available=to-from;
    if(available<.001)return null;
    const target=Math.min(available,duration);
    if(policy==="fixed"){
      const start=clamp(time-target*.42,from,to-target);
      return within(start,start+target);
    }
    const automatic=policy==="event";
    const desired=automatic?Math.min(target,20):target;
    const max=Math.min(available,180,automatic?duration:target+10);
    const min=Math.min(available,max,automatic?10:Math.max(10,target-20));
    let start=clamp(time-desired*.42,from,to-desired);
    let end=Math.min(to,start+desired);
    const isPause=([,db,speech])=>db< -48 || speech<25;
    const radius=10;
    const nearest=(position,lo,hi)=>{
      const first=lowerBound(rows,position-radius);
      const last=Math.min(rows.length-1,lowerBound(rows,position+radius));
      let time=position, distance=Infinity;
      for(let i=first;i<=last;i++){
        const row=rows[i], offset=Math.abs(row[0]-position);
        if(offset<=radius&&offset<distance&&row[0]>=lo&&row[0]<=hi&&isPause(row)){
          time=row[0];distance=offset;
        }
      }
      return time;
    };
    start=nearest(start,Math.max(from,end-max),Math.min(time-1,end-min));
    end=nearest(end,Math.max(time+hop,start+min),Math.min(to,start+max));
    end=Math.min(to,Math.max(end,start+min));
    return end-start>=.001?within(start,end):null;
  }

  return {hop,block,version,rank,boundaries,overlap,iou,sameVersion};
})();
