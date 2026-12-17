// SPDX-License-Identifier: MIT
// Aura ARM64 VM adapter. All calls into the guest use bounded disks, input,
// named shared memory files or a small fixed set of console commands.
import {createKernelOn} from '../../vendor/unkernel/js/core/instance.ts'
import {storeSleep,readSleep,forget} from './sleep.ts'
import {Renderer,canRender} from '../graphics/webgl.ts'
import {Pager} from './pager.ts'
import {webPlatform} from '../../vendor/unkernel/js/web/platform.ts'
const emit=(kind,value?,transfer:Transferable[]=[])=>self.postMessage({kind,value},transfer)
let vm,dbg=false,online=false,buf='',pending=false,head,pcm,seq=0,samples=-1,overrun=0,lastLog='',sound=false
const t=performance.now()
const log=(s)=>{if(dbg&&s!==lastLog){console.log(((performance.now()-t)/1e3).toFixed(3),s);lastLog=s}}
const canSmp=!!self.crossOriginIsolated&&typeof SharedArrayBuffer==='function'&&typeof Atomics.waitAsync==='function'
let persist=false,renderer
const notify=(s:string)=>{
 log(s)
 if(/data disk: not attached persistently/.test(s)){persist=false;emit('volatile')}
}
function parse(b){
 buf+=typeof b==='string'?b:new TextDecoder().decode(b)
 let idx
 while((idx=buf.indexOf('\n'))>=0){
  const s=buf.slice(0,idx).trim();buf=buf.slice(idx+1)
  if(s.length>512)continue
  const gl=s.startsWith('AURA gl')&&/^AURA (gl|glend) ([1-4]) ([0-9]{1,10})$/.exec(s)
  if(gl){renderer?.receive(gl[1],Number(gl[2]),Number(gl[3]));continue}
  if(/^AURA (online|multi|single|installing|installed|install-failed [A-Z0-9_]{1,80}|transfer-failed [0-9]+)$/.test(s)){
   if(s==='AURA online')online=true
   emit('status',s.slice(5));log(s);continue
  }
  if(/Kernel panic|unkernel base shell|kw-data: cannot mount/.test(s))emit('panic','Falló el arranque de Android.')
  if(dbg&&/aura64|AuraGL|AuraTouch|GLSurfaceView|libEGL|EGL_BAD|AndroidRuntime|AuraPCM|AuraHWC|AuraPulse|AuraSetup|kw-data|kw-overlay|FATAL|F\/libc |kwshm:|Boot is finished|Installed package|Displayed local\.aura|Failed to parse package|tablet.*orientation|smp: Brought/.test(s))log(s)
 }
 if(buf.length>3000)buf=''
}
const pool=[]
let lastLayers=[]
function out(n){
 const i=pool.findIndex(x=>x.byteLength===n)
 return i<0?new Uint8Array(n):new Uint8Array(pool.splice(i,1)[0])
}
async function image(){
 if(!head){
  if(!vm)return
  head=await vm.shm.open('aura.video')
  if(head.size!==4096){await head.close();head=null;return}
 }
 const h=head.readSync(0,2048)
 const meta=new Int32Array(h.buffer,h.byteOffset,h.length/4)
 const [sig,no,w,y,n,direct,period]=meta
 if(sig!==0x41555241||no===seq||no&1||w<240||y<240||w>2560||y>2560||n<0||n>24)return
 let bytes=0
 const layers=[],fbs=[]
 try{
  for(let j=0;j<n;j++){
   const data=Array.from(meta.subarray(16+j*20,36+j*20))
   const [id,len,width,height,pitch,fmt,transform]=data
   bytes+=len
   if(id<1||len<=0||width<1||width>pitch||height<1||height>8192||pitch>8192||fmt<1||fmt>5||transform<0||transform>7||
    len!==pitch*height*(fmt===3?3:fmt===4?2:4)||bytes>67108864)return
   const prev=lastLayers[j]
   if(j>0&&n>1&&direct&&prev&&prev[0]===id&&data[18]>0&&prev[17]===data[17]&&prev[18]===data[18]){
    layers.push({data,same:true});continue
   }
   const fb=await vm.shm.openId(id)
   fbs.push(fb)
   if(fb.size!==len||fb.writable)return
   if(renderer?.entries.size&&direct&&fmt<3&&len>=32){
    const hit=renderer.match(fb.readSync(0,32),width,height)
    if(hit){layers.push({data,hit});continue}
   }
   const bin=fb.readSync(0,len,out(len))
   layers.push({data,bin})
  }
  const end=head.readSync(4,4)
  if(new Int32Array(end.buffer,end.byteOffset,1)[0]!==no){overrun++;return}
  for(const layer of layers){
   if(layer.hit){
    const {slot,id,renderer:r}=layer.hit;delete layer.hit
    layer.host='b'+slot+'-'+id
    layer.bitmap=r.take()
   }
  }
  lastLayers=layers.map(l=>l.data)
  seq=no
  return {no,w,h:y,layers,direct,period,overrun}
 }finally{for(const f of fbs)f.close()}
}
async function soundFrame(){
 if(!pcm){
  pcm=await vm.shm.open('aura.pcm')
  if(pcm.size!==135168){await pcm.close();pcm=null;return}
 }
 const m=pcm.readSync(0,12),u=new Uint32Array(m.buffer,m.byteOffset,3)
 if(u[0]!==0x41554431||u[2]&1||samples===u[1])return
 const count=samples<0?Math.min(u[1],2304):Math.min(12288,(u[1]-samples)>>>0)
 if(!count){samples=u[1];return}
 const start=(u[1]-count)&32767,first=Math.min(count,32768-start)
 const bin=new Uint8Array(4*count)
 pcm.readSync(4096+start*4,first*4,bin.subarray(0,first*4))
 if(first!==count)pcm.readSync(4096,4*(count-first),bin.subarray(first*4))
 const end=pcm.readSync(8,4)
 if(new Uint32Array(end.buffer,end.byteOffset,1)[0]!==u[2])return
 samples=u[1]
 emit('pcm',bin,[bin.buffer])
}
async function tick(buffers){
 if(buffers)for(const b of buffers)if(b.byteLength>0&&pool.length<12)pool.push(b)
 if(!vm||pending||sleeping){emit("tick");return}
 pending=true
 try{
   const frame=await image()
   if(frame)emit('frame',frame,frame.layers.flatMap(l=>l.bitmap?[l.bitmap]:l.bin?[l.bin.buffer]:[]))
   if(online&&sound)await soundFrame()
 }catch(e){if(online&&dbg)log('screen '+e.message)}
 finally{pending=false;emit('tick')}
}
async function install(file:File,filter=0){
 if(!online||!file?.size||file.size>384*1024*1024)throw Error('apk')
 let f
 try{
  f=await vm.shm.create('aura.apk',file.size,{mode:0o600})
  const piece=2<<20
  for(let off=0;off<file.size;off+=piece){
   const bytes=await file.slice(off,off+piece).arrayBuffer()
   await f.write(off,new Uint8Array(bytes))
   emit('transfer',(off+bytes.byteLength)/file.size)
  }
  await f.close();f=null
  vm.write('I'+([0,1,2,3].includes(filter)?filter:0)+'\n')
 }catch(e){
   if(f)await f.close().catch(()=>{})
   vm.write('X\n')
   emit('status','transfer-failed 3')
   log(e.message)
 }
}
let disk,sleeping=false,quality
function sysDisk(opts){
 if(opts.bytes){
  const bytes=new Uint8Array(opts.bytes)
  return {size:bytes.byteLength,readOnly:true,read(off,vs){for(const v of vs){v.set(bytes.subarray(off,off+v.length));off+=v.length}},write(){throw Error('readonly')}}
 }
 return new Pager(opts)
}
async function start(a){
 dbg=a.debug
 self.__cpuUrl=a.cpuUrl
 const cpus=canSmp?Math.min(4,a.cpus||2):1
 const platform=webPlatform(new URL(location.href))
 persist=!!a.persist
 disk=sysDisk(a.disk)
 const display={width:1280,height:720,dpi:200}
 const size=[720,900,1080].includes(a.height)?a.height:720
 const hz=[60,90,120,144,240,300].includes(a.hz)?a.hz:240
 const gpu=(a.slot?a.slot.gpu:a.gpu)!==false&&canRender()
 const direct=gpu&&(a.slot?a.slot.direct:a.direct)!==false
 if(gpu)renderer=new Renderer(()=>vm,log,v=>emit('graphics',v),direct)
 const cmdline='console=hvc0 rdinit=/init printk.devkmsg=on kwinput.touch=1 audit=0 -- androidboot.hardware=aura androidboot.selinux=permissive androidboot.lcd_density='+Math.round(200*size/720)+' androidboot.aura_size='+size+' androidboot.aura_hz='+hz+' androidboot.aura_gl='+(gpu?1:0)+' androidboot.nobootanim=1'
 quality={direct,gpu,height:size,hz,mb:a.mb,cpus,image:a.disk.identity,version:1}
 let restore
 if(a.slot){
  if(a.slot.image!==quality.image||cpus!==a.slot.cpus)throw Error('Se necesita el mismo sistema y modo de CPU para reanudar.')
  restore=await readSleep(a.slot)
 }
 vm=await createKernelOn(platform,{
   restore,
   kernel:new Uint8Array(a.kernel),worker:false,cpus,display,cmdline,shm:true,memoryMiB:a.mb||1088,memoryFallbackMiB:[960,832],
   distro:disk,disks:persist?[{kind:'data',template:'bundled',name:a.store||'aura64',version:'v1',mode:'persistent',backend:'opfs'}]:[],
   sound:false,vsock:false,gpu:false,net:false,
   onOutput:parse,log:notify,onProgress:p=>emit('phase',p.stage)
 })
 const st=vm.stats()
 log('cpu count '+st.cpus+' persist '+persist)
 emit('started',{cpus:st.cpus,persist,gpu,direct})
 vm.exited.then((x)=>{if(!sleeping)emit('off',x.reason)})
 if(restore){
  await forget().catch(()=>{})
  log('Restored')
  vm.write('?\n')
 }
}
async function suspend(){
 if(!online||!persist||sleeping)return
 if(renderer?.entries.size){emit('awake','Cerrá las apps 3D antes de suspender. Podés usar Guardar y seguir con la app abierta.');return}
 sleeping=true
 try{
  for(let i=0;i<50&&pending;i++)await new Promise(r=>setTimeout(r,16))
  if(pending)throw Error('Esperá a que se dibuje la imagen.')
  if(head){await head.close();head=null}
  if(pcm){await pcm.close();pcm=null}
  vm.evdev.releaseAll()
  let data
  await vm.snapshot({commitTimeoutMs:90000,commit:async(s,signal)=>{data=await storeSleep(s,signal,quality)}})
  emit('suspended',data)
 }catch(e){
  log(e?.stack||e.message)
  sleeping=false
  emit('awake',String(e.message).slice(0,170))
 }
}
async function handle({data:{kind,value:a}}){
 switch(kind){
  case 'start':return start(a)
  case 'bank':disk?.receive(a.id,a.data);break
  case 'tick':return tick(a)
  case 'audio':sound=!!a;samples=-1;break
  case 'key':if(a[0]>0&&a[0]<640)vm?.evdev.key(a[0],!!a[1]);break
  case 'point':
   if(Number.isFinite(a[0])&&Number.isFinite(a[1]))vm?.evdev.moveTo(a[0],a[1])
   if(a[2]!=null)vm?.evdev.tabletButton(272,!!a[2]);break
  case 'release':vm?.evdev.releaseAll();break
  case 'touch':{
   if(online&&typeof a==='string'&&/^(?:\?|c|[dmu][0-4][0-9a-f]{8})$/.test(a))vm.write('T'+a+'\n')
   break
  }
  case 'orient':vm?.write(a?'D1\n':'D0\n');break
  case 'locale':if(/^[a-zA-Z0-9+/_-]{1,47}$/.test(a))vm?.write('Z'+a+'\n');break
  case 'install':return install(a.file,a.filter)
  case 'suspend':return suspend()
  case 'sync':emit('synced',!!(await vm?.sync({timeout:8000})));break
  case 'stop':
   if(vm&&persist)await vm.sync({timeout:8000}).catch(()=>{})
   if(vm)await vm.stop()
   else emit('off','closed')
   break
  case 'trace':if(dbg&&disk?.trace)emit('trace',disk.trace);break
 }
}
self.onmessage=e=>handle(e).catch(err=>{log(err?.stack||String(err));emit('error',String(err.message).slice(0,180))})
