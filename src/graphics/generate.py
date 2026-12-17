"""Generate matching guest opcodes and the list of allowed WebGL operations.
No guest-provided method name or path is used to dispatch a call."""
import re,sys,json,subprocess
from pathlib import Path
inc=Path(sys.argv[1]);out=Path('work/graphics');out.mkdir(parents=True,exist_ok=True)
def specs(file,rx):
 for line in (inc/file).read_text().splitlines():
  m=re.fullmatch(rx,line)
  if not m:continue
  ret,k,params=m.groups()
  args=[] if params=='void' else params.split(',')
  names=[re.search(r'(\w+)$',a).group(1) for a in args]
  yield k,ret.strip(),params,args,names
gl=list(specs('GLES2/gl2.h',r'GL_APICALL (.*?)GL_APIENTRY gl(\w+)\s*\((.*)\);'))
assert len(gl)==142,len(gl)
ops=['NULL','INIT','PRESENT','ARRAY']+[k for k,*_ in gl]
(out/'opcodes.h').write_text('enum { '+','.join('A_'+k for k in ops)+' };\n')
(out/'ops.ts').write_text('export const names='+json.dumps(ops)+' as const\n')
custom={
 'GetString':'return identity(c,name);',
 'GetError':'if(c->error){unsigned e=c->error;c->error=0;return e;}CMD(A_GetError);return response(c);',
 'ShaderSource':'source_shader(c,shader,count,string,length);',
 'ShaderBinary':'remember(c,GL_INVALID_ENUM);',
 'ReleaseShaderCompiler':'return;',
 'GetShaderPrecisionFormat':'get_precision(c,shadertype,precisiontype,range,precision);',
 'GetAttachedShaders':'attached(c,program,maxCount,count,shaders);',
 'VertexAttribPointer':'array_pointer(c,index,size,type,normalized,stride,pointer);',
 'GetVertexAttribPointerv':'if(index<16&&pointer)*pointer=(void*)c->attrib[index].pointer;else remember(c,GL_INVALID_VALUE);',
 'DrawElements':'draw(c,1,mode,0,count,type,indices);',
 'DrawArrays':'draw(c,0,mode,first,count,0,NULL);',
 'BufferData':'make_buffer(c,target,size,data,usage);',
 'BufferSubData':'if(data&&size>0&&offset>=0)SEND(A_BufferSubData,size,data,target,offset,size);',
 'ReadPixels':'size_t n=texture_bytes(c,width,height,format,type,c->pack);if(n>GL_LIMIT||!pixels){remember(c,GL_INVALID_VALUE);return;}CMD(A_ReadPixels,x,y,width,height,format,type,n);vector_result(c,pixels,n);',
 'PixelStorei':'if(param==1||param==2||param==4||param==8){if(pname==GL_UNPACK_ALIGNMENT)c->unpack=param;if(pname==GL_PACK_ALIGNMENT)c->pack=param;}CMD(A_PixelStorei,pname,param);',
 'BindBuffer':'if(target==GL_ARRAY_BUFFER)c->array=buffer;if(target==GL_ELEMENT_ARRAY_BUFFER)c->element=buffer;CMD(A_BindBuffer,target,buffer);',
 'EnableVertexAttribArray':'if(index<16)c->attrib[index].enabled=1;CMD(A_EnableVertexAttribArray,index);',
 'DisableVertexAttribArray':'if(index<16)c->attrib[index].enabled=0;CMD(A_DisableVertexAttribArray,index);',
}
def args_list(args,names):
 return ','.join('word('+v+')' if 'GLfloat' in a else v for a,v in zip(args,names))
def body(k,ret,args,names):
 if k in custom:return custom[k]
 cmd='A_'+k
 if k.startswith(('GenBuffers','GenTextures','GenFramebuffers','GenRenderbuffers')):
  return f'if(n<0||n>65536||!{names[1]})return;for(int j=0;j<n;j++){{unsigned id=++c->object;{names[1]}[j]=id;CMD({cmd},id);}}'
 if k.startswith('Delete') and k.endswith('s'):
  return f'if(n<0||n>65536||!{names[1]})return;for(int j=0;j<n;j++)CMD({cmd},{names[1]}[j]);'
 if k in ('CreateShader','CreateProgram'):
  return f'unsigned id=++c->object;CMD({cmd},id'+(',type' if names else '')+');return id;'
 if k in ('GetActiveAttrib','GetActiveUniform'):
  return f'CMD({cmd},program,index);text_result(c,name,bufSize,length,size,type);'
 if k in ('GetShaderSource','GetShaderInfoLog','GetProgramInfoLog'):
  return f'CMD({cmd},{names[0]});text_result(c,{names[-1]},bufSize,length,NULL,NULL);'
 if k in ('BindAttribLocation','GetAttribLocation','GetUniformLocation'):
  return f'SEND({cmd},name?strlen(name):0,name,'+','.join(names[:-1])+');'+('return response(c);' if k.startswith('Get') else '')
 if k.startswith('Get') and k.endswith('v'):
  return f'CMD({cmd},'+','.join(names[:-1])+f');vector_result(c,{names[-1]},1024);'
 if k.startswith('Tex') and k.endswith('Image2D'):
  return 'size_t n=pixels?texture_bytes(c,width,height,format,type,c->unpack):0;if(n==SIZE_MAX)return;SEND('+cmd+',n,pixels,'+','.join(names[:-1])+');'
 if k.startswith('CompressedTex'):
  return 'if(imageSize>=0&&data)SEND('+cmd+',imageSize,data,'+','.join(names[:-1])+');'
 if k.startswith('Uniform') and k.endswith('v'):
  n=int(re.search(r'\d',k).group())
  if 'Matrix' in k:n*=n
  return 'if(count>=0&&value)SEND('+cmd+',((size_t)count)*'+str(n*4)+',value,'+','.join(names[:-1])+');'
 if k.startswith('VertexAttrib') and k.endswith('v'):
  n=int(re.search(r'\d',k).group())
  return f'if(v)SEND({cmd},{n*4},v,index);'
 if k.startswith('TexParameter') and k.endswith('v'):
  return 'if(params)CMD('+cmd[:-1]+',target,pname,'+('word(*params)' if k.endswith('fv') else '*params')+');'
 if '*' in ''.join(args):raise RuntimeError((k,args))
 return 'CMD('+cmd+(','+args_list(args,names) if names else '')+');'+('return response(c);' if ret!='void' else 'submit(c);' if k in ('Flush','Finish') else '')
wrappers=[]
for k,ret,params,args,names in gl:
 code=body(k,ret,args,names)
 decl=f'{ret} gl{k}({params})'
 call=f'impl({",".join(names)})'
 default='return 0;' if ret!='void' else 'return;'
 wrappers.append(decl+'{\n    Session*c=currentSession();\n    if(!c){__typeof__(&gl'+k+') impl=REAL(gl'+k+');if(impl)return '+call+';'+default+'}\n    '+code+'\n}')
# Forward all core EGL functions without custom handling to stock AOSP.
exported=set(subprocess.check_output(['nm','-D','work/orig/tree/lib64/egl/libGLES_android.so']).decode().split())
for k,ret,params,args,names in specs('EGL/egl.h',r'EGLAPI (.*?)EGLAPIENTRY egl(\w+)\s*\((.*)\);'):
 if k in ('MakeCurrent','GetProcAddress','ChooseConfig','GetConfigAttrib','CreateContext','QueryContext','DestroyContext','SwapBuffers') or 'egl'+k not in exported:continue
 wrappers.append(f'{ret} egl{k}({params})'+'{return REAL(egl'+k+')('+','.join(names)+');}')
(out/'entries.inc').write_text('\n'.join(wrappers)+'\n')
