import fs from 'node:fs';
import {Resvg} from '@resvg/resvg-js';
import {execFileSync} from 'node:child_process';
const out='src/home/res/drawable-nodpi/';
const world=[
 ['#263473','#7764a9','#e8859f','#ff9959','#ffdaa0','#fffbd8','#f6a16e','#e15f62','#6a396e','#272b57','#151e3e','#0a1127','#ff9272','#6377cd'],
 ['#123b64','#397ba2','#79ced4','#a0ebe0','#ffdfbc','#ffffe8','#8adbd3','#50aebe','#3373a3','#204970','#132b4c','#091d36','#fffbd1','#44899e'],
 ['#070e2d','#222159','#5745a9','#9978df','#f2bada','#bce6ff','#b6a6fc','#8164cb','#523a9b','#2d2e68','#121e48','#050e2c','#b5a1ff','#6f71e2']
];
function draw(col,style){
 let seed=9401;
 const rand=()=> (seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296;
 const pieces=[];
 const add=s=>pieces.push(s);
 const n=x=>+x.toFixed(2)
 const p=(d,f,o=1)=>add('<path fill="'+f+'" opacity="'+n(o)+'" d="'+d+'"/>');
 const dot=(x,y,r,c,o=1)=>add('<circle cx="'+n(x)+'" cy="'+n(y)+'" r="'+n(r)+'" fill="'+c+'" opacity="'+n(o)+'"/>');
 const rec=(x,y,w,h,c,o=1)=>add('<rect x="'+n(x)+'" y="'+n(y)+'" width="'+n(w)+'" height="'+n(h)+'" rx="'+n(h*.46)+'" fill="'+c+'" opacity="'+n(o)+'"/>');
 const grad=(id,cols,radial=false,x2=0)=>{const kind=radial?'radialGradient':'linearGradient';add('<'+kind+' id="'+id+'" '+(radial?'':'x1="0" y1="0" x2="'+x2+'" y2="1"')+'>'+cols.map(([n,v,o])=>'<stop offset="'+n+'" stop-color="'+v+'" stop-opacity="'+(o??1)+'"/>').join('')+'</'+kind+'>')};
 const w=1728,h=1080,X=1175,Y=409,R=112;
 add('<svg width="1728" height="1080" viewBox="0 0 1728 1080" xmlns="http://www.w3.org/2000/svg"><defs>');
 grad('sky',[[0,col[0]],[.34,col[1]],[.64,col[2]],[.9,col[3]],[1,col[4]]],false,.09)
 grad('rays',[[0,col[4],.94],[.24,col[3],.72],[.65,col[3],.15],[1,col[3],0]],true)
 grad('sun',[[0,'#fffdea'],[.6,col[5]],[1,col[4]]])
 grad('water',[[0,col[12]],[.11,col[13]],[.42,col[9]],[1,col[11]]])
 grad('shine',[[0,col[5],.7],[.39,col[12],.38],[1,col[6],0]],true)
 grad('vignette',[[0,col[11],.34],[.28,col[11],0],[.65,col[11],0],[1,col[11],.62]])
 for(let j=0;j<5;j++)grad('m'+j,[[0,col[6+j]],[1,col[7+j]]],false,j%2?.18:-.14)
 add('</defs>');
 rec(-1,-1,w+3,610,'url(#sky)');rec(0,0,w,312,'url(#sky)',0);
 add('<rect width="1728" height="611" fill="url(#sky)"/>');
 for(let j=0;j<(style===2?680:125);j++){
  const x=w*rand(),y=rand()*468,a=rand()*(.83-y/720);
  dot(x,y,rand()*1.42+.22,'#f9fdff',a)
 }
 dot(X,Y,645,'url(#rays)');dot(X,Y,R,'url(#sun)');
 if(style===2){
  dot(X+43,Y-31,R*.98,col[1],.99)
  for(let k=0;k<2;k++)p('M'+(784+116*k)+' '+(212-86*k)+' l187 -63 -183 65Z','#d9ebfe',.6)
 }
 for(let i=0;i<40;i++){
  const x=rand()*2020-140,y=rand()*230+237,s=25+rand()**2*355,f=rand()*12+.4;
  p('M'+n(x)+' '+n(y)+' q'+n(s*.62)+' '+n(-f)+' '+n(s)+' '+n(-f*.39)+' q'+n(-s*.27)+' '+n(f*.89)+' '+n(-s)+' '+n(f*.39)+'Z',col[4],.08+rand()*.21)
 }
 // Distant ridges. Add small irregularities recursively between the large peaks.
 function ridge(points,jitter=10){
  let rr=[]
  function seg(a,b,z){
   if(b[0]-a[0]<3){rr.push(a);return}
   let mid=[(a[0]+b[0])/2,(a[1]+b[1])/2+z*(rand()*2-1)]
   seg(a,mid,z*.57);seg(mid,b,z*.57)
  }
  for(let i=1;i<points.length;i++)seg(points[i-1],points[i],jitter)
  rr.push(points.at(-1));return rr
 }
 const chain=(v)=>v.map(a=>n(a[0])+','+n(a[1])).join(' ')
 const mountains=(q,base,layer,jit,alpha=1)=>{
  const rr=ridge(q,jit);p('M'+chain(rr)+' L'+q.at(-1)[0]+' '+base+' '+q[0][0]+' '+base+'Z','url(#m'+layer+')',alpha);return rr
 }
 mountains([[0,396],[260,486],[385,438],[580,493],[816,342],[953,466],[996,435],[1074,491],[1283,530],[1425,424],[1550,305],[1728,433]],615,0,15,.8)
 mountains([[0,293],[196,416],[385,295],[467,377],[570,476],[718,408],[893,518],[945,505],[1022,536],[1227,575],[1480,491],[1600,425],[1728,493]],613,1,17)
 for(let [x,y,len] of [[385,295,175],[816,342,140],[1550,305,122]]){
  p('M'+x+','+y+' l'+n(.48*len)+' '+n(.39*len)+' -38 -14 14 33 -26 -21 16 34 -26 -29z',col[4],style===1?.82:.38)
 }
 mountains([[0,401],[151,436],[414,512],[568,488],[821,554],[884,581],[1150,601],[1367,548],[1480,498],[1568,530],[1728,483]],616,2,9)
 const ry=602;
 add('<rect y="602" width="1728" height="478" fill="url(#water)"/>')
 add('<ellipse cx="1179" cy="615" rx="417" ry="380" fill="url(#shine)"/>');
 for(let i=0;i<430;i++){
  const u=rand(),y=604+u*u*326,x=w*rand()
  rec(x,y,rand()*136+12,.4+u*2.2,rand()<.5?col[4]:col[11],.05+rand()*.15)
 }
 for(let i=0;i<390;i++){
  const u=rand()**2,y=603+u*241,x=X+(rand()+rand()-1)*(112+u*250);
  rec(x,y,3+rand()*(53+u*38),.6+rand()*(1.2+u*3),col[5],(.1+.67*rand())*(1-.87*u))
 }
 function pine(x,y,size,c){
  let pts=[[x,y-size]];const rows=8
  for(let j=1;j<=rows;j++){
   pts.push([x-size*(.018+j*.014)*(rand()*.49+.78),y-size*(1-j/(rows+1))])
   pts.push([x-size*j*.006,y-size*(1.06-j/(rows+1))])
  }
  p('M'+chain(pts.concat(pts.slice(1).reverse().map(a=>[2*x-a[0],a[1]])))+'Z',c);rec(x-size*.011,y-size*.58,size*.022,size*.59,c)
 }
 function island(q,base,layer,scale=1){
  let rr=mountains(q,base,layer,11)
  for(let j=0;j<rr.length;j+=1+Math.floor(rand()*3)){
   const [x,y]=rr[j];const z=scale*(7+rand()**3*36)*(Math.min(1,j*.08,(rr.length-j)*.08))
   pine(x,y+3,z,col[7+layer])
  }
 }
 island([[0,307],[188,411],[336,432],[461,479],[524,516],[689,573],[919,626],[984,637]],641,3,.78)
 island([[1293,635],[1399,606],[1482,583],[1562,512],[1664,490],[1728,399]],648,3,.64)
 for(let i=0;i<100;i++){
  const x=500+rand()*387,y=620-(887-x)*rand()*.092;
  dot(x,y,.7+rand()*1.45,rand()<.5?'#ffd8a0':'#ff9874',.7)
 }
 // Lighthouse and beacon
 let tx=1417,ty=602
 p('M1405 607l6-73h12l6 73z',col[9]);p('M1406 605l5-69h5l-2 69z','#ffd0a1')
 rec(1405,532,24,5,col[10]);rec(1409,519,16,13,col[10]);rec(1412,520,10,10,'#fff4ac')
 p('M1404 520l13-10 13 10z',col[10]);rec(1416,503,2,12,col[10]);dot(1417,525,48,'url(#shine)')
 p('M1412 523L1192 511 1192 541 1412 527z',col[4],.12);
 for(let i=0;i<7;i++){
  let x=970+rand()*134,y=303+rand()*84,s=5+rand()*13
  p('M'+n(x-s)+' '+n(y)+' q'+n(s*.5)+' -2 '+n(s)+' 4 q'+n(s*.5)+' -7 '+n(s)+' -5 q'+n(-s*.52)+' 0 '+n(-s)+' 8q'+n(-s*.56)+' -6 '+n(-s)+' -7z',col[9],.82)
 }
 island([[0,464],[200,520],[295,590],[521,678],[647,723],[797,761]],766,4,1.67);
 island([[1397,744],[1513,696],[1577,638],[1652,620],[1728,580]],762,4,1.35)
 p('M0 691Q253 637 380 740T730 848Q1123 918 1342 812T1728 682L1728 1080H0Z',col[11])
 for(let i=0;i<92;i++){const x=rand()*460;pine(x,757+.32*x,(1-x/590)*(65+rand()**2*452),col[11])}
 for(let i=0;i<67;i++){const x=rand()*254;pine(1728-x,726+x*.39,(1-x/302)*(120+rand()**2*389),col[11])}
 add('<rect width="1728" height="1080" fill="url(#vignette)"/></svg>')
 const data=pieces.join('')
 const dst=['bahia','fiordo','luna'][style]
 fs.writeFileSync('work/'+dst+'.svg',data);
 const img=new Resvg(data,{fitTo:{mode:'width',value:1600}}).render()
 const buf=img.asPng();fs.writeFileSync('checks/'+dst+'.png',buf)
 execFileSync('ffmpeg',['-v','error','-i','pipe:0','-vcodec','libwebp','-quality','91','-y',out+dst+'.webp'],{input:buf})
}
world.forEach(draw);
