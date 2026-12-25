import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from orbitfleet.network_policy import stage_disconnected_nic, verify_disconnected_nic, NetworkUnavailable

class StageNicTests(unittest.TestCase):
    def config(self):
        return {'digest':'a'*40,'name':'demo','cores':2,'memory':1024,
                'scsi0':'local:vm-101-disk-0,size=8G'}
    def arguments(self):
        return dict(kind='qemu',vmid=101,state='stopped',config=self.config(),pending=[],
                    bridge='vmbr7',allowed_bridges=('vmbr7',),
                    network_rows=[{'iface':'vmbr7','type':'bridge','active':1,'method':'manual',
                                   'bridge_ports':'none','bridge_stp':'off','bridge_fd':0}])
    def test_exact_disconnected_stage(self):
        plan=stage_disconnected_nic(**self.arguments())
        self.assertEqual(plan['fields'],{'digest':'a'*40,'net0':'virtio,bridge=vmbr7,firewall=1,link_down=1'})
        self.assertNotIn('macaddr',str(plan))
    def test_no_existing_nic_or_pending(self):
        for change in ({'net0':'virtio=00:11:22:33:44:55,bridge=vmbr7'},
                       {'hostpci0':'host=0000:01:00.0'},{'ipconfig0':'ip=dhcp'},{'onboot':1},
                       {'hookscript':'store:snippets/hook.pl'}):
            args=self.arguments();args['config'].update(change)
            with self.subTest(change=change),self.assertRaises(NetworkUnavailable):
                stage_disconnected_nic(**args)
        for changes in ({'kind':'lxc'},{'state':'running'},{'pending':[{'key':'memory','pending':2048}]},
                        {'allowed_bridges':()},{'bridge':'vmbr9'}):
            with self.subTest(changes=changes),self.assertRaises(NetworkUnavailable):
                stage_disconnected_nic(**{**self.arguments(),**changes})
    def test_refuse_ambiguous_network(self):
        for change in ({'bridge_ports':'eno1'},{'active':0},{'method':'dhcp'},{'address':'192.0.2.1'},
                       {'gateway':'192.0.2.254'},{'type':'OVSBridge'},{'options':['post-up custom']},
                       {'bridge_vlan_aware':1},{'method6':'auto'}):
            args=self.arguments();args['network_rows'][0].update(change)
            with self.subTest(change=change),self.assertRaises(NetworkUnavailable):
                stage_disconnected_nic(**args)
    def test_witness_requires_real_mac_and_link_down(self):
        plan=stage_disconnected_nic(**self.arguments())
        after={**self.config(),'digest':'b'*40,'net0':'virtio=02:AA:BB:CC:DD:EE,bridge=vmbr7,link_down=1,firewall=1'}
        self.assertEqual(verify_disconnected_nic(plan=plan,after=after,state='stopped',pending=[],known_macs=['02:00:00:00:00:01']),
                         {'bridge':'vmbr7','model':'virtio','slot':'net0','linkDown':True,'mac':'02:AA:BB:CC:DD:EE'})
        for value in ('virtio=02:AA:BB:CC:DD:EE,bridge=vmbr7,firewall=1',
                      'virtio=01:AA:BB:CC:DD:EE,bridge=vmbr7,firewall=1,link_down=1',
                      'virtio=02:AA:BB:CC:DD:EE,bridge=vmbr1,firewall=1,link_down=1',
                      'virtio=02:AA:BB:CC:DD:EE,bridge=vmbr7,firewall=1,link_down=1,tag=100'):
            with self.subTest(value=value),self.assertRaises(NetworkUnavailable):
                verify_disconnected_nic(plan=plan,after={**after,'net0':value},state='stopped',pending=[],known_macs=[])
        with self.assertRaises(NetworkUnavailable):
            verify_disconnected_nic(plan=plan,after=after,state='stopped',pending=[],known_macs=['02:aa:bb:cc:dd:ee'])
        with self.assertRaises(NetworkUnavailable):
            verify_disconnected_nic(plan=plan,after={**after,'memory':2048},state='stopped',pending=[],known_macs=[])
