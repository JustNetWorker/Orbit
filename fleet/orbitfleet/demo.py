"""Pure fictional demo; this module has no network or credential dependencies."""
from .model import normalize, summarize

def snapshot():
    entries=[
        ('demo-alpha','Demo Alpha','fresh',None,[
            dict(type='node',node='alpha-n1',status='online',cpu=.4,maxcpu=8,mem=8*2**30,maxmem=16*2**30),
            dict(type='qemu',node='alpha-n1',vmid=100,name='Demo web VM',status='running',template=0),
            dict(type='lxc',node='alpha-n1',vmid=101,name='Demo container',status='stopped',template=0)]),
        ('demo-beta','Demo Beta','fresh',None,[
            dict(type='node',node='beta-n1',status='online',cpu=.65,maxcpu=16,mem=24*2**30,maxmem=32*2**30),
            dict(type='node',node='beta-n2',status='online'),
            dict(type='qemu',node='beta-n1',vmid=100,name='Demo build VM',status='running',template=0),
            dict(type='qemu',node='beta-n2',vmid=200,name='Demo template',status='stopped',template=1)]),
        ('demo-gamma','Demo Gamma','stale','timeout',[
            dict(type='node',node='gamma-n1',status='online',cpu=.9,maxcpu=4,mem=6*2**30,maxmem=8*2**30),
            dict(type='qemu',node='gamma-n1',vmid=102,name='Demo archive VM',status='running',template=0)]),
        ('demo-delta','Demo Delta','unavailable','unreachable',[]),
    ]
    sites=[]
    for site_id,label,state,reason,rows in entries:
        sites.append(dict(id=site_id,label=label,state=state,reason=reason,
                    attemptedAt='2000-01-01T12:00:00Z',
                    observationAgeMs=30000 if state=='stale' else 0 if state=='fresh' else None,
                    observedAt=('2000-01-01T11:59:30Z' if state=='stale' else
                                None if state=='unavailable' else '2000-01-01T12:00:00Z'),
                    **normalize(site_id,rows)))
    return dict(schema=1,mode='demo',generatedAt='2000-01-01T12:00:00Z',
                sites=sites,totals=summarize(sites))
