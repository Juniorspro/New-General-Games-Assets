import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
for (const name of ['bahia','fiordo','luna']){
 const f='src/home/res/drawable-nodpi/'+name+'.webp'
 const width=name==='bahia'?1600:920;
 const output='work/'+name+'-front.webp'
 execFileSync('convert',[f,'-resize',width+'x','-quality','78','-define','webp:method=6',output])
 console.log(name,fs.statSync(output).size)
}
