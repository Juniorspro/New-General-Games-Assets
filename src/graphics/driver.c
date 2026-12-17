// SPDX-License-Identifier: MIT
// API 22 EGL shim. AOSP libagl keeps ownership of Android windows and
// BufferQueue. GLES 1 and the system compositor use the stock software path.
// GLES 2 contexts execute validated GL commands in a private browser canvas.
#define _GNU_SOURCE
#include "../display/buffer.h"
#include "channel.h"
#include <EGL/egl.h>
#include <GLES2/gl2.h>
#include <sys/socket.h>
#include <sys/un.h>
#include <sys/system_properties.h>
#include <sys/time.h>
#include <time.h>
#include <dlfcn.h>
#include <sched.h>
#include <limits.h>
#include <fcntl.h>
#define LOG(...) __android_log_print(ANDROID_LOG_INFO,"AuraGL",__VA_ARGS__)
typedef struct {
    int enabled,size,type,norm,stride,step;
    GLuint buffer;
    const uint8_t*pointer;
} ClientArray;
typedef struct Session {
    EGLContext context;
    EGLSurface surface;
    struct backing target;
    int fd,w,h,broken,pack,unpack;
    unsigned serial,error,used,object,array,element;
    ClientArray attrib[16];
    Exchange *exchange;
    unsigned char *data;
    struct Session *next;
} Session;
static pthread_mutex_t registry=PTHREAD_MUTEX_INITIALIZER;
static pthread_key_t current;
static pthread_once_t initOnce=PTHREAD_ONCE_INIT;
static gralloc_module_t const *alloc;
static void *soft;
static Session *first;
static int hardware;
// Each backend is linked by its own absolute path. Never look up a GL symbol
// on RTLD_DEFAULT, which would route it back to libEGL/libGLESv2.
static void init(void){
    soft=dlopen("/system/lib64/egl/libGLES_soft.so",RTLD_NOW|RTLD_LOCAL);
    if(!soft){LOG("software backend unavailable %s",dlerror());return;}
    int noThread=pthread_key_create(&current,NULL);
    char s[PROP_VALUE_MAX]={0};
    __system_property_get("ro.boot.aura_gl",s);
    hardware=!noThread&&s[0]=='1';
}
static void *symbol(const char*name){
    pthread_once(&initOnce,init);return soft?dlsym(soft,name):NULL;
}
static Session *currentSession(void){
    pthread_once(&initOnce,init);return soft?pthread_getspecific(current):NULL;
}
static int active(void){
    pthread_once(&initOnce,init);
    // A process loaded by zygote inherits its libraries but receives a new UID.
    unsigned uid=getuid()%100000;
    return hardware&&uid>=10000&&uid<90000;
}
#define REAL(fn) ((__typeof__(&fn))symbol(#fn))
static const EGLint contextVersion=EGL_CONTEXT_CLIENT_VERSION;
static void remember(Session*c,unsigned err){if(!c->error)c->error=err;}
static int64_t now_ms(void){
    struct timespec t;clock_gettime(CLOCK_MONOTONIC,&t);
    return t.tv_sec*1000LL+t.tv_nsec/1000000;
}
static int request_memory(int socket){
    char data[CMSG_SPACE(sizeof(int))]={0};unsigned word=0;
    struct iovec io={&word,sizeof(word)};
    struct msghdr m={.msg_iov=&io,.msg_iovlen=1,.msg_control=data,.msg_controllen=sizeof data};
    int result=-1;
    if(recvmsg(socket,&m,MSG_CMSG_CLOEXEC)!=sizeof(word)||word!=GL_MAIL)return -1;
    struct cmsghdr *c=CMSG_FIRSTHDR(&m);
    if(!c||c->cmsg_level!=SOL_SOCKET||c->cmsg_type!=SCM_RIGHTS||c->cmsg_len!=CMSG_LEN(sizeof(int)))return -1;
    memcpy(&result,CMSG_DATA(c),sizeof(int));return result;
}
static Session *create_session(EGLContext context){
    int fd=socket(AF_UNIX,SOCK_SEQPACKET|SOCK_CLOEXEC,0);if(fd<0)return NULL;
    struct sockaddr_un local={.sun_family=AF_UNIX,.sun_path=AURA_GL_SOCKET};
    struct timeval t={.tv_sec=5};
    setsockopt(fd,SOL_SOCKET,SO_RCVTIMEO,&t,sizeof t);
    setsockopt(fd,SOL_SOCKET,SO_SNDTIMEO,&t,sizeof t);
    if(connect(fd,(struct sockaddr*)&local,sizeof local)<0)goto fail;
    int mem=request_memory(fd);if(mem<0)goto fail;
    Exchange*x=mmap(NULL,GL_BYTES,PROT_WRITE|PROT_READ,MAP_SHARED,mem,0);
    close(mem);if(x==MAP_FAILED)goto fail;
    Session*c=calloc(1,sizeof(*c));
    if(!c){munmap(x,GL_BYTES);goto fail;}
    c->exchange=x;c->data=(unsigned char*)x+GL_HEAD;c->fd=fd;c->context=context;
    c->pack=c->unpack=4;
    pthread_mutex_lock(&registry);
    c->next=first;first=c;
    pthread_mutex_unlock(&registry);
    return c;
fail:
    LOG("cannot open graphics channel %d",errno);
    close(fd);return NULL;
}
static Session* find_context(EGLContext context){
    if(!context)return NULL;
    pthread_mutex_lock(&registry);
    Session *c=first;
    while(c&&c->context!=context)c=c->next;
    pthread_mutex_unlock(&registry);return c;
}
static void release_session(EGLContext context){
    pthread_mutex_lock(&registry);
    Session **p=&first;
    while(*p&&(*p)->context!=context)p=&(*p)->next;
    Session *c=*p;if(c)*p=c->next;
    pthread_mutex_unlock(&registry);
    if(c){
        if(currentSession()==c)pthread_setspecific(current,NULL);
        munmap(c->exchange,GL_BYTES);close(c->fd);free(c);
    }
}
static int submit(Session*c){
    if(c->broken)return 0;
    if(!c->used)return 1;
    Exchange*x=c->exchange;
    unsigned seq=++c->serial;if(!seq)seq=++c->serial;
    x->signature=GL_MAIL;x->used=c->used;
    __atomic_store_n(&x->serial,seq,__ATOMIC_RELEASE);
    c->used=0;
    if(send(c->fd,"F",1,MSG_NOSIGNAL)!=1)goto lost;
    int64_t limit=now_ms()+13000;
    // Yield to the virtual kernel and the WebGL worker while a query or
    // swap completes. Most GLES calls are buffered without a round trip.
    for(unsigned k=0;__atomic_load_n(&x->reply,__ATOMIC_ACQUIRE)!=seq;k++){
        if((k&63)==0&&now_ms()>limit)goto lost;
        if(k<3)sched_yield();else usleep(260);
    }
    if(x->bytes>GL_LIMIT||x->status)goto lost;
    return 1;
lost:
    c->broken=1;remember(c,GL_OUT_OF_MEMORY);LOG("lost graphics channel %u",seq);return 0;
}
static Message *queue(Session*c,unsigned op,const unsigned *args,unsigned len,size_t bytes,const void *data){
    if(c->broken||bytes>GL_LIMIT-sizeof(Message)||len>10){remember(c,GL_OUT_OF_MEMORY);return NULL;}
    unsigned total=sizeof(Message)+((bytes+3u)&~3u);
    if(c->used+total>GL_LIMIT&&!submit(c))return NULL;
    Message*m=(Message*)(c->data+c->used);c->used+=total;
    memset(m,0,sizeof(*m));
    m->opcode=op;m->bytes=bytes;
    if(len)memcpy(m->words,args,len*4);
    if(bytes&&data)memcpy(m+1,data,bytes);
    return m;
}
static inline unsigned word(GLfloat v){unsigned a;memcpy(&a,&v,4);return a;}
static inline int response(Session*c){
    int val=0;
    if(submit(c)&&c->exchange->bytes>=4)memcpy(&val,c->data,4);
    return val;
}
#define SEND(OP,N,DATA,...) queue(c,OP,(unsigned[]){__VA_ARGS__},sizeof((unsigned[]){__VA_ARGS__})/4,(N),(DATA))
#define CMD(OP,...) SEND(OP,0,NULL,__VA_ARGS__)
#include "opcodes.h"
static void capture(struct backing*b){
    if(!alloc)hw_get_module(GRALLOC_HARDWARE_MODULE_ID,(hw_module_t const**)&alloc);
    if(alloc)alloc->perform(alloc,AURA_CAPTURE,b);
}
static int configure(Session*c,EGLDisplay dpy,EGLSurface draw){
    int w=c->target.w,h=c->target.h;
    if(!w||!h){
        REAL(eglQuerySurface)(dpy,draw,EGL_WIDTH,&w);
        REAL(eglQuerySurface)(dpy,draw,EGL_HEIGHT,&h);
    }
    if(w<1||h<1||w>4096||h>4096||(size_t)w*h*4>GL_LIMIT)return 0;
    if(c->w==w&&c->h==h)return 1;
    c->w=w;c->h=h;
    CMD(A_INIT,w,h);
    int ok=response(c);
    LOG("context %dx%d format=%d ready=%d",w,h,c->target.fmt,ok);return ok;
}
static int present(Session*c){
    struct backing b=c->target;
    if(!b.pixels)return submit(c);
    if(b.stride<b.w||b.w<=0||b.h<=0||b.w!=c->w||b.h!=c->h)return 0;
    int direct=b.w>=16&&b.h>=16&&(b.fmt==1||b.fmt==2);
    CMD(A_PRESENT,b.w,b.h,direct,b.fmt);
    if(!submit(c))return 0;
    if(direct&&c->exchange->bytes==32&&*(const unsigned*)c->data==0x4155424d){
        // Private surface ticket. The host's display worker consumes the
        // matching ImageBitmap after SurfaceFlinger has placed this layer.
        memcpy(b.pixels,c->data,32);return 1;
    }
    if(c->exchange->bytes!=(unsigned)b.w*b.h*4)return 0;
    uint8_t *dst=b.pixels;
    int d=bpp(b.fmt);
    for(int j=0;j<b.h;j++){
        const uint8_t *src=c->data+(b.h-1-j)*b.w*4;
        uint8_t *row=dst+j*b.stride*d;
        if(b.fmt==1||b.fmt==2)memcpy(row,src,b.w*4);
        else if(b.fmt==4){
            uint16_t *p=(uint16_t*)row;
            for(int i=0;i<b.w;i++,src+=4)p[i]=((src[0]&248)<<8)|((src[1]&252)<<3)|(src[2]>>3);
        }else if(b.fmt==3||b.fmt==5){
            for(int i=0;i<b.w;i++,src+=4,row+=d){
                row[0]=src[d==3?0:2];row[1]=src[1];row[2]=src[d==3?2:0];if(d==4)row[3]=src[3];
            }
        }
    }
    return 1;
}
EGLBoolean eglGetConfigAttrib(EGLDisplay dpy,EGLConfig cfg,EGLint attribute,EGLint *value){
    EGLBoolean ok=REAL(eglGetConfigAttrib)(dpy,cfg,attribute,value);
    if(ok&&active()&&value){
        if(attribute==EGL_RENDERABLE_TYPE)*value|=EGL_OPENGL_ES2_BIT;
        if(attribute==EGL_DEPTH_SIZE&&*value==16)*value=24;
        if(attribute==EGL_STENCIL_SIZE&&*value==0){
            EGLint depth=0;REAL(eglGetConfigAttrib)(dpy,cfg,EGL_DEPTH_SIZE,&depth);
            if(depth>=16)*value=8;
        }
    }
    return ok;
}
EGLBoolean eglChooseConfig(EGLDisplay dpy,const EGLint *a,EGLConfig *out,EGLint capacity,EGLint *n){
    EGLint values[257];
    if(active()&&a){
        unsigned i;
        for(i=0;i<254&&a[i]!=EGL_NONE;i+=2){
            EGLint key=a[i],v=a[i+1];
            if(key==EGL_RENDERABLE_TYPE&&(v&EGL_OPENGL_ES2_BIT))v=(v&~EGL_OPENGL_ES2_BIT)|EGL_OPENGL_ES_BIT;
            if(key==EGL_DEPTH_SIZE&&v==24)v=16;
            if(key==EGL_STENCIL_SIZE&&v<=8)v=0;
            values[i]=key;values[i+1]=v;
        }
        values[i]=EGL_NONE;a=values;
    }
    return REAL(eglChooseConfig)(dpy,a,out,capacity,n);
}
EGLContext eglCreateContext(EGLDisplay dpy,EGLConfig cfg,EGLContext share,const EGLint *attributes){
    int version=1;
    if(attributes)for(int i=0;i<256&&attributes[i]!=EGL_NONE;i+=2)if(attributes[i]==contextVersion)version=attributes[i+1];
    if(version>2)return EGL_NO_CONTEXT;
    EGLContext ctx=REAL(eglCreateContext)(dpy,cfg,share,attributes);
    if(ctx&&version==2){
        if(!active()||!create_session(ctx)){REAL(eglDestroyContext)(dpy,ctx);return EGL_NO_CONTEXT;}
    }
    return ctx;
}
EGLBoolean eglQueryContext(EGLDisplay dpy,EGLContext ctx,EGLint param,EGLint*value){
    if(value&&param==EGL_CONTEXT_CLIENT_VERSION&&find_context(ctx)){*value=2;return EGL_TRUE;}
    return REAL(eglQueryContext)(dpy,ctx,param,value);
}
EGLBoolean eglDestroyContext(EGLDisplay dpy,EGLContext ctx){
    release_session(ctx);return REAL(eglDestroyContext)(dpy,ctx);
}
EGLBoolean eglMakeCurrent(EGLDisplay dpy,EGLSurface draw,EGLSurface read,EGLContext context){
    Session *c=find_context(context),*old=currentSession();
    if(old&&old!=c)submit(old);
    pthread_setspecific(current,NULL);
    if(c){
        if(c->surface!=draw)memset(&c->target,0,sizeof(c->target));
        capture(&c->target);
    }
    EGLBoolean ok=REAL(eglMakeCurrent)(dpy,draw,read,context);
    if(c)capture(NULL);
    if(!ok){pthread_setspecific(current,old);return ok;}
    if(c&&draw){
        c->surface=draw;
        if(!configure(c,dpy,draw))return EGL_FALSE;
        pthread_setspecific(current,c);
    }
    return ok;
}
EGLBoolean eglSwapBuffers(EGLDisplay dpy,EGLSurface surface){
    Session*c=currentSession();
    if(!c)return REAL(eglSwapBuffers)(dpy,surface);
    if(!present(c))return EGL_FALSE;
    capture(&c->target);pthread_setspecific(current,NULL);
    EGLBoolean ok=REAL(eglSwapBuffers)(dpy,surface);
    capture(NULL);pthread_setspecific(current,c);
    if(ok&&(c->target.w!=c->w||c->target.h!=c->h)&&c->target.w>0)ok=configure(c,dpy,surface);
    return ok;
}
__eglMustCastToProperFunctionPointerType eglGetProcAddress(const char *name){
    if(!name)return NULL;
    void *f=symbol(name);
    if(!f)f=(void*)REAL(eglGetProcAddress)(name);
    return (__eglMustCastToProperFunctionPointerType)f;
}
#include "dispatch.h"
#include "entries.inc"
