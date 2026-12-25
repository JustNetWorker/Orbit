import copy
import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from orbitfleet.migration_policy import cold_qemu_plan, MigrationUnavailable
class MigrationPolicyTests(unittest.TestCase):
    def setUp(self):
        uid='SyntheticUid'
        self.args=dict(kind='qemu',vmid=100,uid=uid,rtime=123,source='node1',target='node2',allowed_nodes=['node1','node2'],allowed_storages=['shared'],
          config={'meta':f'uid={uid},rtime=123','digest':'a'*40,'name':'guest','cores':2,'memory':1024,'scsi0':'shared:vm-100-disk-0,size=8G'},
          resources=[{'type':'node','node':'node1','status':'online'},{'type':'node','node':'node2','status':'online'},{'type':'qemu','vmid':100,'uid':uid,'rtime':123,'node':'node1','status':'stopped','template':0}],
          preflight={'running':0,'allowed_nodes':['node2'],'not_allowed_nodes':{},'local_disks':[],'local_resources':[],'mapped-resources':[],'mapped-resource-info':{}},
          source_storage=[{'storage':'shared','type':'rbd','shared':1,'active':1,'enabled':1,'content':'images'}],
          target_storage=[{'storage':'shared','type':'rbd','shared':1,'active':1,'enabled':1,'content':'images'}],
          snapshots=[{'name':'current'}],replication=[],cluster_options={'migration':'type=secure'})
    def test_strict_supported_case(self):
        self.assertEqual(cold_qemu_plan(**self.args),{'target':'node2','online':0,'with-local-disks':0})
    def test_unsafe_features_rejected(self):
        for key,value in [('hostpci0','something'),('hookscript','something'),('net0','something'),('args','something'),('unused0','something')]:
            args=copy.deepcopy(self.args); args['config'][key]=value
            with self.assertRaises(MigrationUnavailable): cold_qemu_plan(**args)
    def test_native_must_prove_empty_local_disk_and_resources(self):
        for key in ('local_disks','local_resources','mapped-resources','mapped-resource-info'):
            args=copy.deepcopy(self.args); del args['preflight'][key]
            with self.assertRaises(MigrationUnavailable): cold_qemu_plan(**args)
        args=copy.deepcopy(self.args); args['preflight']['local_disks']=[{'volid':'local:vm-100-disk-0'}]
        with self.assertRaises(MigrationUnavailable): cold_qemu_plan(**args)
    def test_target_storage_and_node_must_be_verified(self):
        for change in (None,0):
            args=copy.deepcopy(self.args); args['target_storage'][0]['shared']=change
            with self.assertRaises(MigrationUnavailable): cold_qemu_plan(**args)
        args=copy.deepcopy(self.args); args['resources'][1]['status']='offline'
        with self.assertRaises(MigrationUnavailable): cold_qemu_plan(**args)
    def test_ct_handoff_and_replication_or_snapshots(self):
        for updates in ({'kind':'lxc'},{'replication':[{'guest':100}]},{'snapshots':[{'name':'current'},{'name':'snap'}]}, {'cluster_options':{'migration':'type=insecure'}}):
            args={**self.args,**updates}
            with self.assertRaises(MigrationUnavailable): cold_qemu_plan(**args)
