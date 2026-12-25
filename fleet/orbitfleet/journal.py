"""Private persistent dispatch claims. Unresolved actions are never replayed."""
import fcntl
import json
import os
import sqlite3
import stat
import time
from pathlib import Path

class Journal:
    def __init__(self, path):
        path=Path(path).absolute()
        parent=path.parent
        p=parent.stat()
        if parent.is_symlink() or p.st_uid!=os.getuid() or stat.S_IMODE(p.st_mode)!=0o700:
            raise ValueError('unsafe audit directory')
        self.fd=os.open(str(path)+'.lock',os.O_CREAT|os.O_NOFOLLOW|os.O_RDWR,0o600)
        try:
            self._check(self.fd)
            fcntl.flock(self.fd,fcntl.LOCK_EX|fcntl.LOCK_NB)
            fd=os.open(path,os.O_CREAT|os.O_RDWR|os.O_NOFOLLOW,0o600)
            try:self._check(fd)
            finally:os.close(fd)
            self.db=sqlite3.connect(path,check_same_thread=False,timeout=2)
            self.db.execute('PRAGMA synchronous=FULL')
            self.db.execute('CREATE TABLE IF NOT EXISTS actions (id text PRIMARY KEY, owner text, target text, state text, record text, ts integer)')
            with self.db:
                self.db.execute("UPDATE actions SET state='unknown' WHERE state='dispatching'")
                self.db.execute("UPDATE actions SET owner='local-owner-v1'")
        except BaseException:
            os.close(self.fd)
            raise
    @staticmethod
    def _check(fd):
        st=os.fstat(fd)
        if not stat.S_ISREG(st.st_mode) or st.st_uid!=os.getuid() or stat.S_IMODE(st.st_mode)!=0o600 or st.st_nlink!=1:
            raise ValueError('unsafe audit file')
    def busy(self,target):
        rows=self.db.execute("SELECT target,record FROM actions WHERE state IN ('dispatching','accepted','running','unknown')").fetchall()
        def scope(key):
            site,kind,vmid=key.rsplit(':',2)
            return site,vmid
        return any(scope(target)==scope(primary) or scope(target) in [scope(key) for key in json.loads(record).get('reservedTargets',[])] for primary,record in rows)
    def claim(self,aid,owner,target,record):
        with self.db:
            if any(self.busy(key) for key in [target,*record.get('reservedTargets',[])]):return False
            self.db.execute("DELETE FROM actions WHERE state IN ('succeeded','failed') AND ts < ?",(int(time.time())-30*86400,))
            self.db.execute("DELETE FROM actions WHERE id IN (SELECT id FROM actions WHERE state IN ('succeeded','failed') ORDER BY ts DESC LIMIT -1 OFFSET 9999)")
            if self.db.execute("SELECT COUNT(*) FROM actions").fetchone()[0]>=10000:return False
            self.db.execute("INSERT INTO actions VALUES(?,?,?,?,?,?)",(aid,owner,target,'dispatching',json.dumps(record),int(time.time())))
        return True
    def get(self,aid,owner):
        r=self.db.execute('SELECT state,record FROM actions WHERE id=? AND owner=?',(aid,owner)).fetchone()
        return (r[0],json.loads(r[1])) if r else None
    def recent(self,owner):
        rows=self.db.execute("SELECT id,state,record FROM actions WHERE owner=? ORDER BY CASE WHEN state IN ('accepted','running','unknown','dispatching') THEN 0 ELSE 1 END,ts DESC,id LIMIT 100",(owner,)).fetchall()
        return [(aid,state,json.loads(record)) for aid,state,record in rows]
    def update(self,aid,state,record):
        with self.db:self.db.execute('UPDATE actions SET state=?,record=?,ts=? WHERE id=?',(state,json.dumps(record),int(time.time()),aid))
    def close(self):
        self.db.close()
        os.close(self.fd)
