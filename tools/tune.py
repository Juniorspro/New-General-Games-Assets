from pathlib import Path
# The supplied Android guest includes engineering monitors. For interactive use,
# emit only first-boot milestones and stop polling once Android has started.
def tune(t):
 t.drop('vendor/lib64/hw/vulkan.pastel.so')
 t.drop('usr/lib/kw-android/kw-wallpaper.dex','usr/lib/kw-android/look.sh','system/etc/kw-apps.sh')
 def init(s):
  s=s[:s.index('# The light and dark looks')]+s[s.index('service kwtty '):]
  s=s[:s.index('# androidboot.kw_look=light')]+s[s.index('on early-init\n    setprop ro.hw_timeout_multiplier'):]
  s=s[:s.index('    # the default wallpaper:')]+s[s.index('    # shared memory as memfd'):]
  return s
 t.rewrite('system/etc/init/zz-kw-android.rc',init)
 t.put('usr/lib/kw-android/watch.sh','''#!/system/bin/sh
k=/dev/kmsg
echo "aura: storage" > $k
until [ "$(getprop init.svc.zygote)" = running ]; do sleep 1; done
echo "aura: runtime" > $k
until pidof system_server >/dev/null; do sleep 2; done
echo "aura: framework" > $k
until [ "$(getprop sys.boot_completed)" = 1 ]; do sleep 3; done
echo "unkwatch: boot=1" > $k
''')
 # Select Android's lazy compilation mode for the first boot of this static
 # OS. No changes to the install verifier, package permissions, or runtime.
 t.rewrite('system/build.prop',lambda s:s.replace('pm.dexopt.first-boot=verify','pm.dexopt.first-boot=skip'))
