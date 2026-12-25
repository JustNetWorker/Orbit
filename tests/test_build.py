import importlib.util, json, os, re, sys, tempfile, unittest
from pathlib import Path
from unittest.mock import patch
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('orbit_build',ROOT/'build.py')
build=importlib.util.module_from_spec(spec);spec.loader.exec_module(build)
class BuildTests(unittest.TestCase):
    def test_nested_script_strings_do_not_terminate_ancestor(self):
        raw='</script><div>Пример</div>\u2028\u2029'
        for _ in range(2):
            encoded=build.as_script_string(raw)
            self.assertNotIn('<',encoded)
            self.assertNotIn('\u2028',encoded)
            self.assertEqual(json.loads(encoded),raw)
            raw=encoded
    def test_fail_closed_missing_duplicate_marker(self):
        for text in ['none','PLACE PLACE']:
            with self.assertRaises(ValueError):build.once(text,'PLACE','x')
    def test_reproducible_public_asset_and_no_companion_backend(self):
        with tempfile.TemporaryDirectory() as d:
            base=Path(d);(base/'src').symlink_to(ROOT/'src',target_is_directory=True)
            with patch.object(build,'ROOT',base):
                first=build.build().read_bytes();second=build.build().read_bytes()
            self.assertEqual(first,second)
            self.assertEqual(first,(ROOT/'dist/orbit.html').read_bytes())
            text=first.decode()
            for item in ['/* ORBIT_PANEL_SOURCE */','/* ORBIT_DESK_HTML */','/opt/orbit/','/termproxy','vncwebsocket','messageHandlers','ORBIT_RELEASE_MODULES']:
                self.assertNotIn(item,text)
            self.assertIn('/pve2/js/orbit-public.html',text)
if __name__=='__main__':unittest.main()
