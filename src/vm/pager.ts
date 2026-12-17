// A read-only page table backed only by approved decompressed EROFS chunks.
// Loading an app can demand an extra group. The VM awaits its pages instead
// of receiving short reads or corrupt data when the connection drops.
export class Pager {
 trace?:Uint32Array
 identity:string
 size:number
 readOnly=true
 blockSize=512
 index:Uint32Array
 groups:Map<number,Uint8Array>=new Map()
 waiting:Map<number,any>=new Map()
 lengths:number[]
 constructor(opts){
  this.identity=opts.identity
  this.index=new Uint32Array(opts.index)
  this.size=this.index.length*4096
  if(opts.profile)this.trace=new Uint32Array(this.index.length)
  this.lengths=opts.lengths
  for(const id of this.index)if(id&&(!this.lengths[id>>>16]||((id&65535)+1)*4096>this.lengths[id>>>16]))throw Error('bad disk table')
  for(const [i,data] of opts.groups||[])this.receive(i,data)
 }
 receive(i,data:Uint8Array){
  if(i<1||!(data instanceof Uint8Array)||this.lengths[i]!==data.length)throw Error('bad bank')
  this.groups.set(i,data)
  this.waiting.get(i)?.resolve()
  this.waiting.delete(i)
 }
 request(i:number){
  let w=this.waiting.get(i)
  if(!w){
   w={}
   w.promise=new Promise(ok=>{w.resolve=ok})
   this.waiting.set(i,w)
   self.postMessage({kind:'need',value:i})
  }
  return w.promise
 }
 read(off:number,views:Uint8Array[]){
  for(let j=0;j<views.length;j++){
   const d=views[j]
   for(let k=0;k<d.length;){
    const u=off&4095,n=Math.min(d.length-k,4096-u)
    if(this.trace&&!this.trace[off>>>12])this.trace[off>>>12]=Math.max(1,Math.round(performance.now()))
    const page=this.index[off>>>12]
    if(!page)d.fill(0,k,k+n)
    else{
     const id=page>>>16,bank=this.groups.get(id)
     if(!bank){
      const next=[d.subarray(k),...views.slice(j+1)]
      return this.request(id).then(()=>this.read(off,next))
     }
     const pos=(page&65535)*4096+u
     d.set(bank.subarray(pos,pos+n),k)
    }
    k+=n;off+=n
   }
  }
 }
 snapshotState(){return {name:'Aura',identity:'base '+this.identity,gen:0}}
 snapshotSeal(){return {state:this.snapshotState(),done:Promise.resolve()}}
 write(){throw new Error('RO')}
}
