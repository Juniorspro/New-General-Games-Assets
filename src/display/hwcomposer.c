// Android 5.1 HWC 1.3. A bounded mailbox in tmpfs
// carries the exact Android layers. No host pointers or guest RAM exports.
#include "buffer.h"
#include <hardware/hwcomposer.h>
#include <fcntl.h>
#include <linux/fb.h>
#include <sys/ioctl.h>
#include <time.h>
#include <poll.h>
#include <sys/system_properties.h>
typedef hwc_composer_device_1_t H;
typedef hwc_display_contents_1_t List;
typedef hwc_layer_1_t Layer;
static gralloc_module_t const *alloc;
static hwc_procs_t const *hook;
static volatile uint32_t *vram;
static uint32_t seq, previous[24], changed[24];



static int w=1280,h=720,period=4166666,dpi=200,limit=4096;
static pthread_t timer;
static int active=0,shutdown_timer=0;
static pthread_mutex_t lock=PTHREAD_MUTEX_INITIALIZER;
static pthread_cond_t event=PTHREAD_COND_INITIALIZER;
static long long mono(){
    struct timespec t;clock_gettime(CLOCK_MONOTONIC,&t);
    return t.tv_sec*1000000000LL+t.tv_nsec;
}
static void *ticks(void*unused){
    long long next=mono();
    for(;;){
        pthread_mutex_lock(&lock);
        while(!active&&!shutdown_timer)pthread_cond_wait(&event,&lock);
        int stop=shutdown_timer;
        pthread_mutex_unlock(&lock);
        if(stop)break;
        long long t=mono();next+=period;
        if(next<t)next=t+period;
        struct timespec until={next/1000000000LL,next%1000000000LL};
        clock_nanosleep(CLOCK_MONOTONIC,TIMER_ABSTIME,&until,NULL);
        if(hook&&hook->vsync)hook->vsync(hook,0,next);
    }
    return NULL;
}
static int events(H*d,int display,int type,int enable){
    if(display||type!=HWC_EVENT_VSYNC)return -EINVAL;
    pthread_mutex_lock(&lock);active=enable;
    if(active)pthread_cond_signal(&event);
    pthread_mutex_unlock(&lock);return 0;
}
static void callbacks(H*d,const hwc_procs_t *p){hook=p;}
static int query(H*d,int q,int*val){
    if(q==HWC_DISPLAY_TYPES_SUPPORTED)*val=HWC_DISPLAY_PRIMARY_BIT;
    else if(q==HWC_VSYNC_PERIOD)*val=period;
    else if(q==HWC_BACKGROUND_LAYER_SUPPORTED)*val=0;
    else return -EINVAL;
    return 0;
}
static int blank(H*d,int disp,int off){return disp?-EINVAL:0;}
static int configs(H*d,int disp,uint32_t*cfg,size_t*n){
    if(!n)return -EINVAL;
    if(disp){*n=0;return -EINVAL;}
    if(*n&&cfg)cfg[0]=0;
    *n=1;return 0;
}
static int attributes(H*d,int disp,uint32_t cfg,const uint32_t*keys,int32_t*values){
    if(disp||cfg||!keys||!values)return -EINVAL;
    while(*keys){
        switch(*keys++){
            case HWC_DISPLAY_VSYNC_PERIOD:*values=period;break;
            case HWC_DISPLAY_WIDTH:*values=w;break;
            case HWC_DISPLAY_HEIGHT:*values=h;break;
            case HWC_DISPLAY_DPI_X:case HWC_DISPLAY_DPI_Y:*values=dpi*1000;break;
            default:*values=-1;return -EINVAL;
        }
        ++values;
    }
    return 0;
}
static int eligible(Layer*t,int cap){
    return t->compositionType!=HWC_BACKGROUND
        &&!(t->flags&HWC_SKIP_LAYER)&&acceptable(t->handle)
        &&t->handle->data[LENGTH]<=cap
        &&t->displayFrame.right>t->displayFrame.left&&t->displayFrame.bottom>t->displayFrame.top
        &&t->sourceCropf.right>t->sourceCropf.left&&t->sourceCropf.bottom>t->sourceCropf.top
        &&!(t->transform&~7u);
}
static int prepare(H*d,size_t n,List**sets){
    for(size_t j=0;j<n;j++){
        List*l=sets[j];if(!l||!l->numHwLayers)continue;
        int fits=j==0&&l->numHwLayers<=24,room=64*1024*1024;
        for(size_t i=0;i+1<l->numHwLayers&&fits;i++){
            Layer*t=&l->hwLayers[i];
            if(!eligible(t,room))fits=0;else room-=t->handle->data[LENGTH];
        }
        for(size_t i=0;i+1<l->numHwLayers;i++){
            Layer*t=&l->hwLayers[i];t->hints=0;t->compositionType=fits?HWC_OVERLAY:HWC_FRAMEBUFFER;
        }
    }
    return 0;
}
static void ready(Layer*t){
    if(t->acquireFenceFd>=0){
        struct pollfd p={.fd=t->acquireFenceFd,.events=POLLIN};poll(&p,1,2000);
        close(t->acquireFenceFd);t->acquireFenceFd=-1;
    }
    t->releaseFenceFd=-1;
}
static int post(H*d,size_t n,List**sets){
    if(!n||!sets[0])return 0;
    List*l=sets[0];l->retireFenceFd=-1;
    if(!l->numHwLayers)return 0;
    size_t last=l->numHwLayers-1;
    int direct=last&&l->hwLayers[0].compositionType==HWC_OVERLAY;
    int count=0;
    int32_t headers[20*24];
    for(size_t i=0;i<=last;i++){
        Layer*t=&l->hwLayers[i];
        ready(t);
        if((direct&&i==last)||(!direct&&i!=last))continue;
        buffer_handle_t handle=t->handle;
        if(!acceptable(handle)||count>=24)continue;
        const int *b=handle->data;
        uint32_t key=0;
        int token=alloc->perform(alloc,AURA_EXPORT,handle,&key);
        if(token<1)continue;
        // A generation number survives skipped display ticks. In particular,
        // unchanged translucent UI layers can remain on the browser canvas.
        if(previous[count]!=key){previous[count]=key;changed[count]=seq+2;}
        int32_t info[20]={token,b[LENGTH],b[WIDTH],b[HEIGHT],b[STRIDE],b[FORMAT],t->transform,
            direct?t->blending:HWC_BLENDING_NONE,direct?t->planeAlpha:255,
            (int)(t->sourceCropf.left*256),(int)(t->sourceCropf.top*256),
            (int)(t->sourceCropf.right*256),(int)(t->sourceCropf.bottom*256),
            t->displayFrame.left,t->displayFrame.top,t->displayFrame.right,t->displayFrame.bottom,key,changed[count]};
        memcpy(headers+20*count,info,sizeof info);
        count++;
    }
    for(int i=count;i<24;i++)previous[i]=0;
    vram[1]=++seq;
    __atomic_thread_fence(__ATOMIC_SEQ_CST);
    if(count)memcpy((void*)(vram+16),headers,80*count);
    vram[2]=w;vram[3]=h;vram[4]=count;vram[5]=direct;vram[6]=period;
    vram[0]=AMAGIC;
    __atomic_store_n(vram+1,++seq,__ATOMIC_RELEASE);
    if(seq<=6)INFO("post #%d layers=%d direct=%d",seq,count,direct);
    return 0;
}
static int bye(hw_device_t*d){
    pthread_mutex_lock(&lock);shutdown_timer=1;pthread_cond_signal(&event);pthread_mutex_unlock(&lock);
    pthread_join(timer,NULL);munmap((void*)vram,limit);free(d);return 0;
}
static int create(const hw_module_t*m,const char*id,hw_device_t**dst){
    if(strcmp(id,HWC_HARDWARE_COMPOSER))return -EINVAL;
    if(hw_get_module(GRALLOC_HARDWARE_MODULE_ID,(hw_module_t const**)&alloc))return -ENODEV;
    int fb=open("/dev/shm/aura.video",O_RDWR|O_CREAT|O_CLOEXEC|O_NOFOLLOW,0600);
    if(fb<0||ftruncate(fb,limit)){INFO("mailbox errno=%d",errno);return -errno;}
    char s[PROP_VALUE_MAX];
    if(__system_property_get("ro.boot.aura_size",s)){
        if(atoi(s)==1080){w=1920;h=1080;dpi=300;}
        if(atoi(s)==900){w=1600;h=900;dpi=250;}
    }
    if(__system_property_get("ro.boot.aura_hz",s)&&atoi(s)>=40&&atoi(s)<=360)period=1000000000/atoi(s);
    INFO("display %dx%d ns=%d fb=%d",w,h,period,limit);
    if(w<240||h<240||w>2560||h>2560||w*h>4000000){close(fb);return -ENOSPC;}
    vram=mmap(0,limit,PROT_READ|PROT_WRITE,MAP_SHARED,fb,0);close(fb);
    if(vram==MAP_FAILED)return -errno;
    H*d=calloc(1,sizeof(*d));if(!d)return -ENOMEM;
    d->common.tag=HARDWARE_DEVICE_TAG;d->common.version=HWC_DEVICE_API_VERSION_1_3;
    d->common.module=(hw_module_t*)m;d->common.close=bye;
    d->prepare=prepare;d->set=post;d->eventControl=events;d->blank=blank;
    d->registerProcs=callbacks;d->query=query;d->getDisplayConfigs=configs;
    d->getDisplayAttributes=attributes;*dst=&d->common;
    return pthread_create(&timer,NULL,ticks,NULL);
}
static hw_module_methods_t methods={.open=create};
hwc_module_t HAL_MODULE_INFO_SYM={
    .common={.tag=HARDWARE_MODULE_TAG,.module_api_version=HWC_MODULE_API_VERSION_0_1,
      .hal_api_version=HARDWARE_HAL_API_VERSION,.id=HWC_HARDWARE_MODULE_ID,.name="Aura display",.author="Aura",.methods=&methods}
};
