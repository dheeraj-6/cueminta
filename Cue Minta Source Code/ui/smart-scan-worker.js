importScripts("smart-scan-core.js");

const assets=new URL("smart-scan-models/", location.href);
const rate=16000;
let audioModel, speechModel, detector, speech, provider, device;

async function models(precision){
  audioModel??=await fetchModel("google-yamnet.onnx");
  if(precision) speechModel??=await fetchModel("silero-sequence.onnx");
}
async function fetchModel(name){
  const response=await fetch(new URL(name,assets));
  if(!response.ok)throw Error("Smart Scan models are missing. Reinstall CueMinta Studio.");
  return new Uint8Array(await response.arrayBuffer());
}
const open=(model,backend)=>ort.InferenceSession.create(model,{executionProviders:[backend],graphOptimizationLevel:"all"});
async function scores(session,samples){
  const input=new ort.Tensor("float32",samples,[samples.length]);
  const prediction=await session.run({[session.inputNames[0]]:input},[session.outputNames[0]]);
  const output=prediction[session.outputNames[0]];
  if(output.dims.at(-1)!==521||!Number.isFinite(output.data[0]))throw Error("The audio model returned invalid scores.");
  return output.data;
}
async function benchmark(backend, sample){
  let session;
  try{
    session=await open(audioModel,backend);
    await scores(session,sample);
    const start=performance.now();
    for(let i=0;i<3;i++)await scores(session,sample);
    return {backend, ms:Math.round((performance.now()-start)/3)};
  }finally{await session?.release();}
}
async function configure({preference, precision, known, sample}){
  importScripts("smart-scan-models/ort.webgpu.min.js");
  ort.env.wasm.numThreads=1;
  ort.env.wasm.wasmPaths=assets.href;
  ort.env.logLevel="error";
  await models(precision);
  let adapter;
  try{adapter=await navigator.gpu?.requestAdapter();}catch{}
  const info=adapter?.info;
  const gpu=adapter&&!info?.isFallbackAdapter;
  const fingerprint=[navigator.userAgent,navigator.hardwareConcurrency,info?.vendor,info?.architecture,info?.device,SmartScan.version].join("|");
  const waveform=new Float32Array(sample);
  const timings=known?.fingerprint===fingerprint && Date.now()-known.time<604800000 ? {...known.timings} : {};
  if(!timings.wasm)timings.wasm=await benchmark("wasm",waveform);
  if(preference!=="cpu" && gpu && !("webgpu" in timings)){
    try{timings.webgpu=await benchmark("webgpu",waveform);}
    catch{timings.webgpu=null;}
  }
  provider=preference==="gpu"&&timings.webgpu || preference==="auto"&&timings.webgpu?.ms<timings.wasm.ms ? "webgpu":"wasm";
  try{detector=await open(audioModel,provider);}
  catch{
    if(provider==="wasm")throw Error("The CPU audio model could not start.");
    provider="wasm";timings.webgpu=null;detector=await open(audioModel,provider);
  }
  if(precision)speech=await open(speechModel,"wasm");
  device=provider==="webgpu"?"GPU · "+(info?.description||info?.vendor||"WebGPU"):"CPU";
  return {device,provider,fingerprint,time:Date.now(),timings,gpu:Boolean(timings.webgpu)};
}
function energy(samples,start,count){
  let sum=0;
  for(let i=start;i<start+count;i++)sum+=samples[i]*samples[i];
  return count?Math.round(10*Math.log10(Math.max(sum/count,1e-9))):-90;
}
function classScore(data,index,ids){
  let best=0;
  for(const id of ids)best=Math.max(best,data[index+id]||0);
  return Math.round(best*100);
}
const classes=[[0,1,2,3,4,5],[132],[13,14,15,16,17,18],[6,7,8,9,10,11,58,61,62],[352,420,421,422,426,430,454,460,461,462,463]];
async function detect({samples:buffer, position, offset, length}){
  const actual=new Float32Array(buffer);
  const samples=new Float32Array(Math.max(rate,actual.length));
  samples.set(actual);
  const rows=[];
  const size=Math.round(rate*SmartScan.hop);
  for(let at=offset;at<offset+length-.001;at+=SmartScan.hop){
    const index=Math.round(at*rate), count=Math.max(0,Math.min(size,actual.length-index));
    rows.push([Math.round((position+at)*1000)/1000,energy(actual,index,count),0,0,0,0,0]);
  }
  if(!rows.some(r=>r[1]>=-60))return {rows,device};
  let tagged;
  try{tagged=await scores(detector,samples);}
  catch(error){
    if(provider!=="webgpu")throw error;
    await detector.release().catch(()=>{});
    provider="wasm";device="CPU · GPU fallback";
    detector=await open(audioModel,provider);
    tagged=await scores(detector,samples);
  }
  let speechScores;
  if(speech){
    const frames=Math.ceil(samples.length/512);
    const input=new Float32Array(frames*576);
    for(let frame=0;frame<frames;frame++){
      const at=frame*512, begin=Math.max(0,at-64);
      input.set(samples.subarray(begin,at+512),frame*576+(frame===0?64:0));
    }
    const state=new Float32Array(128);
    const output=await speech.run({
      input:new ort.Tensor("float32",input,[frames,576]),
      h:new ort.Tensor("float32",state,[1,1,128]),
      c:new ort.Tensor("float32",state,[1,1,128])
    },["speech_probs"]);
    speechScores=output.speech_probs.data;
  }
  const skipped=Math.round(offset/SmartScan.hop);
  for(let i=0;i<rows.length;i++){
    const row=rows[i];
    if(row[1]<-65)continue;
    const at=Math.min(Math.floor(tagged.length/521)-1,skipped+i)*521;
    classes.forEach((ids,c)=>{row[c+2]=classScore(tagged,at,ids);});
    if(speechScores){
      const begin=(skipped+i)*15;
      const probabilities=speechScores.subarray(begin,begin+15);
      if(probabilities.length)row[2]=Math.max(row[2],Math.round(100*probabilities.reduce((a,b)=>a+b,0)/probabilities.length));
    }
  }
  return {rows,device};
}
self.onmessage=async ({data})=>{
  try{
    const result=data.action==="rank"?SmartScan.rank(data.chunks,data.settings,data.preserved):
      data.action==="configure"?await configure(data):await detect(data);
    self.postMessage({result});
  }catch(error){self.postMessage({error:String(error.message||error)});}
};
