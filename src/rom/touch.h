// SPDX-License-Identifier: MIT
// Tablet evdev stays available even if the optional multi-contact channel
// cannot be started. No app-supplied arguments ever reach app_process.
#pragma once
#include <grp.h>
static int contact_fd=-1,contact_pid=-1;
static void touch(const char *s){
 if(!strcmp(s,"?")){
    if(contact_pid>0){
        if(waitpid(contact_pid,NULL,WNOHANG)==0){
            if(contact_fd>=0&&write(contact_fd,"?\n",2)==2)return;
            say("single");return;
        }
        if(contact_fd>=0)close(contact_fd);
        contact_fd=contact_pid=-1;
    }
    int fds[2];
    if(pipe2(fds,O_CLOEXEC)<0){say("single");return;}
    signal(SIGPIPE,SIG_IGN);
    int pid=fork();
    if(pid==0){
        if(dup2(fds[0],STDIN_FILENO)<0||dup2(uart,STDOUT_FILENO)<0)_exit(1);
        close(fds[0]);close(fds[1]);
        if(setgroups(0,NULL)!=0||setgid(2000)!=0||setuid(2000)!=0)_exit(2);
        setenv("CLASSPATH","/system/framework/aura-touch.jar",1);
        execl("/system/bin/app_process","app_process","/system/bin","local.aura.touch.Fingers",(char *)0);
        _exit(127);
    }
    close(fds[0]);
    if(pid<0){close(fds[1]);say("single");return;}
    contact_pid=pid;contact_fd=fds[1];
    fcntl(contact_fd,F_SETFL,O_NONBLOCK);
    return;
 }
 if(contact_fd<0)return;
 size_t n=strlen(s);
 if(!((n==1&&s[0]=='c')||(n==10&&strchr("dmu",s[0])&&s[1]>='0'&&s[1]<='4'&&strspn(s+2,"0123456789abcdef")==8)))return;
 char msg[12];memcpy(msg,s,n);msg[n]='\n';
 if(write(contact_fd,msg,n+1)!=(ssize_t)(n+1)){
    close(contact_fd);contact_fd=-1;say("single");
 }
}
