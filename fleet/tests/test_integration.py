"""Cross-layer contract: real config, action engine, pinned curl, captive TLS API only."""
import os,pathlib,sys,tempfile,threading,ssl,subprocess,shutil,http.server,json,unittest
from unittest.mock import patch
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]))
from orbitfleet.config import load_config
from orbitfleet.actions import ActionEngine
from orbitfleet import transport

class TestIntegration(unittest.TestCase):
 def test_power_receipt_and_final_witness_using_raw_token_file(self):
    openssl=shutil.which('openssl')
    if not openssl:self.skipTest('openssl CLI unavailable')
    with tempfile.TemporaryDirectory() as d:
      p=pathlib.Path(d);cert=p/'ca.pem';key=p/'key.pem'
      subprocess.run([openssl,'req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(key),'-out',str(cert),'-days','1','-subj','/CN=pve.example','-addext','subjectAltName=DNS:pve.example'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
      state={'status':'stopped','complete':False,'posts':0,'headers_ok':True}
      uid='a'*32;rt=12345678;upid='UPID:demo:00000001:00000002:00000003:qmstart:100:operator@pve!fleet:'
      class H(http.server.BaseHTTPRequestHandler):
       def log_message(self,*a):pass
       def answer(self,obj):
        b=json.dumps({'data':obj}).encode();self.send_response(200);self.send_header('Content-Length',str(len(b)));self.end_headers();self.wfile.write(b)
       def do_GET(self):
        state['headers_ok'] &= self.headers.get('Authorization')=='PVEAPIToken=operator@pve!fleet=fixture-only'
        st=state['status']
        if self.path.endswith('/cluster/resources'):self.answer([dict(type='qemu',node='demo',vmid=100,uid=uid,rtime=rt,status=st,template=0)])
        elif self.path.endswith('/status/current'):self.answer(dict(uid=uid,status=st,qmpstatus=st,ha={'managed':False},uptime=0))
        elif self.path.endswith('/config?current=1'):self.answer(dict(digest='b'*40,meta='uid='+uid+',rtime='+str(rt),name='test',cores=2,memory=1024))
        elif self.path.endswith('/pending'):self.answer([])
        elif self.path==f'/api2/json/nodes/demo/tasks/{upid}/status':self.answer(dict(upid=upid,node='demo',id='100',type='qmstart',user='operator@pve!fleet',status='stopped',exitstatus='OK'))
        else:self.send_error(404)
       def do_POST(self):
        state['headers_ok'] &= self.headers.get('Authorization')=='PVEAPIToken=operator@pve!fleet=fixture-only'
        if self.path!='/api2/json/nodes/demo/qemu/100/status/start':self.send_error(404);return
        n=int(self.headers.get('Content-Length','0'));self.rfile.read(n)
        state['status']='running';state['posts']+=1;self.answer(upid)
      server=http.server.HTTPServer(('127.0.0.1',0),H);ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);ctx.load_cert_chain(cert,key);server.socket=ctx.wrap_socket(server.socket,server_side=True)
      th=threading.Thread(target=server.serve_forever,daemon=True);th.start()
      try:
        port=server.server_port
        def private(name,body):
           fl=p/name;fl.write_text(body);fl.chmod(0o600)
        private('read.token','operator@pve!read=fixture-read')
        private('power.token','operator@pve!fleet=fixture-only')
        cfg={'version':1,'sites':[{'id':'alpha','label':'Fixture','endpoint':f'https://pve.example:{port}','connect_ip':'192.168.9.9','token_file':'read.token','ca_file':'ca.pem','management':{'exclusive':True,'tokens':{'power':'power.token'},'guests':[{'type':'qemu','vmid':100,'uid':uid,'rtime':rt}]}}]}
        private('config.json',json.dumps(cfg));sites=load_config(p/'config.json',managed=True)
        engine=ActionEngine(sites,transport.request,p/'audit.sqlite3')
        try:
         with patch('orbitfleet.transport._endpoint',return_value=(f'https://pve.example:{port}','127.0.0.1',port)):
          plan=engine.prepare('authenticated-session',{'siteId':'alpha','type':'qemu','vmid':100,'action':'start'})
          response=engine.execute('authenticated-session',plan['planId'],plan['confirmation'])
          self.assertEqual(response['state'],'accepted')
          self.assertEqual(engine.status('authenticated-session',response['actionId'])['state'],'succeeded')
          engine.execute('authenticated-session',plan['planId'],plan['confirmation'])
         self.assertEqual(state['posts'],1);self.assertTrue(state['headers_ok'])
        finally:engine.close()
      finally:server.shutdown();server.server_close();th.join()
