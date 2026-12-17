// LZ4 v1.10.0 · Yann Collet. BSD-2-Clause. The codec and its two buffers live here.
import bin from '../work/quick.wasm'
const codec=new WebAssembly.Instance(new WebAssembly.Module(bin)).exports as any
const base=Number(codec.__heap_base.value),mem=codec.memory
function room(end:number){
 if(end>mem.buffer.byteLength)mem.grow(Math.ceil((end-mem.buffer.byteLength)/65536))
 return new Uint8Array(mem.buffer)
}
export function lz4(input:Uint8Array,extract=false):Uint8Array{
 const n=input.byteLength
 if(n>340000000||extract&&n<5)throw Error('Tamaño de bloque inválido')
 const target=(base+n+15)&~7
 const cap=extract?new DataView(input.buffer,input.byteOffset).getUint32(0,true):n+Math.floor(n/255)+16
 if(cap>320000000)throw Error('Memoria suspendida fuera del límite')
 const bytes=room(target+cap+8)
 bytes.set(input,base)
 if(extract){
  const k=codec.LZ4_decompress_safe(base+4,target,n-4,cap)
  if(k!==cap)throw Error('El bloque guardado está incompleto.')
  return bytes.subarray(target,target+k)
 }
 const k=codec.LZ4_compress_fast(base,target,n,cap,1)
 if(k<=0)throw Error('Error de compresión')
 new DataView(mem.buffer).setUint32(target-4,n,true)
 return bytes.subarray(target-4,target+k)
}
