"""Private, immutable collector configuration."""
from dataclasses import dataclass, field
from types import MappingProxyType
from urllib.parse import urlsplit
from pathlib import Path
import ipaddress
import json
import os
import re
import stat

class ConfigError(ValueError):
    """Fixed diagnostic; never includes input values."""

def reject():
    raise ConfigError("Invalid or unsafe Fleet configuration")

@dataclass(frozen=True)
class SiteConfig:
    id: str
    label: str
    endpoint: str
    connect_ip: str
    token: str = field(repr=False)
    ca_data: bytes | None = field(repr=False)
    management: object = field(repr=False)

SLUG = re.compile(r'[a-z0-9][a-z0-9_-]{0,47}\Z')
NAME = re.compile(r'[A-Za-z0-9][A-Za-z0-9_.-]{0,127}\Z')
CT_TEMPLATE = re.compile(r'([A-Za-z][A-Za-z0-9-]{0,62}):vztmpl/(?:debian|ubuntu)-[0-9][A-Za-z0-9_.-]{1,100}_amd64\.tar\.(?:zst|xz|gz)\Z')
TOKEN = re.compile(r'[A-Za-z0-9_.-]+@[A-Za-z0-9_.-]+![A-Za-z0-9_.-]+=[A-Za-z0-9_-]+\Z')
NETWORKS = tuple(ipaddress.ip_network(n) for n in ('10.0.0.0/8','172.16.0.0/12','192.168.0.0/16','100.64.0.0/10','fc00::/7'))
MAX_CONFIG = 65536
MAX_TOKEN = 2048
MAX_CA = 262144

def _pairs(pairs):
    out={}
    for k,v in pairs:
        if k in out: reject()
        out[k]=v
    return out

def _name(x,pattern=NAME):
    if not isinstance(x,str) or not pattern.fullmatch(x): reject()
    return x

def _leaf(x):
    _name(x)
    if x in ('.','..'): reject()
    return x

def _read(fd,leaf,limit, exact=True):
    try:
        f=os.open(_leaf(leaf),os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK,dir_fd=fd)
        try:
            s=os.fstat(f)
            mode=stat.S_IMODE(s.st_mode)
            if not stat.S_ISREG(s.st_mode) or s.st_uid!=os.getuid() or s.st_nlink!=1 or (mode!=0o600 if exact else bool(mode&0o022)) or s.st_size>limit: reject()
            with os.fdopen(f,'rb',closefd=False) as handle:
                data=handle.read(limit+1)
            if len(data)>limit: reject()
            return data
        finally: os.close(f)
    except (OSError,ValueError): reject()

def _token(fd,leaf):
    data=_read(fd,leaf,MAX_TOKEN)
    try: value=data.decode('ascii').removesuffix('\n')
    except UnicodeError: reject()
    if not TOKEN.fullmatch(value) or value.startswith('root@'): reject()
    return value

def _endpoint(value, pin):
    if not isinstance(value,str) or not isinstance(pin,str): reject()
    if any(ord(c)<33 or ord(c)>126 for c in value) or '%' in value or '\\' in value: reject()
    try:
        parsed=urlsplit(value); ip=ipaddress.ip_address(pin)
        port=parsed.port if parsed.port is not None else 8006
    except ValueError: reject()
    if not any(ip in net for net in NETWORKS) or getattr(ip,'ipv4_mapped',None) or '%' in pin or str(ip)!=pin: reject()
    host=parsed.hostname
    if parsed.scheme!='https' or not host or parsed.username is not None or parsed.password is not None or parsed.path not in ('','/') or parsed.query or parsed.fragment or not (1<=port<=65535): reject()
    try: literal=ipaddress.ip_address(host)
    except ValueError:
        if len(host)>253 or not all(re.fullmatch(r'[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?',part) for part in host.split('.')): reject()
        # Prevent numeric noncanonical host spellings interpreted as literals by curl.
        if not any(c.isalpha() for c in host.split('.')[-1]) or host.lower().startswith('0x'): reject()
        literal=None
    if literal is not None and (literal!=ip or str(literal)!=host): reject()
    authority=f'[{host}]' if literal is not None and literal.version==6 else host
    if parsed.netloc.lower() not in (authority,f'{authority}:{port}'): reject()
    return f'https://{authority}:{port}',str(ip),port

def _vmid(x):
    if type(x) is not int or not 100<=x<=999999999: reject()
    return x

def _management(fd, raw, managed):
    if raw is None: return MappingProxyType({})
    if not isinstance(raw,dict) or set(raw)-{'tokens','guests','nodes','storages','bridges','new_vmids','templates','exclusive'}: reject()
    files=raw.get('tokens',{})
    if not isinstance(files,dict) or set(files)-{'power','allocate','backup','migrate','network'}: reject()
    for leaf in files.values(): _leaf(leaf)
    if len(set(files.values()))!=len(files): reject()
    guests=[]
    for g in _array(raw.get('guests',[])):
        if not isinstance(g,dict) or set(g)!={'type','vmid','uid','rtime'} or g['type'] not in ('qemu','lxc'): reject()
        _vmid(g['vmid']); _name(g['uid'])
        if type(g['rtime']) is not int or not 0<g['rtime']<=9999999999999999: reject()
        guests.append(MappingProxyType(dict(g)))
    if len({g['vmid'] for g in guests})!=len(guests): reject()
    other={}
    for key in ('nodes','storages','bridges','new_vmids'):
        data=tuple((_vmid(item) if key=='new_vmids' else _name(item)) for item in _array(raw.get(key,[])))
        if len(data)!=len(set(data)): reject()
        other[key]=data
    templates=[]
    for item in _array(raw.get('templates',[])):
        m=CT_TEMPLATE.fullmatch(item) if isinstance(item,str) else None
        if not m or m[1] not in other['storages'] or item in templates:reject()
        templates.append(item)
    other['templates']=tuple(templates)
    exclusive=raw.get('exclusive',False)
    if type(exclusive) is not bool: reject()
    if not managed: return MappingProxyType({})
    tokens={kind:_token(fd,leaf) for kind,leaf in files.items()}
    if len(set(tokens.values()))!=len(tokens): reject()
    return MappingProxyType(dict(tokens=MappingProxyType(tokens),guests=tuple(guests),exclusive=exclusive,**other))

def _array(x):
    if not isinstance(x,list) or len(x)>10000: reject()
    return x

def load_config(path, managed=False):
    """No network I/O; load and retain validated bytes only."""
    p=Path(path).absolute()
    try:
        fd=os.open(p.parent,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW)
        try:
            s=os.fstat(fd)
            if s.st_uid!=os.getuid() or stat.S_IMODE(s.st_mode)!=0o700: reject()
            obj=json.loads(_read(fd,p.name,MAX_CONFIG).decode('utf-8'),object_pairs_hook=_pairs)
            if not isinstance(obj,dict) or set(obj)!={'version','sites'} or type(obj['version']) is not int or obj['version']!=1: reject()
            sites=_array(obj['sites'])
            if not 1<=len(sites)<=16: reject()
            out=[]; ids=set(); origins=set(); targets=set(); all_tokens=set()
            for item in sites:
                required={'id','label','endpoint','connect_ip','token_file'}
                if not isinstance(item,dict) or not required<=item.keys() or set(item)-required-{'ca_file','management'}: reject()
                ident=_name(item['id'],SLUG); label=item['label']
                if not isinstance(label,str) or not 1<=len(label)<=128 or not label.isprintable(): reject()
                origin,pin,port=_endpoint(item['endpoint'],item['connect_ip'])
                if ident in ids or origin in origins or (pin,port) in targets: reject()
                ids.add(ident); origins.add(origin); targets.add((pin,port))
                token=_token(fd,item['token_file'])
                ca=_read(fd,item['ca_file'],MAX_CA,False) if 'ca_file' in item else None
                if ca is not None and (not ca or b'PRIVATE KEY' in ca or b'-----BEGIN CERTIFICATE-----' not in ca): reject()
                management=_management(fd,item.get('management'),managed)
                creds=[token,*management.get('tokens',{}).values()]
                if len({t.split('=',1)[0] for t in creds})!=len(creds) or any(t in all_tokens for t in creds): reject()
                all_tokens.update(creds)
                out.append(SiteConfig(ident,label,origin,pin,token,ca,management))
            return tuple(out)
        finally: os.close(fd)
    except (OSError,UnicodeError,TypeError,ValueError): reject()
