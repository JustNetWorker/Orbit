import sys, tempfile, pathlib, os, unittest
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]))
from orbitfleet import auth

class AuthTests(unittest.TestCase):
    def test_owner_session_idle_expiry_logout_and_csrf(self):
        tick=[0]
        verifier=auth.make_verifier('a-long-example-passphrase')
        sessions=auth.Sessions(verifier,clock=lambda:tick[0])
        self.assertIsNone(sessions.login('wrong'))
        token,csrf=sessions.login('a-long-example-passphrase')
        self.assertNotEqual(token,csrf)
        self.assertTrue(sessions.valid(token,csrf))
        self.assertFalse(sessions.valid(token,'incorrect'))
        tick[0]=901
        self.assertFalse(sessions.valid(token))
        token,csrf=sessions.login('a-long-example-passphrase')
        sessions.logout(token)
        self.assertFalse(sessions.valid(token))

    def test_background_read_does_not_extend_idle(self):
        tick=[0]
        sessions=auth.Sessions(auth.make_verifier('a-long-example-passphrase'),clock=lambda:tick[0])
        token,csrf=sessions.login('a-long-example-passphrase')
        tick[0]=899
        self.assertTrue(sessions.valid(token,touch=False))
        self.assertEqual(sessions.csrf(token),csrf)
        tick[0]=900
        self.assertFalse(sessions.valid(token,touch=False))

    def test_private_password_file(self):
        with tempfile.TemporaryDirectory() as d:
            p=pathlib.Path(d)
            auth.initialize(p,'a-long-example-passphrase')
            v=auth.load_verifier(p)
            self.assertTrue(auth.check_password(v,'a-long-example-passphrase'))
            self.assertNotIn(b'a-long-example-passphrase',(p/'owner.json').read_bytes())
            os.chmod(p/'owner.json',0o644)
            with self.assertRaises((ValueError,OSError)):auth.load_verifier(p)

    def test_global_login_limit(self):
        sessions=auth.Sessions(auth.make_verifier('a-long-example-passphrase'),clock=lambda:0)
        for _ in range(5): self.assertIsNone(sessions.login('wrong'))
        self.assertIsNone(sessions.login('a-long-example-passphrase'))
