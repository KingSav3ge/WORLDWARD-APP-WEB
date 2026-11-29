"""The local host ends when WorldWard is no longer in use, and old saves survive the rename."""
import sys
import tempfile
import threading
import time
import unittest
import urllib.request
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server  # noqa: E402


class HostLifecycleTests(unittest.TestCase):
    def make(self, folder):
        return server.make_server(0, Path(folder) / 'saves', reference_config=Path(folder) / 'none.json',
                                  reference_cache=Path(folder) / 'cache', solo_configuration=None)

    def ping(self, host):
        port = host.server_address[1]
        request = urllib.request.Request(f'http://127.0.0.1:{port}/api/session/ping', headers={'Host': f'127.0.0.1:{port}'})
        return urllib.request.urlopen(request, timeout=5).status

    def test_host_stops_after_idle_and_requests_keep_it_alive(self):
        with tempfile.TemporaryDirectory() as folder:
            host = self.make(folder)
            runner = threading.Thread(target=host.serve_forever, daemon=True); runner.start()
            server.start_idle_watch(host, 1.0, poll=0.1)
            for _ in range(4):  # 2 s of activity outlasts the 1 s idle limit
                self.assertEqual(self.ping(host), 200)
                time.sleep(0.5)
            self.assertTrue(runner.is_alive())
            runner.join(timeout=5)
            self.assertFalse(runner.is_alive(), 'host should stop once requests end')
            host.server_close()

    def test_old_saves_move_once_and_never_overwrite(self):
        with tempfile.TemporaryDirectory() as folder:
            base = Path(folder); app = base / 'WorldWard'; legacy = base / 'IRGS_Web' / 'saves'
            app.mkdir(); legacy.mkdir(parents=True); (legacy / 'a.json').write_text('{}')
            with mock.patch.object(server, 'ROOT', app):
                server.migrate_legacy_folders()
                self.assertTrue((app / 'saves' / 'a.json').is_file())
                self.assertFalse(legacy.exists())
                legacy.mkdir(); (legacy / 'b.json').write_text('{}')
                server.migrate_legacy_folders()  # existing saves win; nothing is merged or replaced
                self.assertFalse((app / 'saves' / 'b.json').exists())


if __name__ == '__main__':
    unittest.main()
