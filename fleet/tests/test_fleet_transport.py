import sys, unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from orbitfleet.transport import _allowed, _curl_args, RequestError, request
from orbitfleet.config import SiteConfig

class TransportTests(unittest.TestCase):
    def setUp(self):
        self.site=SiteConfig('alpha','Alpha','https://pve.example:8006','192.168.1.2','fleet@pve!read=fake',None,{})
    def test_read_only_default(self):
        with self.assertRaises(RequestError):
            request(self.site,'POST','/api2/json/nodes/pve/qemu/100/status/start')
    def test_known_paths_only(self):
        self.assertTrue(_allowed('GET','/api2/json/cluster/resources'))
        self.assertTrue(_allowed('POST','/api2/json/nodes/pve/qemu/100/status/start'))
        self.assertFalse(_allowed('GET','/other'))
        self.assertFalse(_allowed('DELETE','/api2/json/nodes/pve/qemu/100'))
    def test_pin_no_secret_args(self):
        args=_curl_args(self.site,'GET','/api2/json/cluster/resources',None,None)
        self.assertEqual(args[1],'--disable')
        self.assertIn('pve.example:8006:192.168.1.2',args)
        self.assertNotIn(self.site.token,' '.join(args))
        self.assertNotIn('--insecure',args)
    def test_explicit_power_token_and_payload(self):
        from unittest.mock import patch
        site=SiteConfig('alpha','Alpha','https://pve.example:8006','192.168.1.2','fleet@pve!read=fake',None,{'tokens':{'power':'fleet@pve!power=fake'}})
        with patch('orbitfleet.transport._run',return_value='task') as run:
            self.assertEqual(request(site,'POST','/api2/json/nodes/pve/lxc/100/status/shutdown',token='fleet@pve!power=fake',fields={'timeout':60,'forceStop':0}),'task')
            args,header=run.call_args.args
            self.assertNotIn('fleet@pve',str(args))
            self.assertIn(b'PVEAPIToken=fleet@pve!power=fake',header)
            with self.assertRaises(RequestError):
                request(site,'POST','/api2/json/nodes/pve/lxc/100/status/shutdown',token=site.token,fields={'timeout':60,'forceStop':0})
            with self.assertRaises(RequestError):
                request(site,'POST','/api2/json/nodes/pve/lxc/100/status/shutdown',token='fleet@pve!power=fake',fields={'timeout':60,'forceStop':1})
            self.assertEqual(run.call_count,1)
    def test_unimplemented_mutators_and_snapshot_fields(self):
        from unittest.mock import patch
        site=SiteConfig('alpha','Alpha','https://pve.example:8006','192.168.1.2','fleet@pve!read=fake',None,{'tokens':{'backup':'fleet@pve!snapshot=fake'}})
        self.assertTrue(_allowed('GET','/api2/json/nodes/pve/qemu/100/feature?feature=snapshot'))
        self.assertFalse(_allowed('POST','/api2/json/nodes/pve/qemu/100/snapshot/test/rollback'))
        self.assertTrue(_allowed('POST','/api2/json/nodes/pve/qemu'))
        self.assertTrue(_allowed('POST','/api2/json/nodes/pve/lxc'))
        with patch('orbitfleet.transport._run',return_value='task') as run:
            request(site,'POST','/api2/json/nodes/pve/qemu/100/snapshot',token='fleet@pve!snapshot=fake',fields={'snapname':'safe_demo','vmstate':0})
            with self.assertRaises(RequestError):
                request(site,'POST','/api2/json/nodes/pve/qemu/100/snapshot',token='fleet@pve!snapshot=fake',fields={'snapname':'safe_demo','vmstate':1})
            self.assertEqual(run.call_count,1)
    def test_create_clone_paths_require_exact_and_scoped_payload(self):
        from unittest.mock import patch
        site=SiteConfig('alpha','Alpha','https://pve.example:8006','192.168.1.2','fleet@pve!read=fake',None,{'tokens':{'allocate':'fleet@pve!alloc=fake'},'new_vmids':(200,), 'storages':('demo-store',),'nodes':('pve',),'guests':({'type':'qemu','vmid':100},)})
        token=site.management['tokens']['allocate']
        fields={'vmid':200,'name':'demo-blank','cores':2,'memory':1024,'sata0':'demo-store:8','start':0,'onboot':0}
        clone={'newid':200,'target':'pve','storage':'demo-store','full':1}
        with patch('orbitfleet.transport._run',return_value='task') as run:
            request(site,'POST','/api2/json/nodes/pve/qemu',token=token,fields=fields)
            request(site,'POST','/api2/json/nodes/pve/qemu/100/clone',token=token,fields=clone)
            for bad in [{**fields,'start':1},{**fields,'vmid':201},{**fields,'hookscript':'not-allowed'}]:
                with self.assertRaises(RequestError):request(site,'POST','/api2/json/nodes/pve/qemu',token=token,fields=bad)
            for bad in [{**clone,'newid':201},{**clone,'full':0},{**clone,'target':'other'}]:
                with self.assertRaises(RequestError):request(site,'POST','/api2/json/nodes/pve/qemu/100/clone',token=token,fields=bad)
            self.assertEqual(run.call_count,2)
    def test_migration_transport_is_cold_and_same_scope_only(self):
        from unittest.mock import patch
        site=SiteConfig('alpha','Alpha','https://pve.example:8006','192.168.1.2','fleet@pve!read=fake',None,{'tokens':{'migrate':'fleet@pve!move=fake'},'nodes':('source','target'),'guests':({'type':'qemu','vmid':100},)})
        path='/api2/json/nodes/source/qemu/100/migrate'
        fields={'target':'target','online':0,'with-local-disks':0}
        token=site.management['tokens']['migrate']
        with patch('orbitfleet.transport._run',return_value='task') as run:
            request(site,'POST',path,token=token,fields=fields)
            for bad in [{**fields,'target':'unconfigured'},{**fields,'online':1},{**fields,'with-local-disks':1},{**fields,'migration_type':'insecure'}]:
                with self.assertRaises(RequestError):request(site,'POST',path,token=token,fields=bad)
            self.assertEqual(run.call_count,1)
        self.assertFalse(_allowed('POST','/api2/json/nodes/source/lxc/100/migrate'))
        self.assertFalse(_allowed('POST','/api2/json/nodes/source/qemu/100/remote_migrate'))
        self.assertFalse(_allowed('POST','/api2/json/nodes/source/status'))
        self.assertFalse(_allowed('POST','/api2/json/nodes/source/services/networking/restart'))
    def test_ct_clone_transport_requires_same_node_unlinked_full_copy(self):
        from unittest.mock import patch
        site=SiteConfig('alpha','Alpha','https://pve.example:8006','192.168.1.2','fleet@pve!read=fake',None,{'tokens':{'allocate':'fleet@pve!alloc=fake'},'new_vmids':(200,), 'storages':('demo-store',),'nodes':('pve',),'guests':({'type':'lxc','vmid':100},)})
        path='/api2/json/nodes/pve/lxc/100/clone';token=site.management['tokens']['allocate']
        fields={'newid':200,'storage':'demo-store','full':1,'hostname':'clone-fixture'}
        with patch('orbitfleet.transport._run',return_value='task') as run:
            request(site,'POST',path,token=token,fields=fields)
            for bad in [{**fields,'newid':201},{**fields,'target':'other'},{**fields,'full':0},{**fields,'hostname':'bad name'},{**fields,'storage':'unconfigured'}]:
                with self.assertRaises(RequestError):request(site,'POST',path,token=token,fields=bad)
            self.assertEqual(run.call_count,1)
    def test_ct_creation_transport_only_preapproved_template_and_unprivileged_off(self):
        from unittest.mock import patch
        template='template-store:vztmpl/debian-12-standard_12.7-1_amd64.tar.zst'
        site=SiteConfig('alpha','Alpha','https://pve.example:8006','192.168.1.2','fleet@pve!read=fake',None,{'tokens':{'allocate':'fleet@pve!alloc=fake'},'new_vmids':(200,), 'storages':('demo-store','template-store'),'nodes':('pve',),'templates':(template,)})
        path='/api2/json/nodes/pve/lxc';token=site.management['tokens']['allocate']
        fields={'vmid':200,'hostname':'demo-ct','ostemplate':template,'cores':2,'memory':1024,'swap':0,'storage':'demo-store','rootfs':'demo-store:8','unprivileged':1,'start':0,'onboot':0,'ha-managed':0}
        with patch('orbitfleet.transport._run',return_value='task') as run:
            request(site,'POST',path,token=token,fields=fields)
            for bad in [{**fields,'start':1},{**fields,'unprivileged':0},{**fields,'ostemplate':'template-store:backup/archive.tar.zst'},{**fields,'mp0':'not-allowed'},{**fields,'rootfs':'/host/path'},{**fields,'ha-managed':1}]:
                with self.assertRaises(RequestError):request(site,'POST',path,token=token,fields=bad)
            self.assertEqual(run.call_count,1)
    def test_disconnected_network_transport_requires_exact_network_token(self):
        from unittest.mock import patch
        site=SiteConfig('alpha','Alpha','https://pve.example:8006','192.168.1.2','fleet@pve!read=fake',None,{'tokens':{'allocate':'fleet@pve!alloc=fake','network':'fleet@pve!net=fake'},'nodes':('pve',),'bridges':('vmbr9',),'guests':({'type':'qemu','vmid':100},)})
        path='/api2/json/nodes/pve/qemu/100/config';token=site.management['tokens']['network']
        fields={'digest':'a'*40,'net0':'virtio,bridge=vmbr9,firewall=1,link_down=1'}
        with patch('orbitfleet.transport._run',return_value=None) as run:
            request(site,'PUT',path,token=token,fields=fields)
            for bad in [{**fields,'net0':'virtio,bridge=vmbr9,firewall=1,link_down=0'},{**fields,'net0':'virtio,bridge=vmbr0,firewall=1,link_down=1'},{**fields,'net0':'virtio=AA:BB:CC:DD:EE:FF,bridge=vmbr9,firewall=1,link_down=1'},{**fields,'cores':2}]:
                with self.assertRaises(RequestError):request(site,'PUT',path,token=token,fields=bad)
            with self.assertRaises(RequestError):request(site,'PUT',path,token=site.management['tokens']['allocate'],fields=fields)
            self.assertEqual(run.call_count,1)
    def test_finite_response_codes(self):
        from orbitfleet.transport import _run
        for code,expected in [(401,'auth'),(403,'forbidden'),(302,'invalid')]:
            with self.assertRaises(RequestError) as err:
                _run([sys.executable,'-c',f'import sys; sys.stdin.read(); print("error\\n{code}",end="")'],b'')
            self.assertEqual(err.exception.code,expected)
        self.assertEqual(_run([sys.executable,'-c','print(\'{"data":[1]}\\n200\',end="")'],b''),[1])

class CaptiveTLS(unittest.TestCase):
    def test_pinned_name_and_ca(self):
        import http.server, shutil, ssl, subprocess, tempfile, threading
        from unittest.mock import patch
        from orbitfleet.transport import _run
        openssl=shutil.which('openssl')
        if not openssl: self.skipTest('openssl CLI unavailable')
        with tempfile.TemporaryDirectory() as temp:
            path=Path(temp)
            cert=path/'test.pem'; key=path/'test.key'
            subprocess.run([openssl,'req','-x509','-newkey','rsa:2048','-nodes',
                            '-keyout',str(key),'-out',str(cert),'-days','1',
                            '-subj','/CN=pve.example','-addext','subjectAltName=DNS:pve.example'],
                           check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
            seen=[]
            class Handler(http.server.BaseHTTPRequestHandler):
                def log_message(self,*a): pass
                def do_GET(self):
                    seen.append(self.path)
                    self.send_response(200); self.send_header('Content-Length','11'); self.end_headers(); self.wfile.write(b'{"data":[]}')
            class FixtureServer(http.server.HTTPServer):
                def handle_error(self,request,address):
                    # Bad certificate tests can disconnect during the handshake.
                    if not isinstance(sys.exc_info()[1], (BrokenPipeError, ConnectionResetError, ssl.SSLError)):
                        super().handle_error(request,address)
            server=FixtureServer(('127.0.0.1',0),Handler)
            self.addCleanup(server.server_close)
            context=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
            context.load_cert_chain(cert,key)
            server.socket=context.wrap_socket(server.socket,server_side=True)
            server.timeout=2
            t=threading.Thread(target=server.serve_forever,daemon=True); t.start()
            port=server.server_port
            try:
                for host,ca,expected in [('pve.example',cert,None),('pve.example',None,'tls'),('other.example',cert,'tls')]:
                    site=SiteConfig('alpha','Alpha',f'https://{host}:{port}','127.0.0.1','fleet@pve!read=fake',None,{})
                    # Only the test can substitute loopback for an explicitly pinned
                    # private target; production validation always rejects loopback.
                    with patch('orbitfleet.transport._endpoint',return_value=(site.endpoint,'127.0.0.1',port)):
                        args=_curl_args(site,'GET','/api2/json/cluster/resources',None,ca)
                    if expected is None: self.assertEqual(_run(args,b'Accept: application/json\n'),[])
                    else:
                        with self.assertRaises(RequestError) as err: _run(args,b'Accept: application/json\n')
                        self.assertEqual(err.exception.code,expected)
                self.assertEqual(seen,['/api2/json/cluster/resources'])
            finally:
                server.shutdown(); t.join(timeout=3)
