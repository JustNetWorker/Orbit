"""Typed lifecycle operations. Caller must authenticate and authorize session first."""
import hashlib
import re
import secrets
import threading
import time
from .journal import Journal
from .config import TOKEN, CT_TEMPLATE
from .clone_policy import prepare_clone, ClonePolicyError, DRIVE, NAME, _simple
from .migration_policy import cold_qemu_plan, MigrationUnavailable
from .network_policy import stage_disconnected_nic, verify_disconnected_nic, NetworkUnavailable, BRIDGE

class ActionError(Exception):
    def __init__(self,code):
        self.code=code
        super().__init__(code)

POWER=('start','shutdown','reboot')
DIRECT=POWER+('snapshot-create','config-update','create-vm','clone-vm','migration-vm','ct-create','network-stage','ct-clone')
NATIVE=('create','clone','config','snapshot','backup','restore','migration','network','storage','node-health','node-services','node-updates','node-reboot','delete','console')
HANDOFF={
'create':('Create VM/CT: select node, unused VMID and verified image/storage/network; review resources before Create.','Создание ВМ/CT: выберите узел, свободный VMID, проверенный образ, хранилище и сеть; проверьте ресурсы перед созданием.'),
'clone':('Clone: verify source and destination; choose unused VMID, permitted storage and full copy; review before execution.','Клон: проверьте источник и назначение; выберите свободный VMID, разрешённое хранилище и полный клон.'),
'config':('Hardware / Options: compare current and pending settings; review and apply only required changes.','Оборудование / Параметры: сравните текущие и ожидающие настройки; примените только нужные изменения.'),
'snapshot':('Snapshots: verify storage capability; preserve an independent backup before destructive rollback.','Снимки: проверьте поддержку хранилища и отдельную резервную копию перед откатом.'),
'backup':('Backup: select one guest and separate backup storage; review node backup defaults and hook scripts, retention/deletion policy, and available space before running. Verify task result and archive; a completed task does not prove restoreability.','Backup: выберите одну ВМ/CT и отдельное хранилище; перед запуском проверьте настройки резервного копирования узла, скрипты, правила хранения/удаления и свободное место. Проверьте результат задачи и архив; успешная копия ещё не гарантирует возможность восстановления.'),
'restore':('Storage / Backups: validate archive and restore to a new unused VMID; do not overwrite existing guests.','Хранилище / Backup: проверьте архив и восстановите на новый свободный VMID; не перезаписывайте существующие ВМ.'),
'migration':('Migrate: verify same-cluster target, CPU/storage/network compatibility, capacity and task outcome.','Перенос: проверьте узел того же кластера, совместимость CPU, хранилища и сети, ресурсы и результат задачи.'),
'network':('Node / Network: review dependent guests, bridge and management route; require independent recovery access before applying.','Узел / Сеть: проверьте зависимые ВМ, мосты и маршрут управления; до применения обеспечьте отдельный доступ для восстановления.'),
'storage':('Datacenter / Storage: inspect dependencies, free capacity and backend; verify recovery before any removal or format.','Датацентр / Хранилища: проверьте зависимости, место и тип; перед удалением или форматированием обеспечьте восстановление.'),
'node-health':('Node / Summary and Tasks: inspect availability, errors and scope of visible statistics.','Узел / Сводка и Задачи: проверьте доступность, ошибки и полноту показателей.'),
'node-services':('Node / System: inspect services; check dependencies and maintain independent administrative access.','Узел / Система: проверьте службы, зависимости и отдельный административный доступ.'),
'node-updates':('Node / Updates: review package changes, backups, compatibility and maintenance window before installation.','Узел / Обновления: проверьте пакеты, резервные копии, совместимость и окно обслуживания.'),
'node-reboot':('Node / Summary: verify full guest/task inventory and quorum, maintenance window and independent recovery access.','Узел / Сводка: проверьте все ВМ, задачи, кворум, окно обслуживания и отдельный доступ для восстановления.'),
'delete':('Guest / Remove: verify identity, dependencies and restorable backup before deciding whether deletion is necessary.','ВМ / Удалить: убедитесь в идентичности, зависимостях и рабочей резервной копии прежде чем решать об удалении.'),
'console':('Open guest Console in native Proxmox using your own authorized account.','Откройте консоль гостя в штатном Proxmox под своей разрешённой учётной записью.'),
}

NODE=re.compile(r'[A-Za-z0-9][A-Za-z0-9.-]{0,62}\Z')
DIGEST=re.compile(r'[a-fA-F0-9]{40}\Z')
UPID=re.compile(r'UPID:([A-Za-z0-9.-]+):[A-Fa-f0-9]+:[A-Fa-f0-9]+:[A-Fa-f0-9]+:([a-z]+):([0-9]+):([A-Za-z0-9_.@!-]+):\Z')
RES='/api2/json/cluster/resources'

def owner(session):
    if not isinstance(session,str) or not session:raise ActionError('session')
    return hashlib.sha256(session.encode()).hexdigest()

def validate(condition,code='precondition'):
    if not condition:raise ActionError(code)

def _current_status(status,vmid,rtime):
    # Older responses omit optional fields. An explicit conflict is never safe.
    for key,expected in (('vmid',vmid),('rtime',rtime)):
        if key in status:
            validate(type(status[key]) is int and status[key]==expected,'identity')
    validate(not status.get('lock') and not status.get('template'))

def _current_pending(pending,config):
    # /pending includes the current values as well as proposed changes.
    validate(isinstance(pending,list))
    for row in pending:
        validate(isinstance(row,dict) and row.get('pending') is None and not row.get('delete'))
        key,value=row.get('key'),row.get('value')
        if key in ('lock','template'):
            validate(not value)
        elif key=='meta':
            validate(isinstance(value,str) and value==config.get('meta'),'identity')
        elif key in ('cores','memory') and 'value' in row:
            # A native numeric scalar can also be encoded as decimal text.
            expected=config.get(key)
            validate(type(value) in (str,int) and type(expected) in (str,int) and str(value)==str(expected),'unsupported')
        elif isinstance(key,str) and re.fullmatch(r'net[0-9]+',key):
            validate(value==config.get(key))

def public(aid,state,record):
    return {'actionId':aid,'state':state,'siteId':record['siteId'],'vmid':record['vmid'],'type':record['type'],'action':record['action'], 'snapshotName':record.get('options',{}).get('name'), 'destinationVmid':record.get('options',{}).get('newid'),'targetNode':record.get('options',{}).get('target'),'networkStage':record.get('networkWitness'), 'reconciliation':'native_review_required' if state=='unknown' else None}

class ActionEngine:
    def __init__(self,sites,request,db_path,*,clock=time.monotonic):
        self.sites={s.id:s for s in sites}
        self.request=request
        self.journal=Journal(db_path)
        self.clock=clock
        self.plans={}
        self.lock=threading.RLock()
    def close(self):
        self.journal.close()
    def _target(self,siteid,kind,vmid,action='start'):
        site=self.sites.get(siteid)
        validate(site is not None,'site')
        management=site.management or {}
        validate(management.get('exclusive') is True,'not_enrolled')
        token=management.get('tokens',{}).get('network' if action=='network-stage' else 'migrate' if action=='migration-vm' else 'backup' if action=='snapshot-create' else 'allocate' if action in ('config-update','clone-vm','ct-clone') else 'power')
        validate(isinstance(token,str) and bool(TOKEN.fullmatch(token)) and not token.startswith('root@'),'not_enrolled')
        enrolled=[x for x in management.get('guests',()) if x.get('type')==kind and x.get('vmid')==vmid]
        validate(len(enrolled)==1,'not_enrolled')
        e=enrolled[0]
        validate(isinstance(e.get('uid'),str) and bool(re.fullmatch(r'[A-Za-z0-9_-]{8,128}',e['uid'])) and type(e.get('rtime')) is int and e['rtime']>0,'not_enrolled')
        return site,token,e
    def _creation_target(self,siteid,vmid,options,kind='qemu',*,template_required=True):
        site=self.sites.get(siteid); validate(site is not None,'site')
        management=site.management or {}
        validate(management.get('exclusive') is True,'not_enrolled')
        token=management.get('tokens',{}).get('allocate')
        validate(isinstance(token,str) and bool(TOKEN.fullmatch(token)) and not token.startswith('root@'),'not_enrolled')
        validate(vmid in management.get('new_vmids',()) and options['node'] in management.get('nodes',()) and options['storage'] in management.get('storages',()),'not_enrolled')
        validate(not any(x.get('vmid')==vmid for x in management.get('guests',())),'not_enrolled')
        if kind=='lxc' and template_required:validate(options.get('template') in management.get('templates',()),'not_enrolled')
        return site,token,{'type':kind,'vmid':vmid}
    @staticmethod
    def _validate_creation(options):
        validate(set(options)=={'node','storage','name','cores','memory','diskGiB'},'invalid')
        for k in ('node','storage','name'):
            value=options[k]
            validate(isinstance(value,str) and re.fullmatch(r'[A-Za-z][A-Za-z0-9-]{0,62}',value),'invalid')
        for k,low,high in [('cores',1,8),('memory',512,8192),('diskGiB',4,64)]:
            validate(type(options[k]) is int and low<=options[k]<=high,'invalid')
    @staticmethod
    def _validate_ct_creation(opts):
        validate(set(opts)=={'node','storage','template','hostname','cores','memory','diskGiB'},'invalid')
        ActionEngine._validate_creation({**{k:opts[k] for k in ('node','storage','cores','memory','diskGiB')},'name':opts['hostname']})
        template=opts['template']
        validate(isinstance(template,str) and CT_TEMPLATE.fullmatch(template),'invalid')
    def _template_preflight(self,site,token,node,storage,opts):
        template=opts['template']; source=template.split(':',1)[0]
        validate(source in site.management.get('storages',()) and template in site.management.get('templates',()),'not_enrolled')
        hits=[r for r in storage if isinstance(r,dict) and r.get('storage')==source]
        validate(len(hits)==1,'precondition')
        st=hits[0]; content=st.get('content')
        validate(st.get('type')=='dir' and st.get('active') in (True,1) and st.get('enabled') in (True,1) and isinstance(content,str) and 'vztmpl' in content.split(','),'unsupported')
        rows=self._call(site,token,'GET',f'/api2/json/nodes/{node}/storage/{source}/content')
        validate(isinstance(rows,list),'invalid')
        entries=[r for r in rows if isinstance(r,dict) and r.get('volid')==template]
        validate(len(entries)==1,'precondition')
        entry=entries[0]; size=entry.get('size'); ctime=entry.get('ctime')
        fmt={'zst':'tzst','xz':'txz','gz':'tgz'}[template.rsplit('.',1)[1]]
        validate(entry.get('content')=='vztmpl' and entry.get('format')==fmt and type(size) is int and 0<size<=opts['diskGiB']*1024**3//2 and type(ctime) is int and ctime>0,'precondition')
        # Native content inventory has no cryptographic content hash. Require the
        # operator's enrolled verified traditional archive and exclusive scope.
        return {'size':size,'format':fmt,'volid':template,'ctime':ctime}
    def _create_preflight(self,site,token,e,options):
        rows=self._call(site,token,'GET',RES)
        validate(isinstance(rows,list),'invalid')
        validate(not any(isinstance(r,dict) and r.get('vmid')==e['vmid'] for r in rows),'precondition')
        nodes=[r for r in rows if isinstance(r,dict) and r.get('type')=='node' and r.get('node')==options['node']]
        validate(len(nodes)==1 and nodes[0].get('status')=='online','precondition')
        node=nodes[0]; capacity=node.get('maxmem'); used=node.get('mem')
        validate(type(capacity) is int and type(used) is int and 0<=used<capacity and capacity-used>=(options['memory']+2048)*1024**2,'precondition')
        maxcpu=node.get('maxcpu')
        validate(type(maxcpu) is int and maxcpu>=options['cores'],'precondition')
        storage=self._call(site,token,'GET',f"/api2/json/nodes/{options['node']}/storage")
        validate(isinstance(storage,list),'invalid')
        entries=[r for r in storage if isinstance(r,dict) and r.get('storage')==options['storage']]
        validate(len(entries)==1,'precondition')
        st=entries[0]; avail=st.get('avail'); content=st.get('content')
        validate(st.get('type')=='lvm' and st.get('shared') in (False,0) and st.get('active') in (True,1) and st.get('enabled') in (True,1) and isinstance(content,str) and ('rootdir' if e['type']=='lxc' else 'images') in content.split(',') and type(avail) is int and avail>=(2*options['diskGiB']+1)*1024**3,'precondition')
        template=self._template_preflight(site,token,options['node'],storage,options) if e['type']=='lxc' else None
        vmid=self._call(site,token,'GET',f"/api2/json/cluster/nextid?vmid={e['vmid']}")
        validate(type(vmid) is int and vmid==e['vmid'],'precondition')
        return {'node':options['node'],'state':'absent',**({'template':template} if template else {})}
    @staticmethod
    def _task_owner(task,principal):
        user=task.get('user'); tokenid=task.get('tokenid')
        expected_user,expected_token=principal.split('!',1)
        if user==principal:return tokenid in (None,expected_token)
        return user==expected_user and tokenid==expected_token
    def _archive_window(self,site,token,e,f,upid,match):
        start=int(upid.split(':')[4],16)
        rows=self._call(site,token,'GET',f"/api2/json/nodes/{f['node']}/tasks?source=archive&vmid={e['vmid']}&limit=50")
        validate(isinstance(rows,list) and len(rows)<=50,'invalid')
        hits=[r for r in rows if isinstance(r,dict) and r.get('upid')==upid]
        validate(len(hits)==1,'uncertain')
        r=hits[0]; end=r.get('endtime')
        validate(r.get('node')==f['node'] and r.get('type')==match[2] and str(r.get('id'))==str(e['vmid']) and self._task_owner(r,match[4]) and r.get('status')=='OK' and type(r.get('starttime')) is int and r['starttime']==start and type(end) is int and end>=start,'uncertain')
        return (max(0,start-5)*1000,(end+1)*1000)
    @staticmethod
    def _new_identity(rows,uid,rt,window):
        validate(isinstance(uid,str) and re.fullmatch(r'[A-Za-z0-9_-]{8,128}',uid) and type(rt) is int and window[0]<=rt<=window[1],'identity')
        validate(sum(1 for r in rows if isinstance(r,dict) and r.get('type') in ('qemu','lxc') and r.get('uid')==uid)==1,'identity')
    def _created(self,site,token,e,opts,window):
        rows=self._call(site,token,'GET',RES)
        validate(isinstance(rows,list),'invalid')
        hits=[r for r in rows if isinstance(r,dict) and r.get('vmid')==e['vmid']]
        validate(len(hits)==1,'identity')
        r=hits[0]; node=opts['node']
        validate(r.get('type')=='qemu' and r.get('node')==node and r.get('status')=='stopped' and r.get('template')==0 and not r.get('lock') and not r.get('hastate'),'uncertain')
        uid=r.get('uid'); rt=r.get('rtime')
        self._new_identity(rows,uid,rt,window)
        path=f"/api2/json/nodes/{node}/qemu/{e['vmid']}"
        status=self._call(site,token,'GET',path+'/status/current')
        config=self._call(site,token,'GET',path+'/config?current=1')
        validate(isinstance(status,dict) and isinstance(config,dict),'invalid')
        validate(status.get('status')=='stopped' and status.get('qmpstatus')=='stopped' and status.get('uid')==uid,'identity')
        ha=status.get('ha')
        validate(isinstance(ha,dict) and ha.get('managed') in (False,0) and not isinstance(ha.get('managed'),str),'uncertain')
        pending=self._call(site,token,'GET',path+'/pending')
        _current_status(status,e['vmid'],rt)
        _current_pending(pending,config)
        meta=config.get('meta')
        validate(isinstance(meta,str),'identity')
        pairs=[tuple(p.split('=',1)) for p in meta.split(',') if '=' in p]
        validate([v for k,v in pairs if k=='uid']==[uid] and [v for k,v in pairs if k=='rtime']==[str(rt)],'identity')
        validate(all(config.get(k)==opts[k] for k in ('name','cores','memory')) and config.get('onboot',0)==0 and not config.get('lock'),'uncertain')
        validate(all(k=='sata0' or _simple(k,v,{'sata0'}) for k,v in config.items()),'uncertain')
        disk=config.get('sata0')
        validate(isinstance(disk,str),'uncertain')
        parts=disk.split(',')
        validate(parts[0].startswith(opts['storage']+':') and re.fullmatch(rf'(?:{e["vmid"]}/)?vm-{e["vmid"]}-disk-\d+(?:\.(?:raw|qcow2|vmdk))?',parts[0].split(':',1)[1]) and parts[1:]==[f"size={opts['diskGiB']}G"],'uncertain')
        sizes,drives=self._volumes(site,token,node,e['vmid'],config)
        validate(drives=={'sata0':{'size':opts['diskGiB']*1024**3,'store':opts['storage']}},'uncertain')
        return {'uid':uid,'rtime':rt}
    def _created_ct(self,site,token,e,opts,window,expected_os=None):
        rows=self._call(site,token,'GET',RES)
        validate(isinstance(rows,list),'invalid')
        hits=[r for r in rows if isinstance(r,dict) and r.get('vmid')==e['vmid']]
        validate(len(hits)==1,'identity')
        r=hits[0]; node=opts['node']
        validate(r.get('type')=='lxc' and r.get('node')==node and r.get('status')=='stopped' and r.get('template')==0 and not r.get('lock') and not r.get('hastate'),'uncertain')
        uid,rt=r.get('uid'),r.get('rtime')
        self._new_identity(rows,uid,rt,window)
        base=f"/api2/json/nodes/{node}/lxc/{e['vmid']}"
        status=self._call(site,token,'GET',base+'/status/current')
        config=self._call(site,token,'GET',base+'/config?current=1')
        validate(isinstance(status,dict) and isinstance(config,dict),'invalid')
        ha=status.get('ha')
        validate(status.get('status')=='stopped' and status.get('uid')==uid and isinstance(ha,dict) and ha.get('managed') in (0,False),'identity')
        pending=self._call(site,token,'GET',base+'/pending')
        _current_status(status,e['vmid'],rt)
        _current_pending(pending,config)
        meta=config.get('meta')
        validate(isinstance(meta,str) and len(meta)<=256,'identity')
        pairs=[tuple(p.split('=',1)) for p in meta.split(',') if '=' in p]
        validate(len(pairs)==len(meta.split(',')) and len({k for k,_ in pairs})==len(pairs) and all(k in ('uid','rtime','ctime','creation-lxc') and re.fullmatch(r'[A-Za-z0-9_.-]{1,128}',v) for k,v in pairs),'identity')
        validate([v for k,v in pairs if k=='uid']==[uid] and [v for k,v in pairs if k=='rtime']==[str(rt)],'identity')
        expected_os=expected_os or opts['template'].split(':vztmpl/',1)[1].split('-',1)[0]
        allowed={'digest','meta','hostname','cores','memory','rootfs','swap','unprivileged','onboot','ostype','arch'}
        validate(set(config)<=allowed and isinstance(config.get('digest'),str) and DIGEST.fullmatch(config['digest']),'uncertain')
        validate(all(config.get(k)==opts[k] for k in ('hostname','cores','memory')) and config.get('unprivileged')==1 and config.get('onboot',0)==0 and config.get('swap')==0 and config.get('ostype')==expected_os and config.get('arch')=='amd64','uncertain')
        root=config.get('rootfs')
        validate(isinstance(root,str) and re.fullmatch(rf"{re.escape(opts['storage'])}:vm-{e['vmid']}-disk-[0-9]{{1,4}},size={opts['diskGiB']}G",root),'uncertain')
        volid=root.split(',',1)[0]
        storage=self._call(site,token,'GET',f"/api2/json/nodes/{node}/storage/{opts['storage']}/content")
        validate(isinstance(storage,list),'invalid')
        owned=[x for x in storage if isinstance(x,dict) and x.get('volid')==volid]
        validate(len(owned)==1 and owned[0].get('vmid')==e['vmid'] and owned[0].get('content')=='rootdir' and owned[0].get('size')==opts['diskGiB']*1024**3,'uncertain')
        return {'uid':uid,'rtime':rt}
    @staticmethod
    def _validate_clone(options,vmid):
        validate(set(options)=={'newid','node','storage'} and type(options['newid']) is int and 100<=options['newid']<=999999999 and vmid!=options['newid'],'invalid')
        validate(all(isinstance(options[k],str) and NAME.fullmatch(options[k]) for k in ('node','storage')),'invalid')
    def _volumes(self,site,token,node,vmid,config):
        sizes={}; drives={}
        for drive,value in config.items():
            if not isinstance(drive,str) or not DRIVE.fullmatch(drive):continue
            validate(isinstance(value,str),'unsupported')
            raw=value.split(',',1)[0]; store,sep,vol=raw.partition(':')
            validate(sep and store in site.management.get('storages',()) and NAME.fullmatch(store),'unsupported')
            validate(re.fullmatch(rf'(?:{vmid}/)?vm-{vmid}-disk-[0-9]{{1,4}}(?:\.(?:raw|qcow2))?',vol),'unsupported')
            rows=self._call(site,token,'GET',f'/api2/json/nodes/{node}/storage/{store}/content')
            validate(isinstance(rows,list),'invalid')
            hits=[r for r in rows if isinstance(r,dict) and r.get('volid')==raw]
            validate(len(hits)==1 and hits[0].get('vmid')==vmid and type(hits[0].get('size')) is int and hits[0]['size']>0,'unsupported')
            sizes[raw]=hits[0]['size']; drives[drive]={'size':hits[0]['size'],'store':store}
        return sizes,drives
    @staticmethod
    def _validate_ct_clone(options,vmid):
        validate(set(options)=={'newid','node','storage','hostname'},'invalid')
        ActionEngine._validate_clone({k:options[k] for k in ('newid','node','storage')},vmid)
        validate(isinstance(options['hostname'],str) and re.fullmatch(r'[A-Za-z][A-Za-z0-9-]{0,62}',options['hostname']),'invalid')
    def _ct_clone_preflight(self,site,token,e,f,opts):
        self._creation_target(site.id,opts['newid'],opts,'lxc',template_required=False)
        node=f['node']; target=opts['storage']
        validate(node==opts['node'] and node in site.management.get('nodes',()),'unsupported')
        base=f"/api2/json/nodes/{node}/lxc/{e['vmid']}"
        cfg=self._call(site,token,'GET',base+'/config?current=1')
        validate(isinstance(cfg,dict) and cfg.get('digest')==f['digest'],'changed')
        allowed={'digest','meta','hostname','cores','memory','rootfs','swap','unprivileged','onboot','ostype','arch'}
        validate(set(cfg)<=allowed and cfg.get('unprivileged')==1 and cfg.get('onboot',0)==0 and cfg.get('swap')==0 and cfg.get('ostype') in ('debian','ubuntu') and cfg.get('arch')=='amd64','unsupported')
        core=cfg.get('cores'); memory=cfg.get('memory')
        validate(type(core) is int and 1<=core<=8 and type(memory) is int and 512<=memory<=8192,'unsupported')
        validate(isinstance(cfg.get('hostname'),str) and re.fullmatch(r'[A-Za-z][A-Za-z0-9-]{0,62}',cfg['hostname']),'unsupported')
        root=cfg.get('rootfs')
        match=re.fullmatch(rf'([A-Za-z0-9][A-Za-z0-9_.-]{{0,62}}):vm-{e["vmid"]}-disk-[0-9]{{1,4}},size=([1-9][0-9]{{0,2}})G',root) if isinstance(root,str) else None
        validate(match is not None,'unsupported')
        source=match[1]; gib=int(match[2]); size=gib*1024**3
        validate(source in site.management.get('storages',()) and 4<=gib<=64,'unsupported')
        snapshots=self._call(site,token,'GET',base+'/snapshot')
        validate(isinstance(snapshots,list) and len(snapshots)==1 and isinstance(snapshots[0],dict) and snapshots[0].get('name')=='current','unsupported')
        inventory=self._call(site,token,'GET',f'/api2/json/nodes/{node}/storage')
        validate(isinstance(inventory,list),'invalid')
        for store in {source,target}:
            hits=[r for r in inventory if isinstance(r,dict) and r.get('storage')==store]
            validate(len(hits)==1,'unsupported')
            st=hits[0]; content=st.get('content')
            validate(st.get('type')=='lvm' and st.get('shared') in (0,False) and st.get('active') in (1,True) and st.get('enabled') in (1,True) and isinstance(content,str) and 'rootdir' in content.split(','),'unsupported')
            if store==target:validate(type(st.get('avail')) is int and st['avail']>=size+max(1024**3,(size+9)//10),'precondition')
        rows=self._call(site,token,'GET',f'/api2/json/nodes/{node}/storage/{source}/content')
        validate(isinstance(rows,list),'invalid')
        owned=[x for x in rows if isinstance(x,dict) and x.get('volid')==root.split(',',1)[0]]
        validate(len(owned)==1 and owned[0].get('vmid')==e['vmid'] and owned[0].get('content')=='rootdir' and owned[0].get('size')==size,'unsupported')
        nextid=self._call(site,token,'GET',f"/api2/json/cluster/nextid?vmid={opts['newid']}")
        validate(type(nextid) is int and nextid==opts['newid'],'precondition')
        return {'fields':{'newid':opts['newid'],'storage':target,'full':1,'hostname':opts['hostname']},
                'destination':{'type':'lxc','vmid':opts['newid'],'node':node,'status':'stopped','storage':target,'unprivileged':True},
                'virtualBytes':size,'cores':core,'memory':memory,'diskGiB':gib,'ostype':cfg['ostype'],'sourceStore':source,'sourceVolume':root.split(',',1)[0]}
    def _ct_cloned(self,site,token,e,record,window):
        source=self._fresh(site,token,e,'ct-clone')
        validate(all(source[k]==record['fresh'][k] for k in ('node','digest','state','uid','rtime')),'uncertain')
        opts=record['options']; plan=record['clone']
        rows=self._call(site,token,'GET',f"/api2/json/nodes/{source['node']}/storage/{plan['sourceStore']}/content")
        validate(isinstance(rows,list),'invalid')
        hits=[r for r in rows if isinstance(r,dict) and r.get('volid')==plan['sourceVolume']]
        validate(len(hits)==1 and hits[0].get('vmid')==e['vmid'] and hits[0].get('content')=='rootdir' and hits[0].get('size')==plan['virtualBytes'],'uncertain')
        dest={'type':'lxc','vmid':opts['newid']}
        values={**opts,'cores':plan['cores'],'memory':plan['memory'],'diskGiB':plan['diskGiB']}
        created=self._created_ct(site,token,dest,values,window,expected_os=plan['ostype'])
        validate(created['uid']!=source['uid'] and created['rtime']!=source['rtime'],'identity')
        return created
    def _clone_preflight(self,site,token,e,f,options):
        dest=options['newid']; node=options['node']; store=options['storage']
        self._creation_target(site.id,dest,options)
        validate(f['node']==node and node in site.management.get('nodes',()),'unsupported')
        base=f"/api2/json/nodes/{node}/qemu/{e['vmid']}"
        cfg=self._call(site,token,'GET',base+'/config?current=1')
        validate(isinstance(cfg,dict) and cfg.get('digest')==f['digest'],'changed')
        snaps=self._call(site,token,'GET',base+'/snapshot')
        validate(isinstance(snaps,list) and len(snaps)==1 and isinstance(snaps[0],dict) and snaps[0].get('name')=='current','unsupported')
        storage=self._call(site,token,'GET',f'/api2/json/nodes/{node}/storage')
        validate(isinstance(storage,list),'invalid')
        hits=[r for r in storage if isinstance(r,dict) and r.get('storage')==store]
        validate(len(hits)==1 and hits[0].get('shared') in (False,0),'unsupported')
        sizes,drives=self._volumes(site,token,node,e['vmid'],cfg)
        nextid=self._call(site,token,'GET',f'/api2/json/cluster/nextid?vmid={dest}')
        try:
            plan=prepare_clone(source_config=cfg,source_state=f['state'],source_vmid=e['vmid'],new_vmid=dest,
              reserved_vmids=site.management.get('new_vmids',()),nextid=nextid,source_node=f['node'],target_node=node,
              storage_id=store,allowed_storages=site.management.get('storages',()),storage_status=hits[0],volume_sizes=sizes)
        except ClonePolicyError:raise ActionError('unsupported') from None
        return {'fields':plan['fields'],'destination':plan['destination'],'virtualBytes':plan['virtualBytes'],'drives':{k:v['size'] for k,v in drives.items()},'values':{k:v for k,v in cfg.items() if k in ('cores','memory','sockets')}}
    def _cloned(self,site,token,e,record,window):
        opts=record['options']; node=opts['node']; dest=opts['newid']; plan=record['clone']
        source=self._fresh(site,token,e,'clone-vm')
        validate(all(source[k]==record['fresh'][k] for k in ('node','digest','state','uid','rtime')),'uncertain')
        rows=self._call(site,token,'GET',RES)
        validate(isinstance(rows,list),'invalid')
        hits=[r for r in rows if isinstance(r,dict) and r.get('vmid')==dest]
        validate(len(hits)==1 and hits[0].get('type')=='qemu','uncertain')
        d=hits[0]
        uid=d.get('uid'); rt=d.get('rtime')
        self._new_identity(rows,uid,rt,window)
        validate(uid!=source['uid'] and rt!=source['rtime'],'identity')
        ed={'type':'qemu','vmid':dest,'uid':uid,'rtime':rt}
        f=self._fresh(site,token,ed,'clone-vm')
        validate(f['node']==node,'uncertain')
        cfg=self._call(site,token,'GET',f'/api2/json/nodes/{node}/qemu/{dest}/config?current=1')
        validate(isinstance(cfg,dict) and cfg.get('digest')==f['digest'],'uncertain')
        sizes,drives=self._volumes(site,token,node,dest,cfg)
        validate({k:v['size'] for k,v in drives.items()}==plan['drives'] and all(v['store']==opts['storage'] for v in drives.values()),'uncertain')
        validate(all(cfg.get(k)==v for k,v in plan['values'].items()),'uncertain')
        # Strict plain-guest configuration allowlist, without fabricating a
        # hypothetical second clone preflight or a capacity witness.
        for key,value in cfg.items():
            if key not in drives:
                validate(_simple(key,value,set(drives)),'uncertain')
                continue
            match=re.fullmatch(r'[^,]+,size=([1-9][0-9]{0,8})([KMG])?',value)
            validate(match is not None,'uncertain')
            size=int(match[1])*{'K':1024,'M':1024**2,'G':1024**3,None:1}[match[2]]
            validate(size==drives[key]['size'],'uncertain')
        return {'uid':uid,'rtime':rt}
    def _migration_preflight(self,site,token,e,f,options):
        source=f['node']; target=options['target']; management=site.management
        validate(source!=target and source in management.get('nodes',()) and target in management.get('nodes',()),'not_enrolled')
        status=self._call(site,token,'GET','/api2/json/cluster/status')
        validate(isinstance(status,list),'invalid')
        clusters=[r for r in status if isinstance(r,dict) and r.get('type')=='cluster']
        validate(len(clusters)==1 and clusters[0].get('quorate') in (True,1) and type(clusters[0].get('nodes')) is int and clusters[0]['nodes']>=2,'unsupported')
        for node in (source,target):
            hits=[r for r in status if isinstance(r,dict) and r.get('type')=='node' and r.get('name')==node]
            validate(len(hits)==1 and hits[0].get('online') in (True,1),'unsupported')
        rows=self._call(site,token,'GET',RES)
        base=f"/api2/json/nodes/{source}/qemu/{e['vmid']}"
        cfg=self._call(site,token,'GET',base+'/config?current=1')
        validate(isinstance(cfg,dict) and cfg.get('digest')==f['digest'],'changed')
        native=self._call(site,token,'GET',base+'/migrate')
        source_storage=self._call(site,token,'GET',f'/api2/json/nodes/{source}/storage')
        target_storage=self._call(site,token,'GET',f'/api2/json/nodes/{target}/storage')
        snapshots=self._call(site,token,'GET',base+'/snapshot')
        replication=self._call(site,token,'GET','/api2/json/cluster/replication')
        cluster_options=self._call(site,token,'GET','/api2/json/cluster/options')
        try:
            fields=cold_qemu_plan(kind='qemu',vmid=e['vmid'],uid=e['uid'],rtime=e['rtime'],source=source,target=target,
                allowed_nodes=management.get('nodes',()),allowed_storages=management.get('storages',()),config=cfg,resources=rows,
                preflight=native,source_storage=source_storage,target_storage=target_storage,snapshots=snapshots,replication=replication,
                cluster_options=cluster_options)
        except MigrationUnavailable:raise ActionError('unsupported') from None
        before,drives=self._volumes(site,token,source,e['vmid'],cfg)
        elsewhere,_=self._volumes(site,token,target,e['vmid'],cfg)
        validate(before==elsewhere and bool(before),'unsupported')
        return {'fields':fields,'volumes':before,'values':f['values']}
    def _migrated(self,site,token,e,record):
        after=self._fresh(site,token,e,'migration-vm')
        target=record['options']['target']; before=record['fresh']
        validate(after['node']==target and after['uid']==before['uid'] and after['rtime']==before['rtime'] and after['digest']==before['digest'] and after['values']==record['migration']['values'],'uncertain')
        cfg=self._call(site,token,'GET',f"/api2/json/nodes/{target}/qemu/{e['vmid']}/config?current=1")
        validate(isinstance(cfg,dict) and cfg.get('digest')==after['digest'],'uncertain')
        volumes,_=self._volumes(site,token,target,e['vmid'],cfg)
        validate(volumes==record['migration']['volumes'],'uncertain')
    def _network_preflight(self,site,token,e,f,options):
        node=f['node']; bridge=options['bridge']; management=site.management
        validate(node in management.get('nodes',()) and bridge in management.get('bridges',()),'not_enrolled')
        base=f"/api2/json/nodes/{node}/qemu/{e['vmid']}"
        cfg=self._call(site,token,'GET',base+'/config?current=1')
        validate(isinstance(cfg,dict) and cfg.get('digest')==f['digest'],'changed')
        pending=self._call(site,token,'GET',base+'/pending')
        _current_pending(pending,cfg)
        rows=self._call(site,token,'GET',f'/api2/json/nodes/{node}/network')
        try:
            return stage_disconnected_nic(kind=e['type'],vmid=e['vmid'],state=f['state'],config=cfg,
                pending=pending,bridge=bridge,allowed_bridges=management.get('bridges',()),network_rows=rows)
        except NetworkUnavailable:raise ActionError('unsupported') from None
    def _network_staged(self,site,token,e,r):
        after=self._fresh(site,token,e,'network-stage')
        before=r['fresh']
        validate(all(after[k]==before[k] for k in ('node','state','uid','rtime')),'uncertain')
        base=f"/api2/json/nodes/{after['node']}/qemu/{e['vmid']}"
        cfg=self._call(site,token,'GET',base+'/config?current=1')
        validate(isinstance(cfg,dict) and cfg.get('digest')==after['digest'],'uncertain')
        pending=self._call(site,token,'GET',base+'/pending')
        _current_pending(pending,cfg)
        try:
            # No broad guest config fanout. Native MAC generator plus disconnected
            # link keeps scope narrow; we make no global MAC uniqueness claim.
            witness=verify_disconnected_nic(plan=r['network'],after=cfg,state=after['state'],pending=pending,known_macs=[])
        except NetworkUnavailable:raise ActionError('uncertain') from None
        return {k:v for k,v in witness.items() if k!='mac'}
    def _call(self,site,token,method,path,fields=None):
        try:return self.request(site,method,path,token=token,fields=fields)
        except Exception as exc:
            code=getattr(exc,'code',None)
            raise ActionError(code if code in ('auth','forbidden','tls','unreachable','timeout','invalid','too_large') else 'unreachable') from None
    def _fresh(self,site,token,e,action=None):
        rows=self._call(site,token,'GET',RES)
        validate(isinstance(rows,list))
        hits=[r for r in rows if isinstance(r,dict) and r.get('vmid')==e['vmid'] and r.get('type') in ('qemu','lxc')]
        validate(len(hits)==1,'identity')
        r=hits[0]
        validate(r['type']==e['type'] and r.get('uid')==e['uid'] and r.get('rtime')==e['rtime'],'identity')
        node=r.get('node')
        validate(isinstance(node,str) and NODE.fullmatch(node),'identity')
        validate(r.get('template')==0 and not r.get('lock') and not r.get('hastate'),'precondition')
        base=f"/api2/json/nodes/{node}/{e['type']}/{e['vmid']}"
        status=self._call(site,token,'GET',base+'/status/current')
        config=self._call(site,token,'GET',base+'/config?current=1')
        pending=self._call(site,token,'GET',base+'/pending')
        validate(isinstance(status,dict) and isinstance(config,dict))
        meta=config.get('meta')
        validate(isinstance(meta,str),'identity')
        pairs=[tuple(pair.split('=',1)) for pair in meta.split(',') if '=' in pair]
        validate([v for k,v in pairs if k=='uid']==[e['uid']] and [v for k,v in pairs if k=='rtime']==[str(e['rtime'])] and status.get('uid')==e['uid'],'identity')
        _current_status(status,e['vmid'],e['rtime'])
        validate(not config.get('lock') and not config.get('template'))
        ha=status.get('ha')
        validate(isinstance(ha,dict) and ha.get('managed') in (False,0) and not isinstance(ha.get('managed'),str))
        state=status.get('status')
        validate(state in ('running','stopped') and state==r.get('status'))
        if e['type']=='qemu':
            validate(status.get('qmpstatus')==state)
        _current_pending(pending,config)
        digest=config.get('digest')
        validate(isinstance(digest,str) and DIGEST.fullmatch(digest))
        uptime=status.get('uptime')
        validate(type(uptime) is int and uptime>=0)
        if action:validate(state==('stopped' if action in ('start','snapshot-create','config-update','clone-vm','migration-vm','network-stage','ct-clone') else 'running'))
        result={'node':node,'digest':digest,'state':state,'uptime':uptime,'uid':e['uid'],'rtime':e['rtime']}
        result['values']={k:config[k] for k in ('cores','memory') if type(config.get(k)) is int and config[k]>0}
        return result
    def _snapshots(self,site,token,e,f):
        base=f"/api2/json/nodes/{f['node']}/{e['type']}/{e['vmid']}"
        feature=self._call(site,token,'GET',base+'/feature?feature=snapshot')
        validate(isinstance(feature,dict) and feature.get('hasFeature') in (True,1),'unsupported')
        rows=self._call(site,token,'GET',base+'/snapshot')
        validate(isinstance(rows,list) and all(isinstance(row,dict) and isinstance(row.get('name'),str) for row in rows),'invalid')
        return [row['name'] for row in rows]
    def capabilities(self,snapshot):
        guests=[]
        for snapshot_site in snapshot.get('sites',[]):
            siteid=snapshot_site.get('id')
            if snapshot_site.get('state')!='fresh':continue
            for g in snapshot_site.get('guests',[]):
                kind=g.get('type'); vmid=g.get('vmid')
                status=g.get('status'); options=[]
                try:
                    self._target(siteid,kind,vmid)
                    options=['start'] if status=='stopped' else ['shutdown','reboot'] if status=='running' else []
                except ActionError:pass
                if status=='stopped':
                    try:
                        self._target(siteid,kind,vmid,'snapshot-create')
                        options.append('snapshot-create')
                    except ActionError:pass
                if status=='stopped':
                    try:
                        self._target(siteid,kind,vmid,'config-update')
                        options.append('config-update')
                    except ActionError:pass
                if status=='stopped' and kind=='qemu':
                    try:
                        s,_,_=self._target(siteid,kind,vmid,'clone-vm')
                        if s.management.get('new_vmids') and s.management.get('storages') and s.management.get('nodes'):options.append('clone-vm')
                    except ActionError:pass
                if status=='stopped' and kind=='qemu':
                    try:
                        s,_,_=self._target(siteid,kind,vmid,'migration-vm')
                        if len(s.management.get('nodes',()))>=2 and s.management.get('storages'):options.append('migration-vm')
                    except ActionError:pass
                if status=='stopped' and kind=='lxc':
                    try:
                        s,_,_=self._target(siteid,kind,vmid,'ct-clone')
                        if s.management.get('new_vmids') and s.management.get('storages') and s.management.get('nodes'):options.append('ct-clone')
                    except ActionError:pass
                network_bridges=[]
                if status=='stopped' and kind=='qemu':
                    try:
                        s,_,_=self._target(siteid,kind,vmid,'network-stage')
                        if g.get('node') in s.management.get('nodes',()):
                            network_bridges=[b for b in s.management.get('bridges',()) if isinstance(b,str) and BRIDGE.fullmatch(b)]
                            if network_bridges:options.append('network-stage')
                    except ActionError:pass
                if not options:continue
                guests.append({'siteId':siteid,'type':kind,'vmid':vmid,'actions':options,**({'networkBridges':network_bridges} if network_bridges else {})})
        creatable=[]; ct_creatable=[]
        for sr in snapshot.get('sites',[]):
            site=self.sites.get(sr.get('id'))
            if site is None or sr.get('state')!='fresh':continue
            m=site.management or {}
            if m.get('exclusive') is not True or not m.get('tokens',{}).get('allocate'):continue
            visible_nodes={r.get('node') for r in sr.get('nodes',[]) if r.get('status')=='online'}
            used={r.get('vmid') for r in sr.get('guests',[])}
            nodes=[n for n in m.get('nodes',()) if n in visible_nodes]
            stores=list(m.get('storages',()))
            vmids=[v for v in m.get('new_vmids',()) if v not in used and not any(g.get('vmid')==v for g in m.get('guests',()))]
            if nodes and stores and vmids:
                creatable.append({'siteId':site.id,'nodes':nodes,'storages':stores,'vmids':vmids})
                templates=[v for v in m.get('templates',()) if isinstance(v,str) and CT_TEMPLATE.fullmatch(v) and v.split(':',1)[0] in stores]
                targets=[v for v in stores if v not in {x.split(':',1)[0] for x in templates}]
                if templates and targets:ct_creatable.append({'siteId':site.id,'nodes':nodes,'storages':targets,'vmids':vmids,'templates':templates})
        return {'power':list(POWER),'guests':guests,'creatable':creatable,'ctCreatable':ct_creatable,'native':[{'action':a,'reason':'native_required'} for a in NATIVE]}
    def _read_guest_target(self,site,kind,vmid):
        rows=self._call(site,None,'GET',RES)
        validate(isinstance(rows,list),'invalid')
        # Both guest types share a site-wide ID namespace. Check the same
        # strict integer domain as the collector before selecting: malformed
        # IDs cannot be silently ignored (strings) or coerced (floats).
        hits=[]
        for r in rows:
            if not isinstance(r,dict) or r.get('type') not in ('qemu','lxc'):continue
            candidate=r.get('vmid')
            validate(type(candidate) is int and 100<=candidate<=999999999,'identity')
            if candidate==vmid:hits.append(r)
        validate(len(hits)==1 and hits[0]['type']==kind,'identity')
        node=hits[0].get('node')
        validate(isinstance(node,str) and NODE.fullmatch(node),'identity')
        return hits[0]
    def configuration(self,session,spec):
        owner(session)
        validate(isinstance(spec,dict) and set(spec)=={'siteId','type','vmid'},'invalid')
        siteid,kind,vmid=(spec[k] for k in ('siteId','type','vmid'))
        validate(isinstance(siteid,str) and kind in ('qemu','lxc') and type(vmid) is int and 100<=vmid<=999999999,'invalid')
        site=self.sites.get(siteid); validate(site is not None,'site')
        guest=self._read_guest_target(site,kind,vmid)
        node=guest['node']
        config=self._call(site,None,'GET',f'/api2/json/nodes/{node}/{kind}/{vmid}/config?current=1')
        validate(isinstance(config,dict),'invalid')
        out={'siteId':siteid,'type':kind,'vmid':vmid,'node':node}
        name=config.get('name' if kind=='qemu' else 'hostname')
        if isinstance(name,str):out['name']=''.join(c for c in name if c.isprintable())[:100]
        for k in ('cores','memory'):
            value=config.get(k)
            # PVE 9.2.2 returns a plain QEMU memory scalar as JSON text
            # (e.g. "1024"). Normalize only for this read-only view. The
            # independently enforced management preflight is unchanged.
            if kind=='qemu' and k=='memory' and type(value) is str and re.fullmatch(r'[1-9][0-9]{0,15}',value):
                mib=int(value)
                value=mib if mib<=2**53-1 else None
            if type(value) is int and value>0:out[k]=value
        uid,rt=guest.get('uid'),guest.get('rtime')
        meta=config.get('meta')
        pairs=[tuple(p.split('=',1)) for p in meta.split(',') if '=' in p] if isinstance(meta,str) else []
        present=(isinstance(uid,str) and bool(re.fullmatch(r'[A-Za-z0-9_-]{8,128}',uid))
                 and type(rt) is int and rt>0 and [v for k,v in pairs if k=='uid']==[uid]
                 and [v for k,v in pairs if k=='rtime']==[str(rt)])
        # Never disclose UID/time or claim management eligibility. Configuration
        # itself does not query /status/current or a write-scoped token.
        out['identityEvidence']='not_verified' if present else 'incomplete'
        return out
    @staticmethod
    def _check_config_options(options,fresh):
        validate(set(fresh['values'])=={'cores','memory'},'unsupported')
        validate(all(value<=fresh['values'][k] for k,value in options.items()),'unsupported')
        validate(any(value<fresh['values'][k] for k,value in options.items()),'precondition')
    def handoff(self,session,request_spec):
        owner(session)
        validate(isinstance(request_spec,dict) and {'siteId','action'}<=set(request_spec) and set(request_spec)<={'siteId','action','type','vmid'},'invalid')
        siteid=request_spec['siteId']; action=request_spec['action']
        validate(isinstance(siteid,str) and isinstance(action,str) and action in HANDOFF,'unsupported')
        site=self.sites.get(siteid)
        validate(site is not None,'site')
        target={}
        guest_actions=('clone','config','snapshot','backup','migration','delete','console')
        if action in guest_actions:
            kind=request_spec.get('type'); vmid=request_spec.get('vmid')
            validate(kind in ('qemu','lxc') and type(vmid) is int and 100<=vmid<=999999999,'invalid')
            node=self._read_guest_target(site,kind,vmid)['node']
            target={'type':kind,'vmid':vmid,'node':node}
        else:
            validate(set(request_spec)=={'siteId','action'},'invalid')
        en,ru=HANDOFF[action]
        return {'mode':'native','siteId':siteid,'action':action,**target,'reason':'native_required',
                'checklist':{'en':[en,'Nothing has been changed by Fleet.'],
                             'ru':[ru,'Fleet ничего не изменил.']}}
    @staticmethod
    def _key(siteid,kind,vmid):
        return f'{siteid}:{kind}:{vmid}'
    def prepare(self,session,request_spec):
        own=owner(session)
        validate(isinstance(request_spec,dict) and {'siteId','type','vmid','action'}<=set(request_spec) and set(request_spec)<={'siteId','type','vmid','action','options'},'invalid')
        siteid,kind,vmid,action=(request_spec[x] for x in ('siteId','type','vmid','action'))
        validate(isinstance(siteid,str) and kind in ('qemu','lxc') and type(vmid) is int and 100<=vmid<=999999999 and action in DIRECT,'unsupported')
        options=request_spec.get('options',{})
        validate(isinstance(options,dict),'invalid')
        if action=='ct-clone':
            validate(kind=='lxc','unsupported')
            self._validate_ct_clone(options,vmid)
        elif action=='network-stage':
            validate(kind=='qemu' and set(options)=={'bridge'} and isinstance(options['bridge'],str) and BRIDGE.fullmatch(options['bridge']),'invalid')
        elif action=='migration-vm':
            validate(kind=='qemu' and set(options)=={'target'} and isinstance(options['target'],str) and NAME.fullmatch(options['target']),'invalid')
        elif action=='clone-vm':
            validate(kind=='qemu','unsupported')
            self._validate_clone(options,vmid)
        elif action=='ct-create':
            validate(kind=='lxc','unsupported')
            self._validate_ct_creation(options)
        elif action=='create-vm':
            validate(kind=='qemu','unsupported')
            self._validate_creation(options)
        elif action=='snapshot-create':
            name=options.get('name')
            validate(set(options)=={'name'} and isinstance(name,str) and re.fullmatch(r'[a-z][a-z0-9_-]{1,31}',name) and name not in ('current','pending','vzdump'),'invalid')
        elif action=='config-update':
            validate(bool(options) and set(options)<={'cores','memory'},'invalid')
            limits={'cores':(1,128),'memory':(512,1048576)}
            validate(all(type(value) is int and limits[k][0]<=value<=limits[k][1] for k,value in options.items()),'invalid')
        else:validate(not options,'invalid')
        with self.lock:
            now=self.clock()
            self.plans={k:v for k,v in self.plans.items() if v['expires']>now}
            validate(len(self.plans)<128,'busy')
            site,token,e=self._creation_target(siteid,vmid,options,kind) if action in ('create-vm','ct-create') else self._target(siteid,kind,vmid,action)
            validate(not self.journal.busy(self._key(siteid,kind,vmid)),'busy')
            fresh=self._create_preflight(site,token,e,options) if action in ('create-vm','ct-create') else self._fresh(site,token,e,action)
            clone=None; migration=None; network=None
            if action=='network-stage':network=self._network_preflight(site,token,e,fresh,options)
            if action=='migration-vm':migration=self._migration_preflight(site,token,e,fresh,options)
            if action in ('clone-vm','ct-clone'):
                validate(not self.journal.busy(self._key(siteid,kind,options['newid'])),'busy')
                clone=self._ct_clone_preflight(site,token,e,fresh,options) if action=='ct-clone' else self._clone_preflight(site,token,e,fresh,options)
            confirmation=f'{action.upper()} {siteid} {kind}/{vmid}'
            if action in ('create-vm','clone-vm','migration-vm','ct-create','network-stage','ct-clone'):confirmation+=' '+' '.join(f'{k}={options[k]}' for k in sorted(options))
            elif action=='snapshot-create':
                validate(name not in self._snapshots(site,token,e,fresh),'precondition')
                confirmation+=' '+name
            elif action=='config-update':
                self._check_config_options(options,fresh)
                confirmation+=' '+' '.join(f'{k}={options[k]}' for k in sorted(options))
            if action=='network-stage':confirmation+=' link_down=1 firewall=1'
            aid=secrets.token_urlsafe(24)
            record={'siteId':siteid,'type':kind,'vmid':vmid,'action':action,'fresh':fresh,'endpoint':site.endpoint,'connect_ip':site.connect_ip,'options':dict(options)}
            if network:record['network']=network
            if migration:record['migration']=migration
            if clone:
                record['clone']=clone
                record['reservedTargets']=[self._key(siteid,kind,options['newid'])]
            self.plans[aid]={'owner':own,'expires':self.clock()+60,'confirmation':confirmation,'record':record}
            return {'planId':aid,'confirmation':confirmation,'siteId':siteid,'type':kind,'vmid':vmid,'action':action,'node':fresh['node'],'before':fresh['state'],'after':'stopped' if action in ('shutdown','snapshot-create','config-update','create-vm','clone-vm','migration-vm','ct-create','network-stage','ct-clone') else 'running','expiresIn':60, **({'beforeConfig':dict(fresh['values']),'afterConfig':{**fresh['values'],**options}} if action=='config-update' else {'afterConfig':dict(options),'storage':options['storage'],'diskGiB':options['diskGiB']} if action in ('create-vm','ct-create') else {'afterConfig':{**options,**({k:clone[k] for k in ('cores','memory','diskGiB','ostype')} if action=='ct-clone' else {})},'destination':clone['destination'],'virtualBytes':clone['virtualBytes']} if action in ('clone-vm','ct-clone') else {'afterConfig':dict(options),'target':options['target']} if action=='migration-vm' else {'afterConfig':{'slot':'net0','bridge':options['bridge'],'model':'virtio','linkDown':True,'firewall':True},'bridge':options['bridge']} if action=='network-stage' else {})}
    def execute(self,session,planId,confirmation):
        own=owner(session)
        validate(isinstance(planId,str) and len(planId)<=64,'invalid')
        with self.lock:
            plan=self.plans.get(planId)
            existing=self.journal.get(planId,'local-owner-v1')
            if existing:return public(planId,*existing)
            validate(plan is not None and plan['owner']==own and self.clock()<plan['expires'],'expired')
            validate(isinstance(confirmation,str) and secrets.compare_digest(confirmation.encode(),plan['confirmation'].encode()),'confirm')
            del self.plans[planId]
            r=plan['record']; s,t,e=self._creation_target(r['siteId'],r['vmid'],r['options'],r['type']) if r['action'] in ('create-vm','ct-create') else self._target(r['siteId'],r['type'],r['vmid'],r['action'])
            validate(s.endpoint==r['endpoint'] and s.connect_ip==r['connect_ip'],'identity')
            f=self._create_preflight(s,t,e,r['options']) if r['action'] in ('create-vm','ct-create') else self._fresh(s,t,e,r['action'])
            fields=('node','state','template') if r['action']=='ct-create' else ('node','state') if r['action']=='create-vm' else ('node','digest','state','uid','rtime')
            validate(all(f[k]==r['fresh'][k] for k in fields),'changed')
            if r['action']=='snapshot-create':validate(r['options']['name'] not in self._snapshots(s,t,e,f),'changed')
            if r['action']=='config-update':
                self._check_config_options(r['options'],f)
                validate(f['values']==plan['record']['fresh']['values'],'changed')
            if r['action'] in ('clone-vm','ct-clone'):
                validate(not self.journal.busy(self._key(s.id,e['type'],r['options']['newid'])),'busy')
                check=self._ct_clone_preflight(s,t,e,f,r['options']) if r['action']=='ct-clone' else self._clone_preflight(s,t,e,f,r['options'])
                validate(check==r['clone'],'changed')
            if r['action']=='migration-vm':
                check=self._migration_preflight(s,t,e,f,r['options'])
                validate(check==r['migration'],'changed')
            if r['action']=='network-stage':
                check=self._network_preflight(s,t,e,f,r['options'])
                validate(check==r['network'],'changed')
            validate(self.clock()<plan['expires'],'expired')
            r['fresh']=f
            validate(self.journal.claim(planId,'local-owner-v1',self._key(s.id,e['type'],e['vmid']),r),'busy')
            path=f"/api2/json/nodes/{f['node']}/{e['type']}/{e['vmid']}/status/{r['action']}"
            args={'timeout':60,'forceStop':0} if r['action']=='shutdown' else {'timeout':60} if r['action']=='reboot' else {}
            if r['action']=='snapshot-create':
                path=path.removesuffix('/status/snapshot-create')+'/snapshot'
                args={'snapname':r['options']['name']}
                if e['type']=='qemu':args['vmstate']=0
            if r['action']=='create-vm':
                o=r['options']
                path=f"/api2/json/nodes/{o['node']}/qemu"
                args={'vmid':r['vmid'],'name':o['name'],'cores':o['cores'],'memory':o['memory'],'sata0':f"{o['storage']}:{o['diskGiB']}",'start':0,'onboot':0}
            if r['action']=='ct-create':
                o=r['options']
                path=f"/api2/json/nodes/{o['node']}/lxc"
                args={'vmid':r['vmid'],'hostname':o['hostname'],'ostemplate':o['template'],'cores':o['cores'],'memory':o['memory'],'swap':0,'rootfs':f"{o['storage']}:{o['diskGiB']}",'storage':o['storage'],'unprivileged':1,'start':0,'onboot':0,'ha-managed':0}
            if r['action']=='migration-vm':
                path=f"/api2/json/nodes/{f['node']}/qemu/{e['vmid']}/migrate"
                args=dict(r['migration']['fields'])
            if r['action'] in ('clone-vm','ct-clone'):
                path=f"/api2/json/nodes/{f['node']}/{e['type']}/{e['vmid']}/clone"
                args=dict(r['clone']['fields'])
            try:
                if r['action']=='network-stage':
                    result=self._call(s,t,'PUT',path.removesuffix('/status/network-stage')+'/config',dict(r['network']['fields']))
                    validate(result is None,'invalid')
                    r['networkWitness']=self._network_staged(s,t,e,r)
                    self.journal.update(planId,'succeeded',r)
                    return public(planId,'succeeded',r)
                if r['action']=='config-update':
                    result=self._call(s,t,'PUT',path.removesuffix('/status/config-update')+'/config',{'digest':f['digest'],**r['options']})
                    validate(result is None,'invalid')
                    after=self._fresh(s,t,e,'config-update')
                    expected={**f['values'],**r['options']}
                    validate(after['node']==f['node'] and after['values']==expected,'uncertain')
                    self.journal.update(planId,'succeeded',r)
                    return public(planId,'succeeded',r)
                upid=self._call(s,t,'POST',path,args)
                match=UPID.fullmatch(upid) if isinstance(upid,str) and len(upid)<=512 else None
                expected=('qm' if e['type']=='qemu' else 'vz')+('snapshot' if r['action']=='snapshot-create' else 'create' if r['action'] in ('create-vm','ct-create') else 'clone' if r['action'] in ('clone-vm','ct-clone') else 'igrate' if r['action']=='migration-vm' else r['action'])
                ident=t.split('=',1)[0]
                validate(match and match.groups()==(f['node'],expected,str(e['vmid']),ident),'invalid')
                r['upid']=upid
                self.journal.update(planId,'accepted',r)
                return public(planId,'accepted',r)
            except ActionError:
                self.journal.update(planId,'unknown',r)
                return public(planId,'unknown',r)
    def recent(self,session):
        owner(session)
        with self.lock:
            return [public(aid,state,r) for aid,state,r in self.journal.recent('local-owner-v1')]
    def status(self,session,actionId):
        own=owner(session)
        validate(isinstance(actionId,str) and len(actionId)<=64,'invalid')
        with self.lock:
            item=self.journal.get(actionId,'local-owner-v1')
            validate(item is not None,'unknown')
            state,r=item
            if state not in ('accepted','running','unknown') or not r.get('upid'):return public(actionId,state,r)
            try:
                s,t,e=self._creation_target(r['siteId'],r['vmid'],r['options'],r['type']) if r['action'] in ('create-vm','ct-create') else self._target(r['siteId'],r['type'],r['vmid'],r['action'])
                validate(s.endpoint==r['endpoint'] and s.connect_ip==r['connect_ip'],'identity')
                f=r['fresh']; upid=r['upid']
                match=UPID.fullmatch(upid)
                validate(match is not None and match[4]==t.split('=',1)[0],'identity')
                if r['action'] not in ('create-vm','ct-create'):validate(e['uid']==f['uid'] and e['rtime']==f['rtime'],'identity')
                task=self._call(s,t,'GET',f"/api2/json/nodes/{f['node']}/tasks/{upid}/status")
                validate(isinstance(task,dict) and task.get('upid')==upid and task.get('node')==f['node'] and task.get('type')==match[2] and str(task.get('id'))==str(e['vmid']) and self._task_owner(task,match[4]),'invalid')
                if task.get('status')=='running':state='running'
                elif task.get('status')=='stopped' and task.get('exitstatus')=='OK':
                    if r['action']=='migration-vm':
                        self._migrated(s,t,e,r)
                        self.journal.update(actionId,'succeeded',r)
                        return public(actionId,'succeeded',r)
                    if r['action'] in ('clone-vm','ct-clone'):
                        window=self._archive_window(s,t,e,f,upid,match)
                        r['created']=self._ct_cloned(s,t,e,r,window) if r['action']=='ct-clone' else self._cloned(s,t,e,r,window)
                        self.journal.update(actionId,'succeeded',r)
                        return public(actionId,'succeeded',r)
                    if r['action']=='ct-create':
                        window=self._archive_window(s,t,e,f,upid,match)
                        r['created']=self._created_ct(s,t,e,r['options'],window)
                        self.journal.update(actionId,'succeeded',r)
                        return public(actionId,'succeeded',r)
                    if r['action']=='create-vm':
                        window=self._archive_window(s,t,e,f,upid,match)
                        r['created']=self._created(s,t,e,r['options'],window)
                        self.journal.update(actionId,'succeeded',r)
                        return public(actionId,'succeeded',r)
                    fresh=self._fresh(s,t,e)
                    desired='stopped' if r['action'] in ('shutdown','snapshot-create','config-update','create-vm','clone-vm','migration-vm','ct-create','network-stage','ct-clone') else 'running'
                    if r['action']=='snapshot-create':validate(r['options']['name'] in self._snapshots(s,t,e,fresh),'uncertain')
                    validate(fresh['node']==f['node'] and fresh['state']==desired,'uncertain')
                    # Native reboot needs task completion AND uptime reset evidence.
                    validate(r['action']!='reboot' or fresh['uptime']<f['uptime'],'uncertain')
                    state='succeeded'
                elif task.get('status')=='stopped' and isinstance(task.get('exitstatus'),str):
                    # Only exact OK takes the success/readback path. Blank,
                    # indeterminate, or warning-only results cannot release
                    # the claim as a confirmed failure either.
                    result=task['exitstatus'].strip().casefold()
                    state='unknown' if result in ('','unknown','ok') or result.startswith('warnings:') else 'failed'
                else:state='unknown'
            except ActionError:state='unknown'
            self.journal.update(actionId,state,r)
            return public(actionId,state,r)
