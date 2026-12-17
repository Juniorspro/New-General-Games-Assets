import fs from 'node:fs'
import {build} from 'esbuild'
import {gzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import './build-resume.mjs'
const read=p=>fs.readFileSync(p,'utf8')
const web='vendor/unkernel/js/web/',release='vendor/wasmdroid/'
const hash=b=>createHash('sha256').update(b).digest('hex')
const bridge={name:'inline-urls',setup(b){
 b.onLoad({filter:/\/js\/web\/(cpu|worker)\.ts$/},({path})=>{
  let src=read(path).replace(/new URL\("\.\/web-(cpu|worker)-entry\.ts", import.meta.url\)/g,(_,n)=>'globalThis.__'+n+'Url')
  if(path.endsWith('/worker.ts')){
   const next=src.replace('const url = blobUrl as','globalThis.__auraMount?.(w);const url = blobUrl as')
   if(next===src)throw Error('worker hook missing')
   src=next
  }
  return {contents:src,loader:'ts'}
 })
 b.onLoad({filter:/\/js\/core\/tailscale-load\.ts$/},()=>({contents:'export function loadTailscale(){throw new Error("Network disabled")}',loader:'ts'}))
 // Keep runtime permission requests under the normal Android permission flow.
 b.onLoad({filter:/\/src\/android-apk\.ts$/},({path})=>({contents:read(path).replaceAll('"-g", ',''),loader:'ts'}))
}}
const main=async src=>{
 const r=await build({entryPoints:[src],write:false,bundle:true,format:'esm',minify:true,legalComments:'inline',platform:'browser',target:['chrome139'],plugins:[bridge],define:{'import.meta.env.DEV':'false'},logOverride:{'duplicate-case':'silent'}})
 return r.outputFiles[0].text
}
const kernel=fs.readFileSync(release+'_android/unkernel.wasm')
if(hash(kernel)!=='0433c03a3d55a6357aaedfffe247c34807026c90a97af46254509e02863c02cc')throw Error('kernel mismatch')
const entries={
 cpu:await main(web+'web-cpu-entry.ts'),worker:read('src/disk-client.js')+'\n'+await main(web+'web-worker-entry.ts'),
 vm:await main('src/vm.ts'),virgl:read(release+'assets/virgl-788859d6fbb6b4af/virgl.mjs'),
 wasm:fs.readFileSync(release+'assets/virgl-788859d6fbb6b4af/virgl.wasm'),kernel,resume:read('work/resume.js'),
 notices:fs.readdirSync('legal').sort().map(f=>'=== '+f+' ===\n'+read('legal/'+f)).join('\n\n')
}
if(!entries.vm.includes('__auraMount'))throw Error('No bridge')
let out=[],meta={},end=0
for(const [k,x] of Object.entries(entries)){
 const b=gzipSync(x,{level:9})
 meta[k]=[end,b.length]
 end+=b.length;out.push(b)
}
const bytes=Buffer.concat(out)
fs.writeFileSync('work/launch.bin',bytes)
fs.writeFileSync('work/launch.json',JSON.stringify({parts:meta,bytes:bytes.length,hash:hash(bytes)}))
console.log('motor',end,'bytes',hash(bytes))
