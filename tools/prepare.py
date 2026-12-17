#!/usr/bin/env python3
"""Prepare a fresh source build. Only the Android image and Wasmdroid
bundle come from the network. The upstream SDK and signing keys stay local."""
from pathlib import Path as P
import hashlib,os,subprocess as sp,sys,shutil,zipfile,tarfile,gzip
from concurrent.futures import ThreadPoolExecutor
def digest(path):
 with path.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def pinned(name,url,h):
 path=P('vendor')/name
 if not path.exists():
  tmp=path.with_suffix('.partial')
  sp.run(['curl','--proto','=https','--proto-redir','=https','-fsSL','--retry','4',url,'-o',str(tmp)],check=True)
  if digest(tmp)!=h:raise SystemExit('Unexpected download hash for '+name)
  tmp.rename(path)
 if digest(path)!=h:raise SystemExit('Check local source file '+name)
 return path
for d in ('work/orig','work/web','work/api21','vendor','checks','output'):
 P(d).mkdir(parents=True,exist_ok=True)
uk=P('sources/unkernel-e1f86ae0.zip')
if not P('vendor/unkernel').exists():
 assert digest(uk)=='224c964f70df3d1c9ce5e5da072581bd6fe3daf8c0a20bcaffd1836090f5cf9d'
 sp.run(['unzip','-qo',str(uk),'-d','vendor'],check=True)
 P('vendor/unkernel-e1f86ae0c281c4096c0d0b0b283958580a28d1b4').rename('vendor/unkernel')
with tarfile.open('sources/headers-and-xz.tar.gz') as z:z.extractall('vendor',filter='data')
if '--launcher' in sys.argv:sys.exit(0)
img=pinned('arm64-v8a-22_r02.zip','https://dl.google.com/android/repository/sys-img/android/arm64-v8a-22_r02.zip','8176b9fdd3d9e2b031d654b60f6d327c2780927b8a06acf4af835e308c0238bf')
kit=pinned('wasmdroid-page.zip','https://github.com/Aditya1404Sal/wasmdroid/releases/download/v0.0.1/wasmdroid-page.zip','6daa8e78ab22555c44db313e0c12d55e1583e4ff0b9abcc0e6a0c3dc9d743460')
with zipfile.ZipFile(kit) as z:P('vendor/unkernel.wasm').write_bytes(z.read('_android/unkernel.wasm'))
assert digest(P('vendor/unkernel.wasm'))=='0433c03a3d55a6357aaedfffe247c34807026c90a97af46254509e02863c02cc'
ndk=P(os.environ.get('AURA_CRT21',P(os.environ['AURA_NDK']).parent/'sysroot/usr/lib/aarch64-linux-android/21'))
for name in ('crtbegin_dynamic.o','crtend_android.o'):shutil.copyfile(ndk/name,P('work/api21')/name)
root=P('work/orig')
with zipfile.ZipFile(img) as z:
 if not (root/'tree/lib64/libcutils.so').exists():
  (root/'tree').mkdir(exist_ok=True)
  with z.open('arm64-v8a/system.img') as f,(root/'arm.img').open('wb') as target:
   while buf:=f.read(65536):
    if not buf.strip(b'\0'):target.seek(len(buf),1)
    else:target.write(buf)
   target.truncate()
  sp.run(['debugfs','-R','rdump / work/orig/tree','work/orig/arm.img'],check=True)
 if not (root/'rd/init').exists():
  (root/'rd').mkdir(exist_ok=True)
  sp.run(['cpio','--quiet','--no-absolute-filenames','--no-preserve-owner','-idmu'],
         cwd=root/'rd',input=gzip.decompress(z.read('arm64-v8a/ramdisk.img')),check=True)
 assert z.read('arm64-v8a/NOTICE.txt')==P('legal/Android-5.1.1-NOTICE.txt').read_bytes()
print('Android ARM64 and the browser kernel are ready.')
