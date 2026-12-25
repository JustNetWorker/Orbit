"""Conservative, pure policy for an explicitly enrolled cold QEMU move.

No network or dispatch happens here. Caller supplies fresh native evidence
from the same pinned cluster and independently runs full guest preconditions.
Unknown/unsupported evidence always requires native handoff.
"""
import re

class MigrationUnavailable(ValueError):
    def __init__(self):
        super().__init__('native_required')

def _require(ok):
    if not ok:
        raise MigrationUnavailable()

def _flag(value, expected):
    return type(value) in (bool,int) and value==expected

def _list(value):
    _require(isinstance(value,list) and len(value)<=10000 and all(isinstance(x,dict) for x in value))
    return value

_NODE=re.compile(r'[A-Za-z0-9][A-Za-z0-9_.-]{0,62}\Z')
_STORE=re.compile(r'[A-Za-z0-9][A-Za-z0-9_.-]{0,127}\Z')
_DISK=re.compile(r'(?:scsi|virtio|sata|ide)[0-9]{1,2}\Z')
# Intentionally conservative: unknown options, NICs, device maps, ISO/CD,
# EFI/TPM, host paths and arbitrary snippets are not allowed by this policy.
_SAFE_KEYS={'meta','digest','name','description','memory','cores','sockets','ostype',
            'boot','bootdisk','scsihw','machine','bios','cpu','numa','onboot',
            'vmgenid','smbios1','balloon','agent','kvm','tablet','vga','acpi',
            'cpuunits','cpulimit','hotplug','parent','template','lock'}

def cold_qemu_plan(*,kind,vmid,uid,rtime,source,target,allowed_nodes,allowed_storages,
                   config,resources,preflight,source_storage,target_storage,
                   snapshots,replication,cluster_options):
    """Return exact immutable dispatch options only when eligibility is proven.

    Requires resources, current guest config, native migration preflight, both
    storage inventories, snapshot inventory, replication inventory and explicit
    secure datacenter migration setting. These must be fetched immediately before
    prepare and dispatch by a read-capable least-privilege migration token.
    """
    _require(kind=='qemu' and type(vmid) is int and 100<=vmid<=999999999)
    _require(isinstance(uid,str) and re.fullmatch(r'[A-Za-z0-9_-]{8,128}',uid) and type(rtime) is int and rtime>0)
    _require(isinstance(source,str) and isinstance(target,str) and _NODE.fullmatch(source) and _NODE.fullmatch(target)
             and source!=target and source in allowed_nodes and target in allowed_nodes)
    resources=_list(resources)
    for node in (source,target):
        rows=[r for r in resources if r.get('type')=='node' and r.get('node')==node]
        _require(len(rows)==1 and rows[0].get('status')=='online')
    guests=[r for r in resources if r.get('vmid')==vmid and r.get('type') in ('qemu','lxc')]
    _require(len(guests)==1)
    guest=guests[0]
    _require(guest.get('type')=='qemu' and guest.get('uid')==uid and guest.get('rtime')==rtime
             and guest.get('node')==source and guest.get('status')=='stopped'
             and _flag(guest.get('template'),False) and not guest.get('lock') and not guest.get('hastate'))
    _require(isinstance(config,dict) and len(config)<=128)
    _require(isinstance(config.get('meta'),str) and isinstance(config.get('digest'),str)
             and re.fullmatch(r'[A-Fa-f0-9]{40}',config['digest']))
    metadata=[part.split('=',1) for part in config['meta'].split(',') if '=' in part]
    _require([v for k,v in metadata if k=='uid']==[uid]
             and [v for k,v in metadata if k=='rtime']==[str(rtime)])
    _require(not config.get('lock') and not config.get('template') and not config.get('parent'))
    # Start with immutable basic descriptors. Never infer safe device presence
    # from a missing/unknown config option or trust shared=1 on individual disk.
    disk_fields=[]; volume_ids=set()
    for key,value in config.items():
        if isinstance(key,str) and _DISK.fullmatch(key):
            _require(isinstance(value,str) and len(value)<=256)
            parts=value.split(',')
            store,sep,volume=parts[0].partition(':')
            _require(sep and _STORE.fullmatch(store) and store in allowed_storages)
            # Known ordinary guest-owned volume naming only; no file passthrough,
            # backing references, snapshots, cloudinit or manually shared flags.
            _require(bool(re.fullmatch(rf'(?:{vmid}/)?vm-{vmid}-disk-[0-9]+(?:\.(?:raw|qcow2))?',volume)))
            _require(all(re.fullmatch(r'size=[0-9]+(?:[KMGT])?',p) for p in parts[1:]) and len(parts)<=2)
            _require((store,volume) not in volume_ids); volume_ids.add((store,volume)); disk_fields.append(store)
        else:
            _require(key in _SAFE_KEYS)
    _require(bool(disk_fields))
    # Even permitted hardware-related descriptors may describe custom devices.
    _require(config.get('cpu','kvm64') in ('kvm64','qemu64') or bool(re.fullmatch(r'x86-64-v[2-4](?:-AES)?',str(config.get('cpu')))))
    _require(config.get('vga','std') in ('std','none','qxl','virtio'))
    _require(config.get('bios','seabios')=='seabios')
    _require(config.get('smbios1') is None or bool(re.fullmatch(r'uuid=[a-fA-F0-9-]{36}',str(config['smbios1']))))
    _require(isinstance(preflight,dict) and _flag(preflight.get('running'),False)
             and isinstance(preflight.get('allowed_nodes'),list) and target in preflight['allowed_nodes']
             and isinstance(preflight.get('not_allowed_nodes'),dict) and target not in preflight['not_allowed_nodes'])
    for key,empty in (('local_disks',[]),('local_resources',[]),('mapped-resources',[]),('mapped-resource-info',{})):
        _require(key in preflight and preflight[key]==empty)
    _require(preflight.get('dependent-ha-resources',[])==[])
    # Both nodes must actively see each selected network-backed datastore.
    for inventory in (_list(source_storage),_list(target_storage)):
        for store in set(disk_fields):
            rows=[r for r in inventory if r.get('storage')==store]
            _require(len(rows)==1)
            row=rows[0]
            _require(row.get('type') in ('rbd','nfs','cifs','cephfs')
                     and all(_flag(row.get(key),True) for key in ('shared','active','enabled'))
                     and isinstance(row.get('content'),str) and 'images' in row['content'].split(','))
    # No snapshot chains or replication jobs; unknown records are not safe.
    _require(len(_list(snapshots))==1 and snapshots[0].get('name')=='current')
    for job in _list(replication):
        _require(type(job.get('guest')) is int and job['guest']!=vmid)
    # Sys.Audit can provide this explicit setting. Absent/redacted does not
    # prove a secure default; direct per-call overrides require root.
    _require(isinstance(cluster_options,dict) and cluster_options.get('migration')=='type=secure')
    return {'target':target,'online':0,'with-local-disks':0}
