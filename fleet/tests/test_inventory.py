import sys
import unittest
from pathlib import Path
from unittest.mock import Mock,call
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from orbitfleet.config import SiteConfig
from orbitfleet.transport import RequestError
from orbitfleet.inventory import inspect

class InventoryTests(unittest.TestCase):
    def setUp(self):
        self.site=SiteConfig('alpha','Alpha','https://pve.example:8006','192.168.1.2','fleet@pve!read=fake',None,{})
        self.spec={'siteId':'alpha','node':'pve','kind':'network'}
        self.snapshot={'sites':[{'id':'alpha','state':'fresh','nodes':[{'node':'pve','status':'online'}]}]}
    def test_select_one_visible_node_and_allowlist(self):
        req=Mock(return_value=[{'iface':'vmbr0','type':'bridge','active':1,'bridge_ports':'eno1 eno2','password':'secret text','comments':'not public','address':'192.168.1.2'}])
        result=inspect([self.site],req,self.snapshot,self.spec)
        self.assertEqual(result['rows'],[{'iface':'vmbr0','type':'bridge','active':True,'autostart':None,'method':None,'bridgePorts':['eno1','eno2'],'bondSlaves':[]}])
        self.assertEqual(req.call_args,call(self.site,'GET','/api2/json/nodes/pve/network'))
        self.assertNotIn('secret',str(result))
    def test_reject_stale_offline_unseen_unknown(self):
        req=Mock()
        for spec in (dict(self.spec,node='other'),dict(self.spec,kind='unknown'),dict(self.spec,extra=True)):
            with self.assertRaises(RequestError): inspect([self.site],req,self.snapshot,spec)
        self.snapshot['sites'][0]['state']='stale'
        with self.assertRaises(RequestError): inspect([self.site],req,self.snapshot,self.spec)
        self.snapshot['sites'][0]['state']='fresh'
        self.snapshot['sites'][0]['nodes'][0]['status']='offline'
        with self.assertRaises(RequestError): inspect([self.site],req,self.snapshot,self.spec)
        req.assert_not_called()
    def test_health_numeric_null_and_private_fields(self):
        req=Mock(return_value={'cpu':.5,'uptime':42,'memory':{'used':100,'total':200,'secret':'do not show'},'swap':{'used':-1,'total':5},'rootfs':{'used':300,'total':200},'kversion':'not forwarded','foo':{'password':'sensitive'}})
        row=inspect([self.site],req,self.snapshot,dict(self.spec,kind='health'))['rows'][0]
        self.assertEqual(row['cpuFraction'],.5)
        self.assertEqual(row['memory'],{'used':100,'total':200})
        self.assertEqual(row['swap'],{'used':None,'total':5})
        self.assertEqual(row['rootfs'],{'used':None,'total':200})
        self.assertNotIn('sensitive',str(row))
    def test_error_finite_and_oversize(self):
        for result in ('bad',[{}]*10001):
            with self.assertRaises(RequestError): inspect([self.site],Mock(return_value=result),self.snapshot,self.spec)
        with self.assertRaises(RequestError) as err:
            inspect([self.site],Mock(side_effect=RuntimeError('sensitive')),self.snapshot,self.spec)
        self.assertEqual(str(err.exception),'invalid')
    def test_updates_safe_fields(self):
        req=Mock(return_value=[{'Package':'pve-manager','OldVersion':'9.2.1','Version':'9.3.1','Description':'hidden','Origin':'https://example.test/secret'},{'Package':'other','Version':'https://example.test/secret'}])
        rows=inspect([self.site],req,self.snapshot,dict(self.spec,kind='updates'))['rows']
        self.assertEqual(rows,[{'package':'pve-manager','installed':'9.2.1','available':'9.3.1'},{'package':'other','installed':None,'available':None}])
    def test_native_service_fields(self):
        req=Mock(return_value=[{'service':'pvestatd','state':'running','active-state':'active','unit-state':'enabled','desc':'private command'},
                               {'service':'postfix','state':'exited','active-state':'active','unit-state':'enabled'},
                               {'service':'ksmtuned','state':'dead','active-state':'inactive','unit-state':'disabled'},
                               {'service':'sshd','state':'unrecognized','active-state':'private','unit-state':'unrecognized'}])
        rows=inspect([self.site],req,self.snapshot,dict(self.spec,kind='services'))['rows']
        self.assertEqual(rows[0],{'service':'pvestatd','state':'running','activeState':'active','unitState':'enabled'})
        self.assertEqual(rows[1]['state'],'exited')
        self.assertEqual(rows[2]['state'],'dead')
        self.assertEqual(rows[3],{'service':'sshd','state':None,'activeState':None,'unitState':None})
        self.assertNotIn('private',str(rows))

    def test_node_plan_never_authorizes_reboot(self):
        from orbitfleet.inventory import node_maintenance_plan
        req=Mock(return_value={'uptime':42,'cpu':.1,'unused':'private'})
        self.snapshot['sites'][0]['guests']=[
            {'node':'pve','type':'qemu','vmid':100,'status':'running'},
            {'node':'pve','type':'lxc','vmid':101,'status':'unknown'},
            {'node':'other','type':'qemu','vmid':102,'status':'running'},
            {'node':'pve','type':'lxc','vmid':103,'status':'stopped'}]
        out=node_maintenance_plan([self.site],req,self.snapshot,{'siteId':'alpha','node':'pve'})
        self.assertEqual(req.call_args,call(self.site,'GET','/api2/json/nodes/pve/status'))
        self.assertEqual(out['mode'],'native')
        self.assertFalse(out['dispatchAllowed'])
        self.assertFalse(out['completeVisibility'])
        self.assertTrue(out['blockedByVisibleActiveGuests'])
        self.assertEqual(out['visibleGuestCounts'],{'active':1,'unknown':1,'stopped':1})
        self.assertEqual(out['health']['uptime'],42)
        self.assertIn('incomplete_visibility',out['checklist'])
        self.assertNotIn('private',str(out))
        self.snapshot['sites'][0]['guests']=[]
        out=node_maintenance_plan([self.site],req,self.snapshot,{'siteId':'alpha','node':'pve'})
        self.assertFalse(out['blockedByVisibleActiveGuests'])
        self.assertFalse(out['dispatchAllowed'])
        self.assertFalse(out['completeVisibility'])
    def test_node_plan_rejects_non_selected_or_stale(self):
        from orbitfleet.inventory import node_maintenance_plan
        req=Mock()
        for spec in ({'siteId':'alpha','node':'other'},{'siteId':'alpha','node':'pve','action':'reboot'}):
            with self.assertRaises(RequestError): node_maintenance_plan([self.site],req,self.snapshot,spec)
        self.snapshot['sites'][0]['state']='stale'
        with self.assertRaises(RequestError):
            node_maintenance_plan([self.site],req,self.snapshot,{'siteId':'alpha','node':'pve'})
        req.assert_not_called()
