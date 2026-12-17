package local.aura.home;

import android.app.*;
import android.widget.ImageView;
import android.content.*;
import android.content.pm.*;
import android.content.res.*;
import android.graphics.*;
import android.graphics.drawable.*;
import android.os.*;
import android.view.*;
import android.view.inputmethod.*;
import android.widget.*;
import android.text.*;
import android.text.method.*;
import android.provider.Settings;
import android.util.TypedValue;

import java.text.*;
import java.util.*;
import java.math.*;
import java.io.*;

public final class Home extends Activity {
    private Desktop view;
    // A fixed, read-only switch from the local virtual tablet. Android chooses
    // the final rotation, so an app may still request landscape or portrait.
    private static class Tilt extends FileObserver {
        private static final String PATH="/dev/aura-orientation";
        final ContentResolver resolver;
        int prior=-1;
        Tilt(Context c){super(PATH,FileObserver.CLOSE_WRITE);resolver=c.getApplicationContext().getContentResolver();}
        public void onEvent(int kind,String file){refresh();}
        synchronized void refresh(){
            try(FileInputStream input=new FileInputStream(PATH)){
                int code=input.read();
                if(code!='0'&&code!='1')return;
                int next=code-'0';if(next==prior)return;
                if(prior<0&&Settings.System.getInt(resolver,Settings.System.USER_ROTATION,0)==next){
                    prior=next;return;
                }
                if(Settings.System.putInt(resolver,Settings.System.USER_ROTATION,next))prior=next;
            }catch(Exception ignored){}
        }
    }
    static Tilt tilt;
    private final BroadcastReceiver packageUpdates=new BroadcastReceiver(){
        public void onReceive(Context context,Intent change){
            if(page==ALL&&view!=null)view.refreshApps();
        }
    };
    @Override public void onDestroy(){
        unregisterReceiver(packageUpdates);super.onDestroy();
    }
    SharedPreferences store;
    Locale es=new Locale("es","AR");
    static final int WALL=0, ALL=1, NOTES=2, MATH=3, DRAW=4, CLOCK=5, COLOR=6, SYS=7, FILES=8, ABOUT=9;
    static final String[] NAMES={"Inicio","Apps","Notas","Calculadora","Dibujo","Reloj","Fondos","Ajustes","Archivos","Acerca de"};
    static final String[] PLACES={"Bahía","Fiordo","Luna"};
    static final int[] PAPERS={R.drawable.bahia,R.drawable.fiordo,R.drawable.luna};
    static final int[] ACCENT={0xffffb698,0xff8df0db,0xffc5bcff};
    static final int[] TILES={0xff9899ff,0xfff5f6fe,0xffffc355,0xff5878ed,0xfffa8170,0xff192036,0xff4dbdba,0xffaab8cd,0xff5f9bf9,0xffad96ff};
    static final int WHITE=0xfff8f9ff, SUB=0xb3f2f6ff, BASE=0xff101528, DK=0xff15203a;
    private int page=0,wall=0;
    private boolean returning;
    static String cap(String t){return t.isEmpty()?t:t.substring(0,1).toUpperCase()+t.substring(1);}
    @Override public void onCreate(Bundle b){
        super.onCreate(b);
        if(tilt==null){tilt=new Tilt(this);tilt.startWatching();tilt.refresh();}
        store=getSharedPreferences("aura",MODE_PRIVATE);
        wall=store.getInt("style",0);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON|WindowManager.LayoutParams.FLAG_FULLSCREEN);
        view=new Desktop();
        setContentView(view);
        IntentFilter packages=new IntentFilter(Intent.ACTION_PACKAGE_ADDED);
        packages.addAction(Intent.ACTION_PACKAGE_REPLACED);
        packages.addAction(Intent.ACTION_PACKAGE_REMOVED);
        packages.addDataScheme("package");
        registerReceiver(packageUpdates,packages);
    }
    @Override public void onWindowFocusChanged(boolean focus){
        super.onWindowFocusChanged(focus);
        if(focus)getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN|View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN|View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }
    @Override protected void onNewIntent(Intent i){super.onNewIntent(i);if(view!=null)view.setPage(WALL);}
    @Override protected void onResume(){super.onResume();view.start();if(returning){returning=false;view.refreshApps();}}
    @Override protected void onPause(){view.stop();super.onPause();}
    @Override public void onBackPressed(){goBack();}
    void goBack(){if(page!=WALL)view.setPage(WALL);}
    void toast(String text){Toast.makeText(this,text,Toast.LENGTH_SHORT).show();}
    void launch(Intent i){
        try{if(i==null)throw new ActivityNotFoundException();i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);returning=true;startActivity(i);}
        catch(Exception e){returning=false;toast("Esta app no está disponible");}
    }
    void startExternal(int item){
        if(item==SYS)launch(new Intent(Settings.ACTION_SETTINGS));
        if(item==FILES){
            Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
            try{startActivityForResult(i,132);}catch(ActivityNotFoundException x){toast("El selector de archivos no está disponible");}
        }
    }
    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        if(request!=132||result!=RESULT_OK||data==null||data.getData()==null)return;
        android.net.Uri uri=data.getData();
        try{
            String type=getContentResolver().getType(uri);
            if(type!=null&&type.startsWith("text/")){
                char[] block=new char[10000];int n;
                try(InputStreamReader reader=new InputStreamReader(getContentResolver().openInputStream(uri),"UTF-8")){n=reader.read(block);}
                new AlertDialog.Builder(this).setMessage(n<0?"(Archivo vacío)":new String(block,0,n)).setPositiveButton("Listo",null).show();
            }else if(type!=null&&type.startsWith("image/")){
                BitmapFactory.Options opts=new BitmapFactory.Options();opts.inJustDecodeBounds=true;
                try(InputStream in=getContentResolver().openInputStream(uri)){BitmapFactory.decodeStream(in,null,opts);}
                opts.inJustDecodeBounds=false;opts.inSampleSize=Math.max(1,Math.max(opts.outWidth,opts.outHeight)/800);
                ImageView preview=new ImageView(this);preview.setAdjustViewBounds(true);
                try(InputStream in=getContentResolver().openInputStream(uri)){preview.setImageBitmap(BitmapFactory.decodeStream(in,null,opts));}
                new AlertDialog.Builder(this).setView(preview).setPositiveButton("Listo",null).show();
            }else launch(new Intent(Intent.ACTION_VIEW).setDataAndType(uri,type).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
        }catch(Exception x){toast("No se pudo abrir el archivo");}
    }
    static class App {
        String name,pkg;
        Intent intent;
        Drawable icon;
    }
    static class Hot {
        RectF r;Runnable tap;String title;
        Hot(RectF r,String title,Runnable tap){this.r=r;this.tap=tap;this.title=title;}
    }
    final class Desktop extends FrameLayout {
        float unit=1,w,h,top,bottom,inLeft,inRight;
        boolean wide;
        int inT=0,inB=0,inL=0,inR=0,ime=0;
        final ArrayList<Hot> hits=new ArrayList<>();
        final ArrayList<App> apps=new ArrayList<>();
        final Paint brush=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.DITHER_FLAG|Paint.FILTER_BITMAP_FLAG);
        final Typeface reg=Typeface.create("sans-serif",Typeface.NORMAL),medium=Typeface.create("sans-serif-medium",Typeface.NORMAL),light=Typeface.create("sans-serif-light",Typeface.NORMAL),bold=Typeface.create("sans-serif",Typeface.BOLD);
        final SimpleDateFormat clock=new SimpleDateFormat("HH:mm",es), date=new SimpleDateFormat("EEEE d 'de' MMMM",es);
        Canvas c;
        Bitmap bg;
        Bitmap[] preview=new Bitmap[3];
        boolean running,moved;
        float x0,y0,hScroll,dragStart,maxScroll;
        long pressTime;
        Hot pressed;
        EditText field;
        String query="";
        float inY;
        long minute=-1;
        String zone="UTC";
        void syncZone(){
            try{
                String name=(String)Class.forName("android.os.SystemProperties").getMethod("get",String.class,String.class).invoke(null,"persist.sys.timezone","UTC");
                if(!name.equals(zone)){zone=name;TimeZone z=TimeZone.getTimeZone(name);clock.setTimeZone(z);date.setTimeZone(z);minute=-1;}
            }catch(Exception ignored){}
        }
        final Runnable tick=new Runnable(){@Override public void run(){if(!running)return;
            long ms=System.currentTimeMillis();
            if(page==WALL){syncZone();if(ms/60000!=minute){minute=ms/60000;invalidate();}}
            if(page==CLOCK)invalidate();
            postDelayed(this,page==CLOCK&&timerSince>0?100:1200);
        }};
        Desktop(){
            super(Home.this);setWillNotDraw(false);setFocusable(true);setClickable(true);
            setOnApplyWindowInsetsListener((v,i)->{
                inT=inL=inR=inB=0;
                ime=i.getSystemWindowInsetBottom()>90?i.getSystemWindowInsetBottom():0;invalidate();return i;
            });
            entry=store.getString("answer","0");newNumber=!entry.equals("0");
            loadPaper();
            setContentDescription("Aura. Deslizá hacia arriba para ver tus aplicaciones.");
        }
        void loadPaper(){bg=BitmapFactory.decodeResource(getResources(),PAPERS[wall]);}
        void start(){running=true;removeCallbacks(tick);post(tick);requestApplyInsets();}
        void stop(){running=false;removeCallbacks(tick);persist();}
        void persist(){
            if(page==NOTES&&field!=null)store.edit().putString("memo",field.getText().toString()).apply();
            if(page==DRAW&&ink!=null&&changed){
                changed=false;try(FileOutputStream f=openFileOutput("draw.png",MODE_PRIVATE)){ink.compress(Bitmap.CompressFormat.PNG,90,f);}catch(IOException e){toast("No se pudo guardar el dibujo");}
            }
            if(page==MATH)store.edit().putString("answer",entry).apply();
        }
        void setPage(int v){
            if(v==SYS){startExternal(v);return;}
            persist();hScroll=0;maxScroll=0;pressed=null;query="";hits.clear();
            if(field!=null){((InputMethodManager)getSystemService(INPUT_METHOD_SERVICE)).hideSoftInputFromWindow(field.getWindowToken(),0);removeView(field);field=null;}
            page=v;
            if(page==ALL){refreshApps();edit(false);}
            if(page==NOTES)edit(true);
            if(page==COLOR)for(int i=0;i<3;i++)if(preview[i]==null){
                BitmapFactory.Options bo=new BitmapFactory.Options();bo.inSampleSize=4;
                preview[i]=BitmapFactory.decodeResource(getResources(),PAPERS[i],bo);
            }
            setContentDescription("Aura · "+NAMES[v]);if(running)start();invalidate();
        }
        void edit(boolean notes){
            EditText t=new EditText(Home.this);field=t;t.setBackgroundColor(0);t.setTextColor(WHITE);t.setHintTextColor(0x91e5ebff);
            t.setHint(notes?"Escribí algo…":"Buscar aplicaciones");
            t.setTypeface(reg);t.setPadding(0,0,0,0);
            t.setGravity(Gravity.LEFT|(notes?Gravity.TOP:Gravity.CENTER_VERTICAL));
            if(notes){
                t.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_FLAG_MULTI_LINE|InputType.TYPE_TEXT_FLAG_CAP_SENTENCES|InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
                t.setText(store.getString("memo",""));t.setLineSpacing(2,1.23f);t.setSelection(t.length());
                t.setFilters(new InputFilter[]{new InputFilter.LengthFilter(32000)});
            }else{
                t.setSingleLine();t.setImeOptions(EditorInfo.IME_ACTION_SEARCH);
                t.addTextChangedListener(new TextWatcher(){
                    public void beforeTextChanged(CharSequence s,int a,int b,int z){}
                    public void onTextChanged(CharSequence s,int a,int b,int z){query=s.toString().trim().toLowerCase(es);hScroll=0;Desktop.this.invalidate();}
                    public void afterTextChanged(Editable e){}
                });
            }
            t.setImeOptions(t.getImeOptions()|EditorInfo.IME_FLAG_NO_EXTRACT_UI|EditorInfo.IME_FLAG_NO_FULLSCREEN);
            addView(t,new FrameLayout.LayoutParams(40,40));requestFocus();
        }
        void placeEdit(float l,float t,float sw,float sh,float sz){
            if(field==null)return;
            FrameLayout.LayoutParams lp=(FrameLayout.LayoutParams)field.getLayoutParams();
            int x=(int)(l*unit),y=(int)(t*unit),ww=(int)(sw*unit),hh=(int)(sh*unit);
            if(lp.leftMargin!=x||lp.topMargin!=y||lp.width!=ww||lp.height!=hh){
                lp.width=ww;lp.height=hh;lp.leftMargin=x;lp.topMargin=y;
                field.setTextSize(TypedValue.COMPLEX_UNIT_PX,sz*unit);
                field.setLayoutParams(lp);
            }
        }
        int refreshID=0;
        void refreshApps(){
            int request=++refreshID;
            if(page!=ALL)return;
            new Thread(()->{
                ArrayList<App> more=new ArrayList<>();
                PackageManager pm=getPackageManager();
                Intent search=new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
                for(ResolveInfo ri:pm.queryIntentActivities(search,0)){
                    String pkg=ri.activityInfo.packageName;
                    if(pkg.equals(getPackageName())||pkg.equals("com.android.settings")||pkg.equals("com.android.documentsui"))continue;
                    try{
                        App a=new App();a.pkg=pkg;a.name=ri.loadLabel(pm).toString();a.icon=ri.loadIcon(pm);
                        a.intent=Intent.makeMainActivity(new ComponentName(pkg,ri.activityInfo.name));more.add(a);
                    }catch(Exception ignored){}
                }
                Collections.sort(more,(a,b)->a.name.compareToIgnoreCase(b.name));
                post(()->{if(request!=refreshID)return;apps.clear();apps.addAll(more);invalidate();});
            },"AuraApps").start();
        }
        void paint(int color){brush.setColor(color);brush.setStyle(Paint.Style.FILL);brush.setShader(null);brush.setShadowLayer(0,0,0,0);}
        void text(String s,float x,float y,float size,Typeface face,int color,Paint.Align align){
            paint(color);brush.setTextAlign(align);brush.setTypeface(face);brush.setTextSize(size);
            if(page==WALL)brush.setShadowLayer(4,0,1,0x4a090e25);
            c.drawText(s,x,y,brush);
        }
        void tx(String s,float x,float y,float size,Typeface f,int color){text(s,x,y,size,f,color,Paint.Align.LEFT);}
        void mid(String s,float x,float y,float size,Typeface f,int color){text(s,x,y,size,f,color,Paint.Align.CENTER);}
        void rect(float x,float y,float dx,float dy,float r,int k){paint(k);c.drawRoundRect(x,y,x+dx,y+dy,r,r,brush);}
        void edge(float x,float y,float dx,float dy,float r,int k,float line){paint(k);brush.setStyle(Paint.Style.STROKE);brush.setStrokeWidth(line);c.drawRoundRect(x,y,x+dx,y+dy,r,r,brush);}
        void line(float a,float b,float d,float e,int color,float thick){paint(color);brush.setStrokeCap(Paint.Cap.ROUND);brush.setStrokeWidth(thick);c.drawLine(a,b,d,e,brush);}
        void circle(float x,float y,float r,int color){paint(color);c.drawCircle(x,y,r,brush);}
        void hit(float l,float t,float width,float height,String title,Runnable tap){hits.add(new Hot(new RectF(l,t,l+width,t+height),title,tap));}
        void art(Bitmap img,float l,float t,float width,float height,float r){
            float scale=Math.max(width/img.getWidth(),height/img.getHeight());
            int dx=(int)(width/scale),dy=(int)(height/scale),x=(int)((img.getWidth()-dx)*.665),y=(img.getHeight()-dy)/2;
            RectF dst=new RectF(l,t,l+width,t+height);
            if(r>0){c.save();Path path=new Path();path.addRoundRect(dst,r,r,Path.Direction.CW);c.clipPath(path);}
            paint(WHITE);c.drawBitmap(img,new Rect(x,y,x+dx,y+dy),dst,brush);
            if(r>0)c.restore();
        }
        void icon(int id,float x,float y,float s){
            c.save();c.translate(x,y);c.scale(s/64f,s/64f);
            rect(0,2,64,64,19,0x2c182043);rect(0,0,64,64,19,TILES[id]);edge(.5f,.5f,63,63,18,0x30ffffff,1);
            switch(id){
                case ALL:for(int i=0;i<4;i++)rect(14+20*(i%2),14+20*(i/2),16,16,5,new int[]{0xff5d6bdf,0xfffd805d,0xffefac38,0xff209e8f}[i]);break;
                case NOTES:rect(14,12,36,41,5,WHITE);rect(15,12,34,7,2,0xffffdd8a);for(int i=0;i<3;i++)line(21,27+i*8,i==2?32:42,27+i*8,0xffbe8137,2.6f);break;
                case MATH:
                    line(14,21,26,21,WHITE,3.3f);line(20,15,20,27,WHITE,3.3f);line(38,21,50,21,WHITE,3.3f);
                    line(15,38,25,48,WHITE,3.3f);line(15,48,25,38,WHITE,3.3f);
                    line(38,40,50,40,WHITE,3.3f);line(38,46,50,46,WHITE,3.3f);break;
                case DRAW:
                    c.rotate(39,32,32);rect(25,8,14,40,4,WHITE);rect(25,10,14,7,3,0xffffd183);
                    Path p=new Path();p.moveTo(25,45);p.lineTo(32,56);p.lineTo(39,45);p.close();paint(WHITE);c.drawPath(p,brush);line(32,53,32,55,DK,3);break;
                case CLOCK:
                    circle(32,32,23,WHITE);
                    for(int j=0;j<12;j++){line(32,12,32,14,0xff6a7a99,1.4f);c.rotate(30,32,32);}
                    Calendar now=Calendar.getInstance();
                    c.save();c.rotate(30*now.get(Calendar.HOUR)+now.get(Calendar.MINUTE)/2f,32,32);line(32,32,32,21,DK,3.5f);c.restore();
                    c.rotate(now.get(Calendar.MINUTE)*6,32,32);line(32,32,32,16,DK,2.6f);circle(32,32,2.5f,0xfff17046);break;
                case COLOR:rect(10,14,44,36,6,0xffd3fff2);circle(39,25,6,0xffffa664);
                    Path m=new Path();m.moveTo(12,45);m.lineTo(25,27);m.lineTo(34,40);m.lineTo(42,33);m.lineTo(53,45);m.close();paint(0xff28768d);c.drawPath(m,brush);break;
                case SYS:
                    for(int j=0;j<8;j++){rect(27,8,10,13,2,DK);c.rotate(45,32,32);}
                    circle(32,32,19,DK);circle(32,32,9,TILES[id]);break;
                case FILES:rect(10,15,19,12,4,0xffd8f1ff);rect(10,19,44,30,5,0xffc7e3ff);rect(10,25,44,26,5,WHITE);break;
                case ABOUT:line(15,48,32,16,WHITE,7);line(32,16,49,48,WHITE,7);circle(32,43,4,WHITE);break;
            }
            c.restore();
        }
        void tile(int id,float x,float y,float step,float size,App app){
            if(app==null) icon(id,x-size/2,y,size);
            else if(app.icon!=null){
                int l=Math.round(x-size/2),t=Math.round(y);app.icon.setBounds(l,t,l+Math.round(size),t+Math.round(size));app.icon.draw(c);
            }
            String label=app==null?NAMES[id]:app.name;
            float fs=Math.min(13.2f,step*.137f);
            brush.setTextSize(fs);brush.setTypeface(medium);
            if(brush.measureText(label)>step-3){int k=brush.breakText(label,true,step-13,null);label=label.substring(0,Math.max(1,k))+"…";}
            mid(label,x,y+size+18,fs,medium,WHITE);
            hit(x-step*.48f,y-6,step*.96f,size+28,label,()->{if(app==null)setPage(id);else launch(app.intent);});
        }
        void mark(float x,float y,float z,int f){
            c.save();c.translate(x,y);c.scale(z,z);line(0,16,9,0,f,3.3f);line(9,0,18,16,f,3.3f);circle(9,14,2.3f,f);c.restore();
        }
        void drawHome(){
            art(bg,0,0,w,h,0);
            Date d=new Date();float t=top+Math.min(h*.08f,32);
            float left=inLeft+(wide?38:24);
            if(wide){
                mark(left+2,t+2,.78f,WHITE);tx("A U R A",left+25,t+14,12,medium,WHITE);
                float f=Math.min(100,(bottom-top)*.237f);
                tx(clock.format(d),left-4,t+f+16,f,light,WHITE);
                tx(cap(date.format(d)),left+1,t+f+45,18,reg,WHITE);
            }else{
                mark(w/2-9,t,.88f,WHITE);
                mid(clock.format(d),w/2,t+110,91,light,WHITE);
                mid(cap(date.format(d)),w/2,t+143,17,reg,WHITE);
            }
            float dx=w-inRight-72,dy=top+19;
            rect(dx,dy,49,35,19,0x350d1334);edge(dx,dy,49,35,19,0x26ffffff,1);
            for(int i=0;i<3;i++)circle(dx+16+i*8,dy+17.5f,1.8f,WHITE);
            hit(dx-4,dy-5,57,45,"Personalizar",()->setPage(COLOR));
            int[] ids=wide?new int[]{FILES,NOTES,MATH,DRAW,CLOCK,SYS,ALL}:new int[]{NOTES,MATH,DRAW,CLOCK,ALL};
            float step=Math.min(94,(w-inLeft-inRight-24)/ids.length);
            float size=Math.min(53,step*.63f);
            float y=bottom-size-42;
            for(int i=0;i<ids.length;i++)tile(ids[i],w/2+(i-(ids.length-1)/2f)*step,y,step,size,null);
            if(!wide){
                float sy=y-70;
                rect(w/2-62,sy,124,36,20,0x560d1633);edge(w/2-62,sy,124,36,20,0x35ffffff,1);
                line(w/2-39,sy+19,w/2-34,sy+14,WHITE,1.6f);line(w/2-34,sy+14,w/2-29,sy+19,WHITE,1.6f);
                mid("Ver apps",w/2+11,sy+23,13,medium,WHITE);
                hit(w/2-60,sy-5,120,46,"Ver apps",()->setPage(ALL));
            }
        }
        float header(String label){
            float l=inLeft+20,y=top+25;
            circle(l+19,y,19,0x16ffffff);line(l+22,y-6,l+16,y,WHITE,2);line(l+16,y,l+22,y+6,WHITE,2);
            tx(label,l+54,y+8,23,medium,WHITE);
            hit(l-6,y-23,49,46,"Volver",()->setPage(WALL));return y+37;
        }
        void drawer(){
            float y=header("Aplicaciones"),left=inLeft+23,right=w-inRight-23;
            float fieldX=wide?w*.48f:left,fieldY=wide?top+5:y-3;
            rect(fieldX,fieldY,right-fieldX,41,23,0x14ffffff);
            edge(fieldX+15,fieldY+12,13,13,7,SUB,1.8f);line(fieldX+26,fieldY+23,fieldX+32,fieldY+29,SUB,1.9f);
            placeEdit(fieldX+45,fieldY,right-fieldX-57,41,15);
            if(!wide)y+=52;
            int[] ids={FILES,SYS,MATH,NOTES,DRAW,CLOCK,COLOR,ABOUT};
            int cols=Math.max(3,(int)((right-left)/83));
            float step=(right-left)/cols;
            int n=0;inY=y;
            c.save();c.clipRect(left-5,y-4,right+5,bottom);
            for(int i=0;i<ids.length+apps.size();i++){
                App a=i<ids.length?null:apps.get(i-ids.length);int id=a==null?ids[i]:-1;
                String name=a==null?NAMES[id]:a.name;
                if(!name.toLowerCase(es).contains(query))continue;
                float cy=y+10+n/cols*94-hScroll;
                if(cy+69>y&&cy<bottom)tile(id,left+step*(.5f+n%cols),cy,step,49,a);
                n++;
            }
            c.restore();
            if(n==0)mid("No hay coincidencias",w/2,y+76,17,reg,SUB);
            maxScroll=Math.max(0,((n+cols-1)/cols)*94-(bottom-y));
            if(hScroll>maxScroll){hScroll=maxScroll;invalidate();}
        }
        void palette(){
            float y=header("Fondos"),left=inLeft+21,d=(w-inLeft-inRight-66)/3;
            float ph=Math.min(d*(wide?.78f:1.72f),bottom-y-54);
            for(int i=0;i<3;i++){
                float x=left+i*(d+12);
                art(preview[i],x,y,d,ph,15);int j=i;
                if(wall==i){
                    edge(x-2,y-2,d+4,ph+4,17,ACCENT[wall],2.2f);
                    circle(x+d-20,y+22,12,WHITE);line(x+d-26,y+22,x+d-21,y+26,DK,2);line(x+d-21,y+26,x+d-15,y+18,DK,2);
                }
                mid(PLACES[i],x+d/2,y+ph+26,15,medium,wall==i?ACCENT[wall]:WHITE);
                hit(x,y,d,ph+32,PLACES[i],()->{wall=j;store.edit().putInt("style",j).apply();loadPaper();setPage(WALL);});
            }
        }
        String entry="0",op="",history="";
        BigDecimal acc=BigDecimal.ZERO;
        boolean newNumber=false;
        BigDecimal value(){return new BigDecimal(entry);}
        String fmt(BigDecimal v){
            String result=v.round(new MathContext(13,RoundingMode.HALF_UP)).stripTrailingZeros().toPlainString();
            if(result.length()>26)throw new ArithmeticException();
            return result;
        }
        void apply(){
            BigDecimal b=value();
            if(!op.isEmpty()){
                history=fmt(acc)+" "+op+" "+fmt(b)+" =";
                switch(op){
                    case "+":b=acc.add(b);break;
                    case "−":b=acc.subtract(b);break;
                    case "×":b=acc.multiply(b);break;
                    case "÷":b=acc.divide(b,MathContext.DECIMAL64);break;
                }
            }
            acc=b;entry=fmt(b);op="";newNumber=true;
        }
        void digit(String key){
            if(key.equals("C")){entry="0";op=history="";acc=BigDecimal.ZERO;newNumber=false;invalidate();return;}
            try{
                if("0123456789.".contains(key)){
                    if(newNumber){entry="0";if(op.isEmpty())history="";newNumber=false;}
                    if(key.equals(".")){if(!entry.contains("."))entry+=".";}
                    else if(entry.length()<14)entry=entry.equals("0")?key:entry+key;
                }else if(key.equals("←")){
                    if(!newNumber)entry=entry.length()<=1||entry.length()==2&&entry.startsWith("-")?"0":entry.substring(0,entry.length()-1);
                }else if(key.equals("±")){entry=fmt(value().negate());newNumber=false;}
                else if(key.equals("%")){entry=fmt(value().movePointLeft(2));}
                else if(key.equals("=")){if(!newNumber||op.isEmpty())apply();}
                else{
                    if(!newNumber||op.isEmpty())apply();
                    op=key;history=entry+" "+key;newNumber=true;
                }
            }catch(Exception ex){entry="0";history="Operación no válida";op="";newNumber=true;acc=BigDecimal.ZERO;}
            invalidate();
        }
        void calc(){
            float y=header("Calculadora");
            float l=wide?w*.46f:inLeft+17,rt=w-inRight-17;
            float topY=wide?y-4:y+106;
            float step=(rt-l)/4,rh=Math.min(78,(bottom-topY-6)/5);
            float end=wide?l-24:rt-10,ty=wide?(bottom+y)/2+10:topY-24;
            float s=Math.min(56,(end-22)*1.72f/Math.max(1,entry.length()));
            text(history.replace('.',','),end,ty-60,Math.min(16,(end-20)*1.7f/Math.max(1,history.length())),reg,SUB,Paint.Align.RIGHT);
            text(entry.replace('.',','),end,ty,s,light,WHITE,Paint.Align.RIGHT);
            String[] keys={"C","±","%","÷","7","8","9","×","4","5","6","−","1","2","3","+","←","0",".","="};
            for(int i=0;i<20;i++){
                float x=l+i%4*step,b=topY+i/4*rh;
                String key=keys[i];
                rect(x+3,b+3,step-6,rh-6,Math.min(18,rh*.4f),i==19?ACCENT[wall]:i%4==3?0xff353c57:i<3?0xff2f354c:0xff222940);
                mid(key.equals(".")?",":key,x+step/2,b+rh/2+7,21,medium,i==19?DK:i%4==3?ACCENT[wall]:WHITE);
                hit(x,b,step,rh,key,()->digit(key));
            }
        }
        long timerSince=0,savedMs=0;
        void timer(){
            float y=header("Reloj"),base=y+(bottom-y)*.42f;
            long elapsed=savedMs+(timerSince>0?SystemClock.elapsedRealtime()-timerSince:0);
            mid("CRONÓMETRO",w/2,base-86,13,medium,ACCENT[wall]);
            String value=String.format(Locale.US,"%02d:%02d.%d",elapsed/60000,elapsed/1000%60,elapsed/100%10);
            mid(value,w/2,base,Math.min(84,w/5f),light,WHITE);
            float a=w/2-144,b=base+47;
            rect(a,b,134,49,24,0x15ffffff);rect(a+154,b,134,49,24,ACCENT[wall]);
            mid("Reiniciar",a+67,b+31,16,medium,WHITE);
            mid(timerSince>0?"Pausar":elapsed>0?"Seguir":"Iniciar",a+221,b+31,16,medium,DK);
            hit(a,b,134,49,"Reiniciar",()->{savedMs=timerSince=0;invalidate();});
            hit(a+154,b,134,49,"Iniciar o pausar",()->{if(timerSince>0){savedMs=elapsed;timerSince=0;}else timerSince=SystemClock.elapsedRealtime();start();});
        }
        Bitmap ink;
        Canvas sketch;
        float inkX,inkY;
        int inkColor=0;
        int[] crayons={0xff1f3054,0xff4976f4,0xff169578,0xffff9849,0xffef4b67,0xfffcfaff};
        RectF panel=new RectF();
        boolean changed,writing;
        void doodle(){
            float y=header("Dibujo");
            if(ink==null){
                ink=Bitmap.createBitmap(1080,720,Bitmap.Config.ARGB_8888);
                sketch=new Canvas(ink);sketch.drawColor(crayons[5]);
                Bitmap restore=BitmapFactory.decodeFile(getFileStreamPath("draw.png").getAbsolutePath());
                if(restore!=null)sketch.drawBitmap(restore,0,0,null);
            }
            float iw=Math.min(w-inRight-inLeft-38,(bottom-y-55)*1.5f),ih=iw*2/3;
            float p0=(bottom-y-ih-55)/2+y;
            panel.set((w-iw)/2,p0,(w+iw)/2,p0+ih);
            paint(WHITE);c.drawBitmap(ink,null,panel,brush);
            float sy=p0+ih+29;
            for(int i=0;i<6;i++){
                int color=i;float x=w/2+(i-2.5f)*41;
                if(i==inkColor)circle(x,sy,17,0xff8990a9);
                circle(x,sy,13,crayons[i]);edge(x-13,sy-13,26,26,13,0x32ffffff,1);
                hit(x-20,sy-21,40,42,"Color",()->{inkColor=color;invalidate();});
            }
            float rt=w-inRight-55;
            mid("Limpiar",rt,top+30,14,medium,ACCENT[wall]);
            hit(rt-43,top+6,86,39,"Limpiar",()->new AlertDialog.Builder(Home.this).setMessage("¿Borrar el dibujo?").setNegativeButton("Cancelar",null).setPositiveButton("Borrar",(d,i)->{sketch.drawColor(crayons[5]);changed=true;invalidate();}).show());
        }
        void stroke(float x,float y,boolean init){
            float px=(x-panel.left)/panel.width()*1080, py=(y-panel.top)/panel.height()*720;
            paint(crayons[inkColor]);brush.setStrokeCap(Paint.Cap.ROUND);brush.setStrokeWidth(inkColor==5?57:10);
            if(init)sketch.drawCircle(px,py,brush.getStrokeWidth()/2,brush);else sketch.drawLine(inkX,inkY,px,py,brush);
            inkX=px;inkY=py;changed=true;invalidate();
        }
        void about(){
            float y=header("Acerca de Aura");
            float x=w/2;float s=bottom-y;
            mark(x-22,y+s*.13f,2.4f,ACCENT[wall]);
            mid("Aura 64",x,y+s*.13f+86,31,medium,WHITE);
            mid("Android "+Build.VERSION.RELEASE+"   ·   API "+Build.VERSION.SDK_INT+"   ·   ARM64",x,y+s*.13f+120,15,reg,SUB);
            mid("AOSP     /     unkernel",x,y+s*.13f+149,14,reg,SUB);
            mid("Escritorio local  1.0",x,y+s*.13f+179,13,reg,SUB);
        }
        void files(){
            float y=header("Archivos");
            float x=inLeft+24, ww=w-x-inRight-24;
            float sh=Math.min(82,(bottom-y-15)/3);
            int[] items={NOTES,DRAW,FILES};
            String[] names={"Nota","Dibujo","Explorar dispositivo"};
            String memo=store.getString("memo","");
            long picture=getFileStreamPath("draw.png").length();
            String[] details={memo.length()>0?memo.length()+" caracteres":"Escribir una nota",picture>0?"PNG  ·  "+(picture+1023)/1024+" KB":"Crear un dibujo","Almacenamiento de Android"};
            for(int i=0;i<items.length;i++){
                int id=items[i];float yy=y+i*sh,offset=(sh-6)*.5f;
                rect(x,yy,ww,sh-6,14,0x10ffffff);
                float iconSize=Math.min(44,sh*.64f);
                icon(id,x+15,yy+offset-iconSize/2,iconSize);
                tx(names[i],x+74,yy+offset-1,17,medium,WHITE);
                tx(details[i],x+74,yy+offset+18,13,reg,SUB);
                float end=x+ww-23;line(end-5,yy+offset-5,end,yy+offset,SUB,2);line(end-5,yy+offset+5,end,yy+offset,SUB,2);
                hit(x,yy,ww,sh-6,names[i],()->{if(id==FILES)startExternal(FILES);else setPage(id);});
            }
        }
        void memo(){
            float y=header("Notas");
            float b=ime>0?h-ime/unit:bottom;
            float width=w-inLeft-inRight-42,hh=Math.max(42,b-y-12);
            rect(inLeft+21,y,width,hh,16,0x11ffffff);
            placeEdit(inLeft+38,y+12,width-34,hh-21,18);
            mid("Listo",w-inRight-53,top+30,16,medium,ACCENT[wall]);
            hit(w-inRight-98,top,86,47,"Listo",()->setPage(WALL));
        }
        @Override protected void onDraw(Canvas canvas){
            c=canvas;wide=getWidth()>=getHeight();hits.clear();
            unit=wide?Math.min(getWidth()/702f,getHeight()/415f):Math.min(getWidth()/388f,getHeight()/666f);
            if(unit<=0)return;
            w=getWidth()/unit;h=getHeight()/unit;
            top=Math.max(16,inT/unit+5);bottom=h-Math.max(7,inB/unit+3);
            inLeft=inL/unit;inRight=inR/unit;
            c.save();c.scale(unit,unit);
            c.drawColor(BASE);
            switch(page){
                case WALL:drawHome();break;
                case ALL:drawer();break;
                case NOTES:memo();break;
                case FILES:files();break;
                case MATH:calc();break;
                case DRAW:doodle();break;
                case CLOCK:timer();break;
                case COLOR:palette();break;
                case ABOUT:about();break;
            }
            if(pressed!=null&&!moved){paint(0x18ffffff);c.drawRoundRect(pressed.r,13,13,brush);}
            c.restore();c=null;
        }
        Hot target(float x,float y){for(Hot hit:hits)if(hit.r.contains(x,y))return hit;return null;}
        @Override public boolean onTouchEvent(MotionEvent ev){
            float x=ev.getX()/unit,y=ev.getY()/unit;
            switch(ev.getActionMasked()){
                case MotionEvent.ACTION_DOWN:
                    x0=x;y0=y;dragStart=hScroll;moved=false;pressTime=ev.getEventTime();
                    writing=page==DRAW&&panel.contains(x,y);
                    if(writing)stroke(x,y,true);else pressed=target(x,y);invalidate();return true;
                case MotionEvent.ACTION_MOVE:
                    if(writing){stroke(x,y,false);return true;}
                    if(Math.abs(x-x0)>9||Math.abs(y-y0)>9)moved=true;
                    if(page==ALL&&moved&&y0>inY)hScroll=Math.max(0,Math.min(maxScroll,dragStart+y0-y));
                    if(moved)invalidate();return true;
                case MotionEvent.ACTION_UP:
                    if(writing){stroke(x,y,false);writing=false;return true;}
                    if(page==WALL&&y0-y>36)setPage(ALL);
                    else if(page==ALL&&dragStart<1&&y-y0>54)setPage(WALL);
                    else if(!moved&&pressed!=null&&pressed.r.contains(x,y))pressed.tap.run();
                    else if(page==WALL&&!moved&&ev.getEventTime()-pressTime>=480)setPage(COLOR);
                    pressed=null;invalidate();performClick();return true;
                case MotionEvent.ACTION_CANCEL:writing=false;pressed=null;invalidate();return true;
            }
            return true;
        }
        @Override public boolean performClick(){super.performClick();return true;}
    }
}
