// Local APK preflight. Read the directory and one small manifest only.
// This does not establish trust. Android's Package Manager checks the signatures.
const MiB=1024*1024, utf8=new TextDecoder(), utf16=new TextDecoder('utf-16le')
const check=(ok,message='No se pudo leer el directorio del APK.')=>{if(!ok)throw Error(message)}
const slice=async(file,pos,n)=>{
 check(Number.isSafeInteger(pos)&&pos>=0&&n>=0&&pos+n<=file.size)
 return new DataView(await file.slice(pos,pos+n).arrayBuffer())
}
function view(v){
 return {u16:p=>v.getUint16(p,true),u32:p=>v.getUint32(p,true)}
}
export async function catalogue(file){
 check(file.size>=22&&file.size<=384*MiB,'Elegí un APK de hasta 384 MiB.')
 const base=Math.max(0,file.size-65557)
 const end=await slice(file,base,file.size-base)
 const a=view(end)
 let at=end.byteLength-22
 for(;at>=0;at--){
  if(a.u32(at)===0x06054b50&&at+22+a.u16(at+20)===end.byteLength)break
 }
 check(at>=0,'El archivo está incompleto o no es un paquete de Android.')
 const n=a.u16(at+10),count=a.u32(at+12),start=a.u32(at+16)
 check(n>0&&n<65535&&count<=16*MiB&&a.u16(at+4)===0&&a.u16(at+6)===0&&a.u16(at+8)===n&&start+count<=base+at,'El paquete está dividido o usa un formato incompatible.')
 const v=await slice(file,start,count),{u16,u32}=view(v)
 const files=[]
 for(let j=0,k=0;j<n;j++){
  check(k+46<=count&&u32(k)===0x02014b50)
  const len=u16(k+28),next=k+46+len+u16(k+30)+u16(k+32)
  check(next<=count)
  const name=utf8.decode(new Uint8Array(v.buffer,k+46,len))
  files.push({name,method:u16(k+10),packed:u32(k+20),length:u32(k+24),off:u32(k+42),encrypted:u16(k+8)&1})
  k=next
 }
 return files
}
async function content(file,entry){
 check(!entry.encrypted&&entry.length<=2*MiB&&entry.packed<=2*MiB)
 const {off,length,packed}=entry
 const h=view(await slice(file,off,30))
 check(h.u32(0)===0x04034b50)
 const start=off+30+h.u16(26)+h.u16(28)
 check(start+packed<=file.size)
 const blob=file.slice(start,start+packed)
 if(entry.method===0&&packed===length)return new Uint8Array(await blob.arrayBuffer())
 check(entry.method===8)
 const reader=blob.stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader()
 const result=new Uint8Array(length)
 let pos=0
 try{
  while(true){
   const {done,value}=await reader.read()
   if(done)break
   check(pos+value.byteLength<=length)
   result.set(value,pos);pos+=value.byteLength
  }
 }finally{reader.cancel().catch(()=>{})}
 check(pos===length)
 return result
}
// ResXMLTree nodes from Android's ResourceTypes.h. Bound all offsets, attribute
// counts and string lengths. Resource references need Android for resolution.
export function inspectManifest(bytes){
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),{u16,u32}=view(v)
 check(u16(0)===3)
 const result={},end=u32(4)
 check(end<=bytes.length)
 let string=()=>'',iterations=0
 for(let p=u16(2);p+8<=end;){
  const type=u16(p),header=u16(p+2),size=u32(p+4),base=p+header,limit=p+size
  check(++iterations<50000&&size>=header&&header>=8&&limit<=end)
  if(type===1){
   const n=u32(p+8),utf=u32(p+16)&256,strings=p+u32(p+20)
   check(n<100000&&base+4*n<=limit&&strings<=limit)
   string=i=>{
    if(i>=n)return ''
    let k=strings+u32(base+4*i)
    const len=()=>{
     if(utf){let x=bytes[k++];return x&128?(x&127)*256+bytes[k++]:x}
     const x=u16(k);k+=2
     if(x&0x8000){const y=u16(k);k+=2;return (x&32767)*65536+y}
     return x
    }
    let count=len()*2
    if(utf)count=len()
    if(k+count>limit||count>1024)return ''
    return (utf?utf8:utf16).decode(bytes.subarray(k,k+count))
   }
  }else if(type===0x102&&base+20<=limit){
   const tag=string(u32(base+4))
   if(tag==='application')break
   const start=base+u16(base+8),stride=u16(base+10),n=u16(base+12)
   check(n<=256&&stride>=20&&start+n*stride<=limit)
   for(let j=0;j<n;j++){
    const k=start+j*stride,key=string(u32(k+4)),kind=bytes[k+15],raw=u32(k+16)
    if(tag==='manifest'&&key==='package'&&kind===3)result.pkg=string(raw).slice(0,150)
    if(tag==='manifest'&&key==='split'&&kind===3)result.split=string(raw).slice(0,80)
    if(kind===16||kind===17){
     if(tag==='uses-sdk'&&key==='minSdkVersion')result.min=raw
     if(tag==='uses-feature'&&key==='glEsVersion')result.gles=raw
    }
   }
  }
  p=limit
 }
 return result
}
export async function inspectApk(file){
 const files=await catalogue(file)
 const manifest=files.find(e=>e.name==='AndroidManifest.xml')
 check(manifest,files.some(x=>/\.apk$/i.test(x.name))?'Este archivo contiene otros APK. Elegí la versión universal en un solo archivo .apk.':'Falta el manifiesto de Android.')
 check(file.name.toLowerCase().endsWith('.apk'),'Elegí un archivo .apk individual.')
 const native=new Set()
 for(const e of files){
  const m=/^lib\/([a-zA-Z0-9_+-]{1,44})\/[^/]+\.so$/.exec(e.name)
  if(m)native.add(m[1])
 }
 const hasSig=files.some(e=>/^META-INF\/[^/]+\.(RSA|DSA|EC)$/i.test(e.name))&&files.some(e=>/^META-INF\/[^/]+\.SF$/i.test(e.name))
 let info={}
 try{info=inspectManifest(await content(file,manifest))}catch{}
 let reason=''
 if(info.split)reason='Es parte de un paquete dividido. Elegí el APK universal con todos sus componentes.'
 else if(info.min>22)reason='La app necesita Android API '+info.min+' o posterior. Esta edición usa Android 5.1.1, API 22.'
 else if(native.size&&!native.has('arm64-v8a'))reason='Este APK trae código para '+[...native].slice(0,4).join(', ')+'. Buscá la variante arm64-v8a.'
 else if(!hasSig)reason='Falta la firma v1 que necesita Android 5.1. Buscá la edición original compatible.'
 return {...info,reason,hasSig,architecture:native.size?native.has('arm64-v8a')?'ARM64 · arm64-v8a':[...native].slice(0,2).join(' / '):'Sin bibliotecas nativas'}
}
