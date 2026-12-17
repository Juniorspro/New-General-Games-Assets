#!/usr/bin/env python3
"""Decode all public media and prove it reconstructs the build EROFS verbatim."""
from pathlib import Path
import hashlib,array,sys,struct,subprocess,json,contextlib
sha=lambda x:hashlib.sha256(x).hexdigest()
root=Path(sys.argv[1])
manifest=json.loads((root/'manifest.json').read_bytes())
data=[];seen=[];size=0;warm=0
for j,g in enumerate(manifest['groups']):
 pieces=[]
 for index in g['files']:
  assert index==len(seen)
  f=manifest['files'][index]
  assert f['name']==f'b{index:03d}.bin'
  blob=(root/f['name']).read_bytes()
  assert len(blob)==f['size'] and sha(blob)==f['hash']
  pieces.append(blob);seen.append(f['name']);size+=len(blob)
  if j<manifest['firstLate']:warm+=len(blob)
 stream=subprocess.run(['xz','-dc','--memlimit-decompress=128MiB'],input=b''.join(pieces),check=True,stdout=subprocess.PIPE).stdout
 assert len(stream)==g['length']
 data.append(stream)
assert set(seen)=={p.name for p in root.glob('*.bin')}
assert len(seen)==len(manifest['files']) and (warm,size)==(manifest['startup'],manifest['total'])
n,engine,cpu,wasm,index=struct.unpack('<5I',data[0][:20])
assert n==4 and 20+engine+cpu+wasm+index==len(data[0])
assert sha(data[0][-index-wasm:-index])==manifest['kernel']=='0433c03a3d55a6357aaedfffe247c34807026c90a97af46254509e02863c02cc'
assert sys.byteorder=='little'
ids=array.array('I',data[0][-index:])
assert len(ids)==manifest['pages']
hashing=hashlib.sha256()
compare=sys.argv[2] if len(sys.argv)>2 else 'work/system.erofs'
with (Path(compare).open('rb') if compare!='-' else contextlib.nullcontext()) as f:
 for i,key in enumerate(ids):
  offset=(key&65535)*4096
  block=data[key>>16][offset:offset+4096] if key else bytes(4096)
  assert len(block)==4096 and (f is None or f.read(4096)==block),('page',i)
  hashing.update(block)
 if f is not None:assert not f.read(1)
assert hashing.hexdigest()==manifest['image'] and len(ids)*4096==manifest['disk']
print('OK',len(seen),'files',size,'total',warm,'startup',len(ids),'pages',hashing.hexdigest())
