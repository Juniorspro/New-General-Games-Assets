import {digest,un64,delay} from './network.js'
function worker(){
 let unpack
 onmessage=async({data:m})=>{
  try{
   if(m.module){unpack=(await WebAssembly.instantiate(m.module)).exports;postMessage({ready:1});return}
   const {bytes,size}=m,base=+unpack.__heap_base,pos=(base+bytes.length+15)&~15
   const diff=pos+size-unpack.memory.buffer.byteLength
   if(diff>0)unpack.memory.grow(Math.ceil(diff/65536))
   const heap=new Uint8Array(unpack.memory.buffer)
   heap.set(bytes,base)
   const n=unpack.decode(base,bytes.length,pos,size)
   if(n!==size)throw Error('El bloque comprimido está incompleto.')
   const output=heap.slice(pos,pos+n)
   postMessage({output},[output.buffer])
  }catch(e){postMessage({error:e.message||'Error de descompresión.'})}
 }
}
function split(bytes){
 const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.length),n=d.getUint32(0,true)
 if(n<1||n>12)throw Error('Paquete incompatible.')
 let offset=n*4+4,out=[]
 for(let i=0;i<n;i++){
  const len=d.getUint32(4+i*4,true)
  out.push(bytes.subarray(offset,offset+len))
  offset+=len
 }
 if(offset!==bytes.length)throw Error('Estructura del paquete inválida.')
 return out
}
export class Library{
 constructor(media,config,signalUpdate){
  this.net=media;this.cfg=config;this.notify=signalUpdate
  this.data=[];this.inflight=new Map;this.jobs=[];this.threads=[];this.done=0
 }
 async prepare(){
  this.module=await WebAssembly.compile(un64(this.cfg.decoder))
  const script='('+worker.toString()+')()'
  this.workerURL=URL.createObjectURL(new Blob([script],{type:'text/javascript'}))
  let count=navigator.hardwareConcurrency>=6&&!(navigator.deviceMemory<4)?3:2
  if(navigator.deviceMemory&&navigator.deviceMemory<=2)count=1
  for(let i=0;i<count;i++)this.spawn()
 }
 spawn(){
  const w=new Worker(this.workerURL)
  this.threads.push(w)
  w.onerror=()=>this.fail('El navegador detuvo el descompresor.')
  w.onmessage=({data})=>{
   if(data.error)return this.fail(data.error)
   if(data.output){w.job.ok(data.output);w.job=null}
   w.ready=true;this.pump()
  }
  w.postMessage({module:this.module})
 }
 fail(msg){
  this.failed=Error(msg)
  for(const w of this.threads){w.job?.bad(this.failed);w.terminate()}
  for(const t of this.jobs)t.bad(this.failed)
  this.threads=[];this.jobs=[]
 }
 stop(){
  this.fail('Operación cancelada.')
  if(this.workerURL)URL.revokeObjectURL(this.workerURL)
  this.data=[];this.vmIndex=this.diskIndex=null;this.ring=[]
 }
 pump(){
  for(const w of this.threads){
   if(!this.jobs.length)break
   if(!w.ready)continue
   w.ready=false;w.job=this.jobs.shift()
   const {bytes,size}=w.job
   w.postMessage({bytes,size},[bytes.buffer])
  }
 }
 inflate(bytes,size){
  if(this.failed)return Promise.reject(this.failed)
  if(!this.threads.length)this.spawn()
  return new Promise((ok,bad)=>{this.jobs.push({bytes,size,ok,bad});this.pump()})
 }
 releaseWorkers(){
  if(!this.inflight.size&&!this.jobs.length){
   for(const w of this.threads)w.terminate()
   this.threads=[]
  }
 }
 group(id,urgent=false){
  if(this.failed)return Promise.reject(this.failed)
  const g=this.cfg.groups[id]
  if(!g)return Promise.reject(Error('Índice de sistema no válido.'))
  if(this.data[id])return Promise.resolve(this.data[id])
  if(!this.inflight.has(id)){
   const promise=(async()=>{
    const parts=await Promise.all(g.files.map(k=>this.net.block(k)))
    let pos=0,raw=new Uint8Array(parts.reduce((s,a)=>s+a.length,0))
    for(const a of parts){raw.set(a,pos);pos+=a.length}
    const data=await this.inflate(raw,g.length)
    this.data[id]=data;this.done++
    return data
   })().finally(()=>{this.inflight.delete(id);if(!this.inflight.size)this.releaseWorkers()})
   this.inflight.set(id,promise)
  }
  if(urgent)this.net.prioritize(g.files)
  return this.inflight.get(id)
 }
 async extra(){
  for(let i=this.cfg.firstLate;i<this.cfg.groups.length;i++)await this.group(i)
 }
 async cacheEntire(update){
  const ids=Array.from({length:this.cfg.files.length},(_,i)=>i).filter(i=>!this.net.ready.has(i))
  let pos=0
  for(const i of ids)this.net.include(i)
  await Promise.all(Array.from({length:6},async()=>{
   while(pos<ids.length){await this.net.block(ids[pos++]);update?.()}
  }))
 }
 async open(full=false){
  await this.prepare()
  const m=this.cfg
  this.initial=m.firstLate
  const ids=Array.from({length:this.initial},(_,i)=>i)
  // Fetch every startup bank from the outset. Resolve the boot files first,
  // then pass each subsequent bank directly to the worker as it becomes ready.
  this.preload=ids.map(i=>this.group(i))
  this.warm=Promise.all(this.preload.map(p=>p.then(()=>true)))
  this.warm.catch(()=>{})
  const first=await this.preload[0]
  const [js,cpu,os,index]=split(first)
  if(index.byteLength!==m.disk/1024)throw Error('Índice de Aura inválido.')
  const kernel=os.slice().buffer
  const table=index.slice().buffer
  if(await digest(kernel)!==m.kernel)throw Error('Núcleo no válido.')
  if(full)await this.warm
  this.data[0]=this.preload[0]=null
  return {js:js.slice(),cpu:cpu.slice(),kernel,index:table}
 }
}
