// Decoder for Aura's shared Android 5 display, receiving only exported layers.
export class Display {
 constructor(canvas,notify){
  this.canvas=canvas;this.surfaces=new Map();this.layers=[];this.notify=notify
  this.ctx=canvas.getContext('2d',{alpha:false,desynchronized:true})
  this.seq=0;this.commits=0;this.paint=0;this.rafs=0;this.since=performance.now()
  this.turn=0;this.records=0;canvas.dataset.turn='0'
 }
 removeFast(){
  if(this.fast){
   this.fast.base.remove();this.fast.top.remove()
   this.fast=null
  }
 }
 presentLayers(w,h,layers,direct){
  // A dedicated browser compositor plane is used only when a GL window
  // completely covers the Android display with no crop, scale or rotation.
  const bottom=layers[0],m=bottom?.data
  if(this.noFast||!direct||this.turn||!bottom?.host||m[2]!==w||m[3]!==h||m[6]||m[8]!==255||
     m[9]||m[10]||m[11]!==w*256||m[12]!==h*256||m[13]||m[14]||m[15]!==w||m[16]!==h){
    this.removeFast();return false
  }
  let a=this.fast
  if(a&&(a.host!==bottom.host||a.base.width!==w||a.base.height!==h)){this.removeFast();a=null}
  if(!a){
   if(!bottom.bitmap)return false
   const plane=()=>{
    const node=document.createElement('canvas');node.width=w;node.height=h
    node.className='plane'+(this.canvas.classList.contains('pixel')?' pixel':'')
    node.setAttribute('aria-hidden','true')
    return node
   }
   const base=plane(),top=plane(),present=base.getContext('bitmaprenderer',{alpha:false})
   if(!present){this.noFast=true;return false}
   const ctx=top.getContext('2d',{alpha:true,desynchronized:true})
   this.canvas.parentNode.append(base,top)
   a=this.fast={base,top,present,ctx,host:bottom.host,overlays:''}
  }
  if(bottom.bitmap){
   a.present.transferFromImageBitmap(bottom.bitmap)
   bottom.bitmap=null
  }
  return true
 }
 close(){
  this.removeFast()
  for(const frame of this.surfaces.values())frame.close()
  this.surfaces.clear();this.layers=[]
 }
 stats(){
  const now=performance.now(),dt=(now-this.since)/1000;this.rafs++
  if(dt<1)return
  this.notify('fps',{commit:this.commits/dt,paint:this.paint/dt,hz:this.rafs/dt,period:this.ns})
  this.since=now;this.rafs=0;this.commits=0;this.paint=0
 }
 draw({no:seq,w,h,layers,direct,period}){
  const n=layers.length
  if(this.seq&&seq>this.seq)this.commits+=(seq-this.seq)/2
  this.seq=seq;this.paint++;this.records++;this.ns=period
  const main=this.canvas;let ctx=this.ctx
  if(main.width!==w)main.width=w
  if(main.height!==h)main.height=h
  ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=1
  // Android rotates tablet layers before presenting them. Undo that rotation
  // for the viewer, including when an app forces a different aspect ratio.
  if(n&&direct){
   let area=0,orient=this.turn||0
   for(let i=0;i<n;i++){
    const head=layers[i].data,j=0,t=head[j+6],box=(head[j+15]-head[j+13])*(head[j+16]-head[j+14])
    if(box>area&&box>=w*h*.45){
     area=box;orient=t===4?-1:t===7?1:t===3?2:0
    }
   }
   if(this.turn!==orient){
    this.turn=orient;main.dataset.turn=String(orient)
   }
  }
  const fast=this.presentLayers(w,h,layers,direct)
  if(fast){
   this.layers[0]={host:layers[0].host}
   ctx=this.fast.ctx
   const key=layers.slice(1).map(l=>l.data.join(',')).join('/')
   if(this.fast.overlays===key&&layers.slice(1).every(l=>l.same))return
   this.fast.overlays=key
   ctx.clearRect(0,0,w,h)
  }
  if(!n){ctx.fillStyle='#000';ctx.fillRect(0,0,w,h);return}
  for(let i=fast?1:0;i<n;i++){
   const [base,len,width,height,pitch,format,tr,blend,opacity,s0,s1,s2,s3,x,y,r,b]=layers[i].data
   const bytes=format===4?2:format===3?3:4
   if(base<1||width<1||width>pitch||height<1||pitch>4096||height>4096||len!==pitch*height*bytes||(!layers[i].same&&!layers[i].host&&layers[i].bin?.byteLength!==len)||format<1||format>5||r<=x||b<=y)continue
   const {bin:src,host,bitmap,same}=layers[i]
   const dw=r-x,dh=b-y,sw=(s2-s0)/256,sh=(s3-s1)/256
   const opaque=blend===256||format===2||format===4||format===3
   const full=!x&&!y&&r===w&&b===h&&!s0&&!s1&&sw===w&&sh===h&&!tr&&opacity===255&&width===w&&height===h
   let cached=this.layers[i]
   if(host&&bitmap){
    this.surfaces.get(host)?.close()
    if(this.surfaces.size>6){
     const id=this.surfaces.keys().next().value
     this.surfaces.get(id)?.close();this.surfaces.delete(id)
    }
    this.surfaces.set(host,bitmap)
   }
   if(host||same){
    if(host)cached=this.layers[i]={host}
    const tex=host?this.surfaces.get(host):cached?.host?this.surfaces.get(cached.host):cached?.cv
    if(!tex)continue
    if(!i&&!full){ctx.fillStyle='#000';ctx.fillRect(0,0,w,h)}
    if(sw<=0||sh<=0||!opacity)continue
    if(full&&tex.width===w&&tex.height===h){ctx.drawImage(tex,0,0);continue}
    ctx.save();ctx.globalAlpha=Math.min(255,opacity)/255
    ctx.translate(x+dw/2,y+dh/2)
    if(tr&4)ctx.rotate(Math.PI/2)
    ctx.scale(tr&1?-1:1,tr&2?-1:1)
    const u=tr&4?dh:dw,v=tr&4?dw:dh
    ctx.drawImage(tex,s0/256,s1/256,sw,sh,-u/2,-v/2,u,v)
    ctx.restore();continue
   }
   if(!i&&full&&format<=2&&pitch===width){
    // This transfer buffer returns to the VM only after Canvas has consumed it.
    if(format===2){
     const z=new Uint32Array(src.buffer,src.byteOffset,len/4)
     for(let j=0;j<z.length;j++)z[j]|=0xff000000
    }
    ctx.putImageData(new ImageData(new Uint8ClampedArray(src.buffer,src.byteOffset,len),width,height),0,0)
    continue
   }
   let layer=this.layers[i]
   if(!layer||layer.p!==pitch||layer.h!==height){
    layer=this.layers[i]={p:pitch,h:height,pixels:new ImageData(pitch,height)}
   }
   const p=layer.pixels.data
   if(format<=2){
    p.set(src)
   }else if(format===4){
    const words=new Uint16Array(src.buffer,src.byteOffset,len/2)
    for(let j=0,k=0;j<words.length;j++,k+=4){
     const t=words[j];p[k]=(t>>>11)*255/31;p[k+1]=((t>>>5)&63)*255/63;p[k+2]=(t&31)*255/31;p[k+3]=255
    }
   }else if(format===5){
    for(let j=0;j<len;j+=4){p[j]=src[j+2];p[j+1]=src[j+1];p[j+2]=src[j];p[j+3]=src[j+3]}
   }else {
    for(let j=0,k=0;j<len;j+=3,k+=4){p[k]=src[j];p[k+1]=src[j+1];p[k+2]=src[j+2];p[k+3]=255}
   }
   if((opaque||i===0&&full)&&bytes===4){
    const words=layer.words??=new Uint32Array(p.buffer,p.byteOffset,p.length>>>2)
    for(let j=0;j<words.length;j++)words[j]|=0xff000000
   }else if(!opaque&&blend===261){
    for(let j=0;j<p.length;j+=4){const a=p[j+3];if(a&&a<255){p[j]=p[j]*255/a;p[j+1]=p[j+1]*255/a;p[j+2]=p[j+2]*255/a}}
   }
   if(i===0&&full){ctx.putImageData(layer.pixels,0,0);continue}
   if(!i){ctx.fillStyle='#000';ctx.fillRect(0,0,w,h)}
   if(sw<0.001||sh<0.001||!opacity)continue
   if(!layer.cv){
    layer.cv=document.createElement('canvas')
    layer.cv.width=pitch;layer.cv.height=height;layer.ctx=layer.cv.getContext('2d')
   }
   layer.ctx.putImageData(layer.pixels,0,0)
   ctx.save();ctx.globalAlpha=Math.min(255,opacity)/255
   ctx.translate(x+dw/2,y+dh/2)
   if(tr&4)ctx.rotate(Math.PI/2)
   ctx.scale(tr&1?-1:1,tr&2?-1:1)
   const u=tr&4?dh:dw,v=tr&4?dw:dh
   ctx.drawImage(layer.cv,s0/256,s1/256,sw,sh,-u/2,-v/2,u,v)
   ctx.restore()
  }
  this.layers.length=n
 }
}
