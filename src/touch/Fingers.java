package local.aura.touch;

import android.os.SystemClock;
import android.view.InputEvent;
import android.view.InputDevice;
import android.view.MotionEvent;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.InterruptedIOException;
import java.lang.reflect.Method;
import java.util.Arrays;

/**
 * Five independent contact slots for this local virtual device. The only input
 * is a private pipe from aurad. A motion contains physical pixel coordinates in
 * the Android display's current logical orientation. No arbitrary commands.
 */
public final class Fingers {
    private final MotionEvent.PointerProperties[] properties=new MotionEvent.PointerProperties[5];
    private final MotionEvent.PointerCoords[] coords=new MotionEvent.PointerCoords[5];
    private final int[] contacts={-1,-1,-1,-1,-1};
    private int count=0;
    private long downTime;
    private final Object input;
    private final Method inject;

    private Fingers() throws Exception {
        Class<?> c=Class.forName("android.hardware.input.InputManager");
        input=c.getDeclaredMethod("getInstance").invoke(null);
        inject=c.getMethod("injectInputEvent",InputEvent.class,int.class);
        for(int i=0;i<5;++i){
            properties[i]=new MotionEvent.PointerProperties();
            properties[i].toolType=MotionEvent.TOOL_TYPE_FINGER;
            coords[i]=new MotionEvent.PointerCoords();
            coords[i].pressure=1f;coords[i].size=.04f;
            coords[i].touchMajor=10f;coords[i].touchMinor=10f;
        }
    }
    private void send(int action) throws Exception{
        if(count==0)return;
        MotionEvent e=MotionEvent.obtain(downTime,SystemClock.uptimeMillis(),action,count,
            properties,coords,0,0,1f,1f,0,0,InputDevice.SOURCE_TOUCHSCREEN,0);
        try{
            if(!Boolean.TRUE.equals(inject.invoke(input,e,0)))throw new Exception("Touch unavailable");
        }finally{e.recycle();}
    }
    private void event(String line) throws Exception{
        if(line.equals("?")){status("multi");return;}
        if(line.equals("c")){
            send(MotionEvent.ACTION_CANCEL);count=0;Arrays.fill(contacts,-1);return;
        }
        if(line.length()!=10)return;
        int id=line.charAt(1)-'0';
        if(id<0||id>=5)return;
        char action=line.charAt(0);
        int x=Integer.parseInt(line.substring(2,6),16);
        int y=Integer.parseInt(line.substring(6,10),16);
        if(x>=4096||y>=4096)return;
        int slot=contacts[id];
        if(action=='d'){
            if(slot!=-1||count==5)return;
            if(count==0)downTime=SystemClock.uptimeMillis();
            contacts[id]=slot=count++;
            properties[slot].id=id;
        }
        if(slot<0||slot>=count)return;
        coords[slot].x=x;coords[slot].y=y;
        if(action=='d')send(count==1?MotionEvent.ACTION_DOWN:
             MotionEvent.ACTION_POINTER_DOWN|(slot<<MotionEvent.ACTION_POINTER_INDEX_SHIFT));
        else if(action=='m')send(MotionEvent.ACTION_MOVE);
        else if(action=='u'){
            send(count==1?MotionEvent.ACTION_UP:
                 MotionEvent.ACTION_POINTER_UP|(slot<<MotionEvent.ACTION_POINTER_INDEX_SHIFT));
            contacts[id]=-1;
            --count;
            for(int i=slot;i<count;i++){
                properties[i].id=properties[i+1].id;
                coords[i].copyFrom(coords[i+1]);contacts[properties[i].id]=i;
            }
        }
    }
    private static void status(String value){
        System.out.print("\nAURA "+value+"\n");System.out.flush();
    }
    public static void main(String[] args){
        try{
            Fingers f=new Fingers();
            BufferedReader in=new BufferedReader(new InputStreamReader(System.in,"US-ASCII"));
            status("multi");
            for(;;){
                try{
                    String line=in.readLine();
                    if(line==null)break;
                    f.event(line);
                }catch(InterruptedIOException ignored){}
            }
        }catch(Throwable e){
            android.util.Log.w("AuraTouch","No multitouch input",e);
            status("single");
        }
    }
}
