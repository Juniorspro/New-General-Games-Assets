// SPDX-License-Identifier: MIT
// GLES2 commands for isolated browser contexts. Buffers and shader text come
// from a bounded, private copy. There are no imported paths or JS expressions.
import {names} from '../../work/graphics/ops.ts'
const SIZE=16*1024*1024,HEAD=4096,MAX=65536
const blank=new Uint8Array(0),decoder=new TextDecoder(),encoder=new TextEncoder()
const bytes=(arr:ArrayBufferView)=>new Uint8Array(arr.buffer,arr.byteOffset,arr.byteLength)
const nums=(...v:number[])=>bytes(Int32Array.from(v))
const text=(s?:string)=>encoder.encode(s||'')
const pixels=(d:Uint8Array,type:number)=>type===5126?new Float32Array(d.buffer,d.byteOffset,d.byteLength>>>2):
 type===5121?d:new Uint16Array(d.buffer,d.byteOffset,d.byteLength>>>1)
function makeSurface(){
 const cv=new OffscreenCanvas(1,1)
 const gl=cv.getContext('webgl',{antialias:false,alpha:true,preserveDrawingBuffer:true,premultipliedAlpha:false,depth:true,stencil:true,powerPreference:'high-performance'})
 if(!gl)throw Error('Este dispositivo no tiene WebGL disponible.')
 return gl
}
export function canRender(){
 try{const gl=makeSurface();gl.getExtension('WEBGL_lose_context')?.loseContext();return true}catch{return false}
}
type GL=WebGLRenderingContext
class GLES{
 gl:GL
 objects=new Map<number,any>()
 ids=new WeakMap<object,number>()
 locations=new Map<number,WebGLUniformLocation>()
 lookup=new Map<string,number>()
 current=0
 serial=0
 buffer=null
 element=null
 target=null
 local=[]
 indices=null
 answer=blank
 frame=blank
 fault=0
 frames=0
 charge=0
 ticket=crypto.getRandomValues(new Uint32Array(8))
 bitmap?:ImageBitmap
 exposed=false
 constructor(private log:(x:string)=>void,private direct:boolean){
  this.ticket[0]=0x4155424d
 }
 take(){
  if(!this.bitmap&&!this.exposed)return null
  const img=this.bitmap
  this.bitmap=undefined;this.exposed=true
  return img
 }
 close(){
  this.bitmap?.close()
  this.gl?.getExtension('WEBGL_lose_context')?.loseContext()
  this.objects.clear();this.locations.clear();this.lookup.clear()
 }
 remember(id,object){
  if(!object)return
  if(id<1||id>0x7fffffff||this.objects.has(id)||this.objects.size>=MAX)throw Error('object')
  this.objects.set(id,object);this.ids.set(object,id)
 }
 result(type:string,value){
  const convert=x=>x&&typeof x==='object'?this.ids.get(x)||0:Number(x)
  const values=ArrayBuffer.isView(value)||Array.isArray(value)?Array.from(value as any,convert):[convert(value)]
  if(values.length>256)throw Error('query')
  this.answer=type.endsWith('fv')||type==='GetFloatv'?bytes(Float32Array.from(values)):type==='GetBooleanv'?Uint8Array.from(values,x=>x?1:0):nums(...values)
 }
 bind(w,h){
  if(w<=0||h<=0||w>4096||h>4096||w*h*4>SIZE)throw Error('canvas')
  const gl=this.gl??=makeSurface()
  gl.canvas.width=w;gl.canvas.height=h
  gl.getExtension('OES_element_index_uint')
  gl.viewport(0,0,w,h)
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,gl.NONE)
  this.bitmap?.close();this.bitmap=undefined;this.exposed=false
  this.frame=blank
  this.log('WebGL ES2 '+w+'x'+h)
  this.answer=nums(1)
 }
 execute(k:string,a:Int32Array,f:Float32Array,b:Uint8Array){
  const [x,y,z,w,t,u,v,r,q]=a
  const gl=this.gl
  const obj=(id:number)=>id?this.objects.get(id)??null:null
  const number=n=>{this.answer=nums(n)}
  const query=n=>this.result(k,n)
  if(k==='INIT')return this.bind(x,y)
  if(!gl||gl.isContextLost())throw Error('context')
  switch(k){
   case 'PRESENT':{
    if(x!==gl.drawingBufferWidth||y!==gl.drawingBufferHeight)throw Error('surface size')
    const fb=this.target
    if(fb)gl.bindFramebuffer(gl.FRAMEBUFFER,null)
    if(this.direct&&z&&'transferToImageBitmap' in gl.canvas){
     try{
      const next=(gl.canvas as OffscreenCanvas).transferToImageBitmap()
      this.bitmap?.close();this.bitmap=next
      this.ticket[7]=++this.frames
      this.answer=bytes(this.ticket)
      if(fb)gl.bindFramebuffer(gl.FRAMEBUFFER,fb)
      return
     }catch{this.direct=false}
    }
    if(this.frame.length!==x*y*4)this.frame=new Uint8Array(x*y*4)
    gl.readPixels(0,0,x,y,gl.RGBA,gl.UNSIGNED_BYTE,this.frame)
    if(fb)gl.bindFramebuffer(gl.FRAMEBUFFER,fb)
    this.frames++
    this.answer=this.frame;return
   }
   case 'ARRAY':{
    if(x<0||x>=16)throw Error('array')
    const buf=this.local[x]??=gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER,buf)
    gl.bufferData(gl.ARRAY_BUFFER,b,gl.STREAM_DRAW)
    gl.vertexAttribPointer(x,y,z,!!w,t,0)
    gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer)
    return
   }
   case 'GetString':return
   case 'GetError':{number(this.fault||gl.getError());this.fault=0;return}
   case 'GetIntegerv':case 'GetFloatv':case 'GetBooleanv':
    if(x===0x8dfa)return query(1)
    if(x===0x8df9||x===0x86a2)return query(0)
    if(x===0x8df8||x===0x86a3)return
    if(x===0x8b4d||x===0x8872||x===0x8869)return query(Math.min(x===0x8869?16:32,gl.getParameter(x)))
    return query(gl.getParameter(x))
   case 'CreateProgram':return this.remember(x,gl.createProgram())
   case 'CreateShader':return this.remember(x,gl.createShader(y))
   case 'GenTextures':return this.remember(x,gl.createTexture())
   case 'GenBuffers':return this.remember(x,gl.createBuffer())
   case 'GenFramebuffers':return this.remember(x,gl.createFramebuffer())
   case 'GenRenderbuffers':return this.remember(x,gl.createRenderbuffer())
   case 'DeleteTextures':gl.deleteTexture(obj(x));this.objects.delete(x);return
   case 'DeleteBuffers':gl.deleteBuffer(obj(x));this.objects.delete(x);return
   case 'DeleteRenderbuffers':gl.deleteRenderbuffer(obj(x));this.objects.delete(x);return
   case 'DeleteFramebuffers':if(obj(x)===this.target)this.target=null;gl.deleteFramebuffer(obj(x));this.objects.delete(x);return
   case 'DeleteShader':gl.deleteShader(obj(x));this.objects.delete(x);return
   case 'DeleteProgram':gl.deleteProgram(obj(x));this.objects.delete(x);return
   case 'BindTexture':return gl.bindTexture(x,obj(y))
   case 'BindFramebuffer':this.target=obj(y);return gl.bindFramebuffer(x,this.target)
   case 'BindRenderbuffer':return gl.bindRenderbuffer(x,obj(y))
   case 'BindBuffer':
    if(x===gl.ARRAY_BUFFER)this.buffer=obj(y)
    if(x===gl.ELEMENT_ARRAY_BUFFER)this.element=obj(y)
    return gl.bindBuffer(x,obj(y))
   case 'BufferData':
    if(y<0||y>128*1024*1024)throw Error('buffer size')
    if(b.length)gl.bufferData(x,b,z)
    else gl.bufferData(x,y,z)
    return
   case 'BufferSubData':return gl.bufferSubData(x,y,b)
   case 'VertexAttribPointer':return gl.vertexAttribPointer(x,y,z,!!w,t,u)
   case 'DrawArrays':return gl.drawArrays(x,y,z)
   case 'DrawElements':{
    if(b.length){
     const buf=this.indices??=gl.createBuffer()
     gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,buf)
     gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,b,gl.STREAM_DRAW)
    }
    gl.drawElements(x,y,z,w)
    if(b.length)gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,this.element)
    return
   }
   case 'TexImage2D':
    if(w<0||t<0||w>8192||t>8192||w*t>16777216)throw Error('texture size')
    return gl.texImage2D(x,y,z,w,t,u,v,r,b.length?pixels(b,r):null)
   case 'TexSubImage2D':return gl.texSubImage2D(x,y,z,w,t,u,v,r,pixels(b,r))
   case 'CompressedTexImage2D':case 'CompressedTexSubImage2D':this.fault=gl.INVALID_ENUM;return
   case 'CopyTexImage2D':return gl.copyTexImage2D(x,y,z,w,t,u,v,r)
   case 'CopyTexSubImage2D':return gl.copyTexSubImage2D(x,y,z,w,t,u,v,r)
   case 'FramebufferRenderbuffer':return gl.framebufferRenderbuffer(x,y,z,obj(w))
   case 'FramebufferTexture2D':return gl.framebufferTexture2D(x,y,z,obj(w),t)
   case 'CheckFramebufferStatus':return number(gl.checkFramebufferStatus(x))
   case 'ReadPixels':{
    if(v<0||v>SIZE)throw Error('read size')
    const raw=new Uint8Array(v)
    gl.readPixels(x,y,z,w,t,u,pixels(raw,u));this.answer=raw;return
   }
   case 'AttachShader':return gl.attachShader(obj(x),obj(y))
   case 'DetachShader':return gl.detachShader(obj(x),obj(y))
   case 'ShaderSource':{
    if(b.length>1024*1024)throw Error('shader length')
    return gl.shaderSource(obj(x),decoder.decode(b))
   }
   case 'CompileShader':return gl.compileShader(obj(x))
   case 'BindAttribLocation':return gl.bindAttribLocation(obj(x),y,decoder.decode(b))
   case 'LinkProgram':
    for(const [key,val] of this.lookup)if(key.startsWith(x+'/')){this.lookup.delete(key);this.locations.delete(val)}
    gl.linkProgram(obj(x));return
   case 'ValidateProgram':return gl.validateProgram(obj(x))
   case 'UseProgram':this.current=x;return gl.useProgram(obj(x))
   case 'GetAttachedShaders':return query(gl.getAttachedShaders(obj(x))||[])
   case 'GetAttribLocation':return number(gl.getAttribLocation(obj(x),decoder.decode(b)))
   case 'GetUniformLocation':{
    const name=decoder.decode(b),o=gl.getUniformLocation(obj(x),name)
    if(!o)return number(-1)
    const key=x+'/'+name
    if(!this.lookup.has(key)){
     if(this.locations.size>MAX)throw Error('uniforms')
     this.lookup.set(key,++this.serial);this.locations.set(this.serial,o)
    }
    return number(this.lookup.get(key))
   }
   case 'GetActiveUniform':case 'GetActiveAttrib':{
    const result=k==='GetActiveUniform'?gl.getActiveUniform(obj(x),y):gl.getActiveAttrib(obj(x),y)
    if(!result)return
    const label=text(result.name)
    const data=new Uint8Array(8+label.length)
    data.set(nums(result.size,result.type));data.set(label,8);this.answer=data;return
   }
   case 'GetShaderPrecisionFormat':{
    const p=gl.getShaderPrecisionFormat(x,y)
    if(p)this.answer=nums(p.rangeMin,p.rangeMax,p.precision)
    return
   }
   case 'GetProgramiv':
    if(y===0x8b84)return number((gl.getProgramInfoLog(obj(x))||'').length+1)
    if(y===0x8b87||y===0x8b8a)return number(512)
    return query(gl.getProgramParameter(obj(x),y))
   case 'GetShaderiv':
    if(y===0x8b84)return number((gl.getShaderInfoLog(obj(x))||'').length+1)
    if(y===0x8b88)return number((gl.getShaderSource(obj(x))||'').length+1)
    return query(gl.getShaderParameter(obj(x),y))
   case 'GetProgramInfoLog':this.answer=text(gl.getProgramInfoLog(obj(x)));return
   case 'GetShaderInfoLog':this.answer=text(gl.getShaderInfoLog(obj(x)));return
   case 'GetShaderSource':this.answer=text(gl.getShaderSource(obj(x)));return
   case 'GetBufferParameteriv':return query(gl.getBufferParameter(x,y))
   case 'GetFramebufferAttachmentParameteriv':return query(gl.getFramebufferAttachmentParameter(x,y,z))
   case 'GetRenderbufferParameteriv':return query(gl.getRenderbufferParameter(x,y))
   case 'GetTexParameteriv':case 'GetTexParameterfv':return query(gl.getTexParameter(x,y))
   case 'GetUniformfv':case 'GetUniformiv':return query(gl.getUniform(obj(x),this.locations.get(y)))
   case 'GetVertexAttribiv':case 'GetVertexAttribfv':return query(gl.getVertexAttrib(x,y))
   case 'IsBuffer':return number(+gl.isBuffer(obj(x)))
   case 'IsEnabled':return number(+gl.isEnabled(x))
   case 'IsFramebuffer':return number(+gl.isFramebuffer(obj(x)))
   case 'IsProgram':return number(+gl.isProgram(obj(x)))
   case 'IsRenderbuffer':return number(+gl.isRenderbuffer(obj(x)))
   case 'IsShader':return number(+gl.isShader(obj(x)))
   case 'IsTexture':return number(+gl.isTexture(obj(x)))
   case 'ActiveTexture':return gl.activeTexture(x)
   case 'Clear':return gl.clear(x)
   case 'ClearColor':return gl.clearColor(f[0],f[1],f[2],f[3])
   case 'ClearDepthf':return gl.clearDepth(f[0])
   case 'ClearStencil':return gl.clearStencil(x)
   case 'BlendColor':return gl.blendColor(f[0],f[1],f[2],f[3])
   case 'BlendEquation':return gl.blendEquation(x)
   case 'BlendEquationSeparate':return gl.blendEquationSeparate(x,y)
   case 'BlendFunc':return gl.blendFunc(x,y)
   case 'BlendFuncSeparate':return gl.blendFuncSeparate(x,y,z,w)
   case 'ColorMask':return gl.colorMask(!!x,!!y,!!z,!!w)
   case 'CullFace':return gl.cullFace(x)
   case 'DepthFunc':return gl.depthFunc(x)
   case 'DepthMask':return gl.depthMask(!!x)
   case 'DepthRangef':return gl.depthRange(f[0],f[1])
   case 'Disable':return gl.disable(x)
   case 'Enable':return gl.enable(x)
   case 'DisableVertexAttribArray':return gl.disableVertexAttribArray(x)
   case 'EnableVertexAttribArray':return gl.enableVertexAttribArray(x)
   case 'Finish':return gl.finish()
   case 'Flush':return gl.flush()
   case 'FrontFace':return gl.frontFace(x)
   case 'GenerateMipmap':return gl.generateMipmap(x)
   case 'Hint':return gl.hint(x,y)
   case 'LineWidth':return gl.lineWidth(f[0])
   case 'PixelStorei':if(x===gl.PACK_ALIGNMENT||x===gl.UNPACK_ALIGNMENT)gl.pixelStorei(x,y);return
   case 'PolygonOffset':return gl.polygonOffset(f[0],f[1])
   case 'RenderbufferStorage':
    if(z>4096||w>4096)throw Error('buffer dimensions')
    return gl.renderbufferStorage(x,y,z,w)
   case 'SampleCoverage':return gl.sampleCoverage(f[0],!!y)
   case 'Scissor':return gl.scissor(x,y,z,w)
   case 'StencilFunc':return gl.stencilFunc(x,y,z)
   case 'StencilFuncSeparate':return gl.stencilFuncSeparate(x,y,z,w)
   case 'StencilMask':return gl.stencilMask(x)
   case 'StencilMaskSeparate':return gl.stencilMaskSeparate(x,y)
   case 'StencilOp':return gl.stencilOp(x,y,z)
   case 'StencilOpSeparate':return gl.stencilOpSeparate(x,y,z,w)
   case 'TexParameterf':return gl.texParameterf(x,y,f[2])
   case 'TexParameteri':return gl.texParameteri(x,y,z)
   case 'Viewport':return gl.viewport(x,y,z,w)
  }
  // The opcodes below are generated solely from the pinned GLES2 header.
  const method=k[0].toLowerCase()+k.slice(1)
  if(k.startsWith('Uniform')){
   if(x<0)return
   const location=this.locations.get(x)
   if(!location){this.fault=gl.INVALID_OPERATION;return}
   // The word "Uniform" also has an f. Only the type suffix tells us
   // whether the payload is float or integer (including texture units).
   const Float=/fv?$/.test(k)
   if(k.endsWith('v')){
    const data=Float?new Float32Array(b.buffer,b.byteOffset,b.byteLength>>>2):new Int32Array(b.buffer,b.byteOffset,b.byteLength>>>2)
    if(k.startsWith('UniformMatrix'))gl[method](location,!!z,data)
    else gl[method](location,data)
   }else gl[method](location,...(Float?f:a).subarray(1,Number(k[7])+1))
  }else if(/^VertexAttrib[1234]f/.test(k)){
   if(k.endsWith('v'))gl[method](x,new Float32Array(b.buffer,b.byteOffset,b.length>>>2))
   else gl[method](x,...f.subarray(1,Number(k[12])+1))
  }else this.fault=gl.INVALID_OPERATION
 }
 batch(data:Uint8Array){
  this.answer=blank
  for(let p=0;p<data.length;){
   if(p+48>data.length)throw Error('header')
   const a=new Int32Array(data.buffer,data.byteOffset+p,12)
   const k=names[a[0]],n=a[1],end=p+48+n
   if(!k||n<0||end>data.length)throw Error('length')
   try{this.execute(k,a.subarray(2),new Float32Array(data.buffer,data.byteOffset+p+8,10),data.subarray(p+48,end))}
   catch(e){
    this.fault=0x502
    if(this.charge++<6)this.log(k+' '+String(e?.message||e).slice(0,120))
    if(k==='INIT'||k==='PRESENT')throw e
   }
   p=(end+3)&~3
  }
  return this.answer
 }
}
export class Renderer{
 entries=new Map<number,any>()
 chains=new Map<number,Promise<any>>()
 constructor(private vm:()=>any,private log:(s:string)=>void,private note:(v:any)=>void,private direct:boolean){}
 match(head,width,height){
  const a=new Uint32Array(head.buffer,head.byteOffset,8)
  if(a[0]!==0x4155424d)return
  for(const [slot,item] of this.entries){
   const renderer=item.renderer,t=renderer.ticket
   if(renderer.gl?.drawingBufferWidth===width&&renderer.gl?.drawingBufferHeight===height&&t.subarray(1,7).every((n,i)=>n===a[i+1]))return {slot,id:item.id,renderer}
  }
 }
 status(){this.note({contexts:this.entries.size})}
 async release(i:number){
  const item=this.entries.get(i)
  if(!item)return
  this.entries.delete(i);this.status()
  item.renderer.close()
  await item.file.close().catch(()=>{})
 }
 receive(op:string,i:number,id:number){
  if(!(i>=1&&i<=4&&Number.isSafeInteger(id)&&id>0))return
  const previous=this.chains.get(i)||Promise.resolve()
  const chain=previous.then(()=>this.step(op,i,id)).catch(e=>this.log('gpu '+String(e.message).slice(0,124)))
  this.chains.set(i,chain)
 }
 async step(op:string,i:number,id:number){
  let item=this.entries.get(i)
  if(op==='glend'){
   if(item?.id===id)await this.release(i)
   return
  }
  if(!item||item.id!==id){
   if(item)await this.release(i)
   const file=await this.vm().shm.openId(id)
   if(!file.writable||file.size!==SIZE+HEAD){await file.close();throw Error('graphics file')}
   item={file,id,renderer:new GLES(this.log,this.direct),serial:0}
   this.entries.set(i,item);this.status()
  }
  const file=item.file
  const header=file.readSync(0,16)
  const [magic,seq,used]=new Uint32Array(header.buffer,header.byteOffset,4)
  if(magic!==0x4c474141||!seq||seq===item.serial||used>SIZE||used<48)return
  item.serial=seq
  let answer=blank,status=0
  try{
   answer=item.renderer.batch(file.readSync(HEAD,used))
   if(answer.length>SIZE)throw Error('reply length')
   if(answer.length)await file.write(HEAD,answer)
  }catch(e){status=1;this.log('GPU '+String(e.message).slice(0,100))}
  await file.write(20,nums(answer.length,status))
  await file.write(16,nums(seq))
 }
}
