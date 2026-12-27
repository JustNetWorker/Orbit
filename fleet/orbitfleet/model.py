"""Public, allowlisted fleet inventory and capacity calculations."""
import math
import re
import unicodedata

MAX_ROWS = 10000

def _number(value, lo, hi, integer=False):
    if type(value) not in (int,float) or (integer and type(value) is not int):
        return None
    if not lo <= value <= hi or not math.isfinite(value):
        return None
    return value

def _name(value):
    if not isinstance(value,str):
        return None
    clean = ''.join(c for c in value[:256] if unicodedata.category(c)[0] != 'C').strip()
    return clean[:128] or None

def _node(value):
    if not isinstance(value,str) or not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_.-]{0,62}',value):
        raise ValueError('invalid')
    return value

def _status(value, allowed):
    return value if isinstance(value,str) and value in allowed else 'unknown'

def normalize(site_id,raw_rows):
    """Return a fresh sanitized site inventory; reject ambiguous resource identity."""
    if not isinstance(raw_rows,list) or len(raw_rows)>MAX_ROWS:
        raise ValueError('invalid')
    nodes,guests,keys=[],[],set()
    for row in raw_rows:
        if not isinstance(row,dict):
            raise ValueError('invalid')
        kind=row.get('type')
        if kind not in ('node','qemu','lxc'):
            continue
        node=_node(row.get('node'))
        if kind=='node':
            key=('node',node)
            mem=_number(row.get('mem'),0,2**53-1,True)
            cap=_number(row.get('maxmem'),1,2**53-1,True)
            if mem is not None and cap is not None and mem>cap:
                mem=None
            nodes.append(dict(siteId=site_id,node=node,
                              status=_status(row.get('status'),('online','offline')),
                              cpuFraction=_number(row.get('cpu'),0,1),
                              cpuThreads=_number(row.get('maxcpu'),1,1000000,True),
                              memBytes=mem,maxMemBytes=cap))
        else:
            vmid=_number(row.get('vmid'),100,999999999,True)
            if vmid is None:
                raise ValueError('invalid')
            # QEMU and LXC share a VMID namespace within one PVE installation.
            key=('guest',vmid)
            template=row.get('template')
            template=bool(template) if type(template) in (int,bool) and template in (0,1) else None
            guests.append(dict(siteId=site_id,type=kind,vmid=vmid,node=node,
                               name=_name(row.get('name')) or f'{kind} {vmid}',
                               status=_status(row.get('status'),('running','stopped','paused','suspended')),
                               isTemplate=template))
        if key in keys:
            raise ValueError('invalid')
        keys.add(key)
    return dict(nodes=nodes,guests=guests)

def summarize(sites):
    fresh=[s for s in sites if s['state']=='fresh']
    nodes=[n for s in fresh for n in s['nodes']]
    online=[n for n in nodes if n['status']=='online']
    all_guests=[g for s in fresh for g in s['guests']]
    guests=[g for g in all_guests if g['isTemplate'] is False]
    cpu=[n for n in online if n['cpuFraction'] is not None and n['cpuThreads'] is not None]
    mem=[n for n in online if n['memBytes'] is not None and n['maxMemBytes'] is not None]
    def count(n): return n if fresh else None
    threads=sum(n['cpuThreads'] for n in cpu)
    capacity=sum(n['maxMemBytes'] for n in mem)
    return dict(configuredSites=len(sites),freshSites=len(fresh),
                staleSites=sum(s['state']=='stale' for s in sites),
                unavailableSites=sum(s['state']=='unavailable' for s in sites),
                visibleNodes=count(len(nodes)),onlineNodes=count(len(online)),
                visibleGuests=count(len(guests)), runningGuests=count(sum(g['status']=='running' for g in guests)),
                templates=count(sum(g['isTemplate'] is True for g in all_guests)),
                unknownTemplates=count(sum(g['isTemplate'] is None for g in all_guests)),
                cpuFraction=sum(n['cpuFraction']*n['cpuThreads'] for n in cpu)/threads if threads else None,
                memoryFraction=sum(n['memBytes'] for n in mem)/capacity if capacity else None,
                cpuContributingNodes=len(cpu),memoryContributingNodes=len(mem))
