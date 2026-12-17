// Verified, read-only virtual block device. All Android user data lives separately.
export const delay=ms=>new Promise(ok=>setTimeout(ok,ms))
export const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),n=>n.toString(16).padStart(2,"0")).join("")
export function un64(s){
 if(Uint8Array.fromBase64)return Uint8Array.fromBase64(s)
 const raw=atob(s),b=new Uint8Array(raw.length)
 for(let i=0;i<b.length;i++)b[i]=raw.charCodeAt(i)
 return b
}
export class Media {
 constructor(config,notify=()=>{}){
  this.c=config; this.notify=notify; this.controller=new AbortController()
  this.signal=this.controller.signal

  this.inflight=new Map;this.ready=new Map;this.hot=new Map;this.ram=new Set
  this.net=0;this.cached=0;this.verified=0;this.fromNet=0;this.firstUse=0
  this.active=0;this.streams=new Map;this.partial=new Map;this.reused=0;this.diskBytes=0;this.unique=new Set;this.workers=[];this.errors=0;this.ports=[]
  this.requested=new Set;this.target=0;this.track=[];this.requests=0;this.errors=0
  this.limit=6;this.queue=[];this.slots=0;this.waiting=0;this.peak=0
  this.penalty=new Map;this.rangeBytes=0;this.savedWarn=false;this.pendingWrites=new Set
 }
 // All traffic (engine + Android + speculative reads) shares one limit.
 lanes(n){
  this.limit=Math.max(1,Math.min(6,Math.floor(n)||4))
  this.dispatch()
 }
 dispatch(){
  while(this.queue.length && (this.signal.aborted||this.slots<this.limit)){
   const urgent=this.queue.findIndex(q=>q.s.urgent)
   const [{done}]=this.queue.splice(urgent<0?0:urgent,1)
   if(this.signal.aborted){done(false);continue}
   this.slots++;done(true)
  }
 }
 slot(s){
  return new Promise(done=>{this.queue.push({done,s});this.dispatch()})
 }
 async open(store){
  this.files=this.c.files
  this.dir=store?.enabled?store:null
  this.inline=!!this.c.inline
  return this
 }
 include(id){
  if(this.requested.has(id))return
  this.requested.add(id)
  this.target+=this.files[id].size
 }
 count(){
  return {target:this.target,active:this.active,peak:this.peak,waiting:this.waiting,rangeBytes:this.rangeBytes,partial:[...this.partial.values()].reduce((a,b)=>a+b,0),reused:this.reused,net:this.net,cached:this.cached,ready:this.verified,total:this.c.total,read:this.diskBytes,requests:this.requests,errors:this.errors,rate:this.speed(),persist:!!this.dir}
 }
 speed(){
  const now=performance.now(),samples=this.track
  if(samples.length<2||now-samples.at(-1)[0]>2400)return 0
  while(samples.length>2&&samples[1][0]<now-2800)samples.shift()
  return (this.net-samples[0][1])*1000/Math.max(300,now-samples[0][0])
 }
 note(n){
  this.net+=n
  const now=performance.now()
  if(!this.track.length||now-this.track.at(-1)[0]>95)this.track.push([now,this.net])
  if(this.track.length>60)this.track.splice(0,20)
 }
 async retrieve(i,s){
  const f=this.files[i]
  if(this.inline){
   const bytes=un64(document.getElementById('local-'+i).textContent.trim())
   if(bytes.length!==f.size||await digest(bytes)!==f.hash)throw Error('El paquete local está dañado.')
   if(!this.ready.has(i)){this.cached+=f.size;this.ready.set(i,true);this.verified+=f.size}
   return bytes
  }
  if(!f)throw Error('Bloque de sistema fuera del índice.')
  if(this.dir){
   try{
    const file=await this.dir.get(f.name)
    if(file?.size===f.size){
     const buf=new Uint8Array(await file.arrayBuffer())
     if(await digest(buf)===f.hash){
      if(!this.ready.has(i)){this.cached+=f.size;this.ready.set(i,true);this.verified+=f.size}
      return buf
     }
    }
   }catch{}
  }
  return this.requestFile(i,f,s)
 }
 async keep(name,bytes){
  const write=this.write(name,bytes)
  this.pendingWrites.add(write)
  try{return await write}finally{this.pendingWrites.delete(write)}
 }
 async write(name,bytes){
  if(!this.dir)return false
  try{
   await this.dir.put(name,bytes)
   return true
  }catch{this.cacheWarning=true;return false}
 }
 async removeTemp(name){
  if(this.dir)await this.dir.remove(name).catch(()=>{})
 }
 async requestFile(i,f,s){
  const partial=f.name+'.part'
  s.bytes=new Uint8Array(f.size)
  let at=0,kept=0,err,hadPart=false
  if(this.dir)try{
   const part=await this.dir.get(partial)
   if(!part)throw 0
   hadPart=true
   if(part.size>0&&part.size<f.size){
    s.bytes.set(new Uint8Array(await part.arrayBuffer()))
    // Reading a partial file takes longer than a cache miss. Requeue it
    // ahead of untouched blocks so boot never waits behind the whole bank.
    at=kept=part.size;s.urgent=true
    this.reused+=at;this.partial.set(i,at)
   }
  }catch{}
  const from=this.c.mirrors
  let lastSaved=performance.now()
  const save=async force=>{
   if(!this.dir||at===kept||at<=0||at===f.size)return
   const now=performance.now()
   if(!force&&(now-lastSaved<1300||at-kept<196608&&now-lastSaved<3100))return
   if(await this.keep(partial,s.bytes.subarray(0,at))){kept=at;lastSaved=now;hadPart=true}
  }
  try{
   for(let n=0;n<6&&!this.signal.aborted;n++){
    // Check mirrors after the slot opens. If a host is failing, queued
    // downloads can avoid it without sending redundant hedged requests.
    let base
    const idle=new AbortController()
    let stop=0,finished=false,unbind
    const tick=()=>{
     clearTimeout(stop)
     const total=this.net
     stop=setTimeout(()=>{
      if(n===0&&this.net-total>524288&&this.active>1)idle.abort()
      else stop=setTimeout(()=>idle.abort(),24000)
     },14000)
    }
    if(this.signal.aborted||!await this.slot(s))break
    // Wait inside the concurrency limit. A disconnect may happen while this
    // job is queued. Holding its lane keeps all pending jobs off the wire.
    await this.waitOnline()
    if(this.signal.aborted){this.slots--;this.dispatch();break}
    try{
     const preferred=from[n%from.length],now=performance.now()
     base=(this.penalty.get(preferred)||0)>now?(from.find(u=>(this.penalty.get(u)||0)<=now)||preferred):preferred
     const url=new URL(f.name,base).href
     s.live=true;this.requests++;this.note(0);this.active++;this.peak=Math.max(this.peak,this.active);tick()
     const cancel=unbind=()=>idle.abort()
     this.signal.addEventListener('abort',cancel,{once:true,signal:idle.signal})
     const resp=await fetch(url,{
      signal:idle.signal,credentials:'omit',referrerPolicy:'no-referrer',
      cache:this.dir||at||n?'no-store':'default',headers:at?{Range:'bytes='+at+'-'}:{},
      priority:s.urgent?'high':'auto'
     })
     if(!resp.ok){await resp.body?.cancel();throw Error('HTTP '+resp.status)}
     if(at&&resp.status!==206){at=kept=s.safe=0;this.partial.delete(i)}
     if(at&&resp.status===206){
      const range=resp.headers.get('Content-Range')
      if(range&&!range.startsWith('bytes '+at+'-')){await resp.body.cancel();throw Error('Tamaño de rango inválido')}
      this.rangeBytes+=at

     }
     const reader=resp.body.getReader()
     while(true){
      const {done,value}=await reader.read()
      if(done)break
      tick()
      if(at+value.byteLength>f.size){await reader.cancel();throw Error('Tamaño inesperado')}
      s.bytes.set(value,at);at+=value.byteLength;this.note(value.byteLength)
      this.partial.set(i,at)

      await save(false)
     }
     finished=true
     if(at!==f.size)throw Error('Respuesta incompleta')
     if(await digest(s.bytes)!==f.hash)throw Error('Integridad SHA-256 inválida')
     this.penalty.delete(base)
     if(!this.ready.has(i)){this.fromNet+=f.size;this.ready.set(i,true);this.verified+=f.size}
     this.partial.delete(i)
     if(this.dir){
      if(await this.keep(f.name,s.bytes)){if(hadPart)await this.removeTemp(partial)}
      else this.ram.add(i)
     }
     return s.bytes
    }catch(ex){
     err=ex
     if(at===f.size||/Integridad|Tamaño|416/.test(String(ex))){
      at=kept=s.safe=0;this.partial.delete(i);await this.removeTemp(partial)
     }else await save(true)
     if(this.signal.aborted)break
     if(navigator.onLine&&from.length>1)this.penalty.set(base,performance.now()+(/HTTP (404|403|429)/.test(String(ex))?45000:5200))
     this.errors++;if(at)s.urgent=true
     if(!navigator.onLine){n--;continue}
     this.notify('retry',at?'Retomando un bloque desde '+(at/1e6).toLocaleString('es-AR',{maximumFractionDigits:2})+' MB.':'Reconectando con GitHub…')
    }finally{if(!finished)idle.abort();if(unbind)this.signal.removeEventListener('abort',unbind);s.live=false;clearTimeout(stop);this.active--;this.slots--;this.dispatch()}
    if(n<5&&!this.signal.aborted)await delay(Math.min(9000,370*2**n)+100*Math.random())
   }
   throw Error(this.signal.aborted?'Descarga detenida.':'No se pudo obtener '+(i<0?'el motor':'el bloque '+(i+1))+' ('+(err?.message||'sin conexión')+'). Volvé a intentarlo para continuar.')
  }finally{this.partial.delete(i)}
 }
 async waitOnline(){
  if(navigator.onLine||this.signal.aborted)return
  if(!this.waiting++)this.notify('offline','Sin conexión. Voy a retomar cuando vuelva la red.')
  try{
   while(!navigator.onLine&&!this.signal.aborted){
    await new Promise(done=>{
     const end=()=>{clearTimeout(t);removeEventListener('online',end);this.signal.removeEventListener('abort',end);done()}
     const t=setTimeout(end,15000);addEventListener('online',end,{once:true})
     this.signal.addEventListener('abort',end,{once:true})
    })
   }
  }finally{if(!--this.waiting&&!this.signal.aborted)this.notify('online','Conexión recuperada. Retomando…')}
 }
 block(i){
  this.include(i)
  if(this.signal.aborted)return Promise.reject(Error('La unidad está cerrada.'))
  if(this.hot.has(i)){
   const buf=this.hot.get(i);this.hot.delete(i);this.hot.set(i,buf);return Promise.resolve(buf)
  }
  if(!this.inflight.has(i)){
   const s={bytes:null,waiters:[],safe:0,urgent:i<0}
   this.streams.set(i,s)
   const p=this.retrieve(i,s).then(bytes=>{
    if(!this.signal.aborted){
     this.hot.set(i,bytes)
     if((this.dir||this.inline)&&this.hot.size>this.ram.size+7)
      for(const old of this.hot.keys())if(!this.ram.has(old)&&old>=0){this.hot.delete(old);break}
    }
    return bytes
   }).finally(()=>{this.inflight.delete(i);this.streams.delete(i)})
   this.inflight.set(i,p)
  }
  return this.inflight.get(i)
 }
 prioritize(indices){
  for(const i of indices){
   const s=this.streams.get(i)
   if(s)s.urgent=true
  }
  this.dispatch()
 }
 async close(){
  this.controller.abort();this.dispatch()
  await Promise.allSettled([...this.inflight.values(),...this.pendingWrites])
  this.hot.clear();this.streams.clear()
 }
}
