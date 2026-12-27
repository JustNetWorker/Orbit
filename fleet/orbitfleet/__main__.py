"""Local entry point. No configuration or credentials are loaded in demo mode."""
import argparse
import getpass
import os
import pathlib
import ssl
import stat
import sys
import tempfile
import warnings

def private_material(path,secret=False,limit=262144):
    fd=os.open(path,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
    with os.fdopen(fd,'rb') as f:
        s=os.fstat(f.fileno())
        if not stat.S_ISREG(s.st_mode) or s.st_uid!=os.geteuid() or stat.S_IMODE(s.st_mode)&(0o077 if secret else 0o022):
            raise ValueError('unsafe_tls_material')
        b=f.read(limit+1)
        if not b or len(b)>limit:raise ValueError('invalid_tls_material')
        return b

def tls_context(cert,key):
    # Read validated files once; SSL library receives only private snapshots.
    with tempfile.TemporaryDirectory() as d:
        certpath=pathlib.Path(d)/'cert.pem';keypath=pathlib.Path(d)/'key.pem'
        certpath.write_bytes(private_material(cert))
        keypath.write_bytes(private_material(key,True));keypath.chmod(0o600)
        context=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        context.minimum_version=ssl.TLSVersion.TLSv1_2
        context.load_cert_chain(certpath,keypath,password=lambda:'')
    return context

class _FleetParser(argparse.ArgumentParser):
    redact_parse_errors=False

    def error(self,message):
        if self.redact_parse_errors:message='invalid configuration check arguments'
        super().error(message)

def main():
    argv=sys.argv[1:]
    parser=_FleetParser(description='Orbit Fleet local companion')
    # argparse can fail (and echo the raw offending value) before it has
    # parsed --check-config. Cover exact, abbreviated and attached option
    # spellings up-front, including the ambiguous --c prefix. No successful
    # non-check command uses that prefix; --co for --config still works.
    option_args=argv[:argv.index('--')] if '--' in argv else argv
    options=(arg.split('=',1)[0] for arg in option_args)
    parser.redact_parse_errors=any(opt.startswith('--c') and '--check-config'.startswith(opt) for opt in options)
    m=parser.add_mutually_exclusive_group(required=True)
    m.add_argument('--demo',action='store_true')
    m.add_argument('--config',type=pathlib.Path)
    m.add_argument('--init-password',action='store_true')
    parser.add_argument('--check-config',action='store_true',help='check existing local configuration files and exit without starting Fleet')
    parser.add_argument('--managed',action='store_true')
    parser.add_argument('--state-dir',type=pathlib.Path)
    parser.add_argument('--tls-cert',type=pathlib.Path)
    parser.add_argument('--tls-key',type=pathlib.Path)
    parser.add_argument('--port',type=int)
    args=parser.parse_args(argv)
    # Subsequent validation messages are fixed literals, never argument values.
    parser.redact_parse_errors=False
    managed_fields=(args.state_dir,args.tls_cert,args.tls_key)
    if args.check_config and not args.config:parser.error('--check-config requires --config')
    if args.check_config and args.port is not None:parser.error('--check-config does not accept --port')
    if args.init_password:
        if not args.state_dir or args.managed or args.tls_cert or args.tls_key or args.port is not None:parser.error('password setup requires only --state-dir')
        try:
            from .auth import initialize
            with warnings.catch_warnings():
                warnings.simplefilter('error',getpass.GetPassWarning)
                a=getpass.getpass('New local Fleet passphrase (16+ characters): ')
                b=getpass.getpass('Repeat: ')
            if a!=b:raise ValueError('mismatch')
            initialize(args.state_dir,a)
            print('Local owner initialized.')
            return 0
        except (OSError,ValueError,getpass.GetPassWarning):parser.error('password setup failed; check permissions, directory and passphrase')
    if args.managed and (not args.config or not all(managed_fields)):parser.error('managed mode requires --config, --state-dir, --tls-cert and --tls-key')
    if not args.managed and any(managed_fields):parser.error('read-only mode accepts no management materials')
    port=args.port if args.port is not None else (8767 if args.managed else 8766)
    if not 1024<=port<=65535:parser.error('choose an unprivileged port')
    if args.check_config:
        # Use the same startup readers but stop before constructing any
        # collector, HTTP server, session manager, transport or audit journal.
        try:
            from .config import load_config
            load_config(args.config,managed=args.managed)
            if args.managed:
                from .auth import load_verifier
                load_verifier(args.state_dir)
                tls_context(args.tls_cert,args.tls_key)
        except Exception:
            print('Orbit Fleet configuration check failed. Check local configuration, file permissions and managed verifier/TLS.')
            return 2
        print('Orbit Fleet configuration check passed (local files only).')
        return 0
    server=collector=engine=None
    try:
        from .http_ui import make_server
        if args.demo:
            from .demo import snapshot
            server=make_server(port=port,mode='demo',snapshot=snapshot)
        else:
            from .config import load_config
            from .collector import Collector
            sites=load_config(args.config,managed=args.managed)
            collector=Collector(sites)
            if args.managed:
                from .auth import Sessions,load_verifier
                from .actions import ActionEngine
                from .transport import request
                from .inventory import inspect, node_maintenance_plan
                sessions=Sessions(load_verifier(args.state_dir))
                tls=tls_context(args.tls_cert,args.tls_key)
                engine=ActionEngine(sites,request,args.state_dir/'audit.sqlite3')
                def inspect_selected(spec):
                    snapshot=collector.snapshot()
                    if isinstance(spec,dict) and set(spec)=={'siteId','node','kind'} and spec['kind']=='maintenance':
                        return node_maintenance_plan(sites,request,snapshot,{'siteId':spec['siteId'],'node':spec['node']})
                    return inspect(sites,request,snapshot,spec)
                server=make_server(port=port,mode='managed',snapshot=collector.snapshot,sessions=sessions,engine=engine,tls=tls,inventory=inspect_selected)
            else:
                server=make_server(port=port,mode='read',snapshot=collector.snapshot)
            collector.start()
        print('Orbit Fleet: '+server.origin+'/',flush=True)
        if args.managed: print('Managed mode: use only a browser that trusts your loopback certificate.',flush=True)
        server.serve_forever()
    except KeyboardInterrupt:return 0
    except Exception:
        print('Orbit Fleet could not start or continue safely. Check local configuration, file permissions, TLS and port.')
        return 2
    finally:
        if server:server.server_close()
        if collector:collector.stop()
        if engine:engine.close()
    return 0

if __name__=='__main__':raise SystemExit(main())
