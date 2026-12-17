// PCM stereo playback for the local Aura VM. No microphone or capture input.
#include <time.h>
#include <hardware/audio.h>
#include <android/log.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <fcntl.h>
#include <sys/mman.h>
#include <sys/ioctl.h>
#include <time.h>
#include <unistd.h>
#include <linux/fb.h>

#define SPAN 0x21000
#define N 32768
#define RATE 48000
#define FRAMES 768
typedef struct audio_hw_device Dev;
typedef struct audio_stream S;
typedef struct audio_stream_out Out;
typedef struct audio_stream_in In;
typedef struct {
 Out o;
 int64_t until;
 uint64_t rendered;
} Pipe;
static volatile uint32_t *header;
static uint32_t *ring;
static uint32_t written;
static uint32_t rate(const S*s){return RATE;}
static int rate_set(S*s,uint32_t x){return x==RATE?0:-EINVAL;}
static size_t bytes(const S*s){return FRAMES*4;}
static audio_channel_mask_t channels(const S*s){return AUDIO_CHANNEL_OUT_STEREO;}
static audio_format_t format(const S*s){return AUDIO_FORMAT_PCM_16_BIT;}
static int format_set(S*s,audio_format_t x){return x==AUDIO_FORMAT_PCM_16_BIT?0:-EINVAL;}
static int rest(S*s){((Pipe*)s)->until=0;return 0;}
static int dump_s(const S*s,int fd){return 0;}
static audio_devices_t route(const S*s){return AUDIO_DEVICE_OUT_SPEAKER;}
static int set_route(S*s,audio_devices_t d){return 0;}
static int params(S*s,const char*p){return 0;}
static char *readparams(const S*s,const char*p){return strdup("");}
static int fx(const S*s,effect_handle_t eff){return 0;}
static uint32_t latency(const Out*s){return 1000*FRAMES*3/RATE;}
static int vol(Out*s,float l,float r){return -ENOSYS;}
static int pos(const Out*s,uint32_t*r){*r=((Pipe*)s)->rendered;return 0;}
static int stamp(const Out*s,int64_t*v){return -ENOSYS;}
static int position(const Out*s,uint64_t*f,struct timespec*t){
 *f=((Pipe*)s)->rendered;clock_gettime(CLOCK_MONOTONIC,t);return 0;
}
static ssize_t play(Out*s,const void*buf,size_t size){
 Pipe*p=(Pipe*)s;
 size_t frames=size/4;
 if((size&3)||frames>N)return -EINVAL;
 struct timespec now;clock_gettime(CLOCK_MONOTONIC,&now);
 long long t=now.tv_sec*1000000000LL+now.tv_nsec;
 if(p->until<t-75000000LL||p->until>t+90000000LL)p->until=t;
 p->until+=frames*1000000000LL/RATE;
 if(header){
  size_t offset=written&(N-1),a=N-offset;if(a>frames)a=frames;
  header[2]++;
  memcpy(ring+offset,buf,a*4);
  if(a<frames)memcpy(ring,(const char*)buf+a*4,(frames-a)*4);
  written+=frames;
  __sync_synchronize();
  header[1]=written;header[2]++;
 }
 p->rendered+=frames;
 if(p->until>t){
  struct timespec end={p->until/1000000000LL,p->until%1000000000LL};
  clock_nanosleep(CLOCK_MONOTONIC,TIMER_ABSTIME,&end,NULL);
 }
 return size;
}
static int openout(Dev*d,audio_io_handle_t h,audio_devices_t ds,audio_output_flags_t flags,struct audio_config*c,Out**out,const char*a){
 Pipe*p=calloc(1,sizeof(*p));if(!p)return -ENOMEM;
 c->sample_rate=RATE;c->channel_mask=AUDIO_CHANNEL_OUT_STEREO;c->format=AUDIO_FORMAT_PCM_16_BIT;
 p->o.common=(S){
  .get_sample_rate=rate,.set_sample_rate=rate_set,.get_buffer_size=bytes,.get_channels=channels,.get_format=format,.set_format=format_set,
  .standby=rest,.dump=dump_s,.get_device=route,.set_device=set_route,.set_parameters=params,.get_parameters=readparams,
  .add_audio_effect=fx,.remove_audio_effect=fx};
 p->o.get_latency=latency;p->o.set_volume=vol;p->o.write=play;
 p->o.get_render_position=pos;p->o.get_next_write_timestamp=stamp;
 p->o.get_presentation_position=position;
 *out=&p->o;return 0;
}
static void closeout(Dev*d,Out*s){free(s);}
static int openin(Dev*d,audio_io_handle_t h,audio_devices_t ds,struct audio_config*c,In**in,audio_input_flags_t f,const char*a,audio_source_t src){*in=NULL;return -ENODEV;}
static void closein(Dev*d,In*s){}
static int check(const Dev*d){return 0;}
static int volume(Dev*d,float vol){return -ENOSYS;}
static int getvol(Dev*d,float*v){return -ENOSYS;}
static int mode(Dev*d,audio_mode_t m){return 0;}
static int mic(Dev*d,bool v){return v?0:-ENOSYS;}
static int micget(const Dev*d,bool*m){*m=true;return 0;}
static int mute(Dev*d,bool v){return -ENOSYS;}
static int muteget(Dev*d,bool*m){return -ENOSYS;}
static int set(Dev*d,const char*p){return 0;}
static char*get(const Dev*d,const char*p){return strdup("");}
static size_t inputs(const Dev*d,const struct audio_config*c){return 0;}
static int dump(const Dev*d,int fd){return 0;}
static int bye(hw_device_t*d){if(header)munmap((void*)header,SPAN);header=NULL;free(d);return 0;}
static int create(const hw_module_t*m,const char*id,hw_device_t**dest){
 if(strcmp(id,AUDIO_HARDWARE_INTERFACE))return -EINVAL;
 Dev*d=calloc(1,sizeof(*d));if(!d)return -ENOMEM;
 int fb=open("/dev/shm/aura.pcm",O_RDWR|O_CLOEXEC|O_NOFOLLOW);
 if(fb>=0){
  if(ftruncate(fb,SPAN)==0){
   void*v=mmap(NULL,SPAN,PROT_READ|PROT_WRITE,MAP_SHARED,fb,0);
   if(v!=MAP_FAILED){header=v;ring=(uint32_t*)v+1024;header[1]=written=0;header[2]=0;header[0]=0x41554431;}
  }
  close(fb);
 }
 __android_log_print(ANDROID_LOG_INFO,"AuraPCM","stereo 48000: %s",header?"online":"silent");
 d->common=(hw_device_t){.tag=HARDWARE_DEVICE_TAG,.version=AUDIO_DEVICE_API_VERSION_2_0,.module=(hw_module_t*)m,.close=bye};
 d->init_check=check;d->set_voice_volume=volume;d->set_master_volume=volume;d->get_master_volume=getvol;
 d->set_mode=mode;d->set_mic_mute=mic;d->get_mic_mute=micget;d->set_master_mute=mute;d->get_master_mute=muteget;
 d->set_parameters=set;d->get_parameters=get;d->get_input_buffer_size=inputs;d->open_output_stream=openout;d->close_output_stream=closeout;
 d->open_input_stream=openin;d->close_input_stream=closein;d->dump=dump;
 *dest=&d->common;return 0;
}
static hw_module_methods_t methods={.open=create};
struct audio_module HAL_MODULE_INFO_SYM={.common={.tag=HARDWARE_MODULE_TAG,.module_api_version=AUDIO_MODULE_API_VERSION_0_1,
 .hal_api_version=HARDWARE_HAL_API_VERSION,.id=AUDIO_HARDWARE_MODULE_ID,.name="Aura PCM",.author="Aura",.methods=&methods}};
