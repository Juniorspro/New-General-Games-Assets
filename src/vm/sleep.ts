// The browser's private filesystem is the sole destination of sleep data.
// The disk's unique ID and generation are checked by unkernel before resume.
import {encodeSnapshot,decodeSnapshotStream} from '../../vendor/unkernel/js/core/snapshot.ts'
async function folder(){
 return (await navigator.storage.getDirectory()).getDirectoryHandle('aura64-sleep',{create:true})
}
export async function sleeping(){
 const d=await folder()
 return JSON.parse(await (await (await d.getFileHandle('header.json')).getFile()).text())
}
export async function readSleep(meta){
 const d=await folder()
 const f=await (await d.getFileHandle('session.gz')).getFile()
 if(!meta||meta.bytes!==f.size||meta.bytes<=0)throw Error('Datos de suspensión incompletos.')
 return decodeSnapshotStream(f.stream().pipeThrough(new DecompressionStream('gzip')))
}
export async function forget(){
 const d=await folder()
 await d.removeEntry('header.json').catch(()=>{})
 await d.removeEntry('session.gz').catch(()=>{})
}
export async function storeSleep(snapshot,signal,meta){
 const d=await folder()
 const b=encodeSnapshot(snapshot)
 if(signal.aborted)throw Error('Cancelado')
 const handle=await d.getFileHandle('session.gz',{create:true})
 const stream=await handle.createWritable()
 let off=0
 await new ReadableStream({
  pull(c){
   if(off>=b.byteLength){c.close();return}
   const end=Math.min(off+1048576,b.length)
   c.enqueue(b.subarray(off,end));off=end
  }
 }).pipeThrough(new CompressionStream('gzip')).pipeTo(stream,{signal})
 if(signal.aborted)throw Error('Cancelado')
 const file=await handle.getFile()
 const data={...meta,bytes:file.size,time:Date.now(),uncompressed:b.length}
 const m=await (await d.getFileHandle('header.json',{create:true})).createWritable()
 await m.write(JSON.stringify(data));await m.close()
 if(signal.aborted){await forget();throw Error('Cancelado')}
 return data
}
