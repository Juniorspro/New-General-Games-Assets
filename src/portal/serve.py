# Run locally with python3 -x Aura-Lite-64.html
import http.server,urllib.parse,shutil
from pathlib import Path
PAGE=Path(__file__).resolve()
PORT=8722
class Page(http.server.BaseHTTPRequestHandler):
 def do_HEAD(self):self.do_GET()
 def log_message(self,*args):pass
 def do_GET(self):
  if self.headers.get('Host','').split(':')[0] not in ('127.0.0.1','localhost') or urllib.parse.urlsplit(self.path).path not in ('/','/index.html','/Aura-Lite-64.html'):
   self.send_error(404);return
  size=PAGE.stat().st_size
  self.send_response(200)
  self.send_header('Content-Type','text/html; charset=utf-8')
  self.send_header('Content-Length',str(size))
  self.send_header('Cache-Control','no-store')
  self.send_header('Cross-Origin-Opener-Policy','same-origin')
  self.send_header('Cross-Origin-Embedder-Policy','require-corp')
  self.send_header('Cross-Origin-Resource-Policy','same-origin')
  self.send_header('Permissions-Policy','camera=(), microphone=(), geolocation=(), usb=(), payment=()')
  self.send_header('Referrer-Policy','no-referrer')
  self.send_header('X-Content-Type-Options','nosniff')
  self.end_headers()
  if self.command=='GET':
   with PAGE.open('rb') as stream:shutil.copyfileobj(stream,self.wfile,1048576)
if __name__=='__main__':
 try:
  with http.server.ThreadingHTTPServer(('127.0.0.1',PORT),Page) as server:
   print('Aura Lite 64 · Abrí http://127.0.0.1:8722/ en Chrome o Edge. Para salir, usá Ctrl+C.',flush=True)
   try:server.serve_forever()
   except KeyboardInterrupt:pass
 except OSError as err:
  print('No se pudo iniciar en el puerto 8722. Si Aura ya está abierta, usá http://127.0.0.1:8722/.',err)
