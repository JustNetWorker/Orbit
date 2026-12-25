"""One explicitly selected read-only PVE node inventory, never raw config."""
import math
import re
from .transport import RequestError

_NODE = re.compile(r'[A-Za-z0-9][A-Za-z0-9_.-]{0,62}\Z')
_NAME = re.compile(r'[A-Za-z0-9][A-Za-z0-9_.@+-]{0,127}\Z')
_VERSION = re.compile(r'[A-Za-z0-9][A-Za-z0-9.+:~_-]{0,127}\Z')
_PATHS = {'health':'status','network':'network','storage':'storage','services':'services','updates':'apt/update'}
_ERRORS = frozenset(('auth','forbidden','tls','unreachable','timeout','invalid','too_large'))

def _name(value, pattern=_NAME):
    return value if isinstance(value,str) and pattern.fullmatch(value) else None

def _enum(value, allowed):
    return value if isinstance(value,str) and value in allowed else None

def _number(value, minimum=0, maximum=2**53-1, integer=True):
    return value if type(value) in (int,float) and (not integer or type(value) is int) and minimum<=value<=maximum and math.isfinite(value) else None

def _bool(value):
    return bool(value) if type(value) in (int,bool) and value in (0,1) else None

def _usage(value):
    if not isinstance(value,dict): value={}
    used,total=_number(value.get('used')),_number(value.get('total'),1)
    if used is not None and total is not None and used>total: used=None
    return {'used':used,'total':total}

def _names(value):
    if not isinstance(value,str) or len(value)>4096: return []
    parts=value.split()
    return parts if len(parts)<=128 and all(_name(x,_NODE) for x in parts) else []

def _health(data):
    if not isinstance(data,dict): raise RequestError('invalid')
    load=data.get('loadavg')
    if not isinstance(load,list) or len(load)!=3: load=None
    else:
        vals=[]
        for x in load:
            if isinstance(x,str) and re.fullmatch(r'[0-9]{1,6}(?:\.[0-9]{1,6})?',x): x=float(x)
            vals.append(_number(x,0,1000000,False))
        load=vals
    return [{'cpuFraction':_number(data.get('cpu'),0,1,False),
             'uptime':_number(data.get('uptime')),'loadAverage':load,
             'memory':_usage(data.get('memory')),'swap':_usage(data.get('swap')),
             'rootfs':_usage(data.get('rootfs'))}]

def _network(row):
    iface=_name(row.get('iface'),_NODE)
    if not iface: return None
    return {'iface':iface,'type':_enum(row.get('type'),('bridge','bond','eth','vlan','alias','OVSBridge','OVSBond','OVSPort','OVSIntPort','unknown')),
            'active':_bool(row.get('active')),'autostart':_bool(row.get('autostart')),
            'method':_enum(row.get('method'),('manual','static','dhcp','loopback')),
            'bridgePorts':_names(row.get('bridge_ports')),'bondSlaves':_names(row.get('bond_slaves'))}

def _storage(row):
    ident=_name(row.get('storage'))
    if not ident: return None
    content=row.get('content')
    allowed=('images','rootdir','iso','vztmpl','backup','snippets','import')
    flags=[x for x in content.split(',') if x in allowed] if isinstance(content,str) and len(content)<=128 else []
    total,used,avail=(_number(row.get(k)) for k in ('total','used','avail'))
    if total is not None:
        if used is not None and used>total: used=None
        if avail is not None and avail>total: avail=None
    return {'storage':ident,'type':_enum(row.get('type'),('dir','lvm','lvmthin','zfspool','nfs','cifs','pbs','rbd','cephfs','iscsi','iscsidirect','zfs','btrfs')),
            'active':_bool(row.get('active')),'enabled':_bool(row.get('enabled')),'shared':_bool(row.get('shared')),
            'content':flags,'total':total,'used':used,'available':avail}

def _services(row):
    service=_name(row.get('service'))
    if not service: return None
    return {'service':service,
            'state':_enum(row.get('state'),('dead','condition','start-pre','start','start-post','running','exited','reload','reload-signal','reload-notify','mounting','stop','stop-watchdog','stop-sigterm','stop-sigkill','stop-post','final-watchdog','final-sigterm','final-sigkill','failed','dead-before-auto-restart','failed-before-auto-restart','dead-resources-pinned','auto-restart','auto-restart-queued','cleaning','success','unknown')),
            'activeState':_enum(row.get('active-state'),('active','inactive','failed','activating','deactivating','maintenance','reloading','refreshing','unknown')),
            'unitState':_enum(row.get('unit-state'),('enabled','enabled-runtime','linked','linked-runtime','alias','masked','masked-runtime','static','disabled','indirect','generated','transient','bad','not-found','unknown'))}

def _updates(row):
    package=_name(row.get('Package'))
    if not package: return None
    return {'package':package,'installed':_name(row.get('OldVersion'),_VERSION),'available':_name(row.get('Version'),_VERSION)}

def inspect(sites, request, snapshot, spec):
    """Raise a finite RequestError or return an inventory; one GET only."""
    if not isinstance(spec,dict) or set(spec)!= {'siteId','node','kind'}: raise RequestError('invalid')
    site_id,node,kind=(spec[k] for k in ('siteId','node','kind'))
    if not all(isinstance(v,str) for v in (site_id,node,kind)) or kind not in _PATHS or not _NODE.fullmatch(node):
        raise RequestError('invalid')
    targets=[site for site in sites if site.id==site_id]
    if len(targets)!=1: raise RequestError('invalid')
    visible=[s for s in snapshot.get('sites',[]) if s.get('id')==site_id and s.get('state')=='fresh']
    if len(visible)!=1: raise RequestError('unreachable')
    rows=[n for n in visible[0].get('nodes',[]) if n.get('node')==node and n.get('status')=='online']
    if len(rows)!=1: raise RequestError('unreachable')
    try:
        data=request(targets[0],'GET',f'/api2/json/nodes/{node}/{_PATHS[kind]}')
    except RequestError as e:
        if e.code in _ERRORS: raise RequestError(e.code) from None
        raise RequestError('invalid') from None
    except Exception: raise RequestError('invalid') from None
    if kind=='health': public_rows=_health(data)
    else:
        if not isinstance(data,list) or len(data)>10000: raise RequestError('invalid')
        normalize={'network':_network,'storage':_storage,'services':_services,'updates':_updates}[kind]
        public_rows=[]
        for row in data:
            if not isinstance(row,dict): raise RequestError('invalid')
            cleaned=normalize(row)
            if cleaned is not None: public_rows.append(cleaned)
    return {'siteId':site_id,'node':node,'kind':kind,'rows':public_rows}


def node_maintenance_plan(sites, request, snapshot, spec):
    """Native maintenance checklist, with one selected-node status GET.

    A fresh Fleet snapshot remains ACL-filtered. No result authorizes a
    reboot, and an empty set is never interpreted as an empty node.
    """
    if not isinstance(spec,dict) or set(spec)!={'siteId','node'}:
        raise RequestError('invalid')
    site_id,node=spec['siteId'],spec['node']
    health=inspect(sites,request,snapshot,{'siteId':site_id,'node':node,'kind':'health'})['rows'][0]
    visible=[s for s in snapshot['sites'] if s.get('id')==site_id and s.get('state')=='fresh'][0]
    guests=visible.get('guests',[])
    if not isinstance(guests,list) or len(guests)>10000: raise RequestError('invalid')
    counts={'active':0,'unknown':0,'stopped':0}
    blockers=[]
    ids=set()
    for guest in guests:
        if not isinstance(guest,dict): raise RequestError('invalid')
        if guest.get('node')!=node: continue
        kind,vmid,status=guest.get('type'),guest.get('vmid'),guest.get('status')
        if kind not in ('qemu','lxc') or _number(vmid,100,999999999) is None or (kind,vmid) in ids:
            raise RequestError('invalid')
        ids.add((kind,vmid))
        state='active' if status in ('running','paused','suspended') else 'stopped' if status=='stopped' else 'unknown'
        counts[state]+=1
        if state!='stopped':
            blockers.append({'type':kind,'vmid':vmid,'status':status if state=='active' else 'unknown'})
    checklist=[]
    if counts['active']: checklist.append('visible_active_guests')
    if counts['unknown']: checklist.append('visible_unknown_guests')
    checklist.extend(('incomplete_visibility','verify_no_running_tasks','verify_cluster_quorum_and_ha',
                      'verify_independent_recovery_and_backup','hold_maintenance_window','confirm_reboot_in_native'))
    return {'mode':'native','siteId':site_id,'node':node,
            'reason':'native_required','dispatchAllowed':False,'completeVisibility':False,
            'blockedByVisibleActiveGuests':bool(counts['active']),'visibleObservedAt':visible.get('observedAt'),
            'visibleGuestCounts':counts,'visibleBlockers':blockers,
            'health':health,'checklist':checklist}
