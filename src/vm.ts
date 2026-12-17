/* Browser adapter for the MIT-licensed unkernel SDK and Wasmdroid package reader.
   Local files are passed through Android's package manager, never sent to a service. */
import {createKernelOn} from '../vendor/unkernel/js/core/instance.ts'
import {webPlatform} from '../vendor/unkernel/js/web/platform.ts'
import {createAudioOut} from '../vendor/unkernel/js/web/audio.ts'
import {BTN_LEFT,domCodeToLinux} from '../vendor/unkernel/js/core/input.ts'
import {TouchScreen, keyEvents} from '../vendor/unkernel/web/src/android-input.ts'
import {apkInstall} from '../vendor/unkernel/web/src/android-apk.ts'

const timeout=(ms:number)=>new Promise(r=>setTimeout(r,ms))
const execTime=45000

export async function power(settings){
 const {canvas,kernel,diskURL,gl,sys,show,report,audio,persist}=settings
 const vk=!!settings.shader
 const platform=webPlatform(new URL(gl.module),gl,vk?{
  shaderWasm:settings.shader,
  load:async()=>{
   const [host,shader]=await Promise.all([import('../vendor/unkernel/js/core/vk-host.ts'), import('../vendor/unkernel/js/core/vk-shader.ts')])
   return {VkRenderer:host.VkRenderer,loadVkShader:shader.loadVkShader}
  }
 }:undefined)
 const sound=createAudioOut({holdSeconds:0,log:report,onChange:audio})
 sound?.resume()
 const opts={
  worker:true,cpus:(crossOriginIsolated&&typeof SharedArrayBuffer==="function"&&typeof Atomics.waitAsync==="function")?4:1,memoryMiB:settings.ram||2048,memoryFallbackMiB:[],kernel,vsock:true,
  cmdline:'console=hvc0 rdinit=/init printk.devkmsg=on kwinput.touch=1 -- androidboot.hardware=virtio androidboot.selinux=permissive androidboot.verifiedbootstate=orange androidboot.lcd_density='+(settings.dpi||200)+' androidboot.hwui_renderer=skiagl androidboot.nobootanim=1 androidboot.kw_look=light'+(settings.mesa?' androidboot.graphics=mesa_swrast':''),
  distro:{kind:'http',url:diskURL,readOnly:true,prefetch:false,httpCache:false,sha256:settings.osHash,chunkSize:settings.chunkSize||65536,readAhead:false},
  disks:[{kind:'data',template:'bundled',name:'lite17',version:settings.version||'v01',mode:persist?'persistent':'snapshot',snapshotLimit:0}],
  gpu:true,vk,gl:{...gl,forwarder:false},display:{width:canvas.width,height:canvas.height,dpi:settings.dpi||200},sound:sound??false,
  onOutput:b=>{const s=typeof b==='string'?b:new TextDecoder().decode(b)
   settings.logKernel?.(s);if(s.includes('Kernel panic'))sys('panic',s.slice(0,160))
   if(s.includes('unkwatch:')&&s.includes('boot=1'))sys('ready',true)
  },
  log:report,onProgress:p=>sys('phase',p.stage)
 }
 const vm=await createKernelOn(platform,Object.assign(opts,settings.overrides||{}))
 let done=false,fps=0,fr=0,t=performance.now(),force=true
 vm.exited.then(x=>{done=true;sys('off',x.reason)})
 const ctx=canvas.getContext('2d',{alpha:false})
 function paint(now){
  if(done)return
  const yes=vm.gl?.gpu?.drawFrame(ctx,force)
  if(yes){settings.onFrame?.(now);if(force){force=false;show()}fr++}
  if(now-t>=1500){
   fps=1000*fr/(now-t); t=now;fr=0
   sys('frames',fps)
  }
  requestAnimationFrame(paint)
 }
 requestAnimationFrame(paint)
 function key(code:number){vm.evdev?.key(code,true);setTimeout(()=>vm.evdev?.key(code,false),85)}
 const touch=new TouchScreen({tablet:(x,y)=>vm.evdev?.moveTo(x,y),finger:v=>vm.evdev?.tabletButton(BTN_LEFT,v),back:()=>key(158)})
 function send(kind,e,deltaY=0){const r=canvas.getBoundingClientRect(); touch.input({kind,x:(e.clientX-r.x)/r.width,y:(e.clientY-r.y)/r.height,deltaY})}
 let pid=null
 canvas.oncontextmenu=e=>e.preventDefault()
 canvas.onpointerdown=e=>{
  canvas.focus({preventScroll:true})
  if(e.button===2){key(158);return}
  if(e.button!==0||pid!==null)return
  pid=e.pointerId;canvas.setPointerCapture(pid);send('down',e)
 }
 canvas.onpointermove=e=>{if(pid===e.pointerId)send('move',e)}
 canvas.onpointerup=e=>{if(pid===e.pointerId){pid=null;send('up',e)}}
 canvas.onwheel=e=>{if(!e.ctrlKey){e.preventDefault();send('wheel',e,e.deltaY)}}
 function release(){pid=null;touch.input({kind:'cancel',x:0,y:0});vm.evdev?.releaseAll()}
 canvas.onpointercancel=canvas.onlostpointercapture=e=>{if(pid===e.pointerId)release()}
 canvas.onblur=release
 window.addEventListener('blur',release)
 document.addEventListener('visibilitychange',()=>{if(document.hidden)release()})
 const caps={guestCaps:false}
 function press(e,down){
  if(e.ctrlKey||e.metaKey||e.altKey||e.repeat)return
  const code=e.code==='Escape'?158:domCodeToLinux(e.code)
  if(code===undefined||!code)return
  e.preventDefault()
  for(const [i,v] of keyEvents(code,down,e.getModifierState('CapsLock'),caps))vm.evdev?.key(i,v)
 }
 canvas.onkeydown=e=>press(e,true);canvas.onkeyup=e=>press(e,false)
 async function run(command,ms=execTime){
  const r=await vm.exec('sh',['-c',command],{user:0,signal:AbortSignal.timeout(ms)})
  return {ok:r.exitCode===0,text:(r.stdout||'').trim(),error:(r.stderr||'').trim()}
 }
 const apks=apkInstall({
  input:settings.picker,zone:document.createElement("div"),setBusy:(x)=>sys('busy',x),status:(k,v)=>sys(k,v),log:report,
  busy:()=>settings.blocked?.()
 })
 async function install(f){
  const transfer=new DataTransfer();transfer.items.add(f);settings.picker.files=transfer.files
  const before=apks.runs.length
  settings.picker.dispatchEvent(new Event('change'))
  for(let i=0;i<1800&&!done;i++){
   const entry=apks.runs[before]
   if(entry&&entry.result!=='running')return entry
   if(entry)sys('install',entry)
   await timeout(550)
  }
  throw Error('El instalador de Android dejó de responder.')
 }
 const machine={vm,run,install,key,release,sound,apks,bind:()=>apks.ready(vm),ended:()=>done}
 return machine
}
