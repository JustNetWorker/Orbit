import sys
import time
import unittest
from pathlib import Path
from types import SimpleNamespace
from threading import Event,Lock
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from orbitfleet.collector import Collector

class Failure(Exception):
    def __init__(self,code): self.code=code

class CollectorTests(unittest.TestCase):
    def setUp(self):
        self.now=0
        self.site=SimpleNamespace(id='a',label='Test')
        self.rows=[dict(type='qemu',vmid=100,node='n',status='running',template=0)]
        self.c=Collector([self.site],fetch=lambda _:self.rows,clock=lambda:self.now,wall_clock=lambda:self.now)
        self.addCleanup(self.c.stop)
    def test_initial_and_fresh(self):
        self.assertEqual(self.c.snapshot()['sites'][0]['state'],'loading')
        self.c.poll_once()
        s=self.c.snapshot()
        self.assertEqual(s['sites'][0]['state'],'fresh')
        s['sites'][0]['guests'].clear()
        self.assertEqual(len(self.c.snapshot()['sites'][0]['guests']),1)
    def test_stale_expiry(self):
        self.c.poll_once()
        self.now=66
        self.assertEqual(self.c.snapshot()['sites'][0]['state'],'stale')
        self.now=300
        self.assertEqual(self.c.snapshot()['sites'][0]['state'],'unavailable')
        self.assertEqual(self.c.snapshot()['sites'][0]['guests'],[])
    def test_transient_and_credential_failure(self):
        self.c.poll_once()
        def fail(_): raise Failure('timeout')
        self.c.fetch=fail
        self.now=30
        self.c.poll_once()
        self.assertEqual(self.c.snapshot()['sites'][0]['state'],'stale')
        def denied(_): raise Failure('auth')
        self.c.fetch=denied
        self.now=60
        self.c.poll_once()
        self.assertEqual(self.c.snapshot()['sites'][0]['state'],'unavailable')
        self.assertEqual(self.c.snapshot()['sites'][0]['guests'],[])
    def test_empty_replaces_inventory(self):
        self.c.poll_once()
        self.rows=[]
        self.now=30
        self.c.poll_once()
        self.assertEqual(self.c.snapshot()['sites'][0]['guests'],[])
    def test_cross_kind_vmid_conflict_retains_last_good_not_fresh(self):
        self.c.poll_once()
        self.now=30
        self.rows=[dict(type='qemu',vmid=123,node='n1',template=0),
                   dict(type='lxc',vmid=123,node='n2',template=0)]
        self.c.poll_once()
        view=self.c.snapshot()
        self.assertEqual(view['sites'][0]['state'],'stale')
        self.assertEqual(view['sites'][0]['reason'],'invalid')
        self.assertEqual([g['vmid'] for g in view['sites'][0]['guests']],[100])
        self.assertIsNone(view['totals']['visibleGuests'])

    def test_scheduling_bounded_and_nonblocking(self):
        ready,release=Event(),Event()
        active=0;peak=0;seen=[];lock=Lock()
        def fetch(site):
            nonlocal active,peak
            with lock:
                active+=1;peak=max(peak,active);seen.append(site.id)
                if active==4:ready.set()
            release.wait(2)
            with lock: active-=1
            return []
        sites=[SimpleNamespace(id=str(i),label='Fake') for i in range(16)]
        c=Collector(sites,fetch=fetch)
        c.start()
        try:
            self.assertTrue(ready.wait(1))
            self.assertEqual(len(c.snapshot()['sites']),16)
            self.assertEqual(peak,4)
        finally:
            release.set()
            limit=time.monotonic()+3
            while len(seen)<16 and time.monotonic()<limit:time.sleep(.02)
            c.stop()
        self.assertEqual(len(set(seen)),16)
        self.assertLessEqual(peak,4)
