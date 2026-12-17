// A suspended machine is only valid alongside the matching local writable disk.
// Write metadata after every piece was stored. No session data ever leaves this origin.
import {newSnapshotMemory} from '../vendor/unkernel/js/core/snapshot.ts'
import {encodeHead,decodeHead,pieceRanges,snapshotOf} from '../vendor/unkernel/js/core/snapshot-pieces.ts'
import {lz4} from './codec.ts'
const folder='aura-17-suspend-01'
const meta='session.json'
const root=()=>navigator.storage.getDirectory()
async function dir(create=false){return (await root()).getDirectoryHandle(folder,{create})}
export async function remove(){
 try{await (await root()).removeEntry(folder,{recursive:true})}catch(e){if(e.name!=='NotFoundError')throw e}
}
export async function peek(){
 try{const d=await dir();return JSON.parse(await (await(await d.getFileHandle(meta)).getFile()).text())}catch{return null}
}
async function put(d,k,v){
 const fh=await d.getFileHandle(k,{create:true}),wr=await fh.createWritable()
 try{await wr.write(v);await wr.close()}catch(err){await wr.abort().catch(()=>{});throw err}
}
import processor from '../work/parallel.txt'
async function parallel(directory,mem,free,used,writing,hashes,progress,signal=null){
 const count=pieceRanges(mem.byteLength).length
 const url=URL.createObjectURL(new Blob([processor],{type:'text/javascript'}))
 const workers=[]
 const num=Math.max(1,Math.min(4,(navigator.hardwareConcurrency||4)-1))
 let pos=0,done=0,total=0
 const results=new Array(count)
 let abort
 try{
  return await new Promise((resolve,reject)=>{
   abort=()=>reject(Error('Guardado cancelado.'))
   if(signal?.aborted)return abort()
   signal?.addEventListener('abort',abort)
   for(let n=0;n<num;n++){
    const worker=new Worker(url);workers.push(worker)
    worker.onmessage=({data})=>{
     if(data.error){reject(Error(data.error));return}
     if(!data.ready){
      results[data.i]=data.digest;total+=data.size
      progress(++done/count)
     }
     if(done===count){resolve({total,hashes:results});return}
     if(pos<count)worker.postMessage({i:pos++})
    }
    worker.onerror=ev=>reject(Error('No se pudo procesar la memoria. '+ev.message))
    worker.onmessageerror=()=>reject(Error('El navegador rechazó la memoria compartida.'))
    worker.postMessage({init:true,directory,mem,free,used,writing,hashes})
   }
  })
 }finally{
  workers.forEach(w=>w.terminate());URL.revokeObjectURL(url)
  signal?.removeEventListener('abort',abort)
 }
}
async function hash(bytes){
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('')
}
export async function save(vm,identity,progress=()=>{}){
 if(!crossOriginIsolated || !navigator.storage?.getDirectory)throw Error('Para suspender la sesión se necesita el modo de cuatro núcleos.')
 const started=performance.now()
 const estimate=await navigator.storage.estimate()
 if(estimate.quota-estimate.usage<520_000_000)throw Error('Necesitás 520 MB de espacio libre para guardar el estado de Android.')
 await remove()
 const d=await dir(true)
 let result=null
 let writeError=null
 const hold=async(snap,signal)=>{
  try{
   const ranges=pieceRanges(snap.memory.byteLength)
   const start=performance.now()
   const packed=lz4(encodeHead(snap,ranges.length))
   const headHash=await hash(packed)
   await put(d,'head',new Blob([packed]))
   const gpu=snap.gpu?.length||0
   const parts=await parallel(d,snap.memory,snap.freePages||null,null,true,null,v=>progress(v*.95+.04),signal)
   const total=parts.total+packed.byteLength
   if(signal.aborted)throw Error('Guardado cancelado.')
   result={format:3,headHash,hashes:parts.hashes,identity,created:Date.now(),cpus:snap.cpus||1,bytes:snap.memory.byteLength,count:ranges.length,gpu,size:total,ms:Math.round(performance.now()-started),encode:Math.round(performance.now()-start)}
   await put(d,meta,JSON.stringify(result));progress(1)
   return 'stop'
  }catch(e){writeError=e;return 'continue'}
 }
 try{
  await vm.snapshot({dropCaches:true,inPlace:true,commitTimeoutMs:120000,commit:()=>{},hold})
  if(writeError)throw writeError
  if(!result)throw Error('No se completó la suspensión.')
  return result
 }catch(e){await remove().catch(()=>{});throw e}
}
export async function restore(identity,progress=()=>{}){
 const m=await peek()
 if(!m||m.identity!==identity||![2,3].includes(m.format)||m.bytes>4096*1048576||m.cpus!==4)throw Error('La sesión corresponde a otra versión o configuración.')
 const d=await dir()
 const f=await(await d.getFileHandle('head')).getFile()
 if(f.size>330000000)throw Error('Encabezado demasiado grande.')
 const packed=new Uint8Array(await f.arrayBuffer())
 if(m.format===3&&(await hash(packed)!==m.headHash||!Array.isArray(m.hashes)||m.hashes.length!==m.count))throw Error('Los datos de la sesión están dañados.')
 const head=decodeHead(lz4(packed,true).slice())
 if(head.memoryBytes!==m.bytes||head.pieces!==m.count)throw Error('El encabezado no coincide con la sesión.')
 const ranges=pieceRanges(head.memoryBytes)
 if(ranges.length!==m.count)throw Error('La copia de la memoria está incompleta.')
 const memory=newSnapshotMemory(head.memoryBytes,true)
 const used=new Uint8Array(new SharedArrayBuffer(head.memoryBytes/65536))
 await parallel(d,memory,null,used,false,m.hashes,progress)
 return {...snapshotOf(head,memory),usedChunks:used}
}
