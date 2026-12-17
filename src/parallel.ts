import {encodePiece,decodePieceInto,pieceRanges} from '../vendor/unkernel/js/core/snapshot-pieces.ts'
import {lz4} from './codec.ts'
// In each dedicated worker the memory is shared; the assigned page ranges are disjoint.
const sha=async (bytes:Uint8Array)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('')
let data:any,ranges:any[]
self.onmessage=async({data:m})=>{
 try{
  if(m.init){
   data=m
   ranges=pieceRanges(m.mem.byteLength)
   self.postMessage({ready:true});return
  }
  const {directory:dir,mem,free,used,writing,hashes}=data
  const i=m.i
  const writer=await (await dir.getFileHandle('p'+i,{create:writing})).createSyncAccessHandle()
  try{
   if(writing){
    const packed=lz4(encodePiece(mem,free,ranges[i]))
    const digest=await sha(packed)
    writer.truncate(0)
    if(writer.write(packed,{at:0})!==packed.byteLength)throw Error('No queda suficiente espacio.')
    writer.flush()
    writer.close()
    self.postMessage({size:packed.byteLength,digest,i})
   }else{
    const bytes=writer.getSize()
    if(bytes<5||bytes>35*1048576)throw Error('Tamaño de página inválido.')
    const packed=new Uint8Array(bytes)
    if(writer.read(packed,{at:0})!==bytes)throw Error('Faltan datos al reanudar.')
    writer.close()
    if(hashes&&await sha(packed)!==hashes[i])throw Error('La copia local está dañada.')
    decodePieceInto(mem,lz4(packed,true),ranges[i],used)
    self.postMessage({size:bytes,i})
   }
  }finally{try{writer.close()}catch{}}
 }catch(e){self.postMessage({error:String(e.message||e)})}
}
