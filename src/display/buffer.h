// Android 5.1 graphics buffers shared by ashmem file descriptors.
// Addresses are process-private and never sent over Binder.
#pragma once
#include <hardware/gralloc.h>
#include <stdint.h>
#include <errno.h>
#include <stdlib.h>
#include <unistd.h>
#include <string.h>
#include <pthread.h>
#include <sys/mman.h>
#include <android/log.h>
#define INFO(...) __android_log_print(ANDROID_LOG_INFO,"AuraHWC",__VA_ARGS__)
enum { FD, MAGIC, WIDTH, HEIGHT, STRIDE, FORMAT, LENGTH, NDATA };
#define AMAGIC 0x41555241
static inline int bpp(int fmt) {
    return fmt==HAL_PIXEL_FORMAT_RGBA_8888||fmt==HAL_PIXEL_FORMAT_RGBX_8888||fmt==HAL_PIXEL_FORMAT_BGRA_8888 ? 4 :
        fmt==HAL_PIXEL_FORMAT_RGB_565 ? 2 : fmt==HAL_PIXEL_FORMAT_RGB_888 ? 3 : 0;
}
static inline int acceptable(buffer_handle_t h){
    if(!h||h->version!=sizeof(native_handle_t)||h->numFds!=1||h->numInts!=NDATA-1)return 0;
    const int *d=h->data;
    int b=bpp(d[FORMAT]);
    return d[FD]>=0&&d[MAGIC]==AMAGIC&&b&&d[WIDTH]>=1&&d[WIDTH]<=8192&&d[HEIGHT]>=1&&d[HEIGHT]<=8192&&d[STRIDE]>=d[WIDTH]&&d[STRIDE]<=8192&&d[LENGTH]==d[STRIDE]*d[HEIGHT]*b;
}
#define AURA_EXPORT 0x41555241
#define AURA_CAPTURE 0x4155474c
struct backing {void *pixels;int w,h,stride,fmt;};
