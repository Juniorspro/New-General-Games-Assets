"""Build the immutable read-only system pack in first-access order, never from a writable disk."""
from pathlib import Path
import csv,sys,json,hashlib,base64,shutil,struct,gzip,math
tag,trace,folder=sys.argv[1:4]
root=Path(folder)
root.mkdir(parents=True,exist_ok=True)
cs=65536
group=64
fsize=group*cs
meta=json.loads(Path('work/'+tag+'.json').read_text())
full=meta['size']
blocks=math.ceil(full/cs)
assert blocks<65536
end=full//cs
first={0:0}
with open('work/'+trace+'.csv') as file:
 for row in csv.reader(file):
  ms,start,last=map(int,row)
  assert 0<=start<=last<full
  for i in range(start//cs,last//cs+1):
   if i<end:first.setdefault(i,ms)
# Keep the last short block at EOF. The guest sees the original byte order.
order=list(first)
boot=math.ceil(len(order)/group)
if len(sys.argv)>4:
 with open('work/'+sys.argv[4]+'.csv') as extra:
  for row in csv.reader(extra):
   ms,start,last=map(int,row)
   for i in range(start//cs,last//cs+1):
    if i<end and i not in first:
     first[i]=ms;order.append(i)
order.extend(i for i in range(blocks) if i not in first)
assert sorted(order)==list(range(blocks))
packHash=hashlib.sha256()
perm=[0]*blocks
parts=[]
segment=524288
sub=bytearray()
src=Path('work')/meta['file']
assert hashlib.file_digest(src.open('rb'),'sha256').hexdigest()==meta['hash']
with src.open('rb') as f:
 for i in range(0,len(order),group):
  part=bytearray()
  for n,k in enumerate(order[i:i+group]):
   f.seek(k*cs);part+=f.read(cs)
   perm[k]=i+n
  idx=i//group
  sha=hashlib.sha256(part).hexdigest()
  parts.append(sha)
  for start in range(0,len(part),segment):sub.extend(hashlib.sha256(part[start:start+segment]).digest()[:16])
  packHash.update(part)
  name=str(idx).zfill(3)+'-'+sha[:10]+'.bin'
  (root/name).write_bytes(part)
engine=json.loads(Path('work/launch.json').read_text())
shutil.copyfile('work/launch.bin',root/('runtime-'+engine['hash'][:12]+'.bin'))
p=struct.pack('<'+'H'*blocks,*perm)
m=dict(engine=engine,pageSize=segment,prefix=base64.b64encode(sub).decode(),cs=cs,group=group,hash=meta['hash'],size=full,walk=base64.b64encode(gzip.compress(p,mtime=0)).decode(),total=full+engine['bytes'],boot=boot,warm=min(6,len(parts)),parts=parts)
assert len(parts)==math.ceil(full/fsize)
(root/'manifest.json').write_text(json.dumps(m,separators=(',',':')))
print('Raw system',full,'blocks',blocks,'files',len(parts),'boot transfer',boot*fsize,'runtime',engine['bytes'],'on disk',full+engine['bytes'],'manifest',(root/'manifest.json').stat().st_size)
