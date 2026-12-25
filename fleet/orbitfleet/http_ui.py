"""Loopback-only HTTP view; independent verified-TLS managed mode."""
from http.server import BaseHTTPRequestHandler, HTTPServer
from socketserver import ThreadingMixIn
from importlib.resources import files
import json
import re
import ssl
import threading
import socket
import time

STATIC={"/":("index.html","text/html; charset=utf-8"),"/fleet.js":("fleet.js","text/javascript; charset=utf-8"),"/fleet.css":("fleet.css","text/css; charset=utf-8"),"/locale.js":("locale.js","text/javascript; charset=utf-8")}
COOKIE="__Host-orbitfleet"
CSRF="X-Orbit-CSRF"
MARKER="X-Orbit-Fleet"
MAX_BODY=8192

class FleetServer(ThreadingMixIn,HTTPServer):
    daemon_threads=False
    allow_reuse_address=True
    request_queue_size=8
    block_on_close=True
    def __init__(self, port, mode, snapshot, sessions, engine, tls, inventory):
        if mode not in ('read','demo','managed'):raise ValueError("invalid_mode")
        if mode=='managed' and (not isinstance(tls,ssl.SSLContext) or sessions is None or engine is None):
            raise ValueError("managed_requires_tls_and_auth")
        if mode!='managed' and (tls is not None or sessions is not None or engine is not None or inventory is not None):
            raise ValueError("invalid_mode")
        self.mode=mode;self.snapshot=snapshot;self.sessions=sessions;self.engine=engine;self.tls=tls;self.inventory=inventory
        self.inventory_slots=threading.BoundedSemaphore(2)
        self.slots=threading.BoundedSemaphore(12)
        super().__init__(('127.0.0.1',port),FleetHandler)
        self.authority=f'127.0.0.1:{self.server_port}'
        self.origin=('https://' if tls else 'http://')+self.authority
    def process_request(self,request,address):
        if not self.slots.acquire(False):
            self.shutdown_request(request);return
        try: super().process_request(request,address)
        except Exception:
            self.slots.release();self.shutdown_request(request)
    def process_request_thread(self,request,address):
        try:
            request.settimeout(3)
            if self.tls:
                request=self.tls.wrap_socket(request,server_side=True)
            super().process_request_thread(request,address)
        except (OSError,ValueError):
            self.shutdown_request(request)
        finally:self.slots.release()
    def handle_error(self,*_):pass

class FleetHandler(BaseHTTPRequestHandler):
    server_version='OrbitFleet';sys_version=''
    protocol_version='HTTP/1.0'
    def setup(self):
        super().setup()
        self.header_timer=threading.Timer(5,self._abort_header)
        self.header_timer.daemon=True
        self.header_timer.start()
    def _abort_header(self):
        try:self.connection.shutdown(socket.SHUT_RDWR)
        except OSError:pass
    def finish(self):
        if hasattr(self,'header_timer'):self.header_timer.cancel()
        super().finish()
    def log_message(self,*_):pass
    def log_error(self,*_):pass
    def send_error(self,code,message=None,explain=None):
        self._reply(code,{'error':'request_error'})
    def _reply(self,code,data,kind='application/json; charset=utf-8',cookie=None):
        self.close_connection=True
        raw=data if isinstance(data,bytes) else json.dumps(data,ensure_ascii=False,allow_nan=False).encode()
        self.send_response(code)
        self.send_header('Content-Type',kind)
        self.send_header('Content-Length',str(len(raw)))
        self.send_header('Cache-Control','no-store')
        self.send_header('Pragma','no-cache')
        self.send_header('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('X-Frame-Options','DENY')
        self.send_header('Referrer-Policy','no-referrer')
        self.send_header('Connection','close')
        if cookie:self.send_header('Set-Cookie',cookie)
        self.end_headers();self.wfile.write(raw)
    def _single(self,name):
        values=self.headers.get_all(name,[])
        if len(values)>1:raise ValueError('duplicate_header')
        return values[0] if values else None
    def _guard(self,api=False,write=False):
        try:
            if self._single('Host')!=self.server.authority:return False
            if len(self.headers.as_bytes())>16384:return False
            if self._single('Transfer-Encoding') is not None:return False
            cl=self._single('Content-Length')
            if not write and cl not in (None,'0'):return False
            origin=self._single('Origin')
            if origin not in (None,self.server.origin) or write and origin!=self.server.origin:return False
            if self._single('Sec-Fetch-Site') not in (None,'same-origin','none'):return False
            if api and self._single(MARKER)!='1':return False
            return True
        except ValueError:return False
    def _cookie(self):
        try:
            line=self._single('Cookie') or ''
            vals=[part.strip().partition('=')[2] for part in line.split(';') if part.strip().partition('=')[0]==COOKIE]
            if len(vals)!=1:return None
            return vals[0] if re.fullmatch(r'[A-Za-z0-9_-]{43}',vals[0]) else None
        except ValueError:return None
    def _has_session(self):
        return self.server.sessions is not None and self.server.sessions.valid(self._cookie(),touch=False)
    def _body(self):
        if self._single('Content-Type')!='application/json':raise ValueError('content_type')
        raw_length=self._single('Content-Length')
        if raw_length is None or not re.fullmatch('[0-9]{1,5}',raw_length):raise ValueError('body_length')
        n=int(raw_length)
        if not 1<=n<=MAX_BODY:raise ValueError('body_length')
        def pairs(xs):
            d={}
            for k,v in xs:
                if k in d:raise ValueError('duplicate_key')
                d[k]=v
            return d
        # Absolute body deadline, not just per-read timeout.
        deadline=time.monotonic()+3
        buf=bytearray()
        while len(buf)<n:
            remain=deadline-time.monotonic()
            if remain<=0:raise ValueError('body_time')
            self.connection.settimeout(remain)
            chunk=self.rfile.read1(n-len(buf))
            if not chunk:raise ValueError('body_truncated')
            buf.extend(chunk)
        body=json.loads(buf,object_pairs_hook=pairs,parse_constant=lambda _:(_ for _ in ()).throw(ValueError('nonfinite')))
        if not isinstance(body,dict):raise ValueError('body_type')
        return body
    def do_GET(self):
        self.header_timer.cancel()
        api=self.path.startswith('/api/')
        if not self._guard(api=api):return self._reply(403,{'error':'forbidden'})
        if self.path in STATIC:
            name,kind=STATIC[self.path]
            return self._reply(200,files('orbitfleet').joinpath('web',name).read_bytes(),kind)
        if self.path=='/api/v1/session':
            valid=self._has_session()
            return self._reply(200,{'mode':self.server.mode,'authenticated':valid or self.server.mode!='managed','csrf':self.server.sessions.csrf(self._cookie()) if valid else None})
        if self.path not in ('/api/v1/snapshot','/api/v1/actions','/api/v1/recent'):return self._reply(404,{'error':'not_found'})
        if self.server.mode=='managed' and not self._has_session():return self._reply(401,{'error':'login_required'})
        try:
            snap=self.server.snapshot()
            if self.path=='/api/v1/snapshot':return self._reply(200,snap)
            if self.path=='/api/v1/recent':return self._reply(200,self.server.engine.recent(self._cookie()) if self.server.engine else [])
            return self._reply(200,self.server.engine.capabilities(snap) if self.server.engine else {'operations':[]})
        except Exception:
            return self._reply(503,{'error':'unavailable'})
    def do_POST(self):
        self.header_timer.cancel()
        if self.server.mode!='managed' or not self._guard(api=True,write=True):return self._reply(403,{'error':'forbidden'})
        try:
            body=self._body()
            if self.path=='/api/v1/login':
                if set(body)!={'password'}:raise ValueError('fields')
                result=self.server.sessions.login(body['password'])
                if result is None:return self._reply(401,{'error':'login_denied'})
                token,csrf=result
                old=self._cookie()
                if old:self.server.sessions.logout(old)
                return self._reply(200,{'authenticated':True,'csrf':csrf},cookie=f'{COOKIE}={token}; Secure; HttpOnly; SameSite=Strict; Path=/')
            sid=self._cookie()
            csrf=self._single(CSRF)
            if not csrf or not self.server.sessions.valid(sid,csrf):return self._reply(403,{'error':'forbidden'})
            if self.path=='/api/v1/logout':
                if body:raise ValueError('fields')
                self.server.sessions.logout(sid)
                return self._reply(200,{'authenticated':False},cookie=f'{COOKIE}=; Max-Age=0; Secure; HttpOnly; SameSite=Strict; Path=/')
            engine=self.server.engine
            if self.path=='/api/v1/plan':
                output=engine.prepare(sid,body)
            elif self.path=='/api/v1/execute':
                if set(body)!={'planId','confirmation'}:raise ValueError('fields')
                output=engine.execute(sid,body['planId'],body['confirmation'])
            elif self.path=='/api/v1/configuration':
                output=engine.configuration(sid,body)
            elif self.path=='/api/v1/inspect':
                if not self.server.inventory or not self.server.inventory_slots.acquire(False):return self._reply(409,{'error':'busy'})
                try:output=self.server.inventory(body)
                finally:self.server.inventory_slots.release()
            elif self.path=='/api/v1/handoff':
                output=engine.handoff(sid,body)
            elif self.path=='/api/v1/action/status':
                if set(body)!={'actionId'}:raise ValueError('fields')
                output=engine.status(sid,body['actionId'])
            else:return self._reply(404,{'error':'not_found'})
            return self._reply(200,output)
        except Exception as exc:
            code=getattr(exc,'code',None)
            if code not in {'invalid','forbidden','conflict','expired','unavailable','unsupported','auth','busy','unknown','not_found','precondition','identity','site','session','not_enrolled','changed','confirm','too_large','tls','unreachable','timeout'}: code='invalid'
            return self._reply(400 if code=='invalid' else 409,{'error':code})
    def _reject(self):
        self.header_timer.cancel();self._reply(405,{'error':'method_not_allowed'})
    do_HEAD=do_OPTIONS=do_PUT=do_DELETE=do_PATCH=do_CONNECT=do_TRACE=_reject

def make_server(port=8766,mode='read',snapshot=None,sessions=None,engine=None,tls=None,inventory=None):
    if not callable(snapshot):raise ValueError("invalid_snapshot")
    return FleetServer(port,mode,snapshot,sessions,engine,tls,inventory)
