import {domCodeToLinux} from '../../vendor/unkernel/js/core/input.ts'
import {Display} from './display.js'
import {delay} from './network.js'

function moduleURL(bytes){
 return URL.createObjectURL(new Blob([bytes],{type:'text/javascript'}))
}
class Banks{
 constructor(machine){
  this.m=machine;this.lib=machine.lib
  this.delivered=new Set;this.getting=new Set;this.stalled=new Set
 }
 retry(){for(const i of [...this.stalled]){this.stalled.delete(i);this.give(i,true)}}
 stat(){this.m.notice('disk',{waiting:this.waiting=this.getting.size>0,errors:this.stalled.size})}
 async give(i,urgent){
  if(this.m.destroyed||this.delivered.has(i))return
  if(this.getting.has(i)){
   if(urgent)this.lib.net.prioritize(this.lib.cfg.groups[i].files)
   return
  }
  this.getting.add(i)
  this.stat()
  try{
   const data=await this.lib.group(i,urgent)
   if(this.m.destroyed)return
   this.delivered.add(i)
   this.m.post('bank',{id:i,data},[data.buffer])
   this.lib.data[i]=this.lib.preload[i]=null
  }catch(e){
   if(this.m.destroyed)return
   if(!this.m.online)return this.m.fail(e)
   this.stalled.add(i);this.m.notice('blocked',e.message)
  }finally{this.getting.delete(i);if(!this.m.destroyed)this.stat()}
 }
}
export class Machine{
 constructor(lib,canvas,notice){
  this.lib=lib;this.canvas=canvas;this.notice=notice;this.cfg=lib.cfg
  this.display=new Display(canvas,notice)
  this.clean=new AbortController()
  this.sys=new Banks(this);this.recycle=[];this.needsTick=true
 }
 post(kind,value,transfer=[]){if(!this.destroyed)this.worker?.postMessage({kind,value},transfer)}
 key(k){
  const code=[158,172,580,115,114][k];if(!code)return
  this.post('key',[code,true]);setTimeout(()=>this.post('key',[code,false]),42)
 }
 rotate(){
  if(this.destroyed)return
  const portrait=matchMedia('(orientation:portrait) and (max-aspect-ratio: 9/10)').matches
  if(this.vertical===portrait)return
  this.vertical=portrait;this.post('orient',portrait)
 }
 arm(){
  this.post('release');this.rotate()
  if(!this.zone){
   const zone=Intl.DateTimeFormat().resolvedOptions().timeZone
   if(zone){this.zone=zone;this.post('locale',zone)}
  }
 }
 fail(e){
  if(this.destroyed||this.closing)return
  if(this.suspending)this.sleepNo(e)
  if(this.online)this.notice('fatal',e.message||'Android se detuvo.')
  this.reject?.(e)
 }
 handle({kind,value:v}){
  if(this.destroyed)return
  if(kind==='tick')this.needsTick=true
  else if(kind==='started'){this.gpu=!!v.gpu;Object.assign(this,v);this.notice('started',v)}
  else if(kind==='volatile'){this.persist=false;this.notice('volatile')}
  else if(kind==='need')this.sys.give(v,true)
  else if(kind==='trace')this.trace=v
  else if(kind==='phase')this.notice('phase',v)
  else if(kind==='transfer'){this.notice('transfer',v);return}
  else if(kind==='graphics'){this.graphics=v.contexts;this.notice('graphics',v);return}
  if(kind==='frame'){
   this.display.draw(v)
   this.recycle=v.layers.filter(x=>x.bin).map(x=>x.bin.buffer)
   if(this.online)this.ready()
  }
  else if(kind==='status'){
   if(v==='multi'||v==='single'){this.multi=v==='multi';return}
   if(v==='online'){
    this.online=true;this.arm()
    if(navigator.maxTouchPoints>1)this.post('touch','?')
    if(this.display.records)this.ready()
   }
   if(v==='installed'||v.startsWith('install-failed')||v.startsWith('transfer-failed'))this.installing=false
   this.notice('message',v)
  }
  else if(kind==='pcm')this.audio?.(v)
  else if(kind==='suspended'){
   this.online=false;this.suspended=true;this.sleepOk?.(v)
  }
  else if(kind==='awake'){this.sleepNo?.(Error(v))}
  else if(kind==='synced'){this.syncDone?.(v);this.syncDone=null}
  else if(kind==='off'){
   this.off?.()
   if(!this.closing)this.fail(Error('La máquina se detuvo.'))
  }
  else if(kind==='error'||kind==='panic')this.fail(Error(v))
 }
 async open({js,cpu,kernel,index},options){
  this.engineURL=moduleURL(js);this.cpuURL=moduleURL(cpu)
  this.worker=new Worker(this.engineURL,{type:'module',name:'Aura ARM64'})
  const answer=new Promise((ok,no)=>{this.ready=ok;this.reject=no})
  this.worker.onmessage=({data})=>{try{this.handle(data)}catch(e){this.fail(e)}}
  this.worker.onerror=e=>this.fail(Error(e.message||'Este navegador bloqueó el motor WebAssembly.'))
  const lengths=this.cfg.groups.map(x=>x.length)
  const disk={index,lengths,profile:this.cfg.debug,identity:this.cfg.image}
  this.persist=options.persist
  this.post('start',{direct:options.direct,gpu:options.gpu,debug:this.cfg.debug,slot:options.slot,cpuUrl:this.cpuURL,kernel,disk,cpus:options.cpus,height:options.height,hz:options.hz,mb:options.mb,persist:options.persist,store:'aura64-lollipop'},[kernel,index])
  for(let i=1;i<this.cfg.firstLate;i++)this.sys.give(i,false)
  const loop=()=>{
   if(this.destroyed||this.closing)return
   if(this.needsTick){
    this.needsTick=false
    this.post('tick',this.recycle,this.recycle)
    this.recycle=[]
   }
   this.display.stats()
   this.frame=requestAnimationFrame(loop)
  }
  this.input();loop()
  this.bootWatch=setInterval(()=>{
   if(document.hidden||this.lib.net.waiting||this.sys.waiting)return
   this.visibleWait=(this.visibleWait||0)+1
   if(this.visibleWait>200)this.fail(Error('Android no terminó de iniciar. Probá con una pestaña nueva.'))
  },1000)
  try{await Promise.all([answer,this.lib.warm])}finally{clearInterval(this.bootWatch)}
 }
 async install(file,filter=0){
  if(!this.online||this.installing)throw Error('Esperá a que Android termine de iniciar.')
  if(!file.name.toLowerCase().endsWith('.apk'))throw Error('Elegí un archivo .apk individual.')
  if(file.size<22||file.size>384*1024*1024)throw Error('El instalador admite APK de hasta 384 MiB.')
  const b=new Uint8Array(await file.slice(0,4).arrayBuffer())
  if(b[0]!==80||b[1]!==75||b[2]!==3||b[3]!==4)throw Error('El archivo no tiene un encabezado APK válido.')
  this.installing=true;this.post('install',{file,filter})
 }
 async suspend(){
  if(this.destroyed||!this.online||!this.persist||this.suspending)throw Error('Se necesita un disco local.')
  this.suspending=true
  try{
   const p=new Promise((ok,no)=>{this.sleepOk=ok;this.sleepNo=no})
   this.post('suspend');return await p
  }finally{this.suspending=false}
 }
 async sync(){
  if(this.destroyed||!this.online||!this.persist||this.syncDone||this.suspending)return false
  const p=new Promise(r=>this.syncDone=r)
  this.post('sync')
  return Promise.race([p,delay(9600).then(()=>false)])
 }
 async close(){
  if(this.destroyed||this.closing)return
  this.closing=true;clearInterval(this.bootWatch)
  this.reject?.(Error('Inicio cancelado.'))
  this.clean.abort();this.display.close();cancelAnimationFrame(this.frame)
  if(this.worker&&this.online){
   const wait=new Promise(r=>this.off=r)
   this.post('stop')
   await Promise.race([wait,delay(10500)])
  }
  this.destroyed=true
  this.worker?.terminate();this.worker=null
  if(this.engineURL)URL.revokeObjectURL(this.engineURL)
  if(this.cpuURL)URL.revokeObjectURL(this.cpuURL)
  this.recycle=[];this.display.layers=[]
  this.canvas.width=this.canvas.width
 }
 input(){
  const canvas=this.canvas
  const bind=(target,event,fn)=>target.addEventListener(event,fn,{signal:this.clean.signal,passive:false})
  let timeout=0,finger=null
  const hands=new Map(),pending=new Map()
  let queued=0
  const flush=()=>{
   if(queued)cancelAnimationFrame(queued)
   queued=0
   for(const line of pending.values())this.post('touch',line)
   pending.clear()
  }
  const contact=(e,action)=>{
   const which=hands.get(e.pointerId)
   if(which==null)return false
   const r=canvas.getBoundingClientRect(),portrait=Math.abs(this.display.turn)===1
   const axis=(n,d)=>Math.max(0,Math.min(d-1,Math.round(n*(d-1)))).toString(16).padStart(4,'0')
   const u=axis((e.clientX-r.left)/r.width,portrait?canvas.height:canvas.width)
   const v=axis((e.clientY-r.top)/r.height,portrait?canvas.width:canvas.height)
   const line=action+which+u+v
   if(action==='m'){
    pending.set(which,line);if(!queued)queued=requestAnimationFrame(flush)
   }else{
    flush();this.post('touch',line)
    if(action==='u')hands.delete(e.pointerId)
   }
   e.preventDefault();return true
  }
  const cancelHands=()=>{
   if(queued)cancelAnimationFrame(queued)
   queued=0;pending.clear()
   if(hands.size){this.post('touch','c');hands.clear()}
  }
  this.clean.signal.addEventListener('abort',cancelHands,{once:true})
  bind(window,'resize',()=>{clearTimeout(timeout);timeout=setTimeout(()=>{if(this.online)this.rotate()},140)})
  this.clean.signal.addEventListener('abort',()=>clearTimeout(timeout),{once:true})
  const coords=(e,down)=>{
   const r=canvas.getBoundingClientRect(),u=x=>Math.max(0,Math.min(1,x))
   let x=u((e.clientX-r.left)/r.width),y=u((e.clientY-r.top)/r.height)
   switch(this.display.turn){
    case -1:[x,y]=[1-y,x];break
    case 1:[x,y]=[y,1-x];break
    case 2:[x,y]=[1-x,1-y];break
   }
   this.post('point',[x,y,down])
   e.preventDefault()
  }
  bind(canvas,'pointerdown',e=>{
   if(e.button!==0||finger!==null)return
   if(e.pointerType==='touch'&&this.multi){
    if(hands.size===5||hands.has(e.pointerId))return
    canvas.focus({preventScroll:true})
    canvas.setPointerCapture(e.pointerId)
    const occupied=new Set(hands.values())
    hands.set(e.pointerId,[0,1,2,3,4].find(i=>!occupied.has(i)))
    contact(e,'d');return
   }
   if(hands.size)return
   canvas.focus({preventScroll:true})
   canvas.setPointerCapture(e.pointerId)
   finger=e.pointerId;coords(e,true)
  })
  bind(canvas,'pointermove',e=>{if(contact(e,'m'))return;if(e.pointerId===finger)coords(e,null)})
  for(const t of ['pointerup','pointercancel','lostpointercapture'])bind(canvas,t,e=>{
   if(hands.has(e.pointerId)){
    if(t==='pointerup')contact(e,'u')
    else cancelHands()
    return
   }
   if(e.pointerId===finger){finger=null;coords(e,false)}
  })
  bind(canvas,'contextmenu',e=>e.preventDefault())
  const key=(e,down)=>{
   if(e.metaKey||e.ctrlKey||e.altKey||['Tab','F5','F11','F12'].includes(e.code))return
   const k=e.code==='Home'?172:e.code==='Escape'?158:domCodeToLinux(e.code)
   if(k&&!e.repeat)this.post('key',[k,down])
   if(k)e.preventDefault()
  }
  bind(canvas,'keydown',e=>key(e,true));bind(canvas,'keyup',e=>key(e,false))
  const release=()=>{finger=null;cancelHands();this.post('release')}
  bind(canvas,'blur',release);bind(window,'blur',release)
 }
}
