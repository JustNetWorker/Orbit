"""Negative readiness contracts using in-memory inventory fixtures only.

No Proxmox endpoint, TLS socket, or network transport is contacted.
"""
import json
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from orbitfleet import auth, inventory
from orbitfleet.actions import ActionEngine, ActionError
from orbitfleet.collector import Collector
from orbitfleet.transport import RequestError


class VisibleReadiness(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.time = 0
        self.alpha = SimpleNamespace(
            id='alpha', label='Fixture Alpha', endpoint='https://fixture.invalid:8006',
            connect_ip='192.0.2.1', management={
                'exclusive': True,
                'tokens': {
                    'power': 'operator@pve!power=fixture-power',
                    'allocate': 'operator@pve!allocate=fixture-allocate',
                },
                'guests': (
                    {'type': 'qemu', 'vmid': 100, 'uid': 'a' * 32, 'rtime': 1000},
                ),
                'nodes': ('a-node',), 'storages': ('fixture-store',), 'new_vmids': (200,),
            })
        self.beta = SimpleNamespace(id='beta', label='Fixture Beta', management={})
        self.alpha_rows = [
            {'type': 'node', 'node': 'a-node', 'status': 'online',
             'cpu': .5, 'maxcpu': 2, 'mem': 2048, 'maxmem': 4096},
            {'type': 'qemu', 'vmid': 100, 'node': 'a-node', 'status': 'stopped',
             'template': 0, 'name': 'Fixture guest A'},
        ]
        self.beta_rows = [
            {'type': 'node', 'node': 'b-node', 'status': 'online',
             'cpu': .25, 'maxcpu': 4, 'mem': 1024, 'maxmem': 4096},
            {'type': 'lxc', 'vmid': 300, 'node': 'b-node', 'status': 'running',
             'template': 0, 'name': 'Fixture guest B'},
        ]
        self.rows = {'alpha': self.alpha_rows, 'beta': self.beta_rows}
        self.request = Mock(side_effect=AssertionError('no transport call expected'))
        self.collector = Collector([self.alpha, self.beta], self.fetch,
                                   clock=lambda: self.time, wall_clock=lambda: self.time)
        self.engine = ActionEngine([self.alpha, self.beta], self.request,
                                   Path(temp.name) / 'journal.sqlite3')
        self.addCleanup(self.collector.stop)
        self.addCleanup(self.engine.close)

    def fetch(self, site):
        rows = self.rows[site.id]
        if isinstance(rows, RequestError):
            raise rows
        return rows

    def poll(self):
        self.time += 30
        self.collector.poll_once()
        s = self.collector.snapshot()
        c = self.engine.capabilities(s)
        self.request.assert_not_called()
        return s, c

    def test_empty_success_is_token_visible_zero_without_resource_measurement(self):
        self.rows = {'alpha': [], 'beta': []}
        s, c = self.poll()
        self.assertTrue(all(x['state'] == 'fresh' for x in s['sites']))
        self.assertEqual(s['totals']['freshSites'], 2)
        for key in ('visibleGuests', 'runningGuests', 'visibleNodes', 'onlineNodes'):
            self.assertEqual(s['totals'][key], 0)
        self.assertIsNone(s['totals']['cpuFraction'])
        self.assertIsNone(s['totals']['memoryFraction'])
        self.assertEqual(c['guests'], [])
        self.assertEqual(c['creatable'], [])
        self.assertEqual(c['ctCreatable'], [])

    def test_guest_only_acl_does_not_infer_nodes_or_allocation_targets(self):
        self.rows = {'alpha': [], 'beta': self.beta_rows[1:]}
        s, c = self.poll()
        self.assertEqual(s['totals']['visibleGuests'], 1)
        self.assertEqual(s['totals']['onlineNodes'], 0)
        self.assertIsNone(s['totals']['cpuFraction'])
        self.assertIsNone(s['totals']['memoryFraction'])
        self.assertEqual(c['guests'], [])
        self.assertEqual(c['creatable'], [])
        with self.assertRaises(RequestError) as err:
            inventory.inspect([self.alpha, self.beta], self.request, s,
                              {'siteId': 'beta', 'node': 'b-node', 'kind': 'health'})
        self.assertEqual(err.exception.code, 'unreachable')
        self.request.assert_not_called()

    def check_denied_site(self, reason):
        before, capabilities = self.poll()
        self.assertEqual(before['totals']['visibleGuests'], 2)
        self.assertEqual(capabilities['guests'][0]['siteId'], 'alpha')
        self.assertIn('start', capabilities['guests'][0]['actions'])
        self.assertEqual(capabilities['creatable'][0]['siteId'], 'alpha')
        self.rows['alpha'] = RequestError(reason)
        after, c = self.poll()
        alpha, beta = after['sites']
        self.assertEqual(alpha['state'], 'unavailable')
        self.assertEqual(alpha['reason'], reason)
        self.assertEqual(alpha['nodes'], [])
        self.assertEqual(alpha['guests'], [])
        self.assertEqual(beta['state'], 'fresh')
        self.assertEqual(after['totals']['visibleGuests'], 1)
        self.assertEqual(after['totals']['runningGuests'], 1)
        self.assertEqual(after['totals']['cpuFraction'], .25)
        self.assertEqual(after['totals']['memoryFraction'], .25)
        self.assertEqual(c['guests'], [])
        self.assertEqual(c['creatable'], [])
        self.assertEqual(c['ctCreatable'], [])
        self.assertNotIn('Fixture guest A', json.dumps(after))
        # A new successful but empty ACL view must not resurrect old rows.
        self.rows['alpha'] = []
        recovered, c = self.poll()
        self.assertEqual(recovered['sites'][0]['state'], 'fresh')
        self.assertEqual(recovered['sites'][0]['guests'], [])
        self.assertEqual(c['guests'], [])
        self.assertEqual(c['creatable'], [])
        self.assertEqual(recovered['totals']['visibleGuests'], 1)

    def test_revoked_read_token_purges_only_that_site(self):
        self.check_denied_site('auth')

    def test_insufficient_acl_purges_only_that_site(self):
        self.check_denied_site('forbidden')

    def test_tls_verification_failure_purges_only_that_site(self):
        self.check_denied_site('tls')


    def check_management_preflight(self, denied):
        # The read inventory and management token are separate. A reviewed
        # operation must obtain a fresh management-token witness before dispatch.
        revoked = False
        expected_token = self.alpha.management['tokens']['power']
        uid = 'a' * 32

        def read_fixture(site, method, path, *, token=None, fields=None):
            self.assertEqual(site.id, 'alpha')
            self.assertEqual(method, 'GET', 'this test allows read-only fixtures only')
            self.assertEqual(token, expected_token)
            if revoked:
                raise RequestError(denied)
            if path.endswith('/cluster/resources'):
                return [{'type': 'qemu', 'vmid': 100, 'node': 'a-node',
                         'uid': uid, 'rtime': 1000, 'status': 'stopped', 'template': 0}]
            if path.endswith('/status/current'):
                return {'uid': uid, 'status': 'stopped', 'qmpstatus': 'stopped',
                        'ha': {'managed': False}, 'uptime': 0}
            if path.endswith('/config?current=1'):
                return {'meta': 'uid=' + uid + ',rtime=1000', 'digest': 'b' * 40,
                        'cores': 1, 'memory': 1024}
            if path.endswith('/pending'):
                return []
            self.fail('unexpected mock read route')

        self.request.side_effect = read_fixture
        spec = {'siteId': 'alpha', 'type': 'qemu', 'vmid': 100, 'action': 'start'}
        plan = self.engine.prepare('fixture-owner-session', spec)
        revoked = True
        with self.assertRaises(ActionError) as err:
            self.engine.execute('fixture-owner-session', plan['planId'], plan['confirmation'])
        self.assertEqual(err.exception.code, denied)
        self.assertTrue(all(call.args[1] == 'GET' for call in self.request.call_args_list))
        self.assertEqual(self.engine.recent('fixture-owner-session'), [])

    def test_management_token_revoked_before_confirmation(self):
        self.check_management_preflight('auth')

    def test_management_scope_denied_before_confirmation(self):
        self.check_management_preflight('forbidden')

    def test_management_tls_error_before_confirmation(self):
        self.check_management_preflight('tls')


class LocalSessionReadiness(unittest.TestCase):
    def test_absolute_expiration_even_with_regular_owner_activity(self):
        clock = [0]
        password = 'fixture-local-owner-passphrase'
        sessions = auth.Sessions(auth.make_verifier(password), clock=lambda: clock[0])
        token, csrf = sessions.login(password)
        for moment in range(auth.IDLE - 1, auth.ABSOLUTE, auth.IDLE - 1):
            clock[0] = moment
            self.assertTrue(sessions.valid(token, csrf))
        clock[0] = auth.ABSOLUTE
        self.assertFalse(sessions.valid(token, csrf))
        self.assertIsNone(sessions.csrf(token))
        replacement, replacement_csrf = sessions.login(password)
        self.assertNotEqual(token, replacement)
        self.assertNotEqual(csrf, replacement_csrf)
        self.assertTrue(sessions.valid(replacement, replacement_csrf))
        self.assertFalse(sessions.valid(token, csrf))
