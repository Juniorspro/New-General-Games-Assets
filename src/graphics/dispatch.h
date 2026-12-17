// SPDX-License-Identifier: MIT
#pragma once
static const GLubyte *identity(Session*c,GLenum name){
    switch(name){
    case GL_VENDOR:return (const GLubyte*)"Aura";
    case GL_RENDERER:return (const GLubyte*)"Aura WebGL Bridge";
    case GL_VERSION:return (const GLubyte*)"OpenGL ES 2.0 Aura";
    case GL_SHADING_LANGUAGE_VERSION:return (const GLubyte*)"OpenGL ES GLSL ES 1.00";
    case GL_EXTENSIONS:return (const GLubyte*)"";
    default:remember(c,GL_INVALID_ENUM);return NULL;
    }
}
static void vector_result(Session*c,void*p,size_t maximum){
    if(!submit(c)||!p)return;
    size_t n=c->exchange->bytes;
    if(n>maximum)n=maximum;
    if(n)memcpy(p,c->data,n);
}
static void text_result(Session*c,GLchar*dst,GLsizei cap,GLsizei*len,GLint *size,GLenum*type){
    int offset=size||type?8:0;
    if(len)*len=0;
    if(!submit(c)||c->exchange->bytes<(unsigned)offset)return;
    if(size)memcpy(size,c->data,4);
    if(type)memcpy(type,c->data+4,4);
    int n=(int)c->exchange->bytes-offset;
    if(cap<1||!dst)return;
    if(n>=cap)n=cap-1;
    if(n)memcpy(dst,c->data+offset,n);
    dst[n]=0;if(len)*len=n;
}
static int component(GLenum type){
    if(type==GL_BYTE||type==GL_UNSIGNED_BYTE)return 1;
    if(type==GL_SHORT||type==GL_UNSIGNED_SHORT)return 2;
    if(type==GL_FLOAT||type==GL_UNSIGNED_INT||type==GL_INT||type==GL_FIXED)return 4;
    return 0;
}
static size_t texture_bytes(Session*c,int w,int h,GLenum fmt,GLenum type,int align){
    if(w<0||h<0||w>16384||h>16384){remember(c,GL_INVALID_VALUE);return SIZE_MAX;}
    if(!w||!h)return 0;
    int n=fmt==GL_ALPHA||fmt==GL_LUMINANCE?1:fmt==GL_LUMINANCE_ALPHA?2:fmt==GL_RGB?3:fmt==GL_RGBA?4:0;
    int b=type==GL_UNSIGNED_SHORT_5_6_5||type==GL_UNSIGNED_SHORT_4_4_4_4||type==GL_UNSIGNED_SHORT_5_5_5_1?2:n*component(type);
    if(!b){remember(c,GL_INVALID_ENUM);return SIZE_MAX;}
    size_t row=(size_t)w*b,step=(row+align-1)&~((size_t)align-1);
    return step*(h-1)+row;
}
static void source_shader(Session*c,GLuint shader,int count,const GLchar*const*s,const GLint*lengths){
    if(count<0||count>65536||!s){remember(c,GL_INVALID_VALUE);return;}
    size_t n=0;
    for(int j=0;j<count;j++){
        if(!s[j]){remember(c,GL_INVALID_VALUE);return;}
        n+=lengths&&lengths[j]>=0?(size_t)lengths[j]:strlen(s[j]);
        if(n>1024*1024){remember(c,GL_OUT_OF_MEMORY);return;}
    }
    Message*m=SEND(A_ShaderSource,n,NULL,shader);if(!m)return;
    unsigned char*dst=(unsigned char*)(m+1);
    for(int j=0;j<count;j++){
        size_t bytes=lengths&&lengths[j]>=0?(size_t)lengths[j]:strlen(s[j]);
        memcpy(dst,s[j],bytes);dst+=bytes;
    }
}
static void array_pointer(Session*c,GLuint index,GLint n,GLenum type,GLboolean normalized,GLsizei stride,const void*p){
    if(index>=16||n<1||n>4||stride<0||stride>2048){remember(c,GL_INVALID_VALUE);return;}
    int step=component(type)*n;if(!step){remember(c,GL_INVALID_ENUM);return;}
    ClientArray*a=c->attrib+index;
    a->size=n;a->type=type;a->norm=normalized;a->pointer=p;
    a->buffer=c->array;a->stride=stride;a->step=step;
    if(a->buffer)CMD(A_VertexAttribPointer,index,n,type,normalized,stride,(uintptr_t)p);
}
static void draw(Session*c,int indexed,GLenum mode,GLint first,GLsizei count,GLenum type,const void*indices){
    if(count<0||first<0||count>16777216||first>16777216){remember(c,GL_INVALID_VALUE);return;}
    if(!count)return;
    int step=component(type);
    int local=indexed&&!c->element;
    if(indexed&&(!step||(local&&!indices))){remember(c,GL_INVALID_OPERATION);return;}
    if(local&&(size_t)step*count>GL_LIMIT-sizeof(Message)){remember(c,GL_OUT_OF_MEMORY);return;}
    int n=indexed?0:first+count;
    for(int j=0;j<16;j++){
        ClientArray*a=&c->attrib[j];
        if(!a->enabled||a->buffer)continue;
        if(!a->pointer||!a->step||(!local&&indexed)){remember(c,GL_INVALID_OPERATION);return;}
        if(!n){
            uint32_t maximum=0;
            for(int i=0;i<count;i++){
                uint32_t k=0;memcpy(&k,(const unsigned char*)indices+(size_t)i*step,step);
                if(k>maximum)maximum=k;
            }
            if(maximum>16777216){remember(c,GL_OUT_OF_MEMORY);return;}
            n=maximum+1;
        }
        const int stride=a->stride?a->stride:a->step;
        size_t bytes=(size_t)(n-1)*stride+a->step;
        if(!SEND(A_ARRAY,bytes,a->pointer,j,a->size,a->type,a->norm,a->stride))return;
    }
    if(!indexed)CMD(A_DrawArrays,mode,first,count);
    else if(local)SEND(A_DrawElements,(size_t)count*step,indices,mode,count,type,0);
    else CMD(A_DrawElements,mode,count,type,(uintptr_t)indices);
}
static void make_buffer(Session*c,GLenum target,GLsizeiptr size,const void*data,GLenum usage){
    if(size<0||size>128*1024*1024){remember(c,GL_OUT_OF_MEMORY);return;}
    if(data&&size<(int)(GL_LIMIT-sizeof(Message))){SEND(A_BufferData,size,data,target,size,usage);return;}
    CMD(A_BufferData,target,size,usage);
    if(data)for(size_t off=0;off<(size_t)size;){
        size_t len=size-off;if(len>8*1024*1024)len=8*1024*1024;
        SEND(A_BufferSubData,len,(const unsigned char*)data+off,target,off,len);off+=len;
    }
}
static void attached(Session*c,GLuint program,GLsizei max,GLsizei*count,GLuint*list){
    CMD(A_GetAttachedShaders,program);
    int n=submit(c)?(int)c->exchange->bytes/4:0;
    if(n>max)n=max;
    if(count)*count=n;
    if(n>0&&list)memcpy(list,c->data,4*n);
}
static void get_precision(Session*c,GLenum a,GLenum b,GLint *range,GLint *prec){
    CMD(A_GetShaderPrecisionFormat,a,b);
    if(submit(c)&&c->exchange->bytes==12){
        if(range)memcpy(range,c->data,8);
        if(prec)memcpy(prec,c->data+8,4);
    }
}
