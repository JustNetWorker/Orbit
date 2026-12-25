"""Private single-owner authentication for the optional HTTPS managed mode."""
import collections
import hashlib
import hmac
import json
import os
import secrets
import stat
import threading
import time

IDLE=900
ABSOLUTE=28800

def make_verifier(password):
    if not isinstance(password,str) or not 16<=len(password.encode())<=1024:
        raise ValueError("password_length")
    salt=secrets.token_bytes(16)
    digest=hashlib.scrypt(password.encode(),salt=salt,n=32768,r=8,p=1,dklen=32,maxmem=64*1024*1024)
    return {"schema":1,"salt":salt.hex(),"digest":digest.hex()}

def check_password(verifier,password):
    if not isinstance(password,str) or not 1<=len(password.encode())<=1024:
        return False
    try:
        actual=hashlib.scrypt(password.encode(),salt=bytes.fromhex(verifier["salt"]),n=32768,r=8,p=1,dklen=32,maxmem=64*1024*1024)
        return hmac.compare_digest(actual,bytes.fromhex(verifier["digest"]))
    except (ValueError,TypeError,KeyError):
        return False

def open_private(path):
    fd=os.open(path,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW)
    s=os.fstat(fd)
    if s.st_uid!=os.geteuid() or stat.S_IMODE(s.st_mode)!=0o700:
        os.close(fd); raise ValueError("private_directory")
    return fd

def initialize(path,password):
    os.makedirs(path,mode=0o700,exist_ok=True)
    fd=open_private(path)
    try:
        data=json.dumps(make_verifier(password)).encode()
        out=os.open("owner.json",os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600,dir_fd=fd)
        with os.fdopen(out,"wb") as f:
            f.write(data); f.flush(); os.fsync(f.fileno())
        os.fsync(fd)
    finally:
        os.close(fd)

def load_verifier(path):
    fd=open_private(path)
    try:
        inp=os.open("owner.json",os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK,dir_fd=fd)
        with os.fdopen(inp,"rb") as f:
            s=os.fstat(f.fileno())
            if not stat.S_ISREG(s.st_mode) or s.st_uid!=os.geteuid() or stat.S_IMODE(s.st_mode)!=0o600:
                raise ValueError("private_file")
            raw=f.read(4097)
        if len(raw)>4096:raise ValueError("private_file")
        v=json.loads(raw)
        if set(v)!={"schema","salt","digest"} or v["schema"]!=1 or len(bytes.fromhex(v["salt"]))!=16 or len(bytes.fromhex(v["digest"]))!=32:
            raise ValueError("invalid_verifier")
        return v
    finally:
        os.close(fd)

class Sessions:
    def __init__(self,verifier,clock=time.monotonic):
        self.verifier=verifier; self.clock=clock
        self.lock=threading.Lock(); self.kdf=threading.Lock()
        self.attempts=collections.deque(); self.sessions={}
    def _expire(self,now):
        for token,(csrf,start,last) in tuple(self.sessions.items()):
            if now-last>=IDLE or now-start>=ABSOLUTE: del self.sessions[token]
    def login(self,password):
        with self.lock:
            now=self.clock()
            while self.attempts and now-self.attempts[0]>=60: self.attempts.popleft()
            if len(self.attempts)>=5:return None
            self.attempts.append(now)
        if not self.kdf.acquire(False):return None
        try: matched=check_password(self.verifier,password)
        finally:self.kdf.release()
        if not matched:return None
        with self.lock:
            now=self.clock(); self._expire(now)
            # Single-user, bounded number of browser sessions.
            if len(self.sessions)>=8:return None
            token=secrets.token_urlsafe(32); csrf=secrets.token_urlsafe(32)
            self.sessions[token]=(csrf,now,now)
            return token,csrf
    def valid(self,token,csrf=None,touch=True):
        with self.lock:
            now=self.clock(); self._expire(now)
            rec=self.sessions.get(token)
            if not rec:return False
            if csrf is not None and (not isinstance(csrf,str) or not hmac.compare_digest(rec[0],csrf)):return False
            if touch:self.sessions[token]=(rec[0],rec[1],now)
            return True
    def csrf(self,token):
        with self.lock:
            now=self.clock();self._expire(now)
            rec=self.sessions.get(token)
            if not rec:return None
            return rec[0]
    def logout(self,token):
        with self.lock:self.sessions.pop(token,None)
