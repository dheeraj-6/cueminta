function checkPlayerBridge() {
  function boot(window, document, parent, location, setInterval, YT) {
    /* PLAYER_SOURCE */
  }
  const id="M7lc1UVf-VE", other="dQw4w9WgXcQ";
  const messages=[], callbacks=[], instances=[], tags=[];
  const parent={postMessage:message=>messages.push(message)};
  const window={addEventListener:(_,fn)=>window.receive=fn};
  const document={
    createElement:()=>({remove(){}}),getElementById:()=>({}),
    head:{append:tag=>tags.push(tag)}
  };
  const api={Player:function(_,options){
    instances.push(options.events);
    this.getVideoData=()=>({video_id:options.videoId});
    this.getCurrentTime=()=>25;this.getDuration=()=>50;this.destroy=()=>{};
  }};
  const load=id=>window.receive({origin:"https://studio.cueminta.test",source:parent,data:{type:"load",id}});
  boot(window,document,parent,{origin:"https://player.cueminta.test"},fn=>callbacks.push(fn),api);
  load(id);
  tags[0].onerror();
  load(id);
  if(tags.length!==2)throw new Error("A failed YouTube API download did not retry.");
  window.YT=api;
  window.onYouTubeIframeAPIReady();
  instances[0].onReady();
  instances[0].onError({data:150});
  const count=messages.length;
  callbacks[0]();
  if(messages.length!==count)throw new Error("Failed player published a playback position.");
  load(other);
  instances[0].onError({data:150});
  instances[1].onReady();
  callbacks[0]();
  if(messages.at(-1).type!=="position"||messages.at(-1).id!==other)throw new Error("A stale YouTube callback affected a new stream.");
}
