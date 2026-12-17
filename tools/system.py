from pathlib import Path as P
import hashlib,shutil,os,re,subprocess as sp,sys
os.umask(0o022)
release=True
graphics='--gl' in sys.argv
o=P('work/orig');tree=o/'tree';r=P('work/os');s=r/'system'
def copy(a,b,link=False):
 b.parent.mkdir(parents=True,exist_ok=True)
 if a.is_dir() and not a.is_symlink():shutil.copytree(a,b,copy_function=(os.link if link else shutil.copy2),dirs_exist_ok=True,symlinks=True)
 else:
  b.unlink(missing_ok=True)
  if link and not a.is_symlink():os.link(a,b)
  else:shutil.copy2(a,b,follow_symlinks=False)
def prop(a,t,props,drop='^$'):
 a.write_text(''.join(x+'\n' for x in t.splitlines() if x and x[0]!='#' and x.split('=')[0] not in props and not re.search(drop,x))+''.join(f'{k}={v}\n' for k,v in props.items()))
def build():
 shutil.rmtree(r,ignore_errors=True)
 copy(o/'rd',r);r.chmod(0o755)
 for f in ['sbin/adbd','sbin/mkfs.f2fs','init.usb.rc','init.ranchu.rc','init.goldfish.rc','fstab.goldfish','fstab.ranchu','init.zygote32.rc']:(r/f).unlink(missing_ok=True)
 for f in ['etc','cache','run','usr/lib','usr/local/sbin','vendor','mnt','storage','system','dev','data','proc','sys']:(r/f).mkdir(exist_ok=True,parents=True)
 (r/'usr/lib/kw-distro').write_text('android\n');(r/'usr/lib/kw-image').write_text('aura-51\n')
 for f in ['kw-init']:
  copy(P('work')/f,r/'usr/local/sbin'/f);(r/'usr/local/sbin'/f).chmod(0o755)
 for f in ['init.aura.rc','fstab.aura']:
  copy(P('src')/f,r/f);(r/f).chmod(0o644)
 p=r/'init.rc'
 t=p.read_text().replace('import /init.usb.rc','').replace('import /init.${ro.hardware}.rc','import /init.aura.rc')
 t=re.sub(r'(?ms)^service console .*?(?=^service lmkd )','',t)
 t=re.sub(r'(?ms)^service ril-daemon .*?(?=^service surfaceflinger )','',t)
 t=t.replace('mount rootfs rootfs / ro remount','').replace('mount rootfs rootfs / shared rec','')
 p.write_text(t)
 p=r/'default.prop'
 prop(p,p.read_text(),{'ro.debuggable':0,'persist.sys.usb.config':'none','debug.egl.hw':0,'ro.sf.lcd_density':200,'ro.radio.noril':'yes','debug.sf.nobootanimation':1,'ro.config.low_ram':'true','qemu.hw.mainkeys':1,'qemu.gles':0,'ro.kernel.qemu':1,'dalvik.vm.dex2oat-filter':'speed','dalvik.vm.extra-opts':'-Xnorelocate',
  'dalvik.vm.heapstartsize':'8m','dalvik.vm.heapgrowthlimit':'128m','dalvik.vm.heapsize':'256m',
  'dalvik.vm.heaptargetutilization':'0.75','dalvik.vm.heapminfree':'512k','dalvik.vm.heapmaxfree':'8m'})
 for folder,items in {'app':'PackageInstaller Provision KeyChain UserDictionaryProvider DocumentsUI','priv-app':'DefaultContainerService ExternalStorageProvider FusedLocation InputDevices MediaProvider Settings SettingsProvider Shell SystemUI DownloadProvider ContactsProvider TelephonyProvider ProxyHandler'}.items():
  for item in items.split():
   if (tree/folder/item).is_dir():copy(tree/folder/item,s/folder/item,True)
 for folder in ['bin','etc','fonts','lib64','framework','usr']:
  copy(tree/folder,s/folder,True)
 framework=s/'framework/framework-res.apk'
 copy(P('work/storagemap/framework-res.apk'),framework)
 framework.chmod(0o644)
 for f in ['lib64/libwebviewchromium.so','bin/su','bin/adb','bin/qemu-props','bin/qemud','bin/schedtest','bin/pngtest','bin/run-as','etc/permissions/android.software.webview.xml']:(s/f).unlink(missing_ok=True)
 for pat in ['lib64/hw/*.ranchu*.so','lib64/hw/*.goldfish*.so','lib64/egl/*emulation.so','lib64/lib*emugl*','lib64/lib*emulation*','etc/permissions/android.hardware.*']:
  for f in s.glob(pat):f.unlink()
 if graphics:
  old=s/'lib64/egl/libGLES_android.so'
  original=old.read_bytes()
  assert hashlib.sha256(original).hexdigest()=='2f306e72b5ef86b7346b0edd3f7e61fab3ef48164a7454fec71f8e48de762df4'
  soft=old.with_name('libGLES_soft.so')
  soft.write_bytes(original.replace(b'libGLES_android.so',b'libGLES_soft.so'+bytes(3)))
  copy(P('work/graphics/libGLES_android.so'),old);old.chmod(0o644)
 (s/'lib64/egl/egl.cfg').unlink(missing_ok=True)
 (s/'lib64/egl/libGLES_aura.so').symlink_to('libGLES_android.so')
 (s/'lib64/egl/egl.cfg').write_text('0 0 aura\n')
 # The virtual tablet has no bootloader, modem, OTA updater, adb or
 # recovery partitions. Keep the Android app APIs and native libraries.
 for name in 'perf aapt updater recovery applypatch applypatch_static check_prereq gdbserver64 gdbserver uncrypt install-recovery.sh flash_image resize2fs e2fsck tune2fs bugreport monkey smbd strace tcpdump keystore_cli'.split():
  (s/'bin'/name).unlink(missing_ok=True)
 for name in 'libGLESv1_enc.so libGLESv2_enc.so libOpenglSystemCommon.so lib_renderControl_enc.so libjavacoretests.so libjni_latinime.so'.split():
  (s/'lib64'/name).unlink(missing_ok=True)
 touch=s/'framework/aura-touch.jar'
 copy(P('work/touch/aura-touch.jar'),touch);touch.chmod(0o644)
 setup=s/'priv-app/AuraSetup/AuraSetup.apk'
 copy(P('work/AuraSetup.apk'),setup);setup.chmod(0o644)
 copy(P('work/aurad'),s/'bin/aurad');(s/'bin/aurad').chmod(0o755)
 copy(P('work/servicemanager'),s/'bin/servicemanager');(s/'bin/servicemanager').chmod(0o755)
 for a in ('Aura','Teclado'):
  b=s/f'app/{a}/{a}.apk'
  copy(P('work/'+a+'.apk'),b);b.chmod(0o644)
 prop(s/'build.prop',(tree/'build.prop').read_text(),{'ro.product.locale.language':'es','ro.product.locale.region':'AR','ro.product.model':'Aura 64','ro.product.manufacturer':'Aura','ro.opengles.version':131072 if graphics else 65537},'google|native.bridge')
 a=s/'lib64/libcutils.so'
 b=bytearray(a.read_bytes());c=P('work/ashmem.raw').read_bytes();assert len(c)<228
 assert hashlib.sha256(b).hexdigest()=='b5a40fa431f1841cda763ec4b10cb89af9df823fbd65836e0c79aee0cad7186e'
 b[0x9938:0x9938+len(c)]=c;a.unlink();a.write_bytes(b)
 copy(P('src/rom/audio_policy.conf'),s/'etc/audio_policy.conf');(s/'etc/audio_policy.conf').chmod(0o644)
 for lib in ['gralloc','hwcomposer','audio.primary']:
  a=P('work/'+lib+'.aura.so')
  if a.exists():copy(a,s/'lib64/hw'/a.name);(s/'lib64/hw'/a.name).chmod(0o644)
 for x in r.rglob('*'):
  if x.is_dir() and not x.is_symlink():x.chmod(0o755)
def pack():
 sp.run(['mkfs.erofs','--quiet','-T','1610000000','--all-root','-L','kwroot','-U','bd58e3c1-145c-4ba4-92cd-83d799e56c62','work/system.erofs',str(r)],check=True)
 print('system bytes',P('work/system.erofs').stat().st_size)
if __name__=='__main__':
 if 'pack' not in sys.argv:build()
 pack()
