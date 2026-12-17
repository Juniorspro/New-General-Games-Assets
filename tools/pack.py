from pathlib import Path
import os,sys,tarfile,stat,io,json,hashlib,uuid,struct,subprocess
root=Path('work/lineage')
stamp=1795910400
class Tree:
 def __init__(self):
  self.info=json.loads(Path('work/meta.json').read_text())
  self.files={p:root/p for p in self.info}
 def drop(self,*paths):
  paths=set(paths)
  heads=tuple(p+'/' for p in paths)
  for k in list(self.files):
   if k in paths or k.startswith(heads):del self.files[k]
 def put(self,p,src,mode=0o644,context='system_file',copy=None):
  p=p.lstrip('/')
  parent=p.rpartition('/')[0]
  if parent and parent not in self.files:self.put(parent,None,0o755,context)
  if copy:self.info[p]=self.info[copy]
  if p not in self.info:
   attr={'security.selinux':('u:object_r:'+context+':s0\0').encode().hex()}
   self.info[p]=[0,mode|(stat.S_IFDIR if src is None else stat.S_IFREG),0,0,attr]
  self.files[p]=src.encode() if isinstance(src,str) else src
 def read(self,p):
  src=self.files[p]
  return src if isinstance(src,bytes) else src.read_bytes()
 def rewrite(self,p,fn):
  s=self.read(p).decode()
  self.put(p,fn(s))
 def archive(self,out):
  total=0
  with tarfile.open(str(out),'w',format=tarfile.PAX_FORMAT,encoding='utf8',errors='surrogateescape',dereference=False) as ar:
   for p in sorted(self.files):
    src=self.files[p]; nid,m,u,g,x=self.info[p]
    hdr=tarfile.TarInfo('./'+p)
    hdr.uid=u;hdr.gid=g;hdr.mode=m&0o7777;hdr.mtime=stamp
    hdr.pax_headers={'SCHILY.xattr.'+k:bytes.fromhex(v).decode('utf8','surrogateescape') for k,v in x.items()}
    if stat.S_ISLNK(m):
     hdr.type=tarfile.SYMTYPE;hdr.linkname=os.readlink(src)
    elif stat.S_ISDIR(m):hdr.type=tarfile.DIRTYPE
    elif stat.S_ISREG(m):
     if isinstance(src,bytes):f=io.BytesIO(src);hdr.size=len(src)
     else:f=src.open('rb');hdr.size=src.stat().st_size
     with f:ar.addfile(hdr,f)
     total+=hdr.size
     continue
    else:raise ValueError((p,oct(m)))
    ar.addfile(hdr)
  print('Files',len(self.files),'raw bytes',total,flush=True)
 def make(self,tag,level=6):
  prefix='tools/sys/usr/bin/'
  tar=Path('work/'+tag+'.tar')
  img=Path('work/'+tag+'.erofs')
  tmp=img.with_suffix('.temp')
  self.archive(tar)
  try:
   with tar.open('rb') as f:sha=hashlib.file_digest(f,'sha256').hexdigest()
   subprocess.run([prefix+'mkfs.erofs','--quiet','--tar=f','-T',str(stamp),'-L','kwroot','-U',str(uuid.UUID(sha[:32])), '-zzstd,level='+str(level)+',dictsize=1048576','-C'+os.getenv('CLUSTER','131072'),'--workers=3',str(tmp),str(tar)],check=True)
  finally:tar.unlink(missing_ok=True)
  size=tmp.stat().st_size
  with tmp.open('r+b') as f:
   f.write(struct.pack('<8sIIQQ32s64s',b'KWDISTRO',1,128,size,0,b'android',('android-17-lite-'+sha[:16]).encode()))
  subprocess.run([prefix+'fsck.erofs',str(tmp)],check=True)
  with tmp.open('rb') as f:dig=hashlib.file_digest(f,'sha256').hexdigest()
  for test in ['vendor/etc/fstab.virtio','system_ext/etc/selinux/mapping/202604.cil','system/etc/selinux/plat_sepolicy_and_mapping.sha256','system/build.prop','usr/lib/kw-android/provision.sh','system/bin/init','system/framework/framework.jar','vendor/lib64/libgallium_dri.so','system/apex/com.android.runtime.apex','product/app/Teclado/Teclado.apk','product/app/Aura/Aura.apk','product/app/webview/webview.apk']:
   if test not in self.files:continue
   chk=subprocess.check_output([prefix+'dump.erofs','--cat','--path=/'+test,str(tmp)])
   if chk!=self.read(test):raise ValueError('EROFS readback mismatch '+test)
  tmp.replace(img)
  print(tag,'EROFS',size,'bytes',dig,flush=True)
  img.with_suffix('.json').write_text(json.dumps(dict(file=img.name,size=size,hash=dig)))
