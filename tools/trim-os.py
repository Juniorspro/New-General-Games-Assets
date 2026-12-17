from pack import *
import re
tree=Tree()
tag=sys.argv[1] if len(sys.argv)>1 else 'alpha'
def trim():
 tree.drop('vendor_dlkm/lib/modules','product/priv-app/com.google.android.gms','product/priv-app/com.android.vending','product/priv-app/SettingsIntelligence','product/media/audio','product/media/video','product/media/bootanimation.zip','product/media/bootanimation-dark.zip','product/media/bootanimation','system_ext/priv-app/ThemePicker','system_ext/priv-app/LineageParts','system_ext/priv-app/StorageManager','vendor/lib64/hw/vulkan.lvp_mesa3d.so')
 for p in list(tree.files):
  if p.startswith('product/app/') and p.split('/')[2] not in ['ModuleMetadata','ThemesStub','LatinIME','webview']:tree.files.pop(p)
  elif p.startswith('system/fonts/') and not re.search(r'/(Roboto|NotoColorEmoji|NotoSansSymbols|DroidSansMono|NotoSerif-|NotoSans-Regular|NotoSansMath)',p):tree.files.pop(p)
  elif p.startswith('product/fonts/') and 'CJK' in p:tree.files.pop(p)
  elif '/Settings/oat/' in p or '/LatinIME/oat/' in p:tree.files.pop(p)
 # Keep Android provisioning on the fresh, isolated virtual device and disable background theme changes.
 def provision(s):
  s=s.split('# Once, on a fresh data')[0]
  return s+'''settings put system screen_off_timeout 1800000
settings put system show_touches 0
settings put global window_animation_scale 0.5
settings put global transition_animation_scale 0.5
settings put global animator_duration_scale 0.5
until [ "$(getprop sys.boot_completed)" = 1 ]; do sleep 1; done
input keyevent KEYCODE_WAKEUP
wm dismiss-keyguard >/dev/null 2>&1
if pm path local.aura.home > /dev/null 2>&1; then
 first=/data/local/tmp/kw/aura-init
 if [ ! -f "$first" ]; then
  cmd package set-home-activity local.aura.home/.Home > /dev/null 2>&1
  if ime list -s -a | grep -q local.aura.teclas/.Teclado; then
   ime enable local.aura.teclas/.Teclado > /dev/null 2>&1
   ime set local.aura.teclas/.Teclado > /dev/null 2>&1
  fi
  mkdir -p /data/local/tmp/kw && touch "$first"
 fi
fi
am start -a android.intent.action.MAIN -c android.intent.category.HOME > /dev/null 2>&1
echo "lite: home" > $k
'''
 tree.rewrite('usr/lib/kw-android/provision.sh',provision)
 tree.rewrite('system/build.prop',lambda s:s.replace('ro.product.locale=en-US','ro.product.locale=es-AR')+'\nro.config.low_ram=true\n')
 tree.rewrite('product/etc/build.prop',lambda s:s.replace('ro.product.locale=en-US','ro.product.locale=es-AR'))
trim()
if os.getenv('LITE_HOME'):
 tree.drop('system_ext/priv-app/Launcher3QuickStep')
 tree.put('product/app/Aura/Aura.apk',Path('work/Aura.apk'),copy='product/app/ModuleMetadata/ModuleMetadata.apk')
 tree.drop('product/media/wallpaper')
if os.getenv('LITE_IME'):
 tree.drop('product/app/LatinIME')
 tree.put('product/app/Teclado/Teclado.apk',Path('work/Teclado.apk'),copy='product/app/ModuleMetadata/ModuleMetadata.apk')
tree.put('usr/lib/kw-image','android-aura-17-'+tag+'-lineage-24.0-20261129\n')
if os.getenv('TUNE'):
 from tune import tune
 tune(tree)
tree.make(tag,int(os.getenv('LEVEL','5')))
