from pathlib import Path
import hashlib,json,subprocess
src=next(Path('vendor').glob('android-*.erofs'))
cmap=json.loads(Path('tools/stock-map.json').read_text()); cs=cmap['chunkSize']; f=Path('work/os.erofs')
if not f.exists():
 dig=hashlib.sha256()
 with f.open('wb') as out,src.open('rb') as rd:
  for s in cmap['served']:
   rd.seek(cs*s)
   data=rd.read(cs)
   out.write(data);dig.update(data)
 assert dig.hexdigest()=='01e0208bc155720ff9e49173c8d628f0bef78cb06b5598c18a61a7cec1a8aa33'
 print('Sistema verificado')
subprocess.run(['tools/sys/usr/bin/fsck.erofs','--no-preserve-owner','--preserve-perms','--extract=work/lineage',str(f)],check=True)
