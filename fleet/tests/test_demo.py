import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from orbitfleet.demo import snapshot

class DemoTests(unittest.TestCase):
    def test_synthetic_and_independent(self):
        result=snapshot()
        self.assertEqual(result['mode'],'demo')
        self.assertTrue(any(s['state']=='stale' for s in result['sites']))
        keys=[g['vmid'] for s in result['sites'] for g in s['guests']]
        self.assertGreater(len(keys),len(set(keys)))
        result['sites'].clear()
        self.assertTrue(snapshot()['sites'])
