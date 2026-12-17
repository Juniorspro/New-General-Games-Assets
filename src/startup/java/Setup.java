package local.aura.firstboot;
import android.app.Activity;
import android.os.Bundle;
import android.content.ContentResolver;
import android.content.pm.PackageManager;
import android.provider.Settings;
public final class Setup extends Activity{
    @Override public void onCreate(Bundle b){
        super.onCreate(b);
        try{
            ContentResolver cr=getContentResolver();
            if(Settings.Secure.getInt(cr,"user_setup_complete",0)==0){
                Settings.Global.putInt(cr,"device_provisioned",1);
                Settings.Global.putFloat(cr,"window_animation_scale",0f);
                Settings.Global.putFloat(cr,"transition_animation_scale",0f);
                Settings.Global.putFloat(cr,"animator_duration_scale",0f);
                Settings.Secure.putInt(cr,"show_ime_with_hard_keyboard",1);
                Settings.Secure.putInt(cr,"lock_screen_lock_after_timeout",2147483647);
                Settings.System.putInt(cr,"accelerometer_rotation",0);
                Settings.System.putInt(cr,"screen_off_timeout",2147483647);
                Settings.System.putInt(cr,"sound_effects_enabled",0);
                Settings.Secure.putInt(cr,"user_setup_complete",1);
                android.util.Log.i("AuraSetup","Ready");
            }
        }finally{
            getPackageManager().setComponentEnabledSetting(getComponentName(),PackageManager.COMPONENT_ENABLED_STATE_DISABLED,PackageManager.DONT_KILL_APP);
            finish();
        }
    }
}
