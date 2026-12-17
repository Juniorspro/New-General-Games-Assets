"""Build an address-independent anonymous layout by hashing public system pages only."""
from pathlib import Path as P
import sys,hashlib,array
def layout(disk,files):
 b=P(disk).read_bytes()
 key=lambda page:hashlib.sha256(page).digest()
 hit={}
 for name in files:
  pt=P(name)
  if pt.suffix=='.pages':
   v=array.array('I',pt.read_bytes())
   assert len(v)*4096==len(b)
   it=((key(b[i*4096:(i+1)*4096]),n) for i,n in enumerate(v) if n)
  else:
   it=((bytes.fromhex(row[1]),int(row[0])) for row in map(str.split,pt.read_text().splitlines()))
  for k,x in it:hit[k]=min(hit.get(k,0xffffffff),x)
 return b,hit
if __name__=='__main__':
 _,img,file,*sources=sys.argv
 b,hit=layout(img,sources)
 if file.endswith('.pages'):
  v=array.array('I',[hit.get(hashlib.sha256(b[i:i+4096]).digest(),0) for i in range(0,len(b),4096)])
  P(file).write_bytes(v.tobytes());print(file,len(v)-v.count(0),len(hit))
 else:
  P(file).write_text(''.join(f'{n} {k.hex()}\n' for k,n in sorted(hit.items(),key=lambda x:x[1])))
  print(file,len(hit))
