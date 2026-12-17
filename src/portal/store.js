// OPFS for atomic, streamed writes. Use a per-origin database where OPFS is
// unavailable (including some browsers when the HTML is opened directly).
function idbRequest(req) {
 return new Promise((ok,no)=>{req.onsuccess=()=>ok(req.result);req.onerror=()=>no(req.error)})
}
export class Store {
 constructor(label){this.label=label}
 async open(){
  try{
   this.root=await navigator.storage.getDirectory()
   this.dir=await this.root.getDirectoryHandle(this.label,{create:true})
   await this.dir.getFileHandle('cache-version',{create:true})
  }catch{
   this.dir=null
   try{
    const q=indexedDB.open(this.label,1)
    q.onupgradeneeded=()=>q.result.createObjectStore('parts')
    this.db=await idbRequest(q)
    this.db.onversionchange=()=>this.db.close()
   }catch{}
  }
  return this
 }
 get enabled(){return !!(this.dir||this.db)}
 async get(key){
  if(this.dir)return (await this.dir.getFileHandle(key)).getFile()
  if(this.db)return idbRequest(this.db.transaction('parts').objectStore('parts').get(key))
 }
 async remove(key){
  if(this.dir)return this.dir.removeEntry(key)
  if(this.db)return idbRequest(this.db.transaction('parts','readwrite').objectStore('parts').delete(key))
 }
 async put(key,data){
  if(this.dir){
   const w=await(await this.dir.getFileHandle(key,{create:true})).createWritable()
   try{
    if(data instanceof ReadableStream)await data.pipeTo(w)
    else{await w.write(data);await w.close()}
   }catch(err){await w.abort().catch(()=>{});throw err}
  }else if(this.db){
   const blob=data instanceof ReadableStream?await new Response(data).blob():new Blob([data])
   const tx=this.db.transaction('parts','readwrite')
   await new Promise((resolve,reject)=>{
    tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(tx.error)
    tx.objectStore('parts').put(blob,key)
   })
  }else throw Error("El navegador no ofrece almacenamiento local.")
 }
 async list(){
  let keys=[]
  if(this.dir){for await(const name of this.dir.keys())keys.push(name)}
  else if(this.db)keys=await idbRequest(this.db.transaction('parts').objectStore('parts').getAllKeys())
  return keys
 }
 async clearCache(){
  const files=await this.list()
  for(const f of files)if(/^b\d+\.bin(\.part)?$/.test(f))await this.remove(f)
 }
}
