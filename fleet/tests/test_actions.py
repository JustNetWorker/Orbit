import os, sys, tempfile, unittest
from types import SimpleNamespace
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
from orbitfleet.actions import ActionEngine, ActionError
uid='a'*32
rt=12345678
class Fake:
    def __init__(self):
        self.calls=[]
        self.visible=True
        self.st='stopped'
        self.uid=uid
        self.ha=False
        self.pending=[]
        self.uptime=0
        self.uncertain=False
        self.complete=False
        self.snaps=[]
        self.receipt='qmstart'
        self.cores=4; self.memory=2048; self.ignore_put=False
        self.created=None; self.create_collision=False; self.archive_valid=True; self.archive_rtime=rt+1; self.storage_size=8*1024**3; self.task_token='fleet'
    def __call__(self,site,method,path,*,token=None,fields=None):
        self.calls.append((site.id,method,path,token,fields))
        if path.endswith('/cluster/resources'):
            if not self.visible:return [{'type':'node','node':'demo','status':'online'}]
            return [{'type':'qemu','node':'demo','vmid':100,'uid':self.uid,'rtime':rt,'status':self.st,'template':0},{'type':'node','node':'demo','status':'online','maxcpu':16,'mem':0,'maxmem':16*1024**3}]+([{'type':'qemu','node':'demo','vmid':200,'uid':'c'*32,'rtime':self.archive_rtime,'status':'stopped','template':0}] if self.created else [])
        if path.endswith('/cluster/nextid?vmid=200'):
            if self.create_collision or self.created:raise RuntimeError('occupied')
            return 200
        if path.endswith('/nodes/demo/storage'):return [{'storage':'demo-store','type':'lvm','shared':0,'active':1,'enabled':1,'content':'images','avail':100*1024**3}]
        if path.endswith('/nodes/demo/storage/demo-store/content'):return [{'volid':'demo-store:vm-200-disk-0','vmid':200,'size':self.storage_size}] if self.created else []
        if '/qemu/200/status/current' in path:return {'uid':'c'*32,'status':'stopped','qmpstatus':'stopped','ha':{'managed':False},'uptime':0}
        if path.endswith('/status/current'):
            return dict(uid=self.uid,status=self.st,qmpstatus=self.st,ha={'managed':self.ha},uptime=self.uptime)
        if '/qemu/200/config?current=1' in path:
            return {'digest':'d'*40,'meta':'uid='+'c'*32+',rtime='+str(self.archive_rtime),'name':self.created['name'],'cores':self.created['cores'],'memory':self.created['memory'],'sata0':'demo-store:vm-200-disk-0,size=8G','onboot':0}
        if path.endswith('/config?current=1'):
            return dict(digest='b'*40,meta='uid='+self.uid+',rtime='+str(rt),name='test',cores=self.cores,memory=self.memory)
        if path.endswith('/pending'):
            return self.pending
        if path.endswith('/feature?feature=snapshot'):return {'hasFeature':1}
        if path.endswith('/snapshot') and method=='GET':return [{'name':x} for x in self.snaps]
        if '/tasks?source=archive' in path:
            if not self.archive_valid:return []
            vmid=200 if self.receipt=='qmcreate' else 100
            return [{'upid':'UPID:demo:00000001:00000002:00003039:'+self.receipt+':'+str(vmid)+':operator@pve!fleet:','node':'demo','type':self.receipt,'id':str(vmid),'user':'operator@pve','tokenid':'fleet','status':'OK','starttime':12345,'endtime':12346}]
        if '/tasks/' in path:
            return dict(upid='UPID:demo:00000001:00000002:00003039:'+self.receipt+(' :200:' if self.receipt=='qmcreate' else ':100:').strip()+'operator@pve!fleet:',node='demo',id='200' if self.receipt=='qmcreate' else '100',type=self.receipt,user='operator@pve',tokenid=self.task_token,status='stopped' if self.complete else 'running',exitstatus='OK' if self.complete else None)
        if method=='PUT' and path.endswith('/config'):
            if self.ignore_put:return None
            if 'cores' in fields:self.cores=fields['cores']
            if 'memory' in fields:self.memory=fields['memory']
            return None
        if method=='POST':
            if self.uncertain: raise RuntimeError('private exception')
            if path.endswith('/nodes/demo/qemu'):
                self.created=dict(fields); self.receipt='qmcreate'
            elif path.endswith('/snapshot'):
                self.snaps.append(fields['snapname']); self.receipt='qmsnapshot'
            else:self.st='running'
            return 'UPID:demo:00000001:00000002:00003039:'+self.receipt+(' :200:' if self.receipt=='qmcreate' else ':100:').strip()+'operator@pve!fleet:'
        raise AssertionError(path)
def check_creation_evidence(case,spec):
    plan=case.engine.prepare('session',spec)
    job=case.engine.execute('session',plan['planId'],plan['confirmation'])
    case.assertEqual(job['state'],'accepted')
    case.api.complete=True
    def observe(site,method,path,**kwargs):
        result=case.api(site,method,path,**kwargs)
        if path.endswith('/200/status/current'):
            return {**result,**fields}
        return result
    case.engine.request=observe
    conflicts=[({'lock':'backup'},[]),({'template':1},[]),({'vmid':201},[]),({'rtime':rt+90},[])]
    conflicts.extend(({},[{'key':k,'value':v}]) for k,v in [('meta','different'),('lock','backup'),('template',1)])
    for fields,pending in conflicts:
        with case.subTest(fields=fields,pending=pending):
            case.api.pending=pending
            case.assertEqual(case.engine.status('session',job['actionId'])['state'],'unknown')
    case.api.pending=[]
    case.assertEqual(case.engine.status('session',job['actionId'])['state'],'succeeded')
    case.assertEqual(sum(method=='POST' for _,method,*_ in case.api.calls),1)

class Tests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.api=Fake()
        self.site=SimpleNamespace(id='a',label='Test A',endpoint='https://pve.example:8006',connect_ip='192.168.9.9',management={'tokens':{'power':'operator@pve!fleet=secret-a','backup':'operator@pve!fleet=secret-b','allocate':'operator@pve!fleet=secret-c'},'guests':({'type':'qemu','vmid':100,'uid':uid,'rtime':rt},),'exclusive':True,'nodes':('demo',),'storages':('demo-store',),'new_vmids':(200,)})
        self.engine=ActionEngine([self.site],self.api,os.path.join(self.tmp.name,'audit.db'))
    def tearDown(self):
        self.engine.close()
        self.tmp.cleanup()
    def prepare(self):
        return self.engine.prepare('session',{'siteId':'a','type':'qemu','vmid':100,'action':'start'})
    def test_typed_confirmation_and_receipt(self):
        p=self.prepare()
        with self.assertRaises(ActionError):self.engine.execute('session',p['planId'],'NO')
        x=self.engine.execute('session',p['planId'],p['confirmation'])
        self.assertEqual(x['state'],'accepted')
        self.assertEqual(self.engine.execute('session',p['planId'],p['confirmation'])['actionId'],x['actionId'])
        self.assertEqual(sum(m=='POST' for _,m,*_ in self.api.calls),1)
        self.api.complete=True
        self.assertEqual(self.engine.status('session',x['actionId'])['state'],'succeeded')
    def test_identity_change(self):
        p=self.prepare()
        self.api.uid='c'*32
        with self.assertRaises(ActionError):self.engine.execute('session',p['planId'],p['confirmation'])
        self.assertFalse(any(m=='POST' for _,m,*_ in self.api.calls))
    def test_conflicting_current_or_pending_evidence_blocks_plan_and_dispatch(self):
        meta=f'uid={uid},rtime={rt}'
        current={'vmid':100,'rtime':rt,'template':0}
        def read(site,method,path,**kwargs):
            result=self.api(site,method,path,**kwargs)
            return {**result,**current} if path.endswith('/status/current') else result
        self.engine.request=read
        self.api.pending=[{'key':'meta','value':meta},{'key':'template','value':0}]
        plan=self.prepare()
        for key,value in [('lock','backup'),('template',1),('vmid',101),('rtime',rt+1)]:
            with self.subTest(source='status',key=key):
                original=dict(current)
                current[key]=value
                with self.assertRaises(ActionError):self.prepare()
                current.clear()
                current.update(original)
        for key,value in [('lock','backup'),('template',1),('meta',meta+'0')]:
            with self.subTest(source='pending',key=key):
                self.api.pending=[{'key':key,'value':value}]
                with self.assertRaises(ActionError):self.prepare()
        self.api.pending=[{'key':'lock','value':'backup'}]
        with self.assertRaises(ActionError):
            self.engine.execute('session',plan['planId'],plan['confirmation'])
        self.assertTrue(all(method=='GET' for _,method,*_ in self.api.calls))
    def test_pending_current_values_agree_with_the_reviewed_resources(self):
        spec={'siteId':'a','type':'qemu','vmid':100,'action':'config-update','options':{'memory':1024}}
        self.api.pending=[{'key':'memory','value':'2048'},{'key':'cores','value':4}]
        plan=self.engine.prepare('session',spec)
        for key,value in [('cores',2),('memory',512)]:
            with self.subTest(key=key):
                self.api.pending=[{'key':key,'value':value}]
                with self.assertRaises(ActionError):self.engine.prepare('session',spec)
        with self.assertRaises(ActionError):self.engine.execute('session',plan['planId'],plan['confirmation'])
        self.assertTrue(all(m=='GET' for _,m,*_ in self.api.calls))
    def test_matching_text_memory_is_still_not_a_reduction_proof(self):
        self.api.memory='2048'
        self.api.pending=[{'key':'memory','value':'2048'}]
        with self.assertRaises(ActionError) as error:
            self.engine.prepare('session',{'siteId':'a','type':'qemu','vmid':100,
                'action':'config-update','options':{'memory':1024}})
        self.assertEqual(error.exception.code,'unsupported')
        self.assertTrue(all(m=='GET' for _,m,*_ in self.api.calls))
    def test_guest_disappearing_from_action_token_scope_prevents_dispatch(self):
        plan=self.prepare()
        self.api.visible=False
        with self.assertRaises(ActionError) as err:
            self.engine.execute('session',plan['planId'],plan['confirmation'])
        self.assertEqual(err.exception.code,'identity')
        self.assertFalse(any(m in ('POST','PUT') for _,m,*_ in self.api.calls))
    def test_revoked_enrollment_prevents_dispatch(self):
        plan=self.prepare()
        self.site.management['guests']=()
        with self.assertRaises(ActionError) as err:
            self.engine.execute('session',plan['planId'],plan['confirmation'])
        self.assertEqual(err.exception.code,'not_enrolled')
        self.assertFalse(any(m in ('POST','PUT') for _,m,*_ in self.api.calls))
    def test_unknown_not_replayed(self):
        p=self.prepare()
        self.api.uncertain=True
        x=self.engine.execute('session',p['planId'],p['confirmation'])
        self.assertEqual(x['state'],'unknown')
        self.assertEqual(self.engine.execute('session',p['planId'],p['confirmation'])['state'],'unknown')
        with self.assertRaises(ActionError):self.prepare()
    def test_pending_and_ha(self):
        self.api.pending=[{'key':'cpu','pending':'host'}]
        with self.assertRaises(ActionError):self.prepare()
        self.api.pending=[]
        self.api.ha=True
        with self.assertRaises(ActionError):self.prepare()
    def test_restart_unknown_stays_locked(self):
        p=self.prepare()
        self.api.uncertain=True
        self.engine.execute('session',p['planId'],p['confirmation'])
        self.engine.close()
        self.engine=ActionEngine([self.site],self.api,os.path.join(self.tmp.name,'audit.db'))
        with self.assertRaises(ActionError):self.prepare()
        self.assertEqual(sum(m=='POST' for _,m,*_ in self.api.calls),1)
    def test_session_bound(self):
        p=self.prepare()
        with self.assertRaises(ActionError):self.engine.execute('other',p['planId'],p['confirmation'])
        self.assertFalse(any(m=='POST' for _,m,*_ in self.api.calls))
    def test_wrong_incarnation_in_status(self):
        p=self.prepare()
        a=self.engine.execute('session',p['planId'],p['confirmation'])
        self.api.complete=True
        self.api.uid='c'*32
        self.assertEqual(self.engine.status('session',a['actionId'])['state'],'unknown')
    def test_old_task_never_matches_reenrolled_guest(self):
        p=self.prepare()
        result=self.engine.execute('session',p['planId'],p['confirmation'])
        self.engine.close()
        self.api.uid='c'*32
        self.site.management['guests']=({'type':'qemu','vmid':100,'uid':self.api.uid,'rtime':rt},)
        self.api.complete=True
        self.engine=ActionEngine([self.site],self.api,os.path.join(self.tmp.name,'audit.db'))
        self.assertEqual(self.engine.status('session',result['actionId'])['state'],'unknown')

    def test_owner_sessions_reconcile_after_restart(self):
        plan=self.prepare()
        result=self.engine.execute('session',plan['planId'],plan['confirmation'])
        self.engine.close()
        self.engine=ActionEngine([self.site],self.api,os.path.join(self.tmp.name,'audit.db'))
        self.assertEqual(self.engine.recent('new-session')[0]['actionId'],result['actionId'])
        self.assertEqual(self.engine.execute('new-session',plan['planId'],plan['confirmation'])['state'],'accepted')
        self.api.complete=True
        self.assertEqual(self.engine.status('new-session',result['actionId'])['state'],'succeeded')
        self.assertEqual(sum(m=='POST' for _,m,*_ in self.api.calls),1)
    def test_uncertain_missing_receipt_stays_blocked(self):
        p=self.prepare()
        self.api.uncertain=True
        result=self.engine.execute('session',p['planId'],p['confirmation'])
        rows=self.engine.recent('next')
        self.assertEqual(rows[0]['state'],'unknown')
        self.assertEqual(rows[0]['reconciliation'],'native_review_required')
        with self.assertRaises(ActionError):self.prepare()
    def test_create_snapshot_and_verify_presence(self):
        spec={'siteId':'a','type':'qemu','vmid':100,'action':'snapshot-create','options':{'name':'snap_one'}}
        p=self.engine.prepare('session',spec)
        self.assertIn('snap_one',p['confirmation'])
        a=self.engine.execute('session',p['planId'],p['confirmation'])
        self.assertEqual(a['state'],'accepted')
        self.assertEqual(self.api.calls[-1][-1],{'snapname':'snap_one','vmstate':0})
        self.assertEqual(self.api.calls[-1][3],'operator@pve!fleet=secret-b')
        self.api.complete=True
        self.assertEqual(self.engine.status('session',a['actionId'])['state'],'succeeded')
        with self.assertRaises(ActionError):self.engine.prepare('session',spec)
    def test_config_update_reduce_only(self):
        spec={'siteId':'a','type':'qemu','vmid':100,'action':'config-update','options':{'cores':2,'memory':1024}}
        p=self.engine.prepare('session',spec)
        self.assertEqual(p['beforeConfig'],{'cores':4,'memory':2048})
        self.assertEqual(p['afterConfig'],{'cores':2,'memory':1024})
        result=self.engine.execute('session',p['planId'],p['confirmation'])
        self.assertEqual(result['state'],'succeeded')
        writes=[c for c in self.api.calls if c[1]=='PUT']
        self.assertEqual(len(writes),1)
        self.assertEqual(writes[0][-1],{'cores':2,'memory':1024,'digest':'b'*40})
        spec['options']={'cores':8}
        with self.assertRaises(ActionError):self.engine.prepare('session',spec)
    def test_config_receipt_without_postcondition_stays_blocked(self):
        spec={'siteId':'a','type':'qemu','vmid':100,'action':'config-update','options':{'cores':2}}
        p=self.engine.prepare('session',spec)
        self.api.ignore_put=True
        a=self.engine.execute('session',p['planId'],p['confirmation'])
        self.assertEqual(a['state'],'unknown')
        with self.assertRaises(ActionError):self.engine.prepare('session',spec)
        self.assertEqual(sum(m=='PUT' for _,m,*_ in self.api.calls),1)
    def test_configuration_sanitized(self):
        c=self.engine.configuration('session',{'siteId':'a','type':'qemu','vmid':100})
        self.assertEqual(c['cores'],4)
        self.assertNotIn('meta',c)
        self.assertNotIn('digest',c)
    def test_create_blank_qemu(self):
        spec={'siteId':'a','type':'qemu','vmid':200,'action':'create-vm','options':{'node':'demo','storage':'demo-store','name':'new-test','cores':2,'memory':1024,'diskGiB':8}}
        p=self.engine.prepare('session',spec)
        self.assertIn('demo-store',p['confirmation'])
        a=self.engine.execute('session',p['planId'],p['confirmation'])
        self.assertEqual(a['state'],'accepted')
        self.assertEqual(self.api.created,{'vmid':200,'name':'new-test','cores':2,'memory':1024,'sata0':'demo-store:8','start':0,'onboot':0})
        self.api.complete=True
        self.assertEqual(self.engine.status('session',a['actionId'])['state'],'succeeded')
    def test_created_vm_requires_consistent_status_and_pending(self):
        check_creation_evidence(self,{'siteId':'a','type':'qemu','vmid':200,'action':'create-vm',
            'options':{'node':'demo','storage':'demo-store','name':'new-test','cores':2,'memory':1024,'diskGiB':8}})
    def test_create_wrong_archive_time_unknown(self):
        spec={'siteId':'a','type':'qemu','vmid':200,'action':'create-vm','options':{'node':'demo','storage':'demo-store','name':'new-test','cores':2,'memory':1024,'diskGiB':8}}
        p=self.engine.prepare('session',spec)
        a=self.engine.execute('session',p['planId'],p['confirmation'])
        self.api.complete=True;self.api.archive_rtime=rt+999999
        self.assertEqual(self.engine.status('session',a['actionId'])['state'],'unknown')
    def test_create_volume_metadata_mismatch_unknown(self):
        spec={'siteId':'a','type':'qemu','vmid':200,'action':'create-vm','options':{'node':'demo','storage':'demo-store','name':'new-test','cores':2,'memory':1024,'diskGiB':8}}
        p=self.engine.prepare('session',spec)
        a=self.engine.execute('session',p['planId'],p['confirmation'])
        self.api.complete=True;self.api.storage_size=1
        self.assertEqual(self.engine.status('session',a['actionId'])['state'],'unknown')
    def test_inconclusive_exitstatus_keeps_claim_until_definitive_result(self):
        plan=self.prepare()
        result=self.engine.execute('session',plan['planId'],plan['confirmation'])
        self.api.complete=True
        def read(site,method,path,**kwargs):
            self.assertEqual(method,'GET')
            task=self.api(site,method,path,**kwargs)
            return {**task,'exitstatus':exitstatus} if '/tasks/' in path else task
        self.engine.request=read
        follow_up={'siteId':'a','type':'qemu','vmid':100,'action':'shutdown'}
        for exitstatus in ('', '  ', 'unknown', ' OK ', 'WARNINGS: 1'):
            with self.subTest(exitstatus=exitstatus):
                state=self.engine.status('session',result['actionId'])
                self.assertEqual(state['state'],'unknown')
                self.assertEqual(state['reconciliation'],'native_review_required')
                with self.assertRaises(ActionError) as err:
                    self.engine.prepare('session',follow_up)
                self.assertEqual(err.exception.code,'busy')
        exitstatus='fixture worker reported a private failure'
        state=self.engine.status('session',result['actionId'])
        self.assertEqual(state['state'],'failed')
        self.assertNotIn(exitstatus,str(state))
        self.assertEqual(self.engine.prepare('session',follow_up)['action'],'shutdown')
        self.assertEqual(sum(m=='POST' for _,m,*_ in self.api.calls),1)
    def test_task_user_without_token_unknown(self):
        p=self.prepare(); a=self.engine.execute('session',p['planId'],p['confirmation'])
        self.api.complete=True;self.api.task_token=None
        self.assertEqual(self.engine.status('session',a['actionId'])['state'],'unknown')
    def test_create_collision_after_plan(self):
        spec={'siteId':'a','type':'qemu','vmid':200,'action':'create-vm','options':{'node':'demo','storage':'demo-store','name':'new-test','cores':2,'memory':1024,'diskGiB':8}}
        p=self.engine.prepare('session',spec)
        self.api.create_collision=True
        with self.assertRaises(ActionError):self.engine.execute('session',p['planId'],p['confirmation'])
        self.assertFalse(any(c[1]=='POST' for c in self.api.calls))
    def test_native_handoff_is_read_only(self):
        h=self.engine.handoff('session',{'siteId':'a','action':'backup','type':'qemu','vmid':100})
        self.assertEqual(h['mode'],'native')
        self.assertTrue(h['checklist']['ru'])
        self.assertIn('hook',h['checklist']['en'][0])
        self.assertIn('retention',h['checklist']['en'][0])
        self.assertFalse(any(m=='POST' for _,m,*_ in self.api.calls))
    def test_native_handoff_unknown_guest(self):
        with self.assertRaises(ActionError):self.engine.handoff('session',{'siteId':'a','action':'backup','type':'qemu','vmid':101})
    def test_unsupported(self):
        with self.assertRaises(ActionError):self.engine.prepare('session',{'siteId':'a','type':'qemu','vmid':100,'action':'delete'})
if __name__=='__main__':unittest.main()

class CloneFake(Fake):
    def __init__(self):
        super().__init__()
        self.cloned=False
        self.clone_bad=False
    def __call__(self,site,method,path,*,token=None,fields=None):
        if path.endswith('/qemu/100/config?current=1'):
            return {'digest':'b'*40,'meta':'uid='+uid+',rtime='+str(rt),'name':'test','cores':4,'memory':2048,'sata0':'demo-store:vm-100-disk-0,size=8G'}
        if path.endswith('/qemu/100/snapshot'):return [{'name':'current'}]
        if path.endswith('/nodes/demo/storage'):return [{'storage':'demo-store','type':'lvm','active':1,'enabled':1,'shared':0,'content':'images','avail':100*1024**3}]
        if path.endswith('/nodes/demo/storage/demo-store/content'):
            ret=[{'volid':'demo-store:vm-100-disk-0','vmid':100,'size':8*1024**3}]
            if self.cloned:ret.append({'volid':'demo-store:vm-200-disk-0','vmid':200,'size':8*1024**3})
            return ret
        if path.endswith('/cluster/resources'):
            return super().__call__(site,method,path,token=token,fields=fields)+([{'type':'qemu','node':'demo','vmid':200,'uid':'c'*32,'rtime':rt+1,'status':'stopped','template':0}] if self.cloned else [])
        if path.endswith('/qemu/200/status/current'):return {'uid':'c'*32,'status':'stopped','qmpstatus':'stopped','ha':{'managed':False},'uptime':0}
        if path.endswith('/qemu/200/config?current=1'):return {'digest':'d'*40,'meta':'uid='+'c'*32+',rtime='+str(rt+1),'name':'test','cores':4,'memory':2048,'sata0':'demo-store:vm-200-disk-0,size=8G' if not self.clone_bad else 'demo-store:vm-200-disk-0,size=9G'}
        if path.endswith('/qemu/100/clone') and method=='POST':
            self.calls.append((site.id,method,path,token,fields))
            if self.uncertain:raise RuntimeError('private exception')
            self.cloned=True
            self.receipt='qmclone'
            return 'UPID:demo:00000001:00000002:00003039:qmclone:100:operator@pve!fleet:'
        return super().__call__(site,method,path,token=token,fields=fields)

class CloneActionTests(unittest.TestCase):
    tearDown=Tests.tearDown
    def setUp(self):
        Tests.setUp(self)
        self.api=CloneFake()
        self.engine.request=self.api
    def test_current_nic_appearing_before_clone_blocks_dispatch(self):
        plan=self.engine.prepare('session',{'siteId':'a','type':'qemu','vmid':100,'action':'clone-vm',
            'options':{'newid':200,'node':'demo','storage':'demo-store'}})
        self.api.pending=[{'key':'net0','value':'virtio=02:00:00:11:22:33,bridge=vmbr3'}]
        with self.assertRaises(ActionError):self.engine.execute('session',plan['planId'],plan['confirmation'])
        self.assertTrue(all(m=='GET' for _,m,*_ in self.api.calls))
    def test_clone_accept_verify(self):
        spec={'siteId':'a','type':'qemu','vmid':100,'action':'clone-vm','options':{'newid':200,'node':'demo','storage':'demo-store'}}
        p=self.engine.prepare('session',spec)
        self.assertIn('newid=200',p['confirmation'])
        a=self.engine.execute('session',p['planId'],p['confirmation'])
        self.assertEqual(a['state'],'accepted')
        self.assertEqual(self.api.calls[-1][-1],{'newid':200,'target':'demo','storage':'demo-store','full':1})
        self.api.complete=True
        self.assertEqual(self.engine.status('session',a['actionId'])['state'],'succeeded')
    def test_uncertain_clone_blocks_destination(self):
        p=self.engine.prepare('session',{'siteId':'a','type':'qemu','vmid':100,'action':'clone-vm','options':{'newid':200,'node':'demo','storage':'demo-store'}})
        self.api.uncertain=True
        a=self.engine.execute('session',p['planId'],p['confirmation'])
        self.assertEqual(a['state'],'unknown')
        with self.assertRaises(ActionError) as err:self.engine.prepare('session',{'siteId':'a','type':'qemu','vmid':200,'action':'create-vm','options':{'name':'new-test','node':'demo','storage':'demo-store','cores':2,'memory':1024,'diskGiB':8}})
        self.assertEqual(err.exception.code,'busy')

    def test_clone_missing_archive_unknown(self):
        p=self.engine.prepare('session',{'siteId':'a','type':'qemu','vmid':100,'action':'clone-vm','options':{'newid':200,'node':'demo','storage':'demo-store'}})
        a=self.engine.execute('session',p['planId'],p['confirmation'])
        self.api.complete=True;self.api.archive_valid=False
        self.assertEqual(self.engine.status('session',a['actionId'])['state'],'unknown')
    def test_clone_wrong_destination_size_unknown(self):
        spec={'siteId':'a','type':'qemu','vmid':100,'action':'clone-vm','options':{'newid':200,'node':'demo','storage':'demo-store'}}
        p=self.engine.prepare('session',spec)
        a=self.engine.execute('session',p['planId'],p['confirmation'])
        self.api.complete=True; self.api.clone_bad=True
        self.assertEqual(self.engine.status('session',a['actionId'])['state'],'unknown')

class MigrationFake(CloneFake):
    def __init__(self):
        super().__init__()
        self.moved=False
        self.quorum=True
    def __call__(self,site,method,path,*,token=None,fields=None):
        if path.endswith('/cluster/status'):return [{'type':'cluster','quorate':1 if self.quorum else 0,'nodes':2},{'type':'node','name':'demo','online':1},{'type':'node','name':'second','online':1}]
        if path.endswith('/cluster/options'):return {'migration':'type=secure'}
        if path.endswith('/cluster/replication'):return []
        if path.endswith('/cluster/resources'):
            rs=super().__call__(site,method,path,token=token,fields=fields)
            rs[0]['node']='second' if self.moved else 'demo'
            return rs+[{'type':'node','node':'second','status':'online'}]
        if path.endswith('/storage') and '/nodes/' in path:
            return [{'storage':'demo-store','type':'rbd','shared':1,'active':1,'enabled':1,'content':'images'}]
        if path.endswith('/storage/demo-store/content'):
            return [{'volid':'demo-store:vm-100-disk-0','vmid':100,'size':8*1024**3}]
        if path.endswith('/qemu/100/migrate'):
            if method=='GET':return {'running':0,'allowed_nodes':['second'],'not_allowed_nodes':{},'local_disks':[],'local_resources':[],'mapped-resources':[],'mapped-resource-info':{}}
            self.calls.append((site.id,method,path,token,fields))
            self.receipt='qmigrate'; self.moved=True
            return 'UPID:demo:00000001:00000002:00003039:qmigrate:100:operator@pve!fleet:'
        return super().__call__(site,method,path,token=token,fields=fields)

class MigrationActionTests(unittest.TestCase):
    tearDown=Tests.tearDown
    def setUp(self):
        Tests.setUp(self)
        self.api=MigrationFake()
        self.engine.request=self.api
        self.site.management['tokens']['migrate']='operator@pve!fleet=secret-m'
        self.site.management['nodes']=('demo','second')
    def test_move_cold_qemu(self):
        spec={'siteId':'a','type':'qemu','vmid':100,'action':'migration-vm','options':{'target':'second'}}
        p=self.engine.prepare('session',spec)
        self.assertIn('target=second',p['confirmation'])
        a=self.engine.execute('session',p['planId'],p['confirmation'])
        self.assertEqual(a['state'],'accepted')
        self.assertEqual(self.api.calls[-1][-1],{'target':'second','online':0,'with-local-disks':0})
        self.api.complete=True
        self.assertEqual(self.engine.status('session',a['actionId'])['state'],'succeeded')
    def test_move_rechecks_quorum(self):
        spec={'siteId':'a','type':'qemu','vmid':100,'action':'migration-vm','options':{'target':'second'}}
        p=self.engine.prepare('session',spec)
        self.api.quorum=False
        with self.assertRaises(ActionError):self.engine.execute('session',p['planId'],p['confirmation'])
        self.assertFalse(any(c[1]=='POST' for c in self.api.calls))

TEMPLATE='templates-store:vztmpl/debian-12-standard_12.7-1_amd64.tar.zst'
class CTFake(Fake):
    def __init__(self):
        super().__init__()
        self.template_present=True; self.template_size=100*1024**2; self.template_ctime=12000; self.privileged=False
    def __call__(self,site,method,path,*,token=None,fields=None):
        if path.endswith('/nodes/demo/storage'):
            return [{'storage':'demo-store','type':'lvm','shared':0,'active':1,'enabled':1,'content':'rootdir','avail':100*1024**3},{'storage':'templates-store','type':'dir','active':1,'enabled':1,'content':'vztmpl'}]
        if path.endswith('/nodes/demo/storage/templates-store/content'):
            return [{'volid':TEMPLATE,'content':'vztmpl','size':self.template_size,'format':'tzst','ctime':self.template_ctime}] if self.template_present else []
        if path.endswith('/nodes/demo/storage/demo-store/content'):
            return [{'volid':'demo-store:vm-200-disk-0','vmid':200,'size':8*1024**3,'content':'rootdir'}] if self.created else []
        if path.endswith('/cluster/resources'):
            rs=super().__call__(site,method,path,token=token,fields=fields)
            for r in rs:
                if r.get('vmid')==200:r['type']='lxc'
            return rs
        if path.endswith('/lxc/200/status/current'):return {'uid':'c'*32,'status':'stopped','ha':{'managed':False},'uptime':0}
        if path.endswith('/lxc/200/config?current=1'):
            return {'digest':'d'*40,'meta':'uid='+'c'*32+',rtime='+str(self.archive_rtime),'hostname':'ct-test','cores':2,'memory':1024,'rootfs':'demo-store:vm-200-disk-0,size=8G','swap':0,'unprivileged':0 if self.privileged else 1,'onboot':0,'ostype':'debian','arch':'amd64'}
        if path.endswith('/nodes/demo/lxc') and method=='POST':
            self.calls.append((site.id,method,path,token,fields))
            if self.uncertain:raise RuntimeError('private exception')
            self.created=dict(fields);self.receipt='vzcreate'
            return 'UPID:demo:00000001:00000002:00003039:vzcreate:200:operator@pve!fleet:'
        if '/tasks' in path:
            return [{'upid':'UPID:demo:00000001:00000002:00003039:vzcreate:200:operator@pve!fleet:','node':'demo','type':'vzcreate','id':'200','user':'operator@pve','tokenid':'fleet','status':'OK','starttime':12345,'endtime':12346}] if 'source=archive' in path else {'upid':'UPID:demo:00000001:00000002:00003039:vzcreate:200:operator@pve!fleet:','node':'demo','type':'vzcreate','id':'200','user':'operator@pve','tokenid':'fleet','status':'stopped' if self.complete else 'running','exitstatus':'OK' if self.complete else None}
        return super().__call__(site,method,path,token=token,fields=fields)

class CTActionTests(unittest.TestCase):
    tearDown=Tests.tearDown
    def setUp(self):
        Tests.setUp(self)
        self.api=CTFake()
        self.engine.request=self.api
        self.site.management['templates']=(TEMPLATE,)
        self.site.management['storages']=('demo-store','templates-store')
    def spec(self):
        return {'siteId':'a','type':'lxc','vmid':200,'action':'ct-create','options':{'node':'demo','storage':'demo-store','template':TEMPLATE,'hostname':'ct-test','cores':2,'memory':1024,'diskGiB':8}}
    def test_created_ct_requires_consistent_status_and_pending(self):
        check_creation_evidence(self,self.spec())
    def test_create_stopped_unprivileged_ct(self):
        p=self.engine.prepare('session',self.spec())
        self.assertIn(TEMPLATE,p['confirmation'])
        a=self.engine.execute('session',p['planId'],p['confirmation'])
        self.assertEqual(a['state'],'accepted')
        self.assertEqual(self.api.created,{'vmid':200,'hostname':'ct-test','ostemplate':TEMPLATE,'cores':2,'memory':1024,'swap':0,'rootfs':'demo-store:8','storage':'demo-store','unprivileged':1,'start':0,'onboot':0,'ha-managed':0})
        self.api.complete=True
        self.assertEqual(self.engine.status('session',a['actionId'])['state'],'succeeded')
    def test_template_changed_rejects(self):
        p=self.engine.prepare('session',self.spec())
        self.api.template_size+=1
        with self.assertRaises(ActionError):self.engine.execute('session',p['planId'],p['confirmation'])
        self.assertFalse(any(c[1]=='POST' for c in self.api.calls))
    def test_template_ctime_missing_rejects(self):
        self.api.template_ctime=None
        with self.assertRaises(ActionError):self.engine.prepare('session',self.spec())
    def test_unapproved_template_rejects(self):
        spec=self.spec(); spec['options']['template']=TEMPLATE.replace('12.7','12.8')
        with self.assertRaises(ActionError):self.engine.prepare('session',spec)
    def test_template_ctime_changed_rejects(self):
        p=self.engine.prepare('session',self.spec())
        self.api.template_ctime+=1
        with self.assertRaises(ActionError):self.engine.execute('session',p['planId'],p['confirmation'])
    def test_ct_pending_device_after_receipt_is_unknown(self):
        p=self.engine.prepare('session',self.spec())
        a=self.engine.execute('session',p['planId'],p['confirmation'])
        self.api.complete=True
        self.api.pending=[{'key':'net0','pending':'fictional'}]
        self.assertEqual(self.engine.status('session',a['actionId'])['state'],'unknown')
    def test_privileged_result_unknown(self):
        p=self.engine.prepare('session',self.spec())
        a=self.engine.execute('session',p['planId'],p['confirmation'])
        self.api.complete=True;self.api.privileged=True
        self.assertEqual(self.engine.status('session',a['actionId'])['state'],'unknown')

class NetworkFake(Fake):
    def __init__(self):
        super().__init__()
        self.net=None
        self.bridge_active=True
        self.bad_receipt=False
    def __call__(self,site,method,path,*,token=None,fields=None):
        if path.endswith('/nodes/demo/network'):
            return [{'iface':'vmbr7','type':'bridge','active':1 if self.bridge_active else 0,'method':'manual','bridge_ports':'none'}]
        if path.endswith('/qemu/100/config?current=1'):
            data={'digest':'d'*40 if self.net else 'b'*40,'meta':'uid='+uid+',rtime='+str(rt),'cores':4,'memory':2048,'name':'test'}
            if self.net:data['net0']=self.net
            return data
        if path.endswith('/qemu/100/config') and method=='PUT':
            self.calls.append((site.id,method,path,token,fields))
            self.net='virtio=02:00:00:11:22:33,bridge=vmbr7,firewall=1,link_down='+('0' if self.bad_receipt else '1')
            return None
        return super().__call__(site,method,path,token=token,fields=fields)

class NetworkActionTests(unittest.TestCase):
    tearDown=Tests.tearDown
    def setUp(self):
        Tests.setUp(self)
        self.api=NetworkFake()
        self.engine.request=self.api
        self.site.management['tokens']['network']='operator@pve!fleet=secret-net'
        self.site.management['bridges']=('vmbr7',)
    def spec(self):
        return {'siteId':'a','type':'qemu','vmid':100,'action':'network-stage','options':{'bridge':'vmbr7'}}
    def contradict_network_check(self,after_write):
        # The network policy reads config and pending again after the shared check.
        count=0
        def observe(site,method,path,**kwargs):
            nonlocal count
            result=self.api(site,method,path,**kwargs)
            if path.endswith('/pending') and bool(self.api.net)==after_write:
                count+=1
                if count==2:return [{'key':'lock','value':'backup'}]
            return result
        self.engine.request=observe
    def test_current_nic_appearing_before_staging_blocks_dispatch(self):
        plan=self.engine.prepare('session',self.spec())
        self.api.pending=[{'key':'net0','value':'virtio=02:00:00:11:22:33,bridge=vmbr3'}]
        with self.assertRaises(ActionError):self.engine.execute('session',plan['planId'],plan['confirmation'])
        self.assertTrue(all(m=='GET' for _,m,*_ in self.api.calls))
    def test_last_network_preflight_must_block_a_new_lock(self):
        p=self.engine.prepare('session',self.spec())
        self.contradict_network_check(False)
        with self.assertRaises(ActionError):self.engine.execute('session',p['planId'],p['confirmation'])
        self.assertTrue(all(m=='GET' for _,m,*_ in self.api.calls))
    def test_last_network_readback_must_not_confirm_a_locked_guest(self):
        p=self.engine.prepare('session',self.spec())
        self.contradict_network_check(True)
        result=self.engine.execute('session',p['planId'],p['confirmation'])
        self.assertEqual(result['state'],'unknown')
        self.assertIsNone(result['networkStage'])
        self.assertEqual(sum(m=='PUT' for _,m,*_ in self.api.calls),1)
    def test_stage_disconnected_only(self):
        p=self.engine.prepare('session',self.spec())
        self.assertIn('bridge=vmbr7',p['confirmation'])
        self.assertIn('link_down=1',p['confirmation'])
        self.assertTrue(p['afterConfig']['linkDown'])
        a=self.engine.execute('session',p['planId'],p['confirmation'])
        self.assertEqual(a['state'],'succeeded')
        writes=[c for c in self.api.calls if c[1]=='PUT']
        self.assertEqual(len(writes),1)
        self.assertEqual(writes[0][-1],{'digest':'b'*40,'net0':'virtio,bridge=vmbr7,firewall=1,link_down=1'})
        self.assertEqual(writes[0][3],'operator@pve!fleet=secret-net')
    def test_bridge_changed_rejects(self):
        p=self.engine.prepare('session',self.spec())
        self.api.bridge_active=False
        with self.assertRaises(ActionError):self.engine.execute('session',p['planId'],p['confirmation'])
        self.assertFalse(any(c[1]=='PUT' for c in self.api.calls))
    def test_wrong_postcondition_unknown_no_replay(self):
        p=self.engine.prepare('session',self.spec())
        self.api.bad_receipt=True
        a=self.engine.execute('session',p['planId'],p['confirmation'])
        self.assertEqual(a['state'],'unknown')
        self.assertEqual(self.engine.execute('session',p['planId'],p['confirmation'])['state'],'unknown')
        self.assertEqual(sum(m=='PUT' for _,m,*_ in self.api.calls),1)

class CTCloneFake(CTFake):
    def __init__(self):
        super().__init__()
        self.extra_source=None
        self.cloned=False
    def __call__(self,site,method,path,*,token=None,fields=None):
        if path.endswith('/cluster/resources'):
            rs=super().__call__(site,method,path,token=token,fields=fields)
            rs[0]['type']='lxc'
            return rs
        if path.endswith('/lxc/100/status/current'):return {'uid':uid,'status':'stopped','ha':{'managed':False},'uptime':0}
        if path.endswith('/lxc/100/config?current=1'):
            cfg={'digest':'b'*40,'meta':'uid='+uid+',rtime='+str(rt),'hostname':'source','cores':2,'memory':1024,'rootfs':'demo-store:vm-100-disk-0,size=8G','swap':0,'unprivileged':1,'onboot':0,'ostype':'debian','arch':'amd64'}
            if self.extra_source:cfg.update(self.extra_source)
            return cfg
        if path.endswith('/lxc/100/snapshot'):return [{'name':'current'}]
        if path.endswith('/nodes/demo/storage/demo-store/content'):
            ret=[{'volid':'demo-store:vm-100-disk-0','vmid':100,'size':8*1024**3,'content':'rootdir'}]
            if self.created:ret.append({'volid':'demo-store:vm-200-disk-0','vmid':200,'size':8*1024**3,'content':'rootdir'})
            return ret
        if path.endswith('/lxc/100/clone') and method=='POST':
            self.calls.append((site.id,method,path,token,fields))
            if self.uncertain:raise RuntimeError('private exception')
            self.created=dict(fields);self.cloned=True
            return 'UPID:demo:00000001:00000002:00003039:vzclone:100:operator@pve!fleet:'
        if '/tasks' in path:
            task={'upid':'UPID:demo:00000001:00000002:00003039:vzclone:100:operator@pve!fleet:','node':'demo','type':'vzclone','id':'100','user':'operator@pve','tokenid':'fleet'}
            return [{**task,'status':'OK','starttime':12345,'endtime':12346}] if 'source=archive' in path else {**task,'status':'stopped' if self.complete else 'running','exitstatus':'OK' if self.complete else None}
        return super().__call__(site,method,path,token=token,fields=fields)

class CTCloneActionTests(unittest.TestCase):
    tearDown=Tests.tearDown
    def setUp(self):
        Tests.setUp(self)
        self.api=CTCloneFake()
        self.engine.request=self.api
        self.site.management['guests']=({'type':'lxc','vmid':100,'uid':uid,'rtime':rt},)
    def spec(self):
        return {'siteId':'a','type':'lxc','vmid':100,'action':'ct-clone','options':{'newid':200,'node':'demo','storage':'demo-store','hostname':'ct-test'}}
    def test_ct_clone_source_worker_and_destination(self):
        p=self.engine.prepare('session',self.spec())
        self.assertIn('newid=200',p['confirmation'])
        a=self.engine.execute('session',p['planId'],p['confirmation'])
        self.assertEqual(a['state'],'accepted')
        self.assertEqual(self.api.created,{'newid':200,'storage':'demo-store','full':1,'hostname':'ct-test'})
        self.api.complete=True
        self.assertEqual(self.engine.status('session',a['actionId'])['state'],'succeeded')
    def test_ct_clone_extra_mount_rejected(self):
        self.api.extra_source={'mp0':'/host/path,mp=/data'}
        with self.assertRaises(ActionError):self.engine.prepare('session',self.spec())
        self.assertFalse(any(c[1]=='POST' for c in self.api.calls))
    def test_ct_clone_failure_locks_dest(self):
        p=self.engine.prepare('session',self.spec())
        self.api.uncertain=True
        a=self.engine.execute('session',p['planId'],p['confirmation'])
        self.assertEqual(a['state'],'unknown')
        with self.assertRaises(ActionError) as err:self.engine.prepare('session',{'siteId':'a','type':'qemu','vmid':200,'action':'create-vm','options':{'name':'new-test','node':'demo','storage':'demo-store','cores':2,'memory':1024,'diskGiB':8}})
        self.assertEqual(err.exception.code,'busy')

class CrossKindJournalTests(unittest.TestCase):
    def test_unknown_dual_reservation_blocks_other_kind_but_not_other_site(self):
        from orbitfleet.journal import Journal
        with tempfile.TemporaryDirectory() as d:
            journal=Journal(os.path.join(d,'audit.db'))
            try:
                self.assertTrue(journal.claim('one','local-owner-v1','a:lxc:100',{'reservedTargets':['a:lxc:200']}))
                journal.update('one','unknown',{'reservedTargets':['a:lxc:200']})
                self.assertTrue(journal.busy('a:qemu:100'))
                self.assertTrue(journal.busy('a:qemu:200'))
                self.assertFalse(journal.claim('two','local-owner-v1','a:qemu:200',{}))
                self.assertFalse(journal.busy('b:qemu:200'))
                self.assertTrue(journal.claim('three','local-owner-v1','b:qemu:300',{'reservedTargets':['b:qemu:400']}))
                self.assertTrue(journal.busy('b:lxc:400'))
                self.assertFalse(journal.claim('four','local-owner-v1','b:lxc:400',{}))
            finally:journal.close()
