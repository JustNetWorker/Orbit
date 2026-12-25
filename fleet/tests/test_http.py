import sys,pathlib,unittest,threading,http.client,json
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]))
from orbitfleet import http_ui

class HTTPTests(unittest.TestCase):
 def setUp(self):
    self.server=http_ui.make_server(port=0,mode='demo',snapshot=lambda:{'mode':'demo','sites':[]})
    self.port=self.server.server_port
    self.thread=threading.Thread(target=self.server.serve_forever,daemon=True); self.thread.start()
 def tearDown(self):
    self.server.shutdown();self.server.server_close();self.thread.join()
 def get(self,path,headers=None,method='GET'):
    c=http.client.HTTPConnection('127.0.0.1',self.port,timeout=2)
    c.request(method,path,headers=headers or {})
    r=c.getresponse(); out=(r.status,dict(r.getheaders()),r.read());c.close();return out
 def test_snapshot_requires_marker_and_local_host(self):
    self.assertEqual(self.get('/api/v1/snapshot')[0],403)
    code,headers,body=self.get('/api/v1/snapshot',{'X-Orbit-Fleet':'1'})
    self.assertEqual(code,200)
    self.assertEqual(json.loads(body),{'mode':'demo','sites':[]})
    self.assertEqual(headers['Cache-Control'],'no-store')
    self.assertNotIn('Access-Control-Allow-Origin',headers)
    self.assertEqual(self.get('/api/v1/snapshot',{'X-Orbit-Fleet':'1','Host':'localhost'})[0],403)
    self.assertEqual(self.get('/api/v1/snapshot',{'X-Orbit-Fleet':'1','Origin':'https://example.invalid'})[0],403)
 def test_demo_cannot_dispatch(self):
    self.assertEqual(self.get('/api/v1/execute',{'X-Orbit-Fleet':'1'},'POST')[0],403)
 def test_exact_routes(self):
    self.assertEqual(self.get('/api/v1/snapshot?x=1',{'X-Orbit-Fleet':'1'})[0],404)
    self.assertEqual(self.get('/unknown')[0],404)
 def test_loopback_only(self):
    self.assertEqual(self.server.server_address[0],'127.0.0.1')

class ManagedHTTPTests(unittest.TestCase):
 def test_trusted_tls_login_origin_csrf_and_action(self):
    import ssl,tempfile,subprocess,shutil
    from orbitfleet import auth
    openssl=shutil.which("openssl")
    if not openssl:self.skipTest("openssl unavailable")
    class Engine:
        calls=[]
        def capabilities(self,s):return {"guests":[]}
        def prepare(self,sid,body):
            self.calls.append(body)
            return {"planId":"fake"}
        def handoff(self,sid,body):
            return {"mode":"native"}
    with tempfile.TemporaryDirectory() as d:
        cert=pathlib.Path(d)/"localhost.crt";key=pathlib.Path(d)/"localhost.key"
        subprocess.run([openssl,"req","-x509","-newkey","rsa:2048","-nodes","-keyout",str(key),"-out",str(cert),"-days","1","-subj","/CN=127.0.0.1","-addext","subjectAltName=IP:127.0.0.1"],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(cert,key)
        client=ssl.create_default_context(cafile=str(cert))
        sessions=auth.Sessions(auth.make_verifier("example-private-passphrase"))
        engine=Engine()
        server=http_ui.make_server(port=0,mode="managed",snapshot=lambda:{"sites":[]},sessions=sessions,engine=engine,tls=tls)
        worker=threading.Thread(target=server.serve_forever,daemon=True);worker.start()
        self.addCleanup(server.server_close);self.addCleanup(worker.join,5);self.addCleanup(server.shutdown)
        p=server.server_port;origin=f"https://127.0.0.1:{p}"
        def send(path,method="GET",body=None,extra=None):
            h={"X-Orbit-Fleet":"1"}
            if method=="POST":h.update({"Content-Type":"application/json","Origin":origin})
            h.update(extra or {})
            c=http.client.HTTPSConnection("127.0.0.1",p,context=client,timeout=4)
            c.request(method,path,headers=h,body=json.dumps(body).encode() if body is not None else None)
            r=c.getresponse();data=(r.status,dict(r.getheaders()),json.loads(r.read()));c.close();return data
        self.assertEqual(send("/api/v1/snapshot")[0],401)
        self.assertEqual(send("/api/v1/login","POST",{"password":"example-private-passphrase"},{"Origin":"https://other.invalid"})[0],403)
        status,h,b=send("/api/v1/login","POST",{"password":"example-private-passphrase"})
        self.assertEqual(status,200)
        cookie=h["Set-Cookie"]
        self.assertIn("HttpOnly",cookie);self.assertIn("Secure",cookie);self.assertIn("SameSite=Strict",cookie)
        cookie=cookie.split(";")[0];csrf=b["csrf"]
        self.assertEqual(send("/api/v1/snapshot",extra={"Cookie":cookie})[0],200)
        self.assertEqual(send("/api/v1/plan","POST",{},extra={"Cookie":cookie})[0],403)
        self.assertEqual(engine.calls,[])
        headers={"Cookie":cookie,"X-Orbit-CSRF":csrf}
        self.assertEqual(send("/api/v1/plan","POST",{"action":"example"},headers)[0],200)
        self.assertEqual(len(engine.calls),1)
        self.assertEqual(send("/api/v1/handoff","POST",{"action":"native"},headers)[0],200)
        self.assertEqual(send("/api/v1/logout","POST",{},headers)[0],200)
        self.assertEqual(send("/api/v1/snapshot",extra={"Cookie":cookie})[0],401)
