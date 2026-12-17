// SPDX-License-Identifier: MIT
// Run after tools/graphics.sh. Exercise the same integer/float word views
// that the Android driver sends to the WebGL worker, without a GPU.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
const source=fs.readFileSync('src/graphics/webgl.ts','utf8')
const built=await build({stdin:{contents:source+'\nexport {GLES}',resolveDir:'src/graphics',loader:'ts'},bundle:true,format:'esm',platform:'node',write:false})
const {GLES}=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].contents).toString('base64'))
const api=new GLES(()=>{},true)
const handle={}
api.locations.set(4,handle)
let count=0
function run(name,words,payload,check){
 const glName=name[0].toLowerCase()+name.slice(1)
 const packet=Int32Array.from([4,...words]),float=new Float32Array(packet.buffer)
 let called=false
 api.gl={isContextLost:()=>false,[glName]:(loc,...args)=>{
  called=true
  assert.equal(loc,handle)
  check(args)
 }}
 api.execute(name,packet,float,payload?new Uint8Array(payload.buffer):new Uint8Array)
 assert.ok(called,name)
 count++
}
for(let n=1;n<=4;n++){
 for(const kind of ['i','f']){
  const C=kind==='f'?Float32Array:Int32Array
  const cells=C.from((kind==='f'?[0.5,-0.75,1.125,3]:[2,-6,125,0]).slice(0,n))
  run('Uniform'+n+kind,new Int32Array(cells.buffer),null,args=>assert.deepEqual(args,Array.from(cells)))
  run('Uniform'+n+kind+'v',[1],cells,args=>assert.deepEqual(args,[cells]))
 }
}
for(const n of [2,3,4]){
 const cells=Float32Array.from({length:n*n},(_,i)=>i*0.5)
 run('UniformMatrix'+n+'fv',[1,0],cells,args=>assert.deepEqual(args,[false,cells]))
}
console.log(count+' GLES 2.0 uniform mappings passed')
