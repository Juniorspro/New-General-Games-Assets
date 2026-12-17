// SPDX-License-Identifier: MIT
// A local, fixed size graphics channel per context. Never accept a file
// descriptor, a path or an export ID from an application.
#pragma once
#include "channel.h"
#include <pthread.h>
#include <limits.h>
#include <poll.h>
#include <sys/socket.h>
#include <sys/un.h>
#include <sys/syscall.h>
#include <sys/mman.h>
struct gl_request {int32_t fd;uint32_t flags;uint64_t offset,length,size;uint32_t id,pages;};
#define GL_EXPORT _IOWR(0xbb,0x00,struct gl_request)
#define GL_RELEASE _IOW(0xbb,0x01,uint32_t)
static uint32_t offer_channel(int kw,int peer){
 struct ucred cred={0};socklen_t n=sizeof cred;
 if(getsockopt(peer,SOL_SOCKET,SO_PEERCRED,&cred,&n)<0||n!=sizeof cred||cred.uid<10000)return 0;
 int fd=syscall(SYS_memfd_create,"aura-display",3);
 if(fd<0)return 0;
 uint32_t id=0;
 if(ftruncate(fd,GL_BYTES)<0||fcntl(fd,F_ADD_SEALS,F_SEAL_SEAL|F_SEAL_GROW|F_SEAL_SHRINK)<0)goto end;
 struct gl_request r={.fd=fd,.flags=0,.length=GL_BYTES};
 if(ioctl(kw,GL_EXPORT,&r)<0||!r.id)goto end;
 char ctl[CMSG_SPACE(sizeof(int))]={0};
 unsigned v=GL_MAIL;
 struct iovec io={&v,sizeof(v)};
 struct msghdr m={.msg_iov=&io,.msg_iovlen=1,.msg_control=ctl,.msg_controllen=sizeof ctl};
 struct cmsghdr *c=CMSG_FIRSTHDR(&m);
 c->cmsg_level=SOL_SOCKET;c->cmsg_type=SCM_RIGHTS;c->cmsg_len=CMSG_LEN(sizeof(int));
 memcpy(CMSG_DATA(c),&fd,sizeof fd);
 if(sendmsg(peer,&m,MSG_NOSIGNAL)==sizeof(v))id=r.id;
 else ioctl(kw,GL_RELEASE,&r.id);
end:
 close(fd);return id;
}
static void *graphics_broker(void *unused){
 (void)unused;
 int kw=open("/dev/kwshm",O_RDWR|O_CLOEXEC);if(kw<0)return NULL;
 int sk=socket(AF_UNIX,SOCK_SEQPACKET|SOCK_CLOEXEC,0);
 if(sk<0){close(kw);return NULL;}
 struct sockaddr_un local={.sun_family=AF_UNIX,.sun_path=AURA_GL_SOCKET};
 unlink(AURA_GL_SOCKET);
 if(bind(sk,(const struct sockaddr*)&local,sizeof local)<0||chmod(AURA_GL_SOCKET,0666)<0||listen(sk,4)<0){
  close(sk);close(kw);return NULL;
 }
 struct pollfd sockets[GL_SLOTS+1]={{.fd=sk,.events=POLLIN}};
 uint32_t ids[GL_SLOTS+1]={0};
 for(int i=1;i<=GL_SLOTS;i++){sockets[i].fd=-1;sockets[i].events=POLLIN;}
 for(;;){
  int count=poll(sockets,GL_SLOTS+1,-1);
  if(count<0){if(errno==EINTR)continue;break;}
  for(int i=1;i<=GL_SLOTS;i++){
   if(!sockets[i].revents)continue;
   char a;
   if((sockets[i].revents&POLLIN)&&recv(sockets[i].fd,&a,1,MSG_DONTWAIT)==1&&a=='F'){
    dprintf(uart,"\nAURA gl %d %u\n",i,ids[i]);
    continue;
   }
   dprintf(uart,"\nAURA glend %d %u\n",i,ids[i]);
   ioctl(kw,GL_RELEASE,&ids[i]);
   close(sockets[i].fd);sockets[i].fd=-1;
  }
  if(sockets[0].revents&POLLIN){
   int peer=accept4(sk,NULL,NULL,SOCK_CLOEXEC);
   if(peer<0)continue;
   int i=1;
   while(i<=GL_SLOTS&&sockets[i].fd>=0)i++;
   if(i<=GL_SLOTS&&(ids[i]=offer_channel(kw,peer)))sockets[i].fd=peer;
   else close(peer);
  }
 }
 for(int i=1;i<=GL_SLOTS;i++)if(sockets[i].fd>=0)close(sockets[i].fd);
 close(sk);close(kw);
 return NULL;
}
static void start_graphics(void){
 pthread_t worker;
 if(!pthread_create(&worker,NULL,graphics_broker,NULL))pthread_detach(worker);
}
