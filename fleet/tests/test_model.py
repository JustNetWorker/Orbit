import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from orbitfleet.model import normalize, summarize

class ModelTests(unittest.TestCase):
    def test_nodes_metrics_weighted(self):
        rows = [dict(type='node', node='small',status='online',cpu=.5,maxcpu=2,mem=1,maxmem=2),
                dict(type='node',node='large',status='online',cpu=1,maxcpu=6,mem=6,maxmem=8)]
        a = dict(state='fresh', **normalize('a',rows))
        b = dict(state='stale', **normalize('b',[dict(type='node',node='stale',status='online',cpu=0,maxcpu=50,mem=0,maxmem=100)]))
        t = summarize([a,b])
        self.assertEqual(t['cpuFraction'],.875)
        self.assertEqual(t['memoryFraction'],.7)
        self.assertEqual(t['cpuContributingNodes'],2)
    def test_inventory_identity(self):
        rows=[dict(type='qemu',vmid=100,node='n1',status='running',template=0,name='VM',token='private'),
              dict(type='lxc',vmid=101,node='n2',status='running',template=1),
              dict(type='lxc',vmid=102,node='n2',status='running')]
        a=normalize('a',rows);b=normalize('b',rows)
        t=summarize([dict(state='fresh',**a),dict(state='fresh',**b)])
        self.assertEqual(t['visibleGuests'],2)
        self.assertEqual(t['templates'],2)
        self.assertEqual(t['unknownTemplates'],2)
        self.assertEqual(t['runningGuests'],2)
        self.assertNotEqual(a['guests'][0]['siteId'], b['guests'][0]['siteId'])
        self.assertNotIn('private', repr(a))
    def test_duplicates_invalid(self):
        x=dict(type='qemu',vmid=100,node='node')
        with self.assertRaises(ValueError): normalize('a',[x,dict(x,node='other')])
    def test_missing_and_invalid_metrics_are_null(self):
        x=normalize('a',[dict(type='node',node='n',status='online',cpu=float('nan'),maxcpu=2,mem=10,maxmem=8),
                         dict(type='node',node='x',status='bogus',cpu=.5,maxcpu=3)])
        t=summarize([dict(state='fresh',**x)])
        self.assertIsNone(t['memoryFraction'])
        self.assertIsNone(t['cpuFraction'])
        self.assertEqual(t['onlineNodes'],1)
        self.assertEqual(x['nodes'][1]['status'],'unknown')
    def test_no_current_data(self):
        t=summarize([dict(state='stale',nodes=[],guests=[])])
        self.assertIsNone(t['visibleGuests'])
        self.assertIsNone(t['cpuFraction'])
    def test_invalid_identity_fails(self):
        with self.assertRaises(ValueError):
            normalize('a',[dict(type='qemu',vmid=True,node='n')])
    def test_unknown_rows_ignored(self):
        self.assertEqual(normalize('a',[dict(type='storage',password='private')]),dict(nodes=[],guests=[]))
