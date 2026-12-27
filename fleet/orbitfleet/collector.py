"""Bounded asynchronous collection; UI reads snapshots without network I/O."""
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from datetime import datetime, timezone
from threading import Event, Lock, Thread
import math
import time

from .model import normalize, summarize

INTERVAL=30
FRESHNESS=65
RETENTION=300
SAFE_ERRORS=frozenset(('auth','forbidden','tls','unreachable','timeout','invalid','too_large'))
PURGE_ERRORS=frozenset(('auth','forbidden','tls'))

def timestamp(secs):
    return datetime.fromtimestamp(secs,timezone.utc).isoformat(timespec='seconds').replace('+00:00','Z')

def _default_fetch(site):
    from .transport import fetch_resources
    return fetch_resources(site)

class Collector:
    def __init__(self,sites,fetch=None,clock=time.monotonic,wall_clock=time.time):
        self.sites=tuple(sites)
        if not 1<=len(self.sites)<=16 or len({s.id for s in self.sites})!=len(self.sites):
            raise ValueError('invalid')
        self.fetch=fetch or _default_fetch
        self.clock=clock
        self.wall_clock=wall_clock
        self._states={s.id:dict(id=s.id,label=s.label,state='loading',reason=None,
                                attemptedAt=None,observedAt=None,nodes=[],guests=[],
                                _accepted=None) for s in self.sites}
        self._guard=Lock()
        self._round=Lock()
        self._stop=Event()
        self._thread=None

    def _poll(self,site):
        if self._stop.is_set():
            return
        with self._guard:
            self._states[site.id]['attemptedAt']=timestamp(self.wall_clock())
        try:
            rows=self.fetch(site)
            data=normalize(site.id,rows)
        except Exception as exc:
            code=getattr(exc,'code',None)
            if not isinstance(code,str) or code not in SAFE_ERRORS:
                code='invalid'
            with self._guard:
                state=self._states[site.id]
                state['reason']=code
                accepted=state['_accepted']
                if code in PURGE_ERRORS or accepted is None or self.clock()-accepted>=RETENTION:
                    self._purge(state)
                else:
                    state['state']='stale'
        else:
            with self._guard:
                self._states[site.id].update(data,state='fresh',reason=None,
                    observedAt=timestamp(self.wall_clock()),_accepted=self.clock())

    @staticmethod
    def _purge(state):
        state.update(state='unavailable',nodes=[],guests=[],_accepted=None)

    def poll_once(self):
        """One bounded round; not part of public HTTP routes."""
        if not self._round.acquire(blocking=False):
            return
        try:
            with ThreadPoolExecutor(max_workers=4,thread_name_prefix='fleet-poll') as pool:
                for _ in pool.map(self._poll,self.sites):
                    pass
        finally:
            self._round.release()

    def _run(self):
        while not self._stop.is_set():
            started=self.clock()
            self.poll_once()
            self._stop.wait(max(0,INTERVAL-(self.clock()-started)))

    def start(self):
        if self._thread is not None or self._stop.is_set():
            raise RuntimeError('collector already started or stopped')
        self._thread=Thread(target=self._run,name='fleet-collector',daemon=False)
        self._thread.start()
        return self

    def snapshot(self):
        with self._guard:
            now=self.clock()
            for state in self._states.values():
                accepted=state['_accepted']
                if accepted is None: continue
                age=now-accepted
                if age>=RETENTION:
                    state['reason']=state['reason'] or 'timeout'
                    self._purge(state)
                elif age>FRESHNESS and state['state']=='fresh':
                    state['state']='stale'
                    state['reason']='timeout'
            sites=deepcopy(list(self._states.values()))
        for s in sites:
            accepted=s.pop('_accepted')
            age=now-accepted if accepted is not None else None
            # Export only a bounded age, never the collector's monotonic clock reading.
            # Round upward so the browser cannot accidentally extend the freshness budget.
            s['observationAgeMs']=math.ceil(age*1000) if age is not None and math.isfinite(age) and 0<=age<RETENTION else None
        return dict(schema=1,mode='live',generatedAt=timestamp(self.wall_clock()),
                    sites=sites,totals=summarize(sites))

    def stop(self):
        self._stop.set()
        if self._thread is not None:
            self._thread.join()
