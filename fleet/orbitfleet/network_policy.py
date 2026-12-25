"""Pure policy for staging one *disconnected* QEMU NIC; no network I/O.

Caller independently validates immutable enrolled guest/site/node identity,
stopped/not-HA/no-lock status, exclusive operator access and fresh native config
and pending/network reads before prepare and execute. PVE authorizes the exact
native guest config PUT via VM.Config.Network + SDN.Use on the selected bridge,
with VM.Audit for verification; use separate privilege-separated network token.

The bridge inventory is configured network evidence, not proof of physical
or dynamic isolation. Link-down is the additional constraint; Fleet cannot
enable traffic, change host networking, attach any physical hardware, assign IP
or MAC, or modify firewall rules. A native generated MAC is checked against
visible known MACs only; this cannot establish global uniqueness.
"""
import hashlib
import json
import re
from .clone_policy import DRIVE, _simple

BRIDGE = re.compile(r'vmbr(?:0|[1-9][0-9]{0,3})\Z')
MAC = re.compile(r'(?:[0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}\Z')
DIGEST = re.compile(r'[A-Fa-f0-9]{40}\Z')

class NetworkUnavailable(ValueError):
    def __init__(self):
        self.code='unsupported'
        super().__init__('Native networking review required')

def _require(ok):
    if not ok:
        raise NetworkUnavailable()

def _no_pending(pending):
    _require(isinstance(pending,list) and len(pending)<=128)
    _require(all(isinstance(row,dict) and row.get('pending') is None and not row.get('delete')
                 for row in pending))

def _bridge_row(rows,bridge):
    _require(isinstance(rows,list) and len(rows)<=10000 and all(isinstance(row,dict) for row in rows))
    hits=[row for row in rows if row.get('iface')==bridge]
    _require(len(hits)==1)
    row=hits[0]
    _require(row.get('type')=='bridge' and type(row.get('active')) in (int,bool)
             and row['active']==1 and row.get('method')=='manual'
             and row.get('method6') in (None,'manual'))
    _require(isinstance(row.get('bridge_ports'),str) and row['bridge_ports'].strip() in ('','none'))
    _require(row.get('bridge_vlan_aware') in (None,0,False))
    for key in ('address','address6','cidr','cidr6','gateway','gateway6','netmask','netmask6',
                'options','options6','bridge_vids','bridge_access','bridge-vids','bridge-access',
                'bridge-pvid','bridge_pvid','bridge_vlan_aware','bridge-vlan-aware'):
        _require(row.get(key) in (None,'',[],False,0))
    # Unsupported options can be custom hooks or SDN-specific configuration.
    allowed={'iface','type','active','method','method6','bridge_ports','bridge_stp','bridge_fd',
             'autostart','exists','families','priority','comments','comments6','bridge_vlan_aware',
             'address','address6','cidr','cidr6','gateway','gateway6','netmask','netmask6','options','options6',
             'bridge_vids','bridge_access','bridge-vids','bridge-access','bridge-pvid','bridge_pvid','bridge-vlan-aware'}
    _require(set(row)<=allowed)

def _config_fingerprint(config,vmid,*,after=False):
    """Only allow plain pre-existing guests; return a digest, never raw config."""
    _require(isinstance(config,dict) and len(config)<=128)
    digest=config.get('digest')
    _require(isinstance(digest,str) and DIGEST.fullmatch(digest))
    drives={k for k in config if isinstance(k,str) and DRIVE.fullmatch(k)}
    pattern=re.compile(rf'[A-Za-z0-9][A-Za-z0-9_.-]{{0,62}}:(?:{vmid}/)?vm-{vmid}-disk-[0-9]{{1,4}}(?:\.(?:raw|qcow2))?,size=[1-9][0-9]{{0,8}}[KMGT]?\Z')
    for key,value in config.items():
        if key=='net0' and after:
            continue
        if key in drives:
            _require(isinstance(value,str) and pattern.fullmatch(value))
        else:
            _require(_simple(key,value,drives))
    data={k:v for k,v in config.items() if k not in ('digest','net0')}
    return hashlib.sha256(json.dumps(data,sort_keys=True,separators=(',',':'),ensure_ascii=True).encode()).hexdigest()

def stage_disconnected_nic(*,kind,vmid,state,config,pending,bridge,allowed_bridges,network_rows):
    """Exact native config PUT fields and private non-secret verification evidence."""
    _require(kind=='qemu' and type(vmid) is int and 100<=vmid<=999999999 and state=='stopped')
    _require(isinstance(bridge,str) and BRIDGE.fullmatch(bridge)
             and isinstance(allowed_bridges,(list,tuple,set,frozenset)) and bridge in allowed_bridges)
    _no_pending(pending)
    fingerprint=_config_fingerprint(config,vmid)
    _bridge_row(network_rows,bridge)
    return {'fields':{'digest':config['digest'],'net0':f'virtio,bridge={bridge},firewall=1,link_down=1'},
            'vmid':vmid,'bridge':bridge,'fingerprint':fingerprint}

def verify_disconnected_nic(*,plan,after,state,pending,known_macs):
    """Return sanitized witness only if native persisted exactly the disconnected NIC.

    The caller must additionally verify the original immutable guest identity,
    node and fresh stopped/HA/lock status. known_macs contains trusted *visible*
    other guest NIC identifiers; do not obtain broader privileges just to read
    all configs. Any collision in this set rejects the success claim.
    """
    _require(isinstance(plan,dict) and state=='stopped')
    _no_pending(pending)
    _require(_config_fingerprint(after,plan['vmid'],after=True)==plan['fingerprint'])
    _require(after['digest']!=plan['fields']['digest'])
    val=after.get('net0')
    _require(isinstance(val,str) and len(val)<=256)
    parsed={}
    for part in val.split(','):
        key,sep,value=part.partition('=')
        _require(bool(sep) and bool(value) and key not in parsed)
        parsed[key]=value
    _require(set(parsed)=={'virtio','bridge','firewall','link_down'}
             and parsed['bridge']==plan['bridge'] and parsed['firewall']=='1' and parsed['link_down']=='1')
    mac=parsed['virtio']
    _require(MAC.fullmatch(mac) and not int(mac[:2],16)&1 and mac!='00:00:00:00:00:00')
    _require(isinstance(known_macs,(list,tuple,set,frozenset))
             and all(isinstance(m,str) and MAC.fullmatch(m) for m in known_macs))
    _require(mac.upper() not in {m.upper() for m in known_macs})
    return {'bridge':plan['bridge'],'model':'virtio','slot':'net0','linkDown':True,'mac':mac.upper()}
