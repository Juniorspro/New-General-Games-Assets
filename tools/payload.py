#!/usr/bin/env python3
"""Reconstruct the verified EROFS volume on demand. Use the ordered page trace
for scheduling only. The distribution always contains every nonzero page."""
from pathlib import Path as P
import os, sys, array, hashlib, json, subprocess as sp, struct, concurrent.futures as cf, argparse, time
def sha(b): return hashlib.sha256(b).hexdigest()
def parts(blobs):return struct.pack('<'+'I'*(len(blobs)+1),len(blobs),*map(len,blobs))+b''.join(blobs)
def run(args):
 src=P(args.system);root=P(args.out)
 root.mkdir(exist_ok=True,parents=True)
 raw=src.read_bytes()
 assert len(raw)%4096==0 and sys.byteorder=='little'
 kernel=P(args.kernel).read_bytes()
 assert sha(kernel)=='0433c03a3d55a6357aaedfffe247c34807026c90a97af46254509e02863c02cc'
 n=len(raw)//4096
 times=[0]*n
 for pt in args.layout:
  a=array.array('I',P(pt).read_bytes())
  if len(a)!=n:raise ValueError(f'Invalid page count {len(a)} v {n}')
  times=[min(j or 0xffffffff,k or 0xffffffff)%0xffffffff for j,k in zip(times,a)]
 chunks={};unique=[];pageids=[];priority=[]
 blank=bytes(4096)
 for pos in range(n):
  b=raw[pos*4096:pos*4096+4096]
  if b==blank:pageids.append(-1);continue
  a=chunks.get(b)
  if a is None:
   a=chunks[b]=len(unique);unique.append(b);priority.append(times[pos])
  elif times[pos] and (not priority[a] or priority[a]>times[pos]):priority[a]=times[pos]
  pageids.append(a)
 total=len(unique)
 # Keep neighbouring pages in file order inside each time window, to make the LZMA dictionary useful.
 order=sorted((i for i in range(total) if priority[i]),key=priority.__getitem__)
 rest=[i for i in range(total) if not priority[i]]
 hot=[];cold=[];layout=[0]*total
 for ids,out in [(order,hot),(rest,cold)]:
  step=(args.width if out is hot else args.cold)*256
  while ids:
   count=step if out or out is cold else min(step,4096)
   if len(ids)-count<1280:count=len(ids)
   pages,ids=ids[:count],ids[count:]
   if out is hot:pages.sort()
   group=1+len(hot)+len(cold)
   for off,i in enumerate(pages):layout[i]=(group<<16)|off
   out.append(b''.join(unique[i] for i in pages))
 index=array.array('I',[layout[i] if i>=0 else 0 for i in pageids])
 core=parts([P('work/web/engine.js').read_bytes(),P('work/web/cpu.js').read_bytes(),kernel,index.tobytes()])
 groups=[core]+hot+cold
 print(f'{n} pages, {total} unique. {len(order)} hot in {len(hot)} banks, {len(rest)} cold in {len(cold)} banks, {len(core)} core',flush=True)
 entry={'format':'A64.1','kernel':sha(kernel),'disk':len(raw),'image':sha(raw),'firstLate':len(hot)+1,'pages':n,'hotPages':len(order),'unique':total}
 files=[];streams=[];pool_cache={}
 if args.reuse:
  base=P(args.reuse);previous=json.loads((base/'manifest.json').read_text())
  for stream in previous['groups']:
   buf=b''.join((base/previous['files'][j]['name']).read_bytes() for j in stream['files'])
   decoded=sp.run(['xz','-dc','--memlimit-decompress=128MiB'],input=buf,check=True,capture_output=True).stdout
   pool_cache[sha(decoded)]=buf
 def compress(i):
  data=groups[i]
  if pool_cache:
   cached=pool_cache.get(sha(data))
   if cached is not None:
    print('reuse',i,len(cached),flush=True)
    return cached
  flags=['xz','-c','-T1','-C','crc32']
  opts=[f'--lzma2=preset={args.level}']
  def encode(bcj,extreme=False):
   return sp.run(flags+(['--arm64'] if bcj else [])+[opts[0]+('e' if extreme else '')],input=data,check=True,capture_output=True).stdout
  best=None
  for bcj in ([False] if i==0 or args.arm=='none' else [True,False] if args.arm=='compare' else [True]):
   for extreme in ([False,True] if args.best else [False]):
    buf=encode(bcj,extreme)
    if best is None or len(buf)<len(best):best=buf;style=('bcj' if bcj else 'plain')+('e' if extreme else '')
  if args.best:print('selected',i,style,len(best),flush=True)
  return best
 with cf.ThreadPoolExecutor(max_workers=args.jobs) as pool:
  for i,buf in enumerate(pool.map(compress,range(len(groups)))):
   f=[]
   for a in range(0,len(buf),args.piece*1024):
    b=buf[a:a+args.piece*1024];n=len(files);name=f'b{n:03d}.bin';f.append(n)
    (root/name).write_bytes(b);files.append({'name':name,'size':len(b),'hash':sha(b)})
   kind='motor' if i==0 else 'inicio' if i<=len(hot) else 'extra'
   streams.append({'kind':kind,'length':len(groups[i]),'files':f})
   print(i,kind,len(groups[i]),len(buf),round(time.monotonic()-started,2),flush=True)
 entry['baseCount']=streams[entry['firstLate']-1]['files'][-1]+1
 entry['groups']=streams;entry['files']=files
 entry['startup']=sum(x['size'] for x in files[:entry['baseCount']])
 entry['total']=sum(x['size'] for x in files)
 b=(json.dumps(entry,separators=(',',':'))+'\n').encode()
 (root/'manifest.json').write_bytes(b)
 print(root,len(files),entry['startup'],entry['total'],sha(b),flush=True)
if __name__=='__main__':
 started=time.monotonic()
 p=argparse.ArgumentParser();p.add_argument('out')
 p.add_argument('layout',nargs='+')
 p.add_argument('--system',default='work/system.erofs')
 p.add_argument('--kernel',default='vendor/unkernel.wasm')
 p.add_argument('--jobs',type=int,default=3);p.add_argument('--level',type=int,default=7)
 p.add_argument('--piece',type=int,default=768);p.add_argument('--width',type=int,default=28)
 p.add_argument('--cold',type=int,default=5)
 p.add_argument('--reuse',help='Reuse already compressed banks with identical contents')
 p.add_argument('--best',action='store_true',help='Keep the smallest lossless XZ candidate in each bank')
 p.add_argument('--arm',choices=['none','on','compare'],default='on')
 run(p.parse_args())
