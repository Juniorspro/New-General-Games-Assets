"""Read original EROFS ownership and xattrs without superuser privileges."""
from pathlib import Path
import json, os, re, struct, subprocess, mmap, collections, stat
img='work/os.erofs'
root=Path('work/lineage')
with open(img,'rb') as f:
 data=mmap.mmap(f.fileno(),0,access=mmap.ACCESS_READ)
u16=lambda x:struct.unpack_from('<H',data,x)[0]
u32=lambda x:struct.unpack_from('<I',data,x)[0]
meta=u32(1024+40)*4096
xattrblk=u32(1024+44)*4096
def attr(o):
 n,p,l=struct.unpack_from('<BBH',data,o)
 key={0:'',1:'user.',2:'system.posix_acl_access',3:'system.posix_acl_default',4:'trusted.',6:'security.'}[p]+data[o+4:o+4+n].decode()
 return key,data[o+4+n:o+4+n+l].hex(),(o+4+n+l+3)&~3
def inode(nid):
 o=meta+nid*32
 e=u16(o)&1
 a=u16(o+2)
 mode=u16(o+4)
 uid,gid=struct.unpack_from('<II' if e else '<HH',data,o+24)
 attrs={}
 if a:
  t=o+(64 if e else 32)
  end=t+8+a*4
  shared=data[t+4]
  p=t+12
  for i in range(shared):
   k,v,_=attr(xattrblk+u32(p)*4)
   attrs[k]=v;p+=4
  while p<end:
   k,v,p=attr(p)
   attrs[k]=v
 return [nid,mode,uid,gid,attrs]
info={'':inode(u16(1024+14))}
dirs=['']
while dirs:
 d=dirs.pop()
 rows=subprocess.check_output(['tools/sys/usr/bin/dump.erofs','--ls','--path=/'+d,img],text=True)
 for line in rows.split('FILENAME')[-1].splitlines():
  m=re.fullmatch(r'\s*(\d+)\s+(\d+)\s+(.+)',line)
  if not m: continue
  n,k,name=m.groups()
  if name in ('.','..'):continue
  key=(d+'/' if d else '')+name
  info[key]=inode(int(n))
  assert (root/key).lstat().st_mode==info[key][1],(key,oct(info[key][1]),oct((root/key).lstat().st_mode))
  if k=='2': dirs.append(key)
print(len(info), 'paths',len({v[0]for v in info.values()}), 'inodes',collections.Counter(k for v in info.values() for k in v[-1]))
Path('work/meta.json').write_text(json.dumps(info,sort_keys=True,separators=(',',':')))
