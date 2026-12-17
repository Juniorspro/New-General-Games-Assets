from pathlib import Path
import sys,hashlib,json,base64,gzip,struct,math
root=Path(sys.argv[1])
m=json.loads((root/'manifest.json').read_text())
cs=m['cs'];count=math.ceil(m['size']/cs);group=m['group']
p=struct.unpack('<'+'H'*count,gzip.decompress(base64.b64decode(m['walk'])))
assert sorted(p)==list(range(count))
assert p[0]==0
segments=base64.b64decode(m['prefix'])
src=[]
for i,target in enumerate(m['parts']):
 name=str(i).zfill(3)+'-'+target[:10]+'.bin'
 f=root/name
 assert f.stat().st_size==min(cs*group,m['size']-i*cs*group)
 assert not f.is_symlink()
 content=f.read_bytes()
 assert hashlib.sha256(content).hexdigest()==target
 for k in range(0,len(content),m['pageSize']):
  j=((i*cs*group+k)//m['pageSize'])*16
  assert segments[j:j+16]==hashlib.sha256(content[k:k+m['pageSize']]).digest()[:16]
 src.append(f.open('rb'))
dig=hashlib.sha256()
for i in range(count):
 row=p[i]
 f=src[row//group]
 f.seek(row%group*cs)
 dig.update(f.read(cs))
assert dig.hexdigest()==m['hash']
e=m['engine']
assert hashlib.sha256((root/('runtime-'+e['hash'][:12]+'.bin')).read_bytes()).hexdigest()==e['hash']
print('Verified',len(src),'pieces and',len(segments)//16,'segments. Filesystem SHA-256',dig.hexdigest())
