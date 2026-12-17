import fs from 'node:fs'
import {build} from 'esbuild'
const inline={name:'aura-vm-entry',setup(b){
 b.onLoad({filter:/\/js\/web\/cpu\.ts$/},({path})=>{
  const s=fs.readFileSync(path,'utf8').replace('new URL("./web-cpu-entry.ts", import.meta.url)','globalThis.__cpuUrl')
  if(!s.includes('__cpuUrl'))throw Error('Unexpected CPU entry')
  return {contents:s,loader:'ts'}
 })
 b.onLoad({filter:/\/js\/web\/worker\.ts$/},()=>({contents:'export function spawnWebWorker(){throw Error("Nested VM")}',loader:'ts'}))
 b.onLoad({filter:/\/js\/core\/tailscale-load\.ts$/},()=>({contents:'export function loadTailscale(){throw Error("No network")}',loader:'ts'}))
}}
for(const [name,entry] of [['cpu','vendor/unkernel/js/web/web-cpu-entry.ts'],['engine','src/vm/core.ts']]){
 const r=await build({entryPoints:[entry],write:false,bundle:true,format:'esm',platform:'browser',minify:true,target:['chrome139'],legalComments:'inline',plugins:[inline],logOverride:{'duplicate-case':'silent'}})
 console.log(name,r.outputFiles[0].contents.length)
 fs.writeFileSync('work/web/'+name+'.js',r.outputFiles[0].text)
}
