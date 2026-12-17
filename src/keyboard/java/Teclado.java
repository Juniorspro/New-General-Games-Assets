package local.aura.teclas;

import android.graphics.*;
import android.graphics.drawable.*;
import android.inputmethodservice.InputMethodService;
import android.content.res.Configuration;
import android.text.InputType;
import android.util.TypedValue;
import android.view.*;
import android.view.inputmethod.*;
import android.widget.*;
import java.util.Locale;

/** Spanish soft keyboard for the local guest. No history, prediction, Internet or files. */
public final class Teclado extends InputMethodService {
    private LinearLayout panel;
    private boolean caps;
    private int plane;
    private int action;
    private boolean numeric;
    private int downDelay;
    private static final String[] Q = {"qwertyuiop","asdfghjklñ","zxcvbnm"};
    private static final String[] N = {"1234567890","@#$_&-+()/","*\"':;!?"};
    private static final String[] S = {"~`|•÷×{}[]","^%€£=<>¿¡\\","áéíóúüç"};
    private static final int BG=0xff0d1325,NORMAL=0xff2a3551,ALT=0xff19243f;
    private static final int ACCENT=0xffffba9f,TEXT=0xfff9faff;
    private int px(float v){return Math.max(1,Math.round(v*getResources().getDisplayMetrics().density));}
    @Override public boolean onEvaluateFullscreenMode(){return false;}
    @Override public boolean onEvaluateInputViewShown(){return true;}
    @Override public View onCreateInputView(){
        panel=new LinearLayout(this);panel.setOrientation(LinearLayout.VERTICAL);
        panel.setBackgroundColor(BG);
        panel.setPadding(px(4),px(4),px(4),px(5));build();
        return panel;
    }
    @Override public void onStartInputView(EditorInfo info,boolean restarting){
        super.onStartInputView(info,restarting);
        int kind=info.inputType&InputType.TYPE_MASK_CLASS;
        numeric=kind==InputType.TYPE_CLASS_NUMBER||kind==InputType.TYPE_CLASS_PHONE||kind==InputType.TYPE_CLASS_DATETIME;
        plane=numeric?1:0;
        caps=false;
        action=(info.imeOptions&EditorInfo.IME_FLAG_NO_ENTER_ACTION)==0 ? info.imeOptions&EditorInfo.IME_MASK_ACTION : EditorInfo.IME_ACTION_NONE;
        build();
    }
    @Override public void onFinishInputView(boolean finishing){cancelRepeat();caps=false;super.onFinishInputView(finishing);}
    private final Runnable repeat=new Runnable(){public void run(){
        if(downDelay<1||!isInputViewShown())return;
        erase();panel.postDelayed(this,Math.max(38,90-downDelay++*4));
    }};
    private void cancelRepeat(){downDelay=0;if(panel!=null)panel.removeCallbacks(repeat);}
    private void erase(){
        InputConnection c=getCurrentInputConnection();if(c==null)return;
        sendDownUpKeyEvents(KeyEvent.KEYCODE_DEL);
    }
    private void enter(){
        InputConnection c=getCurrentInputConnection();if(c==null)return;
        if(action!=EditorInfo.IME_ACTION_NONE&&action!=EditorInfo.IME_ACTION_UNSPECIFIED&&c.performEditorAction(action))return;
        sendDownUpKeyEvents(KeyEvent.KEYCODE_ENTER);
    }
    private void type(String s){
        InputConnection c=getCurrentInputConnection();if(c==null)return;
        c.commitText(caps?s.toUpperCase(Locale.ROOT):s,1);
        if(caps){caps=false;build();}
    }
    private String secondary(String v){
        String base="aeioun?!.";
        int i=base.indexOf(v);
        return i<0?null:String.valueOf("áéíóúñ¿¡…".charAt(i));
    }
    private void build(){
        if(panel==null)return;
        cancelRepeat();panel.removeAllViews();
        boolean wide=getResources().getConfiguration().orientation==Configuration.ORIENTATION_LANDSCAPE;
        String[] alphabet=plane==0?Q:plane==1?N:S;
        for(int r=0;r<4;r++){
            LinearLayout line=new LinearLayout(this);
            line.setOrientation(LinearLayout.HORIZONTAL);line.setBaselineAligned(false);
            panel.addView(line,new LinearLayout.LayoutParams(-1,px(wide?39:53)));
            if(r<3){
                if(r==2){
                    String t=plane==0?(caps?"⇧":"↑"):(plane==1?"#+=":"123");
                    key(line,t,1.5f,caps?ACCENT:ALT,()->{if(plane==0)caps=!caps;else plane=plane==1?2:1;build();},null);
                }
                for(int j=0;j<alphabet[r].length();j++){
                    String ch=alphabet[r].substring(j,j+1);
                    String extra=secondary(ch);
                    key(line,caps?ch.toUpperCase(Locale.ROOT):ch,1,NORMAL,()->type(ch),extra==null?null:()->type(extra));
                }
                if(r==2)key(line,"⌫",1.5f,ALT,this::erase,()->{downDelay=1;repeat.run();});
            }else{
                key(line,plane==0?"123":"ABC",1.45f,ALT,()->{caps=false;plane=plane==0?1:0;build();},null);
                key(line,",",1,NORMAL,()->type(","),null);
                key(line,"Espacio",4.3f,NORMAL,()->type(" "),()->requestHideSelf(0));
                key(line,".",1,NORMAL,()->type("."),()->type("…"));
                String label=switch(action){
                    case EditorInfo.IME_ACTION_SEARCH -> "Buscar";
                    case EditorInfo.IME_ACTION_NEXT -> "Sig.";
                    case EditorInfo.IME_ACTION_SEND -> "Enviar";
                    case EditorInfo.IME_ACTION_DONE -> "Listo";
                    case EditorInfo.IME_ACTION_GO -> "Ir";
                    default -> "Intro";
                };
                key(line,label,1.75f,ACCENT,this::enter,null);
            }
        }
    }
    private GradientDrawable tile(int color){
        GradientDrawable d=new GradientDrawable();d.setCornerRadius(px(8));d.setColor(color);return d;
    }
    private void key(LinearLayout row,String text,float weight,int bg,Runnable tap,Runnable hold){
        TextView k=new TextView(this);
        k.setText(text);k.setTextColor(bg==ACCENT?BG:TEXT);k.setGravity(Gravity.CENTER);
        k.setSingleLine(true);k.setIncludeFontPadding(false);k.setSoundEffectsEnabled(false);
        k.setTextSize(TypedValue.COMPLEX_UNIT_DIP,text.length()>3?13:(text.length()>1?15:20));
        if(text.length()>3)k.setAutoSizeTextTypeUniformWithConfiguration(10,15,1,TypedValue.COMPLEX_UNIT_DIP);
        k.setContentDescription(text.equals("⌫")?"Borrar":text.equals("↑")?"Mayúsculas":text);
        StateListDrawable states=new StateListDrawable();
        states.addState(new int[]{android.R.attr.state_pressed},tile(bg==ACCENT?0xffffddce:0xff60739b));
        states.addState(new int[]{},tile(bg));
        k.setBackground(states);k.setPadding(0,0,0,0);
        k.setOnClickListener(v->tap.run());
        if(hold!=null)k.setOnLongClickListener(v->{hold.run();return true;});
        if(text.equals("⌫"))k.setOnTouchListener((v,e)->{
            if(e.getActionMasked()!=MotionEvent.ACTION_DOWN&&e.getActionMasked()!=MotionEvent.ACTION_MOVE)cancelRepeat();
            return false;
        });
        LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(0,-1,weight);
        int margin=px(2.15f);lp.setMargins(margin,margin,margin,margin);row.addView(k,lp);
    }
}
