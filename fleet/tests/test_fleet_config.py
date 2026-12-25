import os, json, sys, tempfile, unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from orbitfleet.config import load_config, ConfigError

class ConfigTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root=Path(self.tmp.name)
        self.site=dict(id='alpha',label='Alpha',endpoint='https://pve.example:8006',connect_ip='192.168.10.2',token_file='read.token')
        self.write('read.token','fleet@pve!read=synthetic-secret')
    def write(self,name,data):
        p=self.root/name
        p.write_text(data); p.chmod(0o600)
        return p
    def load(self, **kw):
        return load_config(self.write('config.json',json.dumps({'version':1,'sites':[self.site]})), **kw)
    def test_valid(self):
        s=self.load()[0]
        self.assertEqual(s.endpoint,'https://pve.example:8006')
        self.assertEqual(s.connect_ip,'192.168.10.2')
        self.assertNotIn('synthetic-secret',repr(s))
    def test_public_and_literal_mismatch_rejected(self):
        self.site['connect_ip']='8.8.8.8'
        with self.assertRaises(ConfigError): self.load()
        self.site['connect_ip']='192.168.1.1'
        self.site['endpoint']='https://192.168.1.2'
        with self.assertRaises(ConfigError): self.load()
    def test_protected_secret(self):
        (self.root/'read.token').chmod(0o644)
        with self.assertRaises(ConfigError): self.load()
    def test_symlink(self):
        self.write('elsewhere','fleet@pve!read=synthetic-secret')
        (self.root/'read.token').unlink()
        (self.root/'read.token').symlink_to(self.root/'elsewhere')
        with self.assertRaises(ConfigError): self.load()
    def test_distinct_capability_token_identities(self):
        self.write('power.token','fleet@pve!read=different-secret')
        self.site['management']={'tokens':{'power':'power.token'},'guests':[]}
        with self.assertRaises(ConfigError):self.load(managed=True)
    def test_ct_templates_are_exact_approved_existing_volume_names(self):
        template='template-store:vztmpl/debian-12-standard_12.7-1_amd64.tar.zst'
        self.site['management']={'templates':[template],'storages':['template-store'],'guests':[]}
        site=self.load(managed=True)[0]
        self.assertEqual(site.management['templates'],(template,))
        for invalid in ['template-store:backup/archive.tar.zst','template-store:vztmpl/../archive.tar.gz','unknown-store:vztmpl/debian-12-standard_12.7-1_amd64.tar.zst','template-store:vztmpl/foreign-image_amd64.tar.zst']:
            self.site['management']['templates']=[invalid]
            with self.assertRaises(ConfigError):self.load(managed=True)
    def test_readonly_does_not_read_write_secret(self):
        self.site['management']={'tokens':{'power':'not-present'},'guests':[]}
        self.assertFalse(self.load()[0].management)
        with self.assertRaises(ConfigError): self.load(managed=True)
