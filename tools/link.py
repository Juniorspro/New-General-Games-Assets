# Fix sh_info on copies used only as a linker import library.
# The original API 22 .dynsym has 7 local markers after sh_info.
from pathlib import Path
import struct
out=Path('work/imports')
out.mkdir(exist_ok=True)
for name in 'selinux c cutils android hardware m log dl z EGL GLESv2 OpenSLES jnigraphics'.split():
 src=Path('work/orig/tree/lib64/lib'+name+'.so')
 if not src.exists(): continue
 b=bytearray(src.read_bytes());sh=struct.unpack_from('<Q',b,40)[0]
 for i in range(struct.unpack_from('<H',b,60)[0]):
  h=sh+64*i
  if struct.unpack_from('<I',b,h+4)[0]!=11:continue
  off,size=struct.unpack_from('<QQ',b,h+24)
  n=0
  while n*24<size and (b[off+n*24+4]>>4)==0:n+=1
  struct.pack_into('<I',b,h+44,n)
 (out/src.name).write_bytes(b)
