import {inspectApk} from './apk.js'
import {Store} from './store.js'
import {Library} from './parcels.js'
import {Machine} from './machine.js'
import {Media,delay} from './network.js'
import {getSlot,forgetSlot,lockDisk} from './resume.js'
import {Player} from './sound.js'

const cfg=__CONFIG__, by=id=>document.getElementById(id),all=s=>Array.from(document.querySelectorAll(s))
const cash='aura64-'+cfg.files[0].hash.slice(0,18),base='https://github.com/Juniorspro/New-General-Games-Assets/tree/aura-lite'
const num=(v,n=1)=>v.toLocaleString('es-AR',{maximumFractionDigits:n})
const mb=v=>v>0&&v<100000?num(v/1000,1)+' kB':num(v/1e6)+' MB'
const rate=v=>v>=900000?mb(v)+'/s':num(v/1000,0)+' kB/s'
const duration=t=>Math.floor(t/60)+':'+String(t%60).padStart(2,'0')
const safe=x=>String(x).replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'})[c])
const pref=(key,def)=>{try{return localStorage.getItem('aura64-'+key)??def}catch{return def}}
const put=(k,v)=>{try{localStorage.setItem('aura64-'+k,v)}catch{}}
const txt=(id,s)=>{if(by(id))by(id).textContent=s}
const clock=()=>performance.now()
const panel=by('panel'),canvas=by('fb'),state={mode:'start',slot:null,session:null,dialog:'',error:false,cache:0}
const player=new Player()
const on=(id,fn)=>{by(id).onclick=async event=>{try{await fn(event)}catch(err){handle(err)}}}
const choice=(ids,val)=>ids.map(([v,t])=>'<option value="'+v+'"'+(String(v)===String(val)?' selected':'')+'>'+t+'</option>').join('')
let timer,pulseTimer,closing=false
function toast(msg,ms=4100){
 clearTimeout(timer);by('toast').hidden=!msg;txt('toast',msg)
 if(ms>0)timer=setTimeout(()=>{by('toast').hidden=true},ms)
}
function textIn(sel,str){const el=document.querySelector(sel);if(el)el.textContent=str}
function show(name,title,html){
 state.dialog=name;by('close').hidden=name==='blocked';txt('title',title)
 by('contents').innerHTML=html;panel.scrollTop=0
 if(!panel.open)panel.showModal()
}
function shut(){state.dialog='';if(panel.open)panel.close()}
function dismiss(){
 if(state.dialog==='blocked'||state.dialog==='write')return
 if(state.dialog==='confirm'&&state.session?.m?.sys.stalled.size){
  report(state.session,'blocked','Queda un bloque pendiente.');return
 }
 shut()
}
function handle(err){
 console.warn(err)
 const str=err?.message||String(err)
 if(state.mode==='load'&&!state.session?.cancelled)return
 show('error','No se pudo completar','<p>'+safe(str)+'</p><div class="group"><button class="yes" id="ack">Entendido</button></div>')
 on('ack',shut)
}
function mode(value){
 state.mode=document.body.dataset.where=value
 by('intro').hidden=value!=='start'
 by('loading').hidden=value!=='load'
 by('device').hidden=value!=='vm'
 if(value!=='vm'){by('readout').hidden=by('netStatus').hidden=true}else by('addApp').disabled=false
}
function icon(id,key,label){
 const b=by(id)
 b.querySelector('use').setAttribute('href','#'+key);b.title=label;b.setAttribute('aria-label',label)
}
function setSky(value){
 const n=Math.max(0,Math.min(2,Math.floor(value)||0))
 document.body.dataset.sky=n;put('pic',n)
 for(const b of all('button[data-pic]'))b.setAttribute('aria-pressed',String(Number(b.dataset.pic)===n))
 txt('landname',['Bahía','Fiordo','Luna'][n])
}
function bestHeight(){
 const shortSide=Math.round(Math.min(screen.width,screen.height)*(devicePixelRatio||1))
 if((navigator.deviceMemory||4)<4)return 720
 return shortSide>=1050?1080:shortSide>=870?900:720
}
function options(){
 const lanes=Number(pref('lanes','0'))
 const use=lanes>0?lanes:(navigator.connection?.saveData||navigator.connection?.effectiveType?.includes('2g')?2:6)
 return {direct:pref('gpu','1')==='1',gpu:pref('gpu','1')!=='0',height:Number(pref('height',0))||bestHeight(),hz:Number(pref('refresh',240)),cpus:Number(pref('cpu','2')),mb:Number(pref('mb','1088')),persist:pref('storage64','persist')==='persist',lanes:use,precache:pref('mode','stream')==='full',pixel:pref('pixel','0')==='1',meter:pref('meter','0')==='1',sound:pref('sound','1')==='1'}
}
function refreshAudio(){
 icon('sound',player.enabled?'volume':'mute',player.enabled?'Silenciar':'Activar sonido')
}
function refreshHint(){
 const saved=options().persist&&state.slot
 textIn('#go span',saved?.usable?'Reanudar':'Iniciar Android')
 if(cfg.inline||state.cache===cfg.total)txt('hint','El sistema completo está disponible sin conexión.')
 else if(state.warm>=cfg.startup&&!options().precache)txt('hint','Inicio en caché. Algunas apps pueden pedir bloques extra.')
 else{
  const full=options().precache,remaining=full?cfg.total-state.cache-state.part:cfg.startup-state.warm-state.startPart
  txt('hint',remaining>0?(state.cache||state.part?'Faltan '+mb(remaining)+' para '+(full?'completar la descarga.':'iniciar.'):mb(remaining)+(full?' para usar sin conexión.':' para el primer inicio.')):'Abrí tu escritorio local.')
 }
 if(saved)txt('hint',saved.usable?'Sesión local · '+mb(saved.bytes)+' · '+new Date(saved.time).toLocaleString('es-AR',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'Hay una sesión de otro modo de arranque.')
 const height=saved?.usable?saved.height:options().height
 txt('specText',Math.round(height*16/9)+' × '+height+'  ·  64 bits  ·  '+(options().persist?'Disco local':'Temporal'))
}
async function scan(){
 state.slot=await getSlot(cfg)

 state.warm=0;state.cache=0;state.part=0;state.startPart=0
 if(!cfg.inline&&storage.enabled){
  const names=new Set(await storage.list().catch(()=>[]))
  for(let i=0;i<cfg.files.length;i++){
   const f=cfg.files[i]
   if(names.has(f.name)) {
    const stored=await storage.get(f.name).catch(()=>null)
    if(stored?.size===f.size){state.cache+=f.size;if(i<cfg.baseCount)state.warm+=f.size;continue}
   }
   if(names.has(f.name+'.part')){
    const part=await storage.get(f.name+'.part').catch(()=>null)
    if(part&&part.size>0&&part.size<f.size){
     state.part+=part.size;if(i<cfg.baseCount)state.startPart+=part.size
    }
   }
  }
 }
 refreshHint()
}
function confirmAction(title,detail,label,fn){
 show('confirm',title,'<p>'+safe(detail)+'</p><div class="group"><button id="nope">Cancelar</button><button class="warn" id="sure">'+safe(label)+'</button></div>')
 on('nope',dismiss);on('sure',async()=>{shut();await fn()})
}
function prefs(){
 const inline=cfg.inline
 show('prefs','Ajustes de Aura',
 '<div class="form">'+(inline?'':'<label>Descarga<select id="method">'+choice([['stream','Rápida · cargar lo necesario'],['full','Completa · guardar sin conexión']],pref('mode','stream'))+'</select></label>'+
 '<label>Conexiones simultáneas<select id="limits">'+choice([['0','Automático · hasta 6'],[2,'2 · red inestable'],[4,'4 · equilibrado'],[6,'6 · máximo']],pref('lanes','0'))+'</select></label>')+
 '<label>Datos de Android<select id="diskMode">'+choice([['persist','Conservar en este navegador'],['temp','Temporal · borrar al salir']],pref('storage64','persist'))+'</select></label>'+
 '<label>Resolución<select id="quality">'+choice([[0,'Automática · '+bestHeight()+'p'],[720,'1280 × 720 · HD'],[900,'1600 × 900 · HD+'],[1080,'1920 × 1080 · Full HD']],pref('height',0))+'</select></label>'+
 '<label>Frecuencia de Android<select id="rate">'+choice([[60,'60 Hz · ahorro'],[90,'90 Hz'],[120,'120 Hz · equilibrado'],[144,'144 Hz'],[240,'240 Hz · turbo'],[300,'300 Hz · experimental']],pref('refresh',240))+'</select></label>'+
 '<label>CPU virtual<select id="cpu">'+choice([[2,'Turbo · hasta 2 núcleos'],[4,'Hasta 4 núcleos'],[1,'Un núcleo']],pref('cpu',2))+'</select></label>'+
 '<label>Memoria<select id="mb">'+choice([[1088,'1088 MiB · recomendada'],[1536,'1536 MiB'],[2048,'2048 MiB']],pref('mb',1088))+'</select></label>'+
 '<label>Gráficos 3D<select id="accel">'+choice([[1,'WebGL · turbo'],[2,'WebGL · compatible'],[0,'Solo gráficos básicos']],pref('gpu','1'))+'</select></label>'+
 '<label>Imagen<select id="sampling">'+choice([[0,'Suavizada'],[1,'Píxeles nítidos']],pref('pixel','0'))+'</select></label>'+
 '<label>Medidor de cuadros<select id="stats">'+choice([[0,'Oculto'],[1,'Mostrar Android y pantalla']],pref('meter','0'))+'</select></label></div>'+
 (!inline?'<h3>Almacenamiento</h3><p id="diskSummary">'+(storage.enabled?'Bloques locales · '+mb(state.cache)+' de '+mb(cfg.total):'La caché se conservará solo en esta pestaña.')+'</p>':'')+
 '<p class="boxhelp">'+(crossOriginIsolated?'Este origen permite usar varios núcleos.':'Abrir el archivo directamente usa un núcleo. Para habilitar más, iniciá el servidor local incluido con Python.')+'</p>'+
 '<div class="group">'+
 (state.slot?'<button id="discardSleep">Descartar pausa</button>':'')+
 (storage.enabled&&!inline?'<button id="eraseCache">Vaciar caché</button>':'')+
 '<button class="yes" id="apply">Listo</button></div>')
 const changes=()=>{
  if(!inline){put('mode',by('method').value);put('lanes',by('limits').value)}
  put('gpu',by('accel').value);put('height',by('quality').value);put('refresh',by('rate').value)
  put('cpu',by('cpu').value);put('mb',by('mb').value);put('storage64',by('diskMode').value);put('pixel',by('sampling').value);put('meter',by('stats').value);refreshHint()
 }
 for(const el of all('#contents select'))el.onchange=changes
 on('apply',()=>{changes();shut()})
 if(state.slot)on('discardSleep',()=>discard(false))
 if(storage.enabled&&!inline)on('eraseCache',()=>confirmAction('¿Vaciar la caché?','Para volver a usar Aura se necesitará conexión. La sesión guardada se mantiene.','Vaciar caché',async()=>{
  await storage.clearCache();await scan();toast('Se vació la caché local.')
 }))
}
function discard(open){
 confirmAction('¿Descartar la pausa?', 'Vas a cerrar las apps abiertas. Se conservan las aplicaciones instaladas y los datos guardados en el disco local.', 'Descartar pausa',async()=>{
   const release=await lockDisk()
   try{await forgetSlot()}finally{release()}
   await scan()
   if(open)await start()
 })
}
function help(){
 show('help','Acerca de Aura Lite 64',
 '<p>Android 5.1.1 Lollipop · ARM64 · API 22</p>'+
 '<h3>Aplicaciones</h3><p>Instalá un APK individual de confianza, de hasta 384 MiB, con firma v1 y Android mínimo 5.1 o anterior. Admite arm64-v8a y apps sin código nativo. La opción rápida reduce la compilación. Para priorizar la velocidad de la app, elegí Optimizar ejecución. Los gráficos OpenGL ES 2 son experimentales. No se incluyen WebView, Play Services ni red en Android.</p>'+
 '<h3>Disco local</h3><p>Las apps y las notas se guardan en este navegador, en el origen donde abriste Aura. En Guardar podés suspender y reanudar. Para cambiar la resolución entre sesiones, apagá desde la barra. Evitá datos privados, cuentas y contraseñas. Android funciona sin red y está pensado para pruebas.</p>'+
 (cfg.inline?'':'<p>Se cargan '+mb(cfg.startup)+' al empezar. También podés guardar los '+mb(cfg.total)+' de antemano para usar el HTML sin conexión.</p>')+
 '<h3>Controles</h3><p>Hacé clic o tocá la pantalla. Esc vuelve atrás y la tecla Inicio vuelve al escritorio. Girá el dispositivo para pasar a vertical.</p>'+
 '<h3>Rendimiento</h3><p>Usá Chrome o Edge con WebAssembly JSPI. Con Python 3, ejecutá <code>python3 -x Aura-Lite-64'+(cfg.inline?'-Offline':'')+'.html</code> en la carpeta del archivo y abrí <code>http://127.0.0.1:8722/</code>. Ese modo permite usar más núcleos y tiene su propio disco local.</p>'+
 '<h3>Créditos</h3><p class="boxhelp">Android Open Source Project, Linux, unkernel, kwemu, Wasmdroid y XZ Embedded. Tipografía Outfit. Aura es una adaptación independiente.</p>'+
 '<p><a href="'+base+'" target="_blank" rel="noopener noreferrer">Código y licencias</a></p>')
}
function blocks(){
 show('blocks','Bloques de Android',
 '<div class="duo"><span>Verificados<b id="blocksReady"></b></span><span>Velocidad<b id="blocksRate"></b></span></div>'+
 '<div id="blockMap" role="img" aria-label="Progreso por bloque">'+cfg.files.map(()=>'<i></i>').join('')+'</div>'+
 '<div class="legend"><span><i class="done"></i>Listo</span><span><i class="active"></i>En curso</span><span>□ Bajo demanda</span></div>'+
 '<p style="margin-top:18px" id="networkInfo"></p>'+
 (cfg.inline?'':'<div class="pickLane"><label for="laneNow">Conexiones</label><select id="laneNow">'+choice([[2,'2'],[4,'4'],[6,'6']],state.session.net.limit)+'</select></div>')+
 '<div class="group"><button class="yes" id="backProg">Volver</button></div>')
 if(by('laneNow'))by('laneNow').onchange=()=>{const v=Number(by('laneNow').value);state.session.net.lanes(v);put('lanes',v)}
 on('backProg',shut)
 update()
}
function update(){
 const s=state.session
 if(!s||s.cancelled)return
 const net=s.net,count=net.count(),lib=s.lib
 let total=Math.max(s.target||cfg.startup,count.target||0),loaded=Math.min(total,count.ready+count.partial)
 const elapsed=Math.max(0,Math.round((clock()-s.began)/1000))
 const frac=loaded/total
 const completed=s.pending?Math.min(1,lib.done/Math.max(1,lib.initial||cfg.firstLate)):1
 if(state.mode==='load'&&s.action!=='saving'){
  const restoring=s.action==='restore'
  const pc=s.readyAt?100:Math.floor(Math.min(99,s.turning?99:frac*(s.only?99:72)+(s.only?0:10)*completed+(s.m?.online?16:s.m?.display.records>1?14:s.m?.display.records?9:s.m?.cpus?4:s.launching?2:0)))
  txt('step',count.waiting?'Sin conexión':s.only?'Guardar sin conexión':'Android 5.1.1 · ARM64')
  txt('subtitle',count.waiting?'Esperando la red':s.launching&&frac===1?'Abriendo Aura':restoring?'Recuperando sesión':s.only?'Guardando bloques':s.local?'Leyendo la caché':frac>=.998?'Preparando Android':'Descargando Aura')
  by('meter').setAttribute('aria-valuenow',pc);by('fill').style.width=pc+'%'
  txt('elapsed',duration(elapsed))
  const line=s.readyAt?'Android listo.':count.waiting?'La descarga seguirá cuando vuelva la conexión.':
    s.turning?'Ajustando la pantalla vertical.':s.launching&&frac===1?(s.m?.display.records>1?'Abriendo el escritorio.':s.m?.display.records?'Iniciando los servicios de Android.':'Preparando la máquina virtual.'):s.message&&s.until>clock()?s.message:
    count.active?(count.active+(count.active===1?' conexión':' conexiones')+' · '+rate(count.rate)+(count.rate>0&&total-loaded>count.rate*3?' · ~'+duration(Math.ceil((total-loaded)/count.rate)):''))
    :s.only?'Escribiendo en el dispositivo.':cfg.inline?'Descomprimiendo en este navegador.':count.cached?'De la caché · '+mb(count.cached):'Comprobando integridad.'
  txt('detail',num(loaded/1e6)+' de '+mb(total)+'   ·   '+pc+'%\n'+line)
 }
 if(state.dialog==='blocks'){
  txt('blocksReady',net.ready.size+' de '+cfg.files.length)
  txt('blocksRate',count.rate?rate(count.rate):'—')
  const dots=by('blockMap').children
  for(let i=0;i<cfg.files.length;i++){
   let progress=count.active&&net.streams.get(i)?.live?'active':net.ready.has(i)?'done':net.partial.get(i)?'partial':!net.requested.has(i)?'later':''
   if(dots[i].className!==progress)dots[i].className=progress
  }
  txt('networkInfo',(cfg.inline?'Archivo local · ':'Red · '+mb(count.net)+'   ·   Caché · ')+(cfg.inline?mb(count.ready):mb(count.cached))+(count.rangeBytes?'   ·   Retomados · '+mb(count.rangeBytes):''))
 }
 if(state.mode==='vm'){
  if(state.dialog==='live'){
   if(by('currentGl')&&s.m.gpu)txt('currentGl',s.m.graphics?'WebGL en uso':'WebGL disponible')
   const v=s.perf
   const fps=v?k=>num(v[k],1):()=>'—'
   txt('entered',fps('commit'));txt('presented',fps('paint'));txt('hz',fps('hz')+' Hz')
   txt('traffic',mb(count.net));txt('locals',mb(count.cached))
   txt('allbytes',mb(count.ready)+' / '+mb(cfg.total))
   txt('online',count.active?count.active+' · '+rate(count.rate):s.net.waiting?'Esperando red':'En reposo')
   if(by('getAll')){
    by('getAll').disabled=!!s.storing||count.ready===cfg.total||!storage.enabled
    txt('getAll',s.storing?'Guardando…':count.ready===cfg.total?(s.net.cacheWarning?'Caché incompleta':'Todo verificado'):'Guardar sin conexión')
   }
  }
  if(!by('netStatus').hidden){
   const installLine=s.transferred?'Instalando en Android · '+duration(Math.floor((clock()-s.installAt)/1000)):'Copiando APK · '+num((s.transfer||0)*100,0)+'%'
   textIn('#netStatus span',net.waiting?'Esperando conexión…':s.installing?installLine:s.storing?'Guardando · '+num(count.ready/cfg.total*100,0)+'%':'Cargando bloque · '+(count.rate?rate(count.rate):'…'))
  }
 }
}
const errors={
 INSTALL_FAILED_NO_MATCHING_ABIS:'La APK no incluye código ARM64.',
 INSTALL_FAILED_CPU_ABI_INCOMPATIBLE:'Esta app requiere otra arquitectura.',
 INSTALL_FAILED_OLDER_SDK:'La app necesita una versión posterior a Android 5.1.',
 INSTALL_FAILED_INSUFFICIENT_STORAGE:'No hay espacio suficiente en el almacenamiento virtual.',
 INSTALL_FAILED_INVALID_APK:'Android rechazó el APK. Comprobá que sea un único paquete completo.',
 INSTALL_FAILED_UPDATE_INCOMPATIBLE:'La firma no coincide con la versión instalada.',
 INSTALL_PARSE_FAILED_NO_CERTIFICATES:'Android 5.1 necesita un APK con firma v1.',
 INSTALL_FAILED_MISSING_SPLIT:'Faltan componentes de un paquete dividido.',
 INSTALL_FAILED_VERSION_DOWNGRADE:'Ya hay una versión más reciente instalada.'
}
function report(s,id,v){
 if(s!==state.session||s.cancelled)return
 if(id==='retry'||id==='offline'||id==='online'){s.message=v;s.until=clock()+4300}
 if(id==='fatal'){
   exit().then(()=>show('error','Android se detuvo','<p>'+safe(v)+'</p>'))
   return
 }
 if(id==='volatile'){s.noPersistence=true}
 if(id==='fps'){
  s.perf=v
  if(s.meter&&!s.saving&&state.mode==='vm'){
   by('readout').hidden=false
   txt('readout',num(v.commit,0)+' Android  ·  '+num(v.paint,0)+' pantalla  ·  FPS')
  }
  return
 }
 if(id==='disk'){s.waiting=v.waiting;if(!v.errors&&state.dialog==='blocked')shut()}
 if(id==='blocked'){
  show('blocked','Faltan datos del sistema','<p>'+safe(v)+'</p><p>Tu sesión sigue abierta. Comprobá la conexión antes de volver a intentar.</p><div class="group"><button id="diskRetry" class="yes">Reintentar</button><button id="diskExit">Salir</button></div>')
  on('diskRetry',()=>{shut();s.m.sys.retry()})
  on('diskExit',()=>confirmAction('¿Salir de Aura?','Faltan datos del sistema. Si salís ahora, podés perder cambios que aún no se guardaron.','Salir',exit))
 }
 if(id==='transfer'){s.transfer=v}
 if(id==='message'){
  if(v==='installing'){s.installing=true;s.transferred=true}
  if(v==='installed'){s.installing=false;toast('APK instalada. Abrí Apps en el escritorio para usarla.',6000)}
  if(v.startsWith('install-failed')||v.startsWith('transfer-failed')){
   s.installing=false
   const key=v.split(' ')[1]
   const label=errors[key]||'Android no pudo instalar este paquete.'
   show('apkerror','No se instaló la APK','<p>'+safe(label)+'</p>'+(key?'<code>'+safe(key)+'</code>':'')+'<div class="group"><button id="apkAck" class="yes">Listo</button></div>')
   on('apkAck',shut)
  }
  by('addApp').disabled=!!s.installing
 }
 by('netStatus').hidden=state.mode!=='vm'||!(s.waiting||s.installing||s.storing)
 update()
}
async function destroy(s){
 if(!s||s.cancelled)return
 s.cancelled=true;clearInterval(pulseTimer)
 s.net.controller.abort()
 await player.close();await s.m?.close()
 s.lib.stop()
 await s.net.close()
 s.release?.()
 if(state.session===s)state.session=null
}
async function exit(){
 if(closing)return
 closing=true
 try{
  shut();by('cancel').disabled=true;by('go').disabled=true
  await destroy(state.session)
  toast('');mode('start')
  await scan()
 }finally{by('cancel').disabled=false;by('go').disabled=false;closing=false}
}
function soundUnlock(){
 if(!options().sound)return
 player.enable().then(refreshAudio).catch(()=>{refreshAudio()})
}
async function start(){
 if(state.session||closing)return
 if(!crypto.subtle||!globalThis.WebAssembly||!globalThis.Worker||!globalThis.DecompressionStream){
  throw Error('Usá el archivo en un navegador actualizado desde tu dispositivo, HTTPS o localhost.')
 }
 if(typeof WebAssembly.Suspending!=='function'||typeof WebAssembly.promising!=='function'){
  show('support','Falta WebAssembly JSPI','<p>Aura necesita un navegador con WebAssembly JSPI. Abrí el archivo en Chrome o Edge de escritorio actualizado.</p>')
  return
 }
 const opts=options()
 const slot=opts.persist?await getSlot(cfg):null
 if(slot&&!slot.usable){state.slot=slot;return discard(true)}
 if(slot)Object.assign(opts,{cpus:slot.cpus,hz:slot.hz,height:slot.height,mb:slot.mb,direct:slot.direct,gpu:slot.gpu,slot})
 const s=state.session={began:clock(),slot,pending:true,action:slot?'restore':'boot',meter:opts.meter}
 const reportHere=(id,v)=>report(s,id,v)
 const net=s.net=new Media(cfg,reportHere)
 const lib=s.lib=new Library(net,cfg,reportHere)
 net.lanes(opts.lanes)
 const full=opts.precache&&!cfg.inline
 const need=new Set(cfg.groups.flatMap(g=>(g.kind==='memory'&&s.slot&&!full||g.kind==='extra'&&!full)?[]:g.files))
 s.target=Array.from(need).reduce((t,index)=>t+cfg.files[index].size,0)
 s.local=cfg.inline||(full?state.cache>=cfg.total:state.warm>=cfg.startup)
 shut();toast('');by('cancel').hidden=false;by('showBlocks').hidden=false;by('cancel').disabled=false
 by('fill').style.width='0%';by('addApp').disabled=false
 mode('load');update()
 soundUnlock()
 pulseTimer=setInterval(update,160)
 try{
  if(opts.persist){s.release=await lockDisk();if(s.cancelled){s.release();return}}
  await net.open(storage)
  const files=await lib.open(full)
  if(s.cancelled)return
  s.pending=true
  if(full){
   s.only=true
   await lib.cacheEntire()
   s.only=false
   if(net.cacheWarning||!storage.enabled)s.noPersistence=true
  }

  if(s.cancelled)return
  s.launching=true;update()
  canvas.classList.toggle('pixel',opts.pixel)
  const m=s.m=new Machine(lib,canvas,reportHere)
  await m.open(files,opts)
  s.pending=false
  if(s.cancelled)return
  if(!s.slot&&m.vertical&&Math.abs(m.display.turn)!==1){
   s.turning=true;update()
   for(let i=0;i<125&&!s.cancelled&&m.vertical&&Math.abs(m.display.turn)!==1;i++)await delay(80)
   s.turning=false
   if(s.cancelled)return
  }
  s.readyAt=clock()-s.began
  player.bind(m);refreshAudio()
  if(s.cfgSoundLost)await player.mute()
  by('fill').style.width='100%';by('meter').setAttribute('aria-valuenow','100');txt('detail',mb(s.net.count().ready)+'   ·   100%\nAndroid listo.')
  await delay(90);if(s.cancelled)return
  shut();mode('vm');canvas.focus({preventScroll:true})
  by('suspend').disabled=!m.persist
  if(!m.persist)toast('Sesión temporal. Las aplicaciones y las notas se borran al salir.',6800)
  else if(!cfg.inline&&(net.cacheWarning||!storage.enabled))toast('No se pudieron guardar todos los bloques del sistema.',6400)
  if(cfg.debug)console.log('ready-ms',Math.round(s.readyAt),net.count())
 }catch(ex){
  if(s.cancelled)return
  await exit()
  show('startup','No se pudo iniciar Aura','<p>'+safe(ex?.message||String(ex))+'</p><p>Los bloques que ya se guardaron se pueden reutilizar.</p><div class="group"><button id="look">Ajustes</button><button id="retry" class="yes">Reintentar</button></div>')
  on('look',prefs);on('retry',start)
  if(s.slot&&state.slot)by('retry').onclick=()=>discard(true)
  if(s.slot&&state.slot)txt('retry','Arranque normal')
 }
}
function live(){
 const s=state.session
 if(!s?.m)return
 show('live','Esta sesión',
 '<div class="duo"><span>FPS de Android<b id="entered">—</b></span><span>FPS en pantalla<b id="presented">—</b></span></div>'+
 '<div class="pair"><span>Refresco del navegador</span><b id="hz"></b></div>'+
 '<div class="pair"><span>Dispositivo</span><b>Android 5.1.1 · ARM64</b></div>'+
 '<div class="pair"><span>Pantalla virtual</span><b>'+canvas.width+' × '+canvas.height+' · '+Math.round(1e9/(s.m.display.ns||16666667))+' Hz</b></div>'+
 '<div class="pair"><span>Control táctil</span><b>'+(s.m.multi?'Hasta 5 dedos':'Un punto')+'</b></div>'+
 '<div class="pair"><span>Núcleos activos</span><b>'+s.m.cpus+'</b></div>'+
 '<div class="pair"><span>Gráficos 3D</span><b id="currentGl">'+(s.m.gpu?(s.m.graphics?'WebGL en uso':'WebGL disponible'):'Modo básico')+'</b></div>'+
 '<div class="pair"><span>Aplicaciones y datos</span><b>'+(s.m.persist?'Disco local':'Temporal')+'</b></div>'+
 '<div class="pair"><span>Arranque</span><b>'+num(s.readyAt/1000)+' s</b></div>'+
 '<p class="boxhelp" style="margin-top:10px">Se cuentan los cuadros que envía Android y los que dibuja el navegador. Si la imagen está quieta es normal que marquen cero.</p>'+
 '<h3>Datos del sistema</h3>'+
 '<div class="pair"><span>Datos verificados</span><b id="allbytes"></b></div>'+
 '<div class="pair"><span>'+ (cfg.inline?'Archivo':'Caché') +'</span><b id="locals"></b></div>'+
 '<div class="pair"><span>Descarga en esta sesión</span><b id="traffic"></b></div>'+
 (cfg.inline?'':'<div class="pair"><span>Conexiones</span><b id="online"></b></div>')+
 '<div class="group"><button id="hud">'+(s.meter?'Ocultar FPS':'Mostrar FPS')+'</button>'+
 (cfg.inline?'':'<button id="getAll">Guardar sin conexión</button>')+'<button class="yes" id="more">Ver bloques</button></div>')
 on('hud',()=>{s.meter=!s.meter;put('meter',s.meter?'1':'0');by('readout').hidden=!s.meter;shut()})
 on('more',blocks)
 if(by('getAll'))on('getAll',async()=>{
  if(s.storing)return
  s.storing=true;report(s,'status')
  try{await s.lib.cacheEntire();if(s.cancelled)return
   toast(s.net.cacheWarning?'No hubo espacio para guardar todos los bloques.':'El sistema completo quedó guardado en este navegador.')
  }catch(e){if(!s.cancelled)throw e}
  finally{s.storing=false;report(s,'status')}
 })
 update()
}
function sleepMenu(){
 const s=state.session
 if(s?.installing||s?.storing||s?.m?.sys.waiting){toast('Esperá a que termine la operación en curso.');return}
 const gl=!!s.m.graphics
 show('sleep','Guardar en el dispositivo',
  '<p>Guardá las apps y sus datos o suspendé el sistema para volver a la pantalla actual. La pausa guarda una copia comprimida de la memoria en este navegador.</p>'+
  (gl?'<p class="boxhelp">Cerrá la app 3D con Atrás para poder suspender. Podés guardar tus datos con la app abierta.</p>':'')+
  '<div class="group"><button id="syncNow"'+(gl?' class="yes"':'')+'>Guardar y seguir</button>'+(gl?'':'<button class="yes" id="pauseNow">Suspender y salir</button>')+'</div>')
 on('syncNow',async()=>{shut();await saveDisk()})
 if(gl)return
 on('pauseNow',async()=>{
  if(s.saving)return
  s.saving=true
  show('write','Suspendiendo Aura','<p>Guardando la memoria en el disco local. Mantené la pestaña abierta.</p>')
  by('close').hidden=true
  try{
   const meta=await s.m.suspend()
   if(cfg.debug)console.log('Local sleep',JSON.stringify(meta))
   await exit()
  }catch(e){
   s.saving=false;shut()
   show('writeError','La sesión sigue activa','<p>No se pudo suspender el sistema. Podés guardar los datos en el disco y apagarlo.</p><p>'+safe(e.message)+'</p>')
  }
 })
}
function stopPanel(){
 const s=state.session
 if(s?.installing){toast('Esperá a que termine la instalación.');return}
 confirmAction('¿Apagar Android?',s?.m?.persist?'Se guardarán los datos en este navegador y se cerrarán las apps abiertas.':'Esta sesión es temporal. Perderás los cambios si apagás Android.','Apagar',exit)
}
async function saveDisk(){
 const s=state.session
 if(!s||s.cancelled||s.saving)return
 if(s.installing||s.m.installing||s.m.sys.waiting){toast('Esperá a que termine la operación en curso.');return}
 s.saving=true;by('suspend').disabled=true
 try{toast('Guardando en el disco local…',0)
  const ok=await s.m.sync()
  toast(ok?'Datos guardados en este navegador.':'No se confirmó el guardado. Mantené Aura abierta.')
 }finally{s.saving=false;by('suspend').disabled=false}
}
async function importApk(file){
 const s=state.session
 if(!s?.m||s.installing||s.m.installing||s.saving||s.cancelled||state.mode!=='vm'||!file)return
 show('preflight','Revisando el APK','<p>Comprobando la versión de Android y la arquitectura en este dispositivo…</p>')
 const box=by('contents').firstChild
 let info
 try{info=await inspectApk(file)}catch(e){info={reason:e.message}}
 if(!panel.open||state.dialog!=='preflight'||box!==by('contents').firstChild||state.session!==s||s.cancelled)return
 const detail='<p class="apkFile"><strong>'+safe(file.name)+'</strong> · '+mb(file.size)+'</p>'+
  (info.pkg?'<p class="boxhelp">'+safe(info.pkg)+'</p>':'')+
  (info.architecture?'<div class="pair"><span>Arquitectura</span><b>'+safe(info.architecture)+'</b></div>':'')+
  (info.min?'<div class="pair"><span>Android mínimo</span><b>API '+info.min+'</b></div>':'')+
  (info.gles?'<div class="pair"><span>Gráficos</span><b>OpenGL ES '+(info.gles>>>16)+'.'+(info.gles&65535)+'</b></div>':'')
 const blocked=!!info.reason
 const fast=file.size>=8*1024*1024
 const optimize='<label class="optimize">Preparación de la app<select id="optimizer">'+choice([[0,'Optimizar ejecución'],[3,'Instalación rápida']],fast?3:0)+'</select></label><p class="boxhelp" id="optText"></p>'
 show('install',blocked?'APK incompatible':'Instalar aplicación',detail+(blocked?'':optimize)+
  '<p class="apkNotice">'+(blocked?safe(info.reason):(info.gles>=196608?'La app pide OpenGL ES 3 o posterior. Aura ofrece compatibilidad parcial con ES 2.0. ':'')+'Android verificará la firma. Usá solo APK de confianza. El archivo se queda en tu dispositivo.')+'</p>'+
  '<div class="group"><button id="nevermind">'+(blocked?'Cerrar':'Cancelar')+'</button>'+
  (blocked?'<button id="chooseApk" class="yes">Elegir otro APK</button>':'<button id="install" class="yes">Instalar APK</button>')+'</div>')
 on('nevermind',shut)
 if(blocked){on('chooseApk',()=>{shut();by('addApp').click()});return}
 const explain=()=>txt('optText',by('optimizer').value==='3'?'Se instala antes. Algunas funciones pueden ir más lentas.':'Tarda más en instalarse para que Android pueda preparar el código de la app.')
 by('optimizer').onchange=explain;explain()
 on('install',async()=>{
  const filter=Number(by('optimizer').value)
  shut();s.installAt=clock();s.transfer=0;s.transferred=false;s.installing=true;by('addApp').disabled=true;report(s,'status')
  try{await s.m.install(file,filter)}catch(err){s.installing=false;by('addApp').disabled=false;report(s,'status');throw err}
 })
}
async function full(){
 if(document.fullscreenElement)await document.exitFullscreen()
 else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen()
 else if(document.documentElement.webkitRequestFullscreen)document.documentElement.webkitRequestFullscreen()
 else toast('Usá la opción de pantalla completa del navegador.')
}
const storage=await new Store(cash).open()
on('go',start);on('help',help);on('settings',prefs);on('specs',prefs)
on('showBlocks',blocks);on('cancel',exit);on('suspend',sleepMenu);on('stop',stopPanel)
on('state',live)
on('close',dismiss)
on('addApp',()=>{by('pick').value='';by('pick').click()})
by('pick').onchange=()=>importApk(by('pick').files[0]).catch(handle)
on('sound',async()=>{
 if(player.enabled)await player.mute()
 else await player.enable()
 put('sound',player.enabled?'1':'0');refreshAudio()
})
for(const [i,id] of ['backB','homeB','appsB'].entries()){
 on(id,()=>{state.session?.m?.key(i);canvas.focus({preventScroll:true})})
}
for(const b of all('[data-pic]'))b.onclick=()=>setSky(b.dataset.pic)
for(const b of all('.full'))b.onclick=()=>full().catch(handle)
document.addEventListener('fullscreenchange',()=>{
 for(const b of all('.full')){
  b.querySelector('use').setAttribute('href',document.fullscreenElement?'#contract':'#size')
  b.title=document.fullscreenElement?'Salir de pantalla completa':'Pantalla completa';b.setAttribute('aria-label',b.title)
 }
})
panel.addEventListener('cancel',e=>{e.preventDefault();dismiss()})
panel.addEventListener('close',()=>{
 if(panel.open)return
 state.dialog=''
 if(state.mode==='vm')canvas.focus({preventScroll:true})
})
panel.addEventListener('click',e=>{
 if(e.target===panel){
  const r=panel.getBoundingClientRect()
  if(e.clientX<r.left||e.clientY<r.top||e.clientX>r.right||e.clientY>r.bottom)dismiss()
 }
})
window.addEventListener('dragover',e=>{if(state.mode==='vm')e.preventDefault()})
window.addEventListener('drop',e=>{
 if(state.mode!=='vm')return
 e.preventDefault()
 if(e.dataTransfer?.files.length&&!panel.open)importApk(e.dataTransfer.files[0]).catch(handle)
})
window.addEventListener('online',()=>{
 if(state.dialog==='blocked')shut()
 state.session?.m?.sys.retry()
})
document.addEventListener('visibilitychange',()=>{
 if(document.hidden&&state.session?.m?.persist)state.session.m.sync().catch(()=>{})
 if(!document.hidden&&state.mode==='vm'&&state.session?.m?.online){
  state.session.m.arm()
  if(player.enabled)player.ctx?.resume().catch(()=>{})
 }
})
window.addEventListener('beforeunload',e=>{
 if(state.mode==='vm'&&state.session&&!state.session.cancelled||state.session?.saving){
  e.preventDefault();e.returnValue=true
 }
})
setSky(pref('pic',0))
await scan()
by('go').disabled=false
if(cfg.debug)window.lab={state,storage,player,cfg}
