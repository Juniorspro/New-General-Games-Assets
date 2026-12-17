#include <stdint.h>
#include <stddef.h>
#include <stdbool.h>
#include "xz.h"
static uint64_t scratch[16384];
static size_t used;
void *malloc(size_t n){
    size_t k=used;
    if(n>sizeof(scratch)-k)return NULL;
    used=(k+n+7)&~7u;
    return (uint8_t*)scratch+k;
}
void free(void *p){(void)p;}
int memcmp(const void *p,const void *q,size_t n){
    const uint8_t *a=p,*b=q;
    while(n--){if(*a!=*b)return (int)*a-(int)*b; ++a;++b;}return 0;
}
int decode(uint8_t *in, size_t n, uint8_t *out, size_t cap){
    used=0;
    xz_crc32_init();
    struct xz_dec *z=xz_dec_init(XZ_SINGLE,0);
    if(!z)return -100;
    struct xz_buf b={.in=in,.in_pos=0,.in_size=n,.out=out,.out_pos=0,.out_size=cap};
    enum xz_ret r=xz_dec_run(z,&b);
    if(r!=XZ_STREAM_END||b.in_pos!=n)return -1-(int)r;
    return b.out_pos;
}
