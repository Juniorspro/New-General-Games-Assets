.text
// int ashmem_create_region(const char*, size_t) for the kw memfd/ashmem bridge
// Use close-on-exec and permit the kernel to seal read-only regions.
.global region
region:
 mov x11,x1
 adr x0,tag
 mov x1,#3
 mov x8,#279
 svc #0
 tbnz x0,63,bad
 mov x12,x0
 mov x1,x11
 mov x8,#46
 svc #0
 cbnz x0,cleanup
 mov x0,x12
 ret
cleanup:
 mov x0,x12
 mov x8,#57
 svc #0
bad:
 mov x0,#-1
 ret
tag: .asciz "aura"
