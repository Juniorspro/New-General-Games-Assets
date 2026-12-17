#include "buffer.h"
#include <sys/ioctl.h>
#include <fcntl.h>
#include <stdarg.h>
struct kw_export {int32_t fd;uint32_t flags;uint64_t offset,length,size;uint32_t id,pages;};
#define KW_EXPORT _IOWR(0xbb,0x00,struct kw_export)
#define KW_RELEASE _IOW(0xbb,0x01,uint32_t)
static int channel=-1;
static uint32_t issued;
extern int ashmem_create_region(const char*, size_t);
extern int ashmem_get_size_region(int);
struct mapping { buffer_handle_t handle; void *data;size_t length;struct mapping *next;uint32_t id,key;};
static struct mapping *first;
static pthread_mutex_t guard=PTHREAD_MUTEX_INITIALIZER;
static int regmem(const gralloc_module_t *m,buffer_handle_t h){
    if(!acceptable(h))return -EINVAL;
    int fd=h->data[FD],n=h->data[LENGTH];
    if(ashmem_get_size_region(fd)<n)return -EINVAL;
    struct mapping *p=calloc(1,sizeof(*p));if(!p)return -ENOMEM;
    p->data=mmap(0,n,PROT_READ|PROT_WRITE,MAP_SHARED,fd,0);
    if(p->data==MAP_FAILED){int code=errno;free(p);return -code;}
    p->length=n;p->handle=h;
    pthread_mutex_lock(&guard);p->next=first;first=p;pthread_mutex_unlock(&guard);
    return 0;
}
static int unreg(const gralloc_module_t *m,buffer_handle_t h){
    pthread_mutex_lock(&guard);
    struct mapping **p=&first;
    while(*p&&(*p)->handle!=h)p=&(*p)->next;
    struct mapping *q=*p;
    if(q){
        *p=q->next;
        if(q->id)ioctl(channel,KW_RELEASE,&q->id);
    }
    pthread_mutex_unlock(&guard);
    if(!q)return -EINVAL;
    munmap(q->data,q->length);free(q);return 0;
}
// Observe the window buffer only during a matching EGL operation, inside
// this process. No address is written to native_handle_t or shared state.
static pthread_key_t target;
static pthread_once_t once=PTHREAD_ONCE_INIT;
static int validKey;
static void make_key(void){validKey=pthread_key_create(&target,NULL)==0;}
static int enter(const gralloc_module_t *m,buffer_handle_t h,int usage,int l,int t,int w,int ht,void **addr){
    if(!acceptable(h)||!addr)return -EINVAL;
    pthread_mutex_lock(&guard);
    struct mapping *p=first;
    while(p&&p->handle!=h)p=p->next;
    *addr=(p&&p->length==(size_t)h->data[LENGTH])?p->data:NULL;
    pthread_mutex_unlock(&guard);
    if(*addr&&(usage&GRALLOC_USAGE_SW_WRITE_MASK)){
        pthread_once(&once,make_key);
        struct backing *dst=validKey?pthread_getspecific(target):NULL;
        if(dst)*dst=(struct backing){*addr,h->data[WIDTH],h->data[HEIGHT],h->data[STRIDE],h->data[FORMAT]};
    }
    return *addr?0:-EINVAL;
}
// Only the system compositor has device permissions to publish pixel pages.
static int perform(const gralloc_module_t *m,int op,...){
    if(op==AURA_CAPTURE){
        va_list a;va_start(a,op);struct backing *b=va_arg(a,struct backing*);va_end(a);
        pthread_once(&once,make_key);
        return validKey?pthread_setspecific(target,b):-ENOSYS;
    }
    if(op!=AURA_EXPORT)return -EINVAL;
    va_list a;va_start(a,op);buffer_handle_t h=va_arg(a,buffer_handle_t);
    uint32_t *key=va_arg(a,uint32_t*);va_end(a);
    if(!key||!acceptable(h))return -EINVAL;
    pthread_mutex_lock(&guard);
    struct mapping *p=first;
    while(p&&p->handle!=h)p=p->next;
    if(p&&p->length==(size_t)h->data[LENGTH]&&!p->id){
        if(channel<0)channel=open("/dev/kwshm",O_RDWR|O_CLOEXEC);
        struct kw_export req={.fd=h->data[FD],.flags=1,.length=p->length};
        if(channel>=0&&!ioctl(channel,KW_EXPORT,&req)){
            p->id=req.id;p->key=++issued;
        }else INFO("shm fail %d",errno);
    }
    int id=p?p->id:0;*key=p?p->key:0;
    pthread_mutex_unlock(&guard);
    return id?id:-ENODEV;
}
static int leave(const gralloc_module_t *m,buffer_handle_t h){return 0;}
static int allocate(alloc_device_t*d,int w,int h,int fmt,int usage,buffer_handle_t*res,int*stride){
    if(!res||!stride||w<=0||w>8192||h<=0||h>8192||!bpp(fmt)||(usage&GRALLOC_USAGE_PROTECTED))return -EINVAL;
    int pitch=(w+7)&~7;
    int size=pitch*h*bpp(fmt);
    int fd=ashmem_create_region("aura-pixels",size);
    if(fd<0)return -errno;
    native_handle_t*hd=native_handle_create(1,NDATA-1);if(!hd){close(fd);return -ENOMEM;}
    int values[]={fd,AMAGIC,w,h,pitch,fmt,size};memcpy(hd->data,values,sizeof values);
    int rc=regmem((const gralloc_module_t*)d->common.module,hd);
    if(rc){close(fd);native_handle_delete(hd);return rc;}
    *stride=pitch;*res=hd;return 0;
}
static int release(alloc_device_t*d,buffer_handle_t h){
    if(unreg(NULL,h))return -EINVAL;
    native_handle_close(h);native_handle_delete((native_handle_t*)h);return 0;
}
static int destroy(hw_device_t*d){free(d);return 0;}
static int create(const hw_module_t*m,const char*id,hw_device_t**res){
    if(strcmp(id,GRALLOC_HARDWARE_GPU0))return -EINVAL;
    alloc_device_t*d=calloc(1,sizeof(*d));if(!d)return -ENOMEM;
    d->common.tag=HARDWARE_DEVICE_TAG;d->common.version=0;
    d->common.module=(hw_module_t*)m;d->common.close=destroy;
    d->alloc=allocate;d->free=release;*res=&d->common;return 0;
}
static hw_module_methods_t methods={.open=create};
gralloc_module_t HAL_MODULE_INFO_SYM={
    .common={.tag=HARDWARE_MODULE_TAG,.module_api_version=GRALLOC_MODULE_API_VERSION_0_1,
      .hal_api_version=HARDWARE_HAL_API_VERSION,.id=GRALLOC_HARDWARE_MODULE_ID,.name="Aura buffers",.author="Aura",.methods=&methods},
    .registerBuffer=regmem,.unregisterBuffer=unreg,.lock=enter,.unlock=leave,.perform=perform,
};
