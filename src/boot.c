#define _GNU_SOURCE
#include <sys/stat.h>
#include <sys/mount.h>
#include <sys/types.h>
#include <sys/ioctl.h>
#include <sys/syscall.h>
#include <errno.h>
#include <stdio.h>
#include <fcntl.h>
#include <unistd.h>
#include <stdlib.h>
#include <string.h>
#include <sched.h>
#include <time.h>
int main(int argc,char **argv){
 if(argc>1&&!strcmp(argv[1],"--check"))return access("/init",X_OK)!=0;
 int out=open("/dev/console",O_WRONLY|O_NOCTTY|O_CLOEXEC);
 if(out<0)out=2;
 dprintf(out,"[aura64] guest %d\n",getpid());
 umask(0);
 mkdir("/data",0771);mkdir("/cache",0770);mkdir("/etc",0755);
 if(mount("/system/etc","/etc",NULL,MS_BIND,NULL))dprintf(out,"[aura64] etc: %m\n");
 if(!access("/data/distros/android",F_OK)){
    mkdir("/data/distros/android/files",0771);
    if(mount("/data/distros/android/files","/data",NULL,MS_BIND,NULL))dprintf(out,"[aura64] data: %m\n");
 }else if(mount("tmpfs","/data","tmpfs",MS_NOSUID|MS_NODEV,"size=480m,mode=0771"))dprintf(out,"[aura64] data ram: %m\n");
 chown("/data",1000,1000);
 clearenv();setenv("PATH","/sbin:/system/bin:/system/xbin",1);
 dprintf(out,"[aura64] boot\n");
 execl("/init","/init",(char *)0);dprintf(out,"[aura64] cannot exec init: %m\n");
 return 1;
}
