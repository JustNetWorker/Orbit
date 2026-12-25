import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from orbitfleet.clone_policy import prepare_clone, ClonePolicyError

G=1024**3
class CloneTests(unittest.TestCase):
    def inputs(self):
        return dict(source_config={'name':'test-vm','cores':2,'memory':2048,'scsi0':'disk:vm-101-disk-0,size=8G','digest':'a'*40},
                    source_state='stopped',source_vmid=101,new_vmid=102,reserved_vmids=[102],nextid=102,
                    source_node='pve-a',target_node='pve-a',storage_id='destination',allowed_storages=['destination'],
                    storage_status={'storage':'destination','type':'lvm','active':1,'enabled':1,'shared':0,'content':'images','avail':20*G},
                    volume_sizes={'disk:vm-101-disk-0':8*G})
    def test_explicit_full_clone_fields(self):
        plan=prepare_clone(**self.inputs())
        self.assertEqual(plan['fields'],{'newid':102,'target':'pve-a','storage':'destination','full':1})
        self.assertEqual(plan['virtualBytes'],8*G)
        self.assertEqual(plan['expectedWorker'],{'type':'qmclone','vmid':101,'node':'pve-a'})
    def test_bad_preconditions(self):
        for changes in [{'source_state':'running'},{'new_vmid':101},{'reserved_vmids':[]},{'nextid':103},{'target_node':'pve-b'},{'allowed_storages':[]},{'volume_sizes':{}}]:
            with self.subTest(changes=changes),self.assertRaises(ClonePolicyError):
                prepare_clone(**{**self.inputs(),**changes})
    def test_unknown_devices_block(self):
        for key in ('net0','hostpci0','usb0','args','hookscript','unused0','virtiofs0','custom'):
            args=self.inputs();args['source_config'][key]='anything'
            with self.subTest(key=key),self.assertRaises(ClonePolicyError):
                prepare_clone(**args)
    def test_disk_must_be_owned_exact_and_verified(self):
        for disk in ('/host/disk,size=8G','disk:vm-999-disk-0,size=8G','disk:vm-101-disk-0,size=8G,media=cdrom','disk:vm-101-disk-0,size=8G,discard=on'):
            args=self.inputs();args['source_config']['scsi0']=disk
            with self.subTest(disk=disk),self.assertRaises(ClonePolicyError):
                prepare_clone(**args)
        args=self.inputs();args['volume_sizes']['disk:vm-101-disk-0']=16*G
        with self.assertRaises(ClonePolicyError):prepare_clone(**args)
    def test_capacity_conservative_destination(self):
        for patch in [{'avail':8*G},{'type':'lvmthin'},{'active':0},{'content':'backup'},{'storage':'other'},{'shared':None}]:
            args=self.inputs();args['storage_status'].update(patch)
            with self.subTest(patch=patch),self.assertRaises(ClonePolicyError):
                prepare_clone(**args)
