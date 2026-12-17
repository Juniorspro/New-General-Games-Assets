export class Player{
 constructor(){this.enabled=false;this.frames=0;this.peak=0}
 async enable(){
  if(!this.ctx){
   const AC=window.AudioContext||window.webkitAudioContext
   if(!AC)throw Error('Este navegador no admite audio web.')
   this.ctx=new AC({latencyHint:'interactive'})
   this.gain=this.ctx.createGain();this.gain.connect(this.ctx.destination)
  }
  if(this.ctx.state==='suspended')await this.ctx.resume()
  this.gain.gain.setValueAtTime(.77,this.ctx.currentTime)
  this.enabled=true;this.at=0;this.m?.post('audio',true)
 }
 async mute(){
  this.enabled=false;this.m?.post('audio',false)
  if(this.ctx){this.gain.gain.setValueAtTime(0,this.ctx.currentTime);await this.ctx.suspend().catch(()=>{})}
 }
 bind(machine){
  this.m=machine;this.at=0
  machine.audio=data=>this.read(data)
  machine.post('audio',this.enabled)
 }
 read(data){
  if(!this.enabled||!this.ctx||this.ctx.state!=='running'||!this.m||this.m.destroyed)return
  const pcm=new Int16Array(data.buffer,data.byteOffset,data.byteLength/2),len=pcm.length/2
  const ac=this.ctx,now=ac.currentTime
  const chunk=ac.createBuffer(2,len,48000)
  const left=chunk.getChannelData(0),right=chunk.getChannelData(1)
  let peak=0
  for(let i=0;i<len;i++){
   const src=i*2
   left[i]=pcm[src]/32768;right[i]=pcm[src+1]/32768
   peak=Math.max(peak,Math.abs(left[i]),Math.abs(right[i]))
  }
  if(this.at<now+.006||this.at>now+.28)this.at=now+.062
  if(peak!==0){
   const sound=ac.createBufferSource()
   sound.buffer=chunk;sound.connect(this.gain);sound.start(this.at)
   this.frames+=len;this.peak=Math.max(this.peak,peak)
  }
  this.at+=len/48000
 }
 async close(){this.m=null;await this.ctx?.close().catch(()=>{});this.ctx=null;this.enabled=false}
}
