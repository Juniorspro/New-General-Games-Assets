// Only the internal read-only distro URL uses the range adapter. No guest
// input or other URL is ever forwarded to the page's content-addressed store.
(()=>{
 const native=globalThis.fetch.bind(globalThis), pending=new Map()
 let disk,seq=0
 addEventListener('message',ev=>{
  if(ev.data?.key!=='aura-system-readonly')return
  ev.stopImmediatePropagation()
  if(disk)return
  disk=ev.data
  disk.port.onmessage=e=>{
    const req=pending.get(e.data.id)
    pending.delete(e.data.id)
    if(!req)return
    if(e.data.error){req.reject(Error(e.data.error));return}
    const bin=e.data.bytes
    req.resolve(new Response(bin,{status:206,headers:{
     'Content-Length':String(bin.byteLength),'ETag':'"'+disk.hash+'"','Accept-Ranges':'bytes',
     'Content-Range':'bytes '+req.start+'-'+(req.start+bin.byteLength-1)+'/'+disk.size
    }}))
  }
 },true)
 globalThis.fetch=(input,init={})=>{
  if(!disk||String(input)!==disk.url)return native(input,init)
  const range=new Headers(init.headers).get('range')||'',m=/^bytes=(\d+)-(\d*)$/.exec(range)
  if(!m||Number(m[1])>=disk.size)return Promise.resolve(new Response(null,{status:416}))
  const start=Number(m[1]),end=Math.min(disk.size,Number(m[2]||disk.size-1)+1)
  return new Promise((resolve,reject)=>{
   const id=++seq;pending.set(id,{start,resolve,reject});disk.port.postMessage({id,start,end})
  })
 }
})();
