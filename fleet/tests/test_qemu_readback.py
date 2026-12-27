"""Read-only contract for observed PVE 9.2.2 payload shapes.

All identity values and node/VM identifiers here are fictional. No live
endpoint or mutating transport is contacted.
"""
import sys
import unittest
from pathlib import Path
from unittest.mock import Mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import test_actions as fixtures
from orbitfleet.actions import ActionError
from orbitfleet.model import normalize


class QemuReadbackTests(unittest.TestCase):
    def setUp(self):
        fixtures.Tests.setUp(self)
        self.resources = [{'id': 'qemu/100', 'node': 'demo', 'type': 'qemu',
                           'vmid': 100, 'status': 'stopped'}]
        self.config = {
            'boot': 'order=', 'cores': 1, 'digest': 'b' * 40,
            'memory': '1024', 'meta': 'creation-qemu=10.1.0,ctime=12345',
            'name': 'fixture guest', 'onboot': 0, 'ostype': 'l26',
            'smbios1': 'uuid=00000000-0000-0000-0000-000000000001',
            'vmgenid': '00000000-0000-0000-0000-000000000002',
        }
        self.status = {'cpu': 0, 'cpus': 1, 'disk': 0, 'ha': {'managed': 0},
                       'maxdisk': 0, 'maxmem': 1024**3, 'mem': 0, 'memhost': 0,
                       'name': 'fixture guest', 'netin': 0, 'netout': 0,
                       'qmpstatus': 'stopped', 'status': 'stopped', 'uptime': 0,
                       'vmid': 100}
        self.transport = Mock(side_effect=self.read)
        self.engine.request = self.transport

    def tearDown(self):
        fixtures.Tests.tearDown(self)

    def read(self, site, method, path, *, token=None, fields=None):
        self.assertEqual(method, 'GET', 'read-back fixture may only perform GETs')
        if path.endswith('/cluster/resources'):
            return self.resources
        if path.endswith('/config?current=1'):
            return self.config
        if path.endswith('/status/current'):
            return self.status
        if path.endswith('/pending'):
            return [{'key': 'memory', 'value': '1024'}]
        self.fail('unexpected fixture route')

    def configuration(self):
        return self.engine.configuration('session', {'siteId': 'a', 'type': 'qemu', 'vmid': 100})

    def assert_write_review_rejected(self):
        with self.assertRaises(ActionError) as err:
            self.engine.prepare('session', {'siteId': 'a', 'type': 'qemu', 'vmid': 100, 'action': 'start'})
        self.assertEqual(err.exception.code, 'identity')
        self.assertEqual(self.engine.recent('session'), [])
        self.assertTrue(all(call.args[1] == 'GET' for call in self.transport.call_args_list))

    def test_observed_config_reads_memory_but_marks_missing_identity(self):
        for value in ('1024', '128'):
            with self.subTest(value=value):
                self.config['memory'] = value
                c = self.configuration()
                self.assertEqual(c['cores'], 1)
                self.assertEqual(c['memory'], int(value))
                self.assertEqual(c['identityEvidence'], 'incomplete')
                for private in ('meta', 'digest', 'uid', 'rtime', 'smbios1', 'vmgenid'):
                    self.assertNotIn(private, c)
        # Exact observed lack of UID/rtime remains fail-closed.
        self.assert_write_review_rejected()

    def test_detail_and_handoff_require_one_guest_in_shared_vmid_namespace(self):
        qemu = self.resources[0]
        lxc = {**qemu, 'id': 'lxc/100', 'type': 'lxc', 'node': 'other'}
        for rows, selected in (([qemu, lxc], 'qemu'), ([lxc, qemu], 'lxc'),
                               ([qemu], 'lxc'), ([lxc], 'qemu')):
            for operation in ('configuration', 'handoff'):
                with self.subTest(rows=len(rows), selected=selected, operation=operation):
                    self.resources = rows
                    self.transport.reset_mock()
                    target = {'siteId': 'a', 'type': selected, 'vmid': 100}
                    with self.assertRaises(ActionError) as err:
                        if operation == 'configuration':
                            self.engine.configuration('session', target)
                        else:
                            self.engine.handoff('session', {**target, 'action': 'backup'})
                    self.assertEqual(err.exception.code, 'identity')
                    self.assertEqual([c.args[2] for c in self.transport.call_args_list],
                                     ['/api2/json/cluster/resources'])

    def test_readback_rejects_malformed_guest_vmids_before_selecting(self):
        qemu = self.resources[0]
        bad_ids = ('100', 100.0, False, None, 99, 1000000000, [], {})
        malformed_rows = [[{**qemu, 'vmid': value}] for value in bad_ids]
        malformed_rows += [[qemu, {**qemu, 'type': 'lxc', 'id': 'lxc/100',
                                   'node': 'other', 'vmid': value}]
                           for value in bad_ids]
        for rows in malformed_rows:
            self.resources = rows
            for operation in ('configuration', 'handoff'):
                with self.subTest(rows=rows, operation=operation):
                    # The collector rejects the same resource-list payload.
                    with self.assertRaises(ValueError):
                        normalize('a', rows)
                    target = {'siteId': 'a', 'type': 'qemu', 'vmid': 100}
                    self.transport.reset_mock()
                    with self.assertRaises(ActionError) as err:
                        if operation == 'configuration':
                            self.engine.configuration('session', target)
                        else:
                            self.engine.handoff('session', {**target, 'action': 'backup'})
                    self.assertEqual(err.exception.code, 'identity')
                    self.assertEqual([c.args[2] for c in self.transport.call_args_list],
                                     ['/api2/json/cluster/resources'])

    def test_readback_ignores_non_guest_resource_types(self):
        self.resources += [
            {'type': 'storage', 'vmid': '100'},
            {'type': 'pool', 'vmid': 100},
            {'type': 'node', 'node': 'demo', 'vmid': False},
            {'type': 'lxc', 'node': 'demo', 'vmid': 101},
        ]
        self.assertEqual(len(normalize('a', self.resources)['guests']), 2)
        config = self.configuration()
        self.assertEqual((config['node'], config['vmid'], config['memory']),
                         ('demo', 100, 1024))
        handoff = self.engine.handoff('session', {'siteId': 'a', 'type': 'qemu',
                                                  'vmid': 100, 'action': 'backup'})
        self.assertEqual((handoff['node'], handoff['vmid'], handoff['mode']),
                         ('demo', 100, 'native'))
        self.assertTrue(all(c.args[1] == 'GET' and c.kwargs['token'] is None
                            for c in self.transport.call_args_list))

    def test_partial_identity_does_not_claim_verified_management(self):
        self.resources[0].update(uid=fixtures.uid, rtime=fixtures.rt, template=0)
        self.assertEqual(self.configuration()['identityEvidence'], 'incomplete')
        self.config['meta'] += ',uid=' + fixtures.uid + ',rtime=' + str(fixtures.rt)
        self.assertEqual(self.configuration()['identityEvidence'], 'not_verified')
        # /status/current still has no uid; never infer or synthesize it.
        self.assert_write_review_rejected()

    def test_readback_does_not_accept_compound_or_out_of_range_memory(self):
        for value in ('current=2048,max=4096', '2048M', '2048.0', '02048',
                      ' 2048', '+2048', '0', '-2048', '9' * 28, True, 2048.0):
            with self.subTest(value=value):
                self.config['memory'] = value
                self.assertNotIn('memory', self.configuration())

    def test_read_only_normalization_does_not_change_guarded_preflight_values(self):
        # Even with fictional complete identity witnesses, write behavior must
        # stay unchanged. Unsupported string memory is still not sufficient
        # for a reduction proof.
        self.resources[0].update(uid=fixtures.uid, rtime=fixtures.rt, template=0)
        self.config['meta'] += ',uid=' + fixtures.uid + ',rtime=' + str(fixtures.rt)
        self.config['cores'] = 4
        self.config['memory'] = '2048'
        self.status['uid'] = fixtures.uid
        self.assertEqual(self.configuration()['memory'], 2048)
        with self.assertRaises(ActionError) as err:
            self.engine.prepare('session', {'siteId': 'a', 'type': 'qemu', 'vmid': 100,
                                           'action': 'config-update', 'options': {'memory': 1024}})
        self.assertEqual(err.exception.code, 'unsupported')
        self.assertTrue(all(call.args[1] == 'GET' for call in self.transport.call_args_list))
