// Only machine settings and size are read on launch. RAM never leaves OPFS.
export async function getSlot(cfg){
 try{
  const dir=await (await navigator.storage.getDirectory()).getDirectoryHandle('aura64-sleep')
  const file=await (await dir.getFileHandle('header.json')).getFile()
  if(!file.size||file.size>1536)return null
  const d=JSON.parse(await file.text())
  if(d.version!==1||!Number.isSafeInteger(d.bytes)||d.bytes<=0||d.bytes>3800000000||!Number.isSafeInteger(d.time)||d.time<1||
    ![1,2,4].includes(d.cpus)||![720,900,1080].includes(d.height)||![1088,1536,2048].includes(d.mb)||![60,90,120,144,240,300].includes(d.hz))return null
  if((await (await dir.getFileHandle('session.gz')).getFile()).size!==d.bytes)return null
  return {direct:d.direct!==false,gpu:d.gpu!==false,time:d.time,bytes:d.bytes,cpus:d.cpus,mb:d.mb,hz:d.hz,height:d.height,image:d.image,usable:d.image===cfg.image&&(d.cpus===1||crossOriginIsolated)}
 }catch{return null}
}
export async function forgetSlot(){
 const dir=await (await navigator.storage.getDirectory()).getDirectoryHandle('aura64-sleep')
 await dir.removeEntry('header.json').catch(()=>{})
 await dir.removeEntry('session.gz').catch(()=>{})
}
export async function lockDisk(){
 if(!navigator.locks)return ()=>{}
 let release
 const held=new Promise(done=>{release=done})
 return new Promise((ok,no)=>{
  navigator.locks.request('aura64-disco-v1',{ifAvailable:true},lock=>{
   if(!lock){no(Error('Aura ya está usando el disco local en otra pestaña. Cerrá esa sesión o elegí el modo temporal.'));return}
   ok(release);return held
  }).catch(no)
 })
}
