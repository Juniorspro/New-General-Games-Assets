import fs from 'node:fs'
import {build,transform} from 'esbuild'
import {createHash} from 'node:crypto'
import {gzipSync} from 'node:zlib'
const read=f=>fs.readFileSync(f,'utf8'),base64=f=>fs.readFileSync(f).toString('base64')
const sha=b=>createHash('sha256').update(b).digest('hex')
const [assets,out,rev,...override]=process.argv.slice(2)
const offline=process.env.INLINE==='1'
const preview=rev==='dev'
if(!preview&&!/^[0-9a-f]{40}$/.test(rev))throw Error('Expected immutable version')
const gh='https://raw.githubusercontent.com/Juniorspro/New-General-Games-Assets/'
const cdn='https://cdn.jsdelivr.net/gh/Juniorspro/New-General-Games-Assets@'
const raw=fs.readFileSync(assets+'/manifest.json'),m=JSON.parse(raw)
for(const f of m.files){
 if(!/^b[0-9]{3,5}\.bin$/.test(f.name))throw Error(f.name)
 const b=fs.readFileSync(assets+'/'+f.name)
 if(sha(b)!==f.hash||b.byteLength!==f.size)throw Error('Changed block '+f.name)
}
const cfg={...m,revision:rev,debug:preview,inline:offline,decoder:base64('work/web/unpack.wasm'),mirrors:offline?[]:(override.length?override:[gh+rev+'/a64/',cdn+rev+'/a64/',gh+'aura-lite/a64/'])}
if(preview&&!offline&&!override.length)throw Error('Provide a local asset base')
const js=await build({entryPoints:['src/portal/app.js'],bundle:true,write:false,platform:'browser',target:['chrome110','firefox115','safari17'],format:'esm',minify:true,legalComments:'none',define:{__CONFIG__:JSON.stringify(cfg)}})
const orig=read('src/portal/portal.css')
const css=(await transform(orig,{loader:'css',minify:true,target:'chrome110'})).code.replace('@@BAHIA@@','##COVER##').replace('@@FONT@@','##FONT##').replace('@@FIORDO@@','##FJORD##').replace('@@LUNA@@','##MOON##')
const base=read('src/portal/portal.html').replace('<!--PACK-->','').replace(/>\s+</g,'><')
const a=base.indexOf('>',base.indexOf('<body '))+1,b=base.indexOf('<noscript>')
if(a<1||b<a||css.includes('@@'))throw Error('Incomplete portal')
const payload=gzipSync(Buffer.from(JSON.stringify([css,base.slice(a,b),js.outputFiles[0].text])),{level:9}).toString('base64')
const media=f=>base64('src/portal/media/'+f)
const boot=read('src/portal/entry.js').replace('@CODE@',()=>payload).replace('@COVER@',()=>media('primary.webp')).replace('@FACE@',()=>media('small.woff2')).replace('@FJORD@',()=>media('fiordo-front.webp')).replace('@MOON@',()=>media('luna-front.webp'))
const page=(base.slice(0,a)+'<p id="init">Aura Lite 64 · Preparando el escritorio…</p>'+base.slice(b)).replace('/*CSS*/','body{background:#0b1021;color:#fff}#init{font:16px system-ui;margin:12vh 8vw}').replace('/*RUN*/',()=>boot).replace('type="module" async','type="module"')
if(page.includes('@@')||page.includes("'''")||page.includes('__CONFIG__'))throw Error('Template mismatch')
const prefix='<!doctype html><html lang="es-AR"><head><meta charset="utf-8"><!--\n'
const suffix='</body></html>\n'
const license=['Outfit-OFL','unkernel-MIT','XZ-Embedded'].map(name=>read('legal/'+name+'.txt')).join('\n').replaceAll('--','–')
const content=prefix+read('src/portal/serve.py')+"\nr'''\n"+license+"\n-->\n"+page
fs.writeFileSync(out,content)
if(offline){
 for(const [i,f] of m.files.entries())fs.appendFileSync(out,'<script type="application/octet-stream" id="local-'+i+'">'+base64(assets+'/'+f.name)+'</script>\n')
}
fs.appendFileSync(out,suffix+"<!--\n''' # -->\n")
console.log(out,fs.statSync(out).size,'bytes',sha(fs.readFileSync(out)))
