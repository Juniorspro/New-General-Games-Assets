// Fixed local controls only. No shell input, arbitrary paths or socket service.
#define _GNU_SOURCE
#include <sys/ioctl.h>
#include <sys/wait.h>
#include <sys/stat.h>
#include <sys/time.h>
#include <termios.h>
#include <errno.h>
#include <signal.h>
#include <stdint.h>
#include <stdlib.h>
#include <stdio.h>
#include <fcntl.h>
#include <unistd.h>
#include <string.h>
#define CHANNEL "/dev/hvc0"
#define TEMP "/dev/shm/aura.apk"
static int uart;
#ifdef AURA_GL
#include "../graphics/broker.h"
#endif
static void say(const char *msg){dprintf(uart,"\nAURA %s\n",msg);}
#include "touch.h"
static int read_apk(void){
 int fd=open(TEMP,O_RDONLY|O_NOFOLLOW|O_CLOEXEC|O_NONBLOCK);
 if(fd<0)return 1;
 unsigned char h[4];
 struct stat st;
 int ok=fstat(fd,&st)==0&&S_ISREG(st.st_mode)&&st.st_uid==0&&st.st_size>=22&&st.st_size<=384*1024*1024&&read(fd,h,4)==4&&!memcmp(h,"PK\003\004",4);
 if(ok){struct stat helper; ok=stat("/data/data/com.android.defcontainer",&helper)==0&&fchown(fd,1000,helper.st_gid)==0&&fchmod(fd,0640)==0;}
 close(fd);
 return ok?0:2;
}
static void filter(const char *value){
    pid_t c=fork();
    if(c==0){
        execl("/system/bin/setprop","setprop","dalvik.vm.dex2oat-filter",value,(char*)NULL);
        _exit(127);
    }
    if(c>0)while(waitpid(c,NULL,0)<0&&errno==EINTR){}
}
static void install(const char *mode){
    int r=read_apk();
    if(r){unlink(TEMP);dprintf(uart,"AURA transfer-failed %d\n",r);return;}
    say("installing");
    int fds[2];
    if(pipe(fds)!=0){say("install-failed RESOURCE");unlink(TEMP);return;}
    if(mode)filter(mode);
    int child=fork();
    if(child==0){
        close(fds[0]);dup2(fds[1],STDOUT_FILENO);dup2(fds[1],STDERR_FILENO);close(fds[1]);
        setenv("CLASSPATH","/system/framework/pm.jar",1);
        execl("/system/bin/app_process","app_process","/system/bin","com.android.commands.pm.Pm","install","-r","-f",TEMP,(char *)0);
        _exit(125);
    }
    close(fds[1]);
    FILE *f=fdopen(fds[0],"r");char line[448],reason[78]="UNKNOWN";int ok=0;
    if(f){
        while(fgets(line,sizeof line,f)){
            if(!strncmp(line,"Success",7))ok=1;
            char *err=strstr(line,"INSTALL_");
            if(err){size_t n=strspn(err,"ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_");if(n>0&&n<sizeof reason){memcpy(reason,err,n);reason[n]=0;}}
        }
        fclose(f);
    }
    int status=0;
    if(child>0)while(waitpid(child,&status,0)<0&&errno==EINTR){}
    if(mode)filter("speed");
    unlink(TEMP);
    if(ok&&WIFEXITED(status))say("installed");else dprintf(uart,"AURA install-failed %s\n",reason);
}
// The launcher observes one read-only input. No process startup on rotation.
#define ORIENTATION "/dev/aura-orientation"
static int last_rotation=-1;
static void rotate(int portrait){
    if(portrait==last_rotation)return;
    int fd=open(ORIENTATION,O_CREAT|O_WRONLY|O_NOFOLLOW|O_CLOEXEC,0644);
    if(fd<0)return;
    fchmod(fd,0644);
    if(write(fd,portrait?"1":"0",1)==1)last_rotation=portrait;
    close(fd);
}
static void parse(const char *s){
 static pid_t worker=-1;
 if(worker>0&&waitpid(worker,NULL,WNOHANG)==worker)worker=-1;
 if(!strcmp(s,"I")||!strcmp(s,"I0")||!strcmp(s,"I1")||!strcmp(s,"I2")||!strcmp(s,"I3")){
    if(worker>0){say("install-failed BUSY");return;}
    worker=fork();
    if(worker==0){
        const char *mode=s[1]=='1'?"space":s[1]=='2'?"balanced":s[1]=='3'?"interpret-only":NULL;
        install(mode);_exit(0);
    }
    if(worker<0)say("install-failed RESOURCE");
 }
 else if(!strcmp(s,"?"))say("online");
 else if(s[0]=='T')touch(s+1);
 else if(!strcmp(s,"X"))unlink(TEMP);
 else if(!strcmp(s,"D0"))rotate(0);
 else if(!strcmp(s,"D1"))rotate(1);
 else if(s[0]=='Z'&&strlen(s+1)>0&&strlen(s+1)<48&&
    strspn(s+1,"0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ/_-+")==strlen(s+1)){
  int c=fork();if(c==0){execl("/system/bin/setprop","setprop","persist.sys.timezone",s+1,(char*)NULL);_exit(1);}
  if(c>0)waitpid(c,0,0);
 }
}
int main(void){
 rotate(0);unlink(TEMP);
 uart=open(CHANNEL,O_RDWR|O_NOCTTY|O_CLOEXEC);
 if(uart<0)return 1;
 struct termios tio;
 if(tcgetattr(uart,&tio)==0){
  cfmakeraw(&tio);tio.c_cflag|=CLOCAL|CREAD;tio.c_cc[VMIN]=1;tio.c_cc[VTIME]=0;
  tcsetattr(uart,TCSANOW,&tio);
 }
#ifdef AURA_GL
 start_graphics();
#endif
 say("online");
 char line[84];size_t n=0;int over=0;
 for(;;){
  char ch;int f=read(uart,&ch,1);
  if(f<=0){if(errno==EINTR)continue;return 1;}
  if(ch=='\n'||ch=='\r'){
   line[n]=0;
   if(n&&!over)parse(line);
   n=0;over=0;
  }else if(ch<32||ch>=127||n>=sizeof(line)-1)over=1;
  else line[n++]=ch;
 }
}
